import { NextRequest, NextResponse } from 'next/server'
import { requireRoles } from '@/lib/api-auth'
import { getParentScope } from '@/lib/parent-scope'
import { getAdminToken } from '@/lib/pb-admin-token'
import { PB_URL } from '@/lib/pb-fetch'
import { buildWeekSchedule, uniqueClasses, DAY_ORDER, DAY_ZH, weekdayOf } from '@/lib/timetable-week'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 60

/**
 * GET /api/parent/timetable?studentId=xxx
 *
 * 家长端「时间表」。课表口径跟学生端 /my/timetable 同一份（lib/timetable-week），
 * 只是这里要校验 studentId 必须是自己的孩子在先。
 *
 * 返回：
 *   student   孩子基本资料
 *   week      整周课表（按 day 归一化，前端排 时间 × 星期）
 *   today     今天的课（真实日期那批 + 每周固定那批）
 */
function todayKeyMY() {
  return new Date(Date.now() + 8 * 3600 * 1000).toISOString().slice(0, 10)
}

export async function GET(request: NextRequest) {
  const gate = await requireRoles(request, ['parent'])
  if ('error' in gate) return gate.error

  const email = String((gate.session as any).email || '')
  if (!email) return NextResponse.json({ success: false, error: '账号没有邮箱' }, { status: 400 })

  const studentId = String(request.nextUrl.searchParams.get('studentId') || '').trim()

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
      student: {
        id: student.id,
        name: student.name || '',
        grade: student.grade || '',
        center: student.center || '',
      },
      week,
      today: { date: today, weekday: todayName, weekday_zh: DAY_ZH[todayName] || '', classes: todayClasses },
      days: DAY_ORDER,
    })
  } catch (e: any) {
    return NextResponse.json({ success: false, error: String(e?.message || e) }, { status: 500 })
  }
}
