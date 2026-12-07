import { NextRequest, NextResponse } from 'next/server'
import { requireRoles } from '@/lib/api-auth'
import { getAdminToken } from '@/lib/pb-admin-token'
import { PB_URL } from '@/lib/pb-fetch'
import { buildWeekSchedule, uniqueClasses, DAY_ORDER, DAY_ZH, weekdayOf } from '@/lib/timetable-week'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 60

/**
 * GET /api/student/timetable
 *
 * 学生端「课表」（2026-12-07）。跟家长端 `/api/parent/timetable` 同一份实现 ——
 * `lib/timetable-week` 的 `buildWeekSchedule()`。以前学生端自己算一遍，
 * 两端口径会分叉（家长 9 节 / 学生 216 节那种）。学生只能用 session.studentId 看自己。
 */
function todayKeyMY() {
  return new Date(Date.now() + 8 * 3600 * 1000).toISOString().slice(0, 10)
}

export async function GET(request: NextRequest) {
  const gate = await requireRoles(request, ['student'])
  if ('error' in gate) return gate.error

  const sid = String((gate.session as any).studentId || '')
  if (!sid) return NextResponse.json({ success: false, error: '这个账号还没绑定学生资料' }, { status: 403 })

  try {
    const token = await getAdminToken()
    const auth = { Authorization: 'Bearer ' + String(token).replace(/^Bearer\s+/i, '') }
    const stuRes = await fetch(`${PB_URL}/api/collections/students/records/${encodeURIComponent(sid)}`, {
      headers: auth,
      cache: 'no-store',
    })
    if (!stuRes.ok) return NextResponse.json({ success: false, error: '找不到学生资料' }, { status: 404 })
    const student: any = await stuRes.json()

    const week = await buildWeekSchedule(String(student.grade || ''))
    const today = todayKeyMY()
    const todayName = weekdayOf(today)
    const todayClasses = uniqueClasses(
      week.filter((c) => c.date === today || c.day === todayName)
    ).sort((a, b) => String(a.start_time).localeCompare(String(b.start_time)))

    return NextResponse.json({
      success: true,
      student: { id: student.id, name: student.name || '', grade: student.grade || '', center: student.center || '' },
      week,
      today: { date: today, weekday: todayName, weekday_zh: DAY_ZH[todayName] || '', classes: todayClasses },
      days: DAY_ORDER,
    })
  } catch (e: any) {
    return NextResponse.json({ success: false, error: String(e?.message || e) }, { status: 500 })
  }
}
