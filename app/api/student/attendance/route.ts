import { NextRequest, NextResponse } from 'next/server'
import { requireRoles } from '@/lib/api-auth'
import { getAdminToken } from '@/lib/pb-admin-token'
import { PB_URL, pbListAll } from '@/lib/pb-fetch'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 60

/**
 * GET /api/student/attendance?studentId=xxx&month=YYYY-MM
 *
 * 学生端「我的出勤」（2026-12-06）。家长端早就有出勤页，学生端一直没有 ——
 * /api/student-attendance 只开给 admin/teacher/office_admin，学生 token 401。
 *
 * 这里学生只能看自己的（session.studentId），老师/管理员可以指定 studentId 复用。
 */
export async function GET(request: NextRequest) {
  const gate = await requireRoles(request, ['student', 'admin', 'teacher', 'office_admin'])
  if ('error' in gate) return gate.error

  const { searchParams } = new URL(request.url)
  const sid = gate.session.role === 'student'
    ? String(gate.session.studentId || '')
    : String(searchParams.get('studentId') || '')
  if (!sid) return NextResponse.json({ success: false, error: '这个账号还没绑定学生资料' }, { status: 403 })

  const month = String(searchParams.get('month') || '').replace(/[^0-9-]/g, '').slice(0, 7)
  const monthKey = /^\d{4}-\d{2}$/.test(month) ? month : new Date(Date.now() + 8 * 3600 * 1000).toISOString().slice(0, 7)

  try {
    const token = await getAdminToken()
    const from = `${monthKey}-01 00:00:00.000Z`
    const [y, m] = monthKey.split('-').map(Number)
    const next = new Date(Date.UTC(y, m, 1))
    const to = `${next.toISOString().slice(0, 10)} 00:00:00.000Z`

    const rows = await pbListAll<any>(
      'student_attendance',
      `filter=${encodeURIComponent(`student_id="${sid}" && date>="${from}" && date<"${to}"`)}&sort=date&fields=id,date,check_in,check_out,status,notes,center`,
      { token }
    )

    const items = rows.map((r: any) => ({
      id: r.id,
      date: String(r.date || '').slice(0, 10),
      checkIn: r.check_in || '',
      checkOut: r.check_out || '',
      status: r.status || (r.check_in ? 'present' : 'absent'),
      notes: r.notes || '',
      center: r.center || '',
    }))

    return NextResponse.json({
      success: true,
      month: monthKey,
      items,
      summary: {
        present: items.filter((x) => x.status !== 'absent').length,
        absent: items.filter((x) => x.status === 'absent').length,
        total: items.length,
      },
    })
  } catch (e: any) {
    return NextResponse.json({ success: false, error: String(e?.message || e) }, { status: 500 })
  }
}
