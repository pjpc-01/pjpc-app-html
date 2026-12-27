import { NextRequest, NextResponse } from 'next/server'
import { requireRoles } from '@/lib/api-auth'
import { getAdminToken } from '@/lib/pb-admin-token'
import { pbFetchRaw, PB_URL } from '@/lib/pb-fetch'
import { pbEsc } from '@/lib/pb-filter'
import { isCourseOnly } from '@/lib/enrollment'
import { applyPoints } from '@/lib/points'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

/**
 * 手机签到簿（2026-12-08）
 *
 * 纸本：Date | Time | Sign | Time | Sign | Remark
 * → 一天一个学生一条：交手机（in_time/in_sign）、领回（out_time/out_sign）、备注。
 *
 * GET  ?date=2026-12-08        老师/柜台：当天整页（含还没交的学生）
 * GET  (无参数)                 学生：自己今天 + 最近 14 天
 * POST { action:'in'|'out', studentId?, remark? }
 * POST { action:'fix', id, in_time?, out_time?, remark? }   admin/office_admin 改纸本
 *
 * 时间一律用马来西亚本地时间（UTC+8），不靠浏览器时区。
 */

const TZ = 'Asia/Kuala_Lumpur'

/**
 * 日期加天数，全程用 UTC 算，不经过本地时区。
 * 坑：new Date('2026-12-08T00:00:00+08:00').toISOString() 是 2026-12-07T16:00Z，
 * 再加 24 小时 slice(0,10) 还是 '2026-12-08' → 范围变成 0 条（2026-12-08 踩过）。
 */
/** 时长：两个 HH:MM → 分钟（跨零点按次日算），给纸本的 Duration 栏用 */
function durationMin(inTime?: string, outTime?: string): number | null {
  if (!inTime || !outTime) return null
  const toMin = (t: string) => {
    const [h, m] = String(t).split(':').map(Number)
    return Number.isFinite(h) && Number.isFinite(m) ? h * 60 + m : null
  }
  const a = toMin(inTime), b = toMin(outTime)
  if (a === null || b === null) return null
  return b >= a ? b - a : 24 * 60 - a + b
}

const PURPOSE_VALUES = ['play', 'internet', 'go_home', 'homework', 'research']

/**
 * 一行 = 一次「保管」（交手机 → 领回）。
 *   保管时长 = 领回 − 交手机     ← 手机放在柜台的时间
 *   使用时长 = 下一次交手机 − 这一次领回   ← 学生真正拿着手机的时间
 * 老板 2026-12-09：以前把「保管时长」当成「使用时长」标，数字是反的；
 * 而且领回之后就不让学生再交，一天只能记一次。
 * 最后一次领回后如果还没交回来，使用时长留空（表示还在用）。
 */
function attachDurations<T extends Record<string, any>>(rows: T[]): (T & { custody_min: number | null; usage_min: number | null; seq: number })[] {
  const groups = new Map<string, T[]>()
  for (const r of rows) {
    const k = `${r.studentId || ''}|${String(r.log_date || '').slice(0, 10)}`
    if (!groups.has(k)) groups.set(k, [])
    groups.get(k)!.push(r)
  }
  const computed = new Map<string, { custody_min: number | null; usage_min: number | null; seq: number }>()
  for (const list of groups.values()) {
    list.sort((a, b) =>
      String(a.in_time || '99:99').localeCompare(String(b.in_time || '99:99')) ||
      String(a.created || '').localeCompare(String(b.created || '')),
    )
    const toMin = (t?: string) => {
      if (!t) return null
      const [h, m] = String(t).split(':').map(Number)
      return Number.isFinite(h) && Number.isFinite(m) ? h * 60 + m : null
    }
    list.forEach((r, i) => {
      const next = list[i + 1]
      const out = toMin(r.out_time)
      const back = toMin(next?.in_time)
      // 只认「领回之后才交回」的间隔；时间录反了（下一个交手机早于这次领回）就别硬算隔夜
      const usage = out !== null && back !== null && back >= out ? back - out : null
      computed.set(String(r.id), {
        custody_min: durationMin(r.in_time, r.out_time),
        usage_min: usage,
        seq: i + 1,
      })
    })
  }
  return rows.map(r => ({
    ...r,
    ...(computed.get(String(r.id)) || { custody_min: durationMin(r.in_time, r.out_time), usage_min: null, seq: 1 }),
  }))
}

function addDays(dateStr: string, n: number) {
  const [y, m, d] = dateStr.split('-').map(Number)
  return new Date(Date.UTC(y, (m || 1) - 1, (d || 1) + n)).toISOString().slice(0, 10)
}

function localNow() {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hour12: false,
  }).formatToParts(new Date())
  const get = (t: string) => parts.find((p) => p.type === t)?.value || ''
  return { date: `${get('year')}-${get('month')}-${get('day')}`, hm: `${get('hour')}:${get('minute')}` }
}

/** 显示顺序：日期新的在上面；同一天按交手机时间从早到晚（第 1 轮、第 2 轮…） */
function sortRows<T extends Record<string, any>>(rows: T[]): T[] {
  return [...rows].sort((a, b) =>
    String(b.log_date || '').slice(0, 10).localeCompare(String(a.log_date || '').slice(0, 10)) ||
    String(a.in_time || '99:99').localeCompare(String(b.in_time || '99:99')),
  )
}

export async function GET(request: NextRequest) {
  const gate = await requireRoles(request, ['student', 'teacher', 'admin', 'office_admin'])
  if ('error' in gate) return gate.error

  const role = gate.session.role
  const { searchParams } = new URL(request.url)
  const dateIn = String(searchParams.get('date') || '').trim()
  const center = String(searchParams.get('center') || '').trim()

  try {
    const token = String(await getAdminToken()).replace(/^Bearer\s+/i, '')
    const get = async (path: string) => {
      const r = await pbFetchRaw(`/api/collections/${path}`, { token })
      return r.ok ? r.json() : { items: [] }
    }

    // 学生：只看自己
    if (role === 'student') {
      const sid = String((gate.session as any).studentId || '')
      if (!sid) return NextResponse.json({ success: false, error: '这个账号还没绑定学生资料' }, { status: 403 })
      const stu = await get(`students/records/${encodeURIComponent(sid)}`)
      const rows = await get(
        `phone_logs/records?perPage=30&sort=-log_date&filter=${encodeURIComponent(`studentId="${pbEsc(sid)}"`)}`
      )
      const today = localNow().date
      const withDur = sortRows(attachDurations(rows.items || []))
      // 今天最后一条：没领回 = 手机在柜台；已领回 = 学生正拿着用
      const todays = withDur.filter((r: any) => String(r.log_date || '').slice(0, 10) === today)
      const last = todays.length
        ? todays.reduce((a: any, b: any) => (String(b.in_time || '').localeCompare(String(a.in_time || '')) >= 0 ? b : a))
        : null
      // 隔天还没领回的旧记录不算「保管中」—— 学生只是忘记按领回，不能拿它算超过小时
      const lastIsToday = !!last && String(last.log_date || '').slice(0, 10) === today
      const state = !last || !lastIsToday ? 'none' : !last.out_time ? 'custody' : 'using'
      return NextResponse.json({
        success: true,
        today,
        // 只上拳课（MMA）的同学不用交手机 —— 学生端据此把按钮藏掉
        course_only: isCourseOnly(stu),
        student_name: String(stu?.name || ''),
        rows: withDur,
        today_rows: todays,
        state,
        today_row: last,
      })
    }

    // 老师/柜台：单个学生一张表（纸本一人一张，20 行）
    const targetId = String(searchParams.get('studentId') || '').trim()
    if (targetId) {
      const rows = await get(
        `phone_logs/records?perPage=50&sort=-log_date,-created&filter=${encodeURIComponent(
          `studentId="${pbEsc(targetId)}"`
        )}`
      )
      return NextResponse.json({
        success: true,
        studentId: targetId,
        rows: sortRows(attachDurations(rows.items || [])),
      })
    }

    // 老师/柜台：某一天整页
    const date = dateIn || localNow().date
    const start = `${date} 00:00:00`
    const nextDate = addDays(date, 1)
    const rows = await get(
      `phone_logs/records?perPage=200&sort=in_time,student_name&filter=${encodeURIComponent(
        `log_date>="${start}" && log_date<"${nextDate} 00:00:00"`
      )}`
    )
    const students = await get(
      `students/records?perPage=300&sort=name&fields=id,name,student_id,grade,center&filter=${encodeURIComponent(
        `status="active"${center ? ` && center="${pbEsc(center)}"` : ''}`
      )}`
    )
    // 名单只剔 MMA 拳课班（不用交手机）；「明年新生」会来上假期营/试读，保留
    const attendable = (students.items || []).filter((s: any) => !isCourseOnly(s))
    return NextResponse.json({
      success: true,
      date,
      rows: sortRows(attachDurations(rows.items || [])),
      students: attendable,
      skipped: (students.items || []).length - attendable.length,
    })
  } catch (e) {
    return NextResponse.json({ success: false, error: e instanceof Error ? e.message : '查询失败' }, { status: 500 })
  }
}

export async function POST(request: NextRequest) {
  const gate = await requireRoles(request, ['student', 'teacher', 'admin', 'office_admin'])
  if ('error' in gate) return gate.error

  let body: any = {}
  try { body = await request.json() } catch { return NextResponse.json({ success: false, error: '请求格式不对' }, { status: 400 }) }

  const role = gate.session.role
  const action = String(body.action || '').trim()
  const { date: today, hm } = localNow()

  try {
    const token = String(await getAdminToken()).replace(/^Bearer\s+/i, '')
    const auth = { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' }

    const getOne = async (path: string) => {
      const r = await pbFetchRaw(`/api/collections/${path}`, { token })
      return r.ok ? r.json() : null
    }

    // 改纸本（只有行政/老板）
    if (action === 'fix') {
      if (!['admin', 'office_admin'].includes(String(role))) {
        return NextResponse.json({ success: false, error: '只有行政可以改签到簿' }, { status: 403 })
      }
      const id = String(body.id || '').trim()
      if (!id) return NextResponse.json({ success: false, error: '缺少记录 id' }, { status: 400 })
      const patch: any = {}
      for (const k of ['in_time', 'out_time', 'remark', 'in_sign', 'out_sign']) {
        if (body[k] !== undefined) patch[k] = String(body[k] ?? '').slice(0, 500)
      }
      if (body.purpose !== undefined) {
        patch.purpose = PURPOSE_VALUES.includes(String(body.purpose)) ? String(body.purpose) : ''
      }
      if (Object.keys(patch).length === 0) return NextResponse.json({ success: false, error: '没有要改的东西' }, { status: 400 })
      patch.recorded_by = `手改：${(gate.session as any).name || (gate.session as any).email || role} ${hm}`
      const r = await fetch(`${PB_URL}/api/collections/phone_logs/records/${encodeURIComponent(id)}`, {
        method: 'PATCH', headers: auth, body: JSON.stringify(patch),
      })
      if (!r.ok) return NextResponse.json({ success: false, error: `保存失败（HTTP ${r.status}）` }, { status: 500 })
      return NextResponse.json({ success: true, record: await r.json() })
    }

    if (!['in', 'out'].includes(action)) {
      return NextResponse.json({ success: false, error: 'action 只能是 in / out / fix' }, { status: 400 })
    }

    // 学生领回手机必须先选使用目的（两种语言一样）
    if (action === 'out' && role === 'student' && !PURPOSE_VALUES.includes(String(body?.purpose || ''))) {
      return NextResponse.json({ success: false, error: '请先选择使用目的' }, { status: 400 })
    }

    // 谁的时间：学生只能记自己；老师/柜台要指定学生
    let sid = String(body.studentId || '').trim()
    if (role === 'student') {
      sid = String((gate.session as any).studentId || '')
      if (!sid) return NextResponse.json({ success: false, error: '这个账号还没绑定学生资料' }, { status: 403 })
    } else if (!sid) {
      return NextResponse.json({ success: false, error: '要选学生' }, { status: 400 })
    }

    const stu = await getOne(`students/records/${encodeURIComponent(sid)}`)
    if (!stu) return NextResponse.json({ success: false, error: '找不到这个学生' }, { status: 404 })

    // 今天这个学生的记录（纸本一天一行；但同一天可能「领回又再交」，
    // 所以规则是：找今天还没领回的那一行续写，全部已领回就另起一行）
    const existing = await getOne(
      `phone_logs/records?perPage=20&sort=-created&filter=${encodeURIComponent(
        `studentId="${pbEsc(sid)}" && log_date>="${today} 00:00:00" && log_date<"${today} 23:59:59"`
      )}`
    )
    const todays = existing?.items || []
    const pending = todays.find((r: any) => !r.out_time) || null

    // 交手机：手机已经在柜台 → 不重复记；否则续写那一行，或另起一行
    if (action === 'in' && pending?.in_time) {
      return NextResponse.json({ success: true, record: pending, already: 'in' })
    }
    const row = pending || null
    const who = role === 'student' ? String(stu.name || '') : String((gate.session as any).name || (gate.session as any).email || role)

    const payload: any = row ? {} : {
      studentId: sid,
      student_name: String(stu.name || ''),
      center: String(stu.center || ''),
      log_date: `${today} 00:00:00.000Z`,
      recorded_by: who,
    }

    if (action === 'in') {
      payload.in_time = hm
      payload.in_sign = who
    } else {
      if (!row) payload.remark = String(body.remark || '没记录交手机时间，只记领回')
      payload.out_time = hm
      payload.out_sign = who
    }
    if (body.purpose !== undefined) {
      payload.purpose = PURPOSE_VALUES.includes(String(body.purpose)) ? String(body.purpose) : ''
    }
    if (body.remark) payload.remark = String(body.remark).slice(0, 500)

    const url = row ? `${PB_URL}/api/collections/phone_logs/records/${row.id}` : `${PB_URL}/api/collections/phone_logs/records`
    const r = await fetch(url, { method: row ? 'PATCH' : 'POST', headers: auth, body: JSON.stringify(payload) })
    if (!r.ok) {
      const t = await r.text().catch(() => '')
      return NextResponse.json({ success: false, error: `保存失败（HTTP ${r.status}）${t.slice(0, 160)}` }, { status: 500 })
    }
    const saved = await r.json()

    /**
     * 积分（老板 2026-12-17）：
     *   每日第一次交手机 +2
     *   当天保管总时长 >6 小时 另加 3；>10 小时 另加 5（是 5 不是 3+5；先发了 3 的只补 2）
     * 去重靠 point_logs（当天同关键词只发一次）；积分失败不许影响签到簿保存。
     */
    try {
      // point_logs.created 是 UTC；马来西亚本地今天 = UTC 前一天 16:00 ~ 今天 16:00
      const dayStartUtc = `${addDays(today, -1)} 16:00:00`
      const dayEndUtc = `${today} 16:00:00`
      const logs = await getOne(
        `point_logs/records?perPage=50&sort=-created&filter=${encodeURIComponent(
          `student="${pbEsc(sid)}" && created>="${dayStartUtc}" && created<"${dayEndUtc}" && reason~"手机"`
        )}`
      )
      const reasons: string[] = (logs?.items || []).map((x: any) => String(x.reason || ''))
      const has6 = reasons.some((x) => x.includes('超过6小时'))
      const has10 = reasons.some((x) => x.includes('超过10小时'))

      if (action === 'in') {
        // 「第一次」= 今天之前没有任何一行有交手机时间（领回后又再交的不算）
        const firstSubmitToday = !todays.some((x: any) => x.in_time)
        if (firstSubmitToday && !reasons.some((x) => x.includes('交手机'))) {
          await applyPoints({ studentId: sid, delta: 2, reason: '交手机（每日第一次）', dedupeTerms: ['交手机'], token })
        }
      } else if (action === 'out') {
        const fresh = await getOne(
          `phone_logs/records?perPage=50&filter=${encodeURIComponent(
            `studentId="${pbEsc(sid)}" && log_date>="${today} 00:00:00" && log_date<"${today} 23:59:59"`
          )}`
        )
        const totalMin = (fresh?.items || []).reduce(
          (n: number, x: any) => n + (durationMin(x.in_time, x.out_time) || 0),
          0
        )
        if (totalMin > 600) {
          if (!has10) {
            await applyPoints({
              studentId: sid,
              delta: has6 ? 2 : 5,
              reason: has6 ? '手机保管超过10小时（补差额）' : '手机保管超过10小时',
              dedupeTerms: ['手机保管超过10小时'],
              token,
            })
          }
        } else if (totalMin > 360) {
          if (!has6 && !has10) {
            await applyPoints({ studentId: sid, delta: 3, reason: '手机保管超过6小时', dedupeTerms: ['手机保管超过6小时'], token })
          }
        }
      }
    } catch (e) {
      console.error('手机签到积分失败', e)
    }

    return NextResponse.json({ success: true, record: saved })
  } catch (e) {
    return NextResponse.json({ success: false, error: e instanceof Error ? e.message : '保存失败' }, { status: 500 })
  }
}
