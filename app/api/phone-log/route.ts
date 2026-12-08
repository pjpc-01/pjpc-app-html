import { NextRequest, NextResponse } from 'next/server'
import { requireRoles } from '@/lib/api-auth'
import { getAdminToken } from '@/lib/pb-admin-token'
import { pbFetchRaw, PB_URL } from '@/lib/pb-fetch'
import { pbEsc } from '@/lib/pb-filter'
import { isAttendable, isCourseOnly } from '@/lib/enrollment'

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
      const withDur = (rows.items || []).map((r: any) => ({ ...r, duration_min: durationMin(r.in_time, r.out_time) }))
      return NextResponse.json({
        success: true,
        today,
        // 只上拳课（MMA）的同学不用交手机 —— 学生端据此把按钮藏掉
        course_only: isCourseOnly(stu) || !isAttendable(stu),
        student_name: String(stu?.name || ''),
        rows: withDur,
        today_row: withDur.find((r: any) => String(r.log_date || '').slice(0, 10) === today && !r.out_time)
          || withDur.find((r: any) => String(r.log_date || '').slice(0, 10) === today) || null,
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
        rows: (rows.items || []).map((r: any) => ({ ...r, duration_min: durationMin(r.in_time, r.out_time) })),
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
      `students/records?perPage=300&sort=name&fields=id,name,grade,center&filter=${encodeURIComponent(
        `status!="inactive"${center ? ` && center="${pbEsc(center)}"` : ''}`
      )}`
    )
    // 名单只留在读学生：MMA 拳课班（不用交手机）、明年新生、停课的都去掉
    const attendable = (students.items || []).filter(isAttendable)
    return NextResponse.json({
      success: true,
      date,
      rows: (rows.items || []).map((r: any) => ({ ...r, duration_min: durationMin(r.in_time, r.out_time) })),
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
    return NextResponse.json({ success: true, record: await r.json() })
  } catch (e) {
    return NextResponse.json({ success: false, error: e instanceof Error ? e.message : '保存失败' }, { status: 500 })
  }
}
