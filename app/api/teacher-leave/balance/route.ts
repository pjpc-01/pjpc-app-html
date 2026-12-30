import { NextRequest, NextResponse } from 'next/server'
import { requireRoles } from '@/lib/api-auth'
import { getAdminToken } from '@/lib/pb-admin-token'
import { pbFetchRaw, pbListAll } from '@/lib/pb-fetch'
import { pbEsc } from '@/lib/pb-filter'
import {
  computeTeacherLeaveBalance,
  cycleForTeacher,
  myDateKeyNow,
  teacherIdOfRecord,
} from '@/lib/teacher-leave'

/**
 * 教师年假 / 病假余额（按各自年假周期）。
 *
 *  GET ?teacher_id=xxx&date=2026-12-30   管理员 / 老师查某位老师（老师角色只能查自己）
 *  GET ?all=1&date=2026-12-30            管理员后台一次看全部在职老师
 *  date 不传 = 今天（马来西亚时间）；传 year=2026 等价于 date=2026-12-31
 */
export async function GET(request: NextRequest) {
  const gate = await requireRoles(request, ['admin', 'teacher', 'office_admin'])
  if ('error' in gate) return gate.error

  const { searchParams } = new URL(request.url)
  const year = searchParams.get('year')
  const asOf = String(searchParams.get('date') || (year ? `${year}-12-31` : myDateKeyNow()))
  const isTeacher = gate.session.role === 'teacher'
  const all = searchParams.get('all') === '1' && !isTeacher

  try {
    const token = await getAdminToken()
    const baseFilter = `(status="approved" || status="pending")`

    if (all) {
      const [teachers, records] = await Promise.all([
        pbListAll<any>('teachers', `filter=${encodeURIComponent('status="active"')}&fields=id,name,status,hireDate&sort=name`, { token }),
        pbListAll<any>('teacher_leave_record', `filter=${encodeURIComponent(baseFilter)}&fields=teacher_id,leave_type,status,total_days,start_date`, { token }),
      ])
      const byTeacher = new Map<string, any[]>()
      for (const r of records) {
        const tid = teacherIdOfRecord(r)
        if (!tid) continue
        if (!byTeacher.has(tid)) byTeacher.set(tid, [])
        byTeacher.get(tid)!.push(r)
      }
      return NextResponse.json({
        success: true,
        as_of: asOf,
        teachers: teachers.map((t) => ({
          teacher_id: t.id,
          name: t.name || '',
          cycle: cycleForTeacher(t, asOf),
          balances: computeTeacherLeaveBalance(byTeacher.get(String(t.id)) || [], t, asOf),
        })),
      })
    }

    const teacherId = isTeacher ? String(gate.session.teacherId || '') : String(searchParams.get('teacher_id') || '')
    if (!teacherId) {
      return NextResponse.json({ success: false, error: isTeacher ? '这个账号还没绑定教师档案' : '没有指定老师' }, { status: isTeacher ? 403 : 400 })
    }

    const [teacherRes, records] = await Promise.all([
      pbFetchRaw(`/api/collections/teachers/records/${encodeURIComponent(teacherId)}`, { token }),
      pbListAll<any>(
        'teacher_leave_record',
        `filter=${encodeURIComponent(`teacher_id ~ "${pbEsc(teacherId)}" && ${baseFilter}`)}&fields=teacher_id,leave_type,status,total_days,start_date`,
        { token }
      ),
    ])
    if (!teacherRes.ok) return NextResponse.json({ success: false, error: '找不到教师档案' }, { status: 404 })
    const teacher = await teacherRes.json()
    return NextResponse.json({
      success: true,
      as_of: asOf,
      teacher_id: teacherId,
      cycle: cycleForTeacher(teacher, asOf),
      balances: computeTeacherLeaveBalance(records, teacher, asOf),
    })
  } catch (e: any) {
    console.error('获取教师假期余额失败:', e)
    return NextResponse.json({ success: false, error: '获取教师假期余额失败' }, { status: 500 })
  }
}
