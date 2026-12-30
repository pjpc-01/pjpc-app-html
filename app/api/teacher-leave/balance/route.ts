import { NextRequest, NextResponse } from 'next/server'
import { requireRoles } from '@/lib/api-auth'
import { getAdminToken } from '@/lib/pb-admin-token'
import { pbListAll } from '@/lib/pb-fetch'
import { pbEsc } from '@/lib/pb-filter'
import {
  computeTeacherLeaveBalance,
  teacherIdOfRecord,
  teacherLeaveYearNow,
} from '@/lib/teacher-leave'

/**
 * 教师年假 / 病假余额。
 *
 *  GET ?teacher_id=xxx&year=2026   管理员 / 老师查某位老师（老师角色只能查自己）
 *  GET ?all=1&year=2026            管理员后台一次看全部在职老师
 */
export async function GET(request: NextRequest) {
  const gate = await requireRoles(request, ['admin', 'teacher', 'office_admin'])
  if ('error' in gate) return gate.error

  const { searchParams } = new URL(request.url)
  const year = Number(searchParams.get('year') || teacherLeaveYearNow()) || teacherLeaveYearNow()
  const isTeacher = gate.session.role === 'teacher'
  const all = searchParams.get('all') === '1' && !isTeacher

  try {
    const token = await getAdminToken()
    const yearFilter = `start_date >= "${year}-01-01" && start_date <= "${year}-12-31" && (status="approved" || status="pending")`

    if (all) {
      const [teachers, records] = await Promise.all([
        pbListAll<any>('teachers', `filter=${encodeURIComponent('status="active"')}&fields=id,name,status&sort=name`, { token }),
        pbListAll<any>('teacher_leave_record', `filter=${encodeURIComponent(yearFilter)}&fields=teacher_id,leave_type,status,total_days,start_date`, { token }),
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
        year,
        teachers: teachers.map((t) => ({
          teacher_id: t.id,
          name: t.name || '',
          balances: computeTeacherLeaveBalance(byTeacher.get(String(t.id)) || [], year),
        })),
      })
    }

    const teacherId = isTeacher ? String(gate.session.teacherId || '') : String(searchParams.get('teacher_id') || '')
    if (!teacherId) {
      return NextResponse.json({ success: false, error: isTeacher ? '这个账号还没绑定教师档案' : '没有指定老师' }, { status: isTeacher ? 403 : 400 })
    }

    const records = await pbListAll<any>(
      'teacher_leave_record',
      `filter=${encodeURIComponent(`teacher_id ~ "${pbEsc(teacherId)}" && ${yearFilter}`)}&fields=teacher_id,leave_type,status,total_days,start_date`,
      { token }
    )
    return NextResponse.json({
      success: true,
      year,
      teacher_id: teacherId,
      balances: computeTeacherLeaveBalance(records, year),
    })
  } catch (e: any) {
    console.error('获取教师假期余额失败:', e)
    return NextResponse.json({ success: false, error: '获取教师假期余额失败' }, { status: 500 })
  }
}
