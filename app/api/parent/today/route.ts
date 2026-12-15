import { NextRequest, NextResponse } from 'next/server'
import { requireRoles } from '@/lib/api-auth'
import { getParentScope } from '@/lib/parent-scope'
import { getAdminToken } from '@/lib/pb-admin-token'
import { PB_URL } from '@/lib/pb-fetch'
import { buildWeekSchedule, uniqueClasses, DAY_ZH, weekdayOf } from '@/lib/timetable-week'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 60

/**
 * GET /api/parent/today?studentId=
 *
 * 家长首页「今天」卡片（2026-12 加）。
 * 老板要求：打开 App 第一眼就要看到今天有没有课、几点、今天有没有停课、
 * 下一张账单什么时候到期多少钱 —— 不要点五次才拼出来。
 *
 * 返回：
 *   today     今天的课（复用 lib/timetable-week，跟时间表同一份口径）
 *   closure   今天中心有没有停课 / 公假 / 学校假期
 *   nextDue   最早一张还没付清的账单（金额 + 到期日），没有就 null
 *   attendance 今天有没有签到（到 / 走）
 */
function todayKeyMY() {
  return new Date(Date.now() + 8 * 3600 * 1000).toISOString().slice(0, 10)
}

const TYPE_ZH: Record<string, string> = {
  public: '公共假期',
  school: '学校假期',
  closure: '中心停课',
  holiday: '公共假期',
}

export async function GET(request: NextRequest) {
  const gate = await requireRoles(request, ['parent'])
  if ('error' in gate) return gate.error

  const email = String((gate.session as any).email || '')
  if (!email) return NextResponse.json({ success: false, error: '账号没有邮箱' }, { status: 400 })

  const studentId = String(request.nextUrl.searchParams.get('studentId') || '').trim()
  const today = todayKeyMY()

  try {
    const scope = await getParentScope(email)
    if (!scope || !scope.childIds.length) {
      return NextResponse.json({ success: false, error: '没有关联孩子' }, { status: 403 })
    }
    const sid = studentId || scope.childIds[0]
    if (!scope.childIds.includes(sid)) {
      return NextResponse.json({ success: false, error: '不是你的孩子' }, { status: 403 })
    }

    const token = await getAdminToken()
    const auth = { Authorization: 'Bearer ' + String(token).replace(/^Bearer\s+/i, '') }
    const getJson = async (path: string) => {
      const r = await fetch(PB_URL + path, { headers: auth, cache: 'no-store' })
      return r.ok ? await r.json() : null
    }

    const student: any = await getJson(`/api/collections/students/records/${encodeURIComponent(sid)}`)

    // 1) 今天的课
    const todayName = weekdayOf(today)
    let classes: any[] = []
    try {
      const week = await buildWeekSchedule(String(student?.grade || ''))
      classes = uniqueClasses(week.filter((c) => c.date === today || c.day === todayName))
        .sort((a, b) => String(a.start_time).localeCompare(String(b.start_time)))
    } catch {
      classes = []
    }

    // 2) 今天停课 / 假期
    let closure: any = null
    const hol = await getJson(
      `/api/collections/public_holidays/records?perPage=5&filter=${encodeURIComponent(`date >= "${today} 00:00:00" && date <= "${today} 23:59:59"`)}`
    )
    if (hol?.items?.length) {
      const h = hol.items[0]
      closure = { id: h.id, name: h.name_zh || h.name || '', type: h.type || '', typeLabel: TYPE_ZH[String(h.type || '')] || '假期' }
    }

    // 3) 今天签到
    const att = await getJson(
      `/api/collections/student_attendance/records?perPage=5&filter=${encodeURIComponent(`student_id="${sid}" && date >= "${today} 00:00:00" && date <= "${today} 23:59:59"`)}`
    )
    const ar = att?.items?.[0]
    const hhmm = (iso?: string) => {
      if (!iso) return ''
      const d = new Date(iso)
      return isNaN(d.getTime()) ? '' : new Date(d.getTime() + 8 * 3600 * 1000).toISOString().slice(11, 16)
    }
    const attendance = ar ? { status: ar.status || '', in: hhmm(ar.check_in), out: hhmm(ar.check_out) } : null

    // 4) 最早一张没付清的账单
    let nextDue: any = null
    const invFilter = `studentId="${sid}" && deleted!=true && status!="cancelled"`
    const invs = await getJson(`/api/collections/invoices/records?perPage=200&sort=dueDate&filter=${encodeURIComponent(invFilter)}`)
    const list: any[] = invs?.items || []
    if (list.length) {
      const payFilter = `(${list.map((i) => `invoiceId="${i.id}"`).join('||')}) && deleted!=true`
      const pays = await getJson(`/api/collections/payments/records?perPage=500&filter=${encodeURIComponent(payFilter)}`)
      const paid: Record<string, number> = {}
      for (const p of pays?.items || []) {
        paid[p.invoiceId] = (paid[p.invoiceId] || 0) + Number(p.amount || 0)
      }
      for (const inv of list) {
        const due = Number(inv.totalAmount || 0) - (paid[inv.id] || 0)
        if (due > 0.005) {
          nextDue = {
            id: inv.id,
            invoiceNumber: inv.invoiceNumber || '',
            period: inv.period || '',
            due,
            dueDate: String(inv.dueDate || '').slice(0, 10),
            overdue: String(inv.dueDate || '').slice(0, 10) < today,
          }
          break
        }
      }
    }

    return NextResponse.json({
      success: true,
      student: { id: sid, name: student?.name || '', grade: student?.grade || '', center: student?.center || '' },
      today: { date: today, weekday: todayName, weekday_zh: DAY_ZH[todayName] || '' },
      classes,
      closure,
      attendance,
      nextDue,
    })
  } catch (e: any) {
    return NextResponse.json({ success: false, error: String(e?.message || e) }, { status: 500 })
  }
}
