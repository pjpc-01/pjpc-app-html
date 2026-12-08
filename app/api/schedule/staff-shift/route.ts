import { NextRequest, NextResponse } from 'next/server'
import { requireRoles } from '@/lib/api-auth'
import { getAdminToken } from '@/lib/pb-admin-token'
import { pbFetchRaw, pbListAll, PB_URL } from '@/lib/pb-fetch'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

/**
 * POST /api/schedule/staff-shift
 *
 * 「上班时段」排班 —— 给没有课程的助教 / 值班老师用（2026-12-07）。
 *
 * 背景：排课管理只能排「课程」，assistant 没教书 → 永远排不进去 → 时薪工时算不出来。
 * schedules 本来就允许没有 course_id 的行（工时面板的口径就写着「含无课程的上班时段」），
 * 只是界面没有入口。这里补上入口，同时解决「未来不能手动排班」这条只该管课程排班的限制。
 *
 * Body: { teacher_id, from:'YYYY-MM-DD', to:'YYYY-MM-DD', start_time:'HH:MM', end_time:'HH:MM',
 *         weekdays?: number[] (0=日 1=一 … 6=六，默认 1-5), skip_holidays?: boolean, note?: string }
 */
export async function POST(request: NextRequest) {
  const gate = await requireRoles(request, ['admin', 'office_admin'])
  if ('error' in gate) return gate.error

  try {
    const body: any = await request.json()
    const teacherId = String(body.teacher_id || '').trim()
    const from = String(body.from || '').slice(0, 10)
    const to = String(body.to || '').slice(0, 10)
    const startTime = String(body.start_time || '').trim()
    const endTime = String(body.end_time || '').trim()
    const weekdays: number[] = Array.isArray(body.weekdays) && body.weekdays.length ? body.weekdays.map(Number) : [1, 2, 3, 4, 5]
    const skipHolidays = body.skip_holidays !== false
    const note = String(body.note || '').trim() || '上班时段（助教/值班）'

    if (!teacherId) return NextResponse.json({ success: false, error: '先选老师' }, { status: 400 })
    if (!/^\d{4}-\d{2}-\d{2}$/.test(from) || !/^\d{4}-\d{2}-\d{2}$/.test(to)) {
      return NextResponse.json({ success: false, error: '日期格式要 YYYY-MM-DD' }, { status: 400 })
    }
    if (to < from) return NextResponse.json({ success: false, error: '结束日期早于开始日期' }, { status: 400 })
    if (!/^\d{2}:\d{2}$/.test(startTime) || !/^\d{2}:\d{2}$/.test(endTime)) {
      return NextResponse.json({ success: false, error: '时间格式要 HH:MM' }, { status: 400 })
    }
    if (endTime <= startTime) return NextResponse.json({ success: false, error: '下班时间要晚于上班时间' }, { status: 400 })

    const token = await getAdminToken()

    const tRes = await pbFetchRaw(`/api/collections/teachers/records/${encodeURIComponent(teacherId)}`, { token })
    if (!tRes.ok) return NextResponse.json({ success: false, error: '找不到这位老师' }, { status: 404 })
    const teacher: any = await tRes.json()

    // 公假/停课：这一天本来就不用来，默认跳过
    let holidaySet = new Set<string>()
    if (skipHolidays) {
      const hs = await pbListAll<any>(
        'public_holidays',
        `filter=${encodeURIComponent(`date >= "${from} 00:00:00" && date <= "${to} 23:59:59"`)}&fields=date,name&perPage=200`,
        { token }
      )
      holidaySet = new Set((hs || []).map((h: any) => String(h.date || '').slice(0, 10)))
    }

    // 这位老师这段时间已有的排班，避免重复插
    const existing = await pbListAll<any>(
      'schedules',
      `filter=${encodeURIComponent(`teacher_id="${teacherId}" && date >= "${from} 00:00:00" && date <= "${to} 23:59:59"`)}&fields=date,start_time,notes&perPage=500`,
      { token }
    )
    const existSet = new Set((existing || []).map((s: any) => `${String(s.date || '').slice(0, 10)}|${String(s.start_time || '')}`))

    // 也可以直接给一串日期（补历史某几天，各天时段相同）
    const manualDates: string[] = Array.isArray(body.dates) ? body.dates.map((d: any) => String(d).slice(0, 10)).filter((d: string) => /^\d{4}-\d{2}-\d{2}$/.test(d)) : []

    const days: string[] = []
    if (manualDates.length) {
      for (const ymd of Array.from(new Set(manualDates)).sort()) {
        if (!skipHolidays || !holidaySet.has(ymd)) days.push(ymd)
      }
    } else {
      const cur = new Date(`${from}T00:00:00Z`)
      const end = new Date(`${to}T00:00:00Z`)
      while (cur <= end) {
        const ymd = cur.toISOString().slice(0, 10)
        const dow = cur.getUTCDay()
        if (weekdays.includes(dow) && !holidaySet.has(ymd)) days.push(ymd)
        cur.setUTCDate(cur.getUTCDate() + 1)
      }
    }

    let created = 0
    let skipped = 0
    for (const ymd of days) {
      if (existSet.has(`${ymd}|${startTime}`)) { skipped++; continue }
      const res = await fetch(`${PB_URL}/api/collections/schedules/records`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + String(token).replace(/^Bearer\s+/i, '') },
        body: JSON.stringify({
          teacher_id: teacherId,
          teacher_name: teacher.name || '',
          date: `${ymd} 00:00:00.000Z`,
          start_time: startTime,
          end_time: endTime,
          center: '',
          status: 'scheduled',
          is_overtime: false,
          hourly_rate: 0,
          total_hours: 0,
          schedule_type: 'regular',
          notes: note,
          course_id: '',
        }),
        cache: 'no-store',
      })
      if (res.ok) created++
      else skipped++
    }

    return NextResponse.json({
      success: true,
      created,
      skipped,
      days: days.length,
      holiday_days: Array.from(holidaySet),
      teacher_name: teacher.name || '',
    })
  } catch (e: any) {
    console.error('[staff-shift]', e)
    return NextResponse.json({ success: false, error: String(e?.message || e) }, { status: 500 })
  }
}
