import { NextRequest, NextResponse } from 'next/server'
import { requireRoles } from '@/lib/api-auth'
import { getPocketBase } from '@/lib/pocketbase'
import { authenticateAdmin } from '@/lib/auth-utils'
import type { TeacherLeaveRecord } from '@/components/teacher/TeacherLeaveManagement'
import { computeTeacherLeaveBalance } from '@/lib/teacher-leave'

// 获取教师请假记录
export async function GET(request: NextRequest) {
  const gate = await requireRoles(request, ['admin', 'teacher', 'office_admin'])
  if ('error' in gate) return gate.error
  try {
    const pb = await getPocketBase()
    await authenticateAdmin(pb)

    const { searchParams } = new URL(request.url)
    const teacherId = searchParams.get('teacher_id')
    const status = searchParams.get('status')
    const year = searchParams.get('year')
    const month = searchParams.get('month')

    let filter = '1=1'
    if (teacherId) {
      // teacher_id 是多选 relation（存成数组），必须用 ~ 匹配，= 会永远查不到
      filter += ` && teacher_id ~ "${teacherId}"`
    }
    if (status) {
      filter += ` && status = "${status}"`
    }
    if (year) {
      filter += ` && start_date >= "${year}-01-01" && start_date <= "${year}-12-31"`
    }
    if (month) {
      const monthStart = `${year || new Date().getFullYear()}-${month.padStart(2, '0')}-01`
      const monthEnd = `${year || new Date().getFullYear()}-${month.padStart(2, '0')}-31`
      filter += ` && start_date >= "${monthStart}" && start_date <= "${monthEnd}"`
    }

    const page = parseInt(searchParams.get('page') || '1')
    const limit = parseInt(searchParams.get('limit') || '20')

    const records = await pb.collection('teacher_leave_record').getList(page, limit, {
      filter,
      expand: 'teacher_id,approved_by,substitute_teacher',
      sort: '-applied_date'
    })

    return NextResponse.json({
      success: true,
      data: records.items,
      total: records.totalItems,
      page,
      totalPages: records.totalPages
    })
  } catch (error) {
    console.error('获取教师请假记录失败:', error)
    return NextResponse.json(
      { success: false, error: '获取教师请假记录失败' },
      { status: 500 }
    )
  }
}

// 创建请假申请
export async function POST(request: NextRequest) {
  const gate = await requireRoles(request, ['admin', 'teacher', 'office_admin'])
  if ('error' in gate) return gate.error
  try {
    const pb = await getPocketBase()
    await authenticateAdmin(pb)

    const body = await request.json()
    const { teacher_id, leave_type, start_date, end_date, reason, substitute_teacher, notes, period, hours } = body

    // Time Off（按小时）：1 天 = 8 小时，total_days 换算成小数天
    const isTimeOff = leave_type === 'time_off'
    const hoursNum = isTimeOff ? Number(hours) || 0 : 0
    if (isTimeOff && hoursNum <= 0) {
      return NextResponse.json(
        { success: false, error: 'Time Off 需要填写小时数（必须大于 0）' },
        { status: 400 }
      )
    }

    // 计算请假天数（半天 = 0.5 天）
    const start = new Date(start_date)
    const end = new Date(end_date || start_date)
    const timeDiff = end.getTime() - start.getTime()
    const dayCount = Math.ceil(timeDiff / (1000 * 3600 * 24)) + 1
    const isHalfDay = period === 'morning' || period === 'afternoon'
    const totalDays = isTimeOff
      ? Math.round((hoursNum / 8) * 100) / 100
      : isHalfDay
        ? dayCount * 0.5
        : dayCount

    // 年假 / 病假按各自年假周期的额度扣，申请不能超过剩余（待审批也先占用）
    if (leave_type === 'annual' || leave_type === 'sick') {
      const tid = Array.isArray(teacher_id) ? String(teacher_id[0] || '') : String(teacher_id || '')
      if (tid) {
        const teacher = await pb.collection('teachers').getOne(tid).catch(() => null)
        if (teacher) {
          const existing = await pb.collection('teacher_leave_record').getFullList({
            filter: `teacher_id ~ "${tid}" && (status="approved" || status="pending")`,
            fields: 'teacher_id,leave_type,status,total_days,start_date',
          })
          const asOf = String(start_date || '').slice(0, 10)
          const bal = computeTeacherLeaveBalance(existing, teacher, asOf)[leave_type as 'annual' | 'sick']
          if (totalDays > bal.remaining) {
            const label = leave_type === 'annual' ? '年假' : '病假'
            return NextResponse.json({
              success: false,
              error: `${label}余额不足：剩余 ${bal.remaining} 天，这次要请 ${totalDays} 天`,
            }, { status: 400 })
          }
        }
      }
    }

    const leaveRecord: Partial<TeacherLeaveRecord> = {
      teacher_id,
      leave_type,
      start_date,
      end_date: isTimeOff ? start_date : end_date,
      total_days: totalDays,
      hours: isTimeOff ? hoursNum : 0,
      reason,
      status: 'pending',
      applied_date: new Date().toISOString(),
      substitute_teacher,
      notes,
      period: isTimeOff ? 'full_day' : (period || 'full_day')
    }

    const record = await pb.collection('teacher_leave_record').create(leaveRecord)

    return NextResponse.json({
      success: true,
      data: record,
      message: '请假申请提交成功'
    })
  } catch (error: any) {
    console.error('创建请假申请失败:', error)
    return NextResponse.json(
      { success: false, error: `创建请假申请失败: ${error?.message || error}` },
      { status: 500 }
    )
  }
}

// 更新请假记录（审批）
export async function PUT(request: NextRequest) {
  const gate = await requireRoles(request, ['admin', 'teacher', 'office_admin'])
  if ('error' in gate) return gate.error
  try {
    const pb = await getPocketBase()
    await authenticateAdmin(pb)

    const body = await request.json()
    const { id, status, approved_by, rejection_reason, notes } = body

    const updateData: any = {
      status,
      approved_date: status === 'approved' || status === 'rejected' ? new Date().toISOString() : undefined,
      notes
    }
    
    // approved_by is a relation to teachers. The frontend sends userProfile.id (users table),
    // but we need a valid teacher ID. Try resolving: look up teacher by current admin email.
    let teacherId: string | null = null
    if (approved_by) {
      try {
        // Get current admin info to find their email
        const adminEmail = pb.authStore?.model?.email
        if (adminEmail) {
          const teacherRecords = await pb.collection('teachers').getList(1, 1, {
            filter: `email = "${adminEmail}"`
          })
          if (teacherRecords.items.length > 0) {
            teacherId = teacherRecords.items[0].id
          }
        }
      } catch (e) {
        console.warn('Could not resolve teacher from admin email:', e)
      }
    }

    // Only set approved_by if we found a valid teacher ID
    if (teacherId) {
      updateData.approved_by = [teacherId]
    }

    // rejection_reason — empty string for approved, actual reason for rejected
    updateData.rejection_reason = status === 'rejected' ? (rejection_reason || '') : ''

    const record = await pb.collection('teacher_leave_record').update(id, updateData)

    return NextResponse.json({
      success: true,
      data: record,
      message: status === 'approved' ? '请假申请已批准' : status === 'rejected' ? '请假申请已拒绝' : '请假记录已更新'
    })
  } catch (error: any) {
    console.error('更新请假记录失败:', error)
    return NextResponse.json(
      { success: false, error: `更新失败: ${error?.message || error}` },
      { status: 500 }
    )
  }
}

// 删除请假记录
export async function DELETE(request: NextRequest) {
  const gate = await requireRoles(request, ['admin', 'teacher', 'office_admin'])
  if ('error' in gate) return gate.error
  try {
    const pb = await getPocketBase()
    await authenticateAdmin(pb)

    const { searchParams } = new URL(request.url)
    const id = searchParams.get('id')

    if (!id) {
      return NextResponse.json(
        { success: false, error: '缺少必要参数' },
        { status: 400 }
      )
    }

    await pb.collection('teacher_leave_record').delete(id)

    return NextResponse.json({
      success: true,
      message: '请假记录删除成功'
    })
  } catch (error) {
    console.error('删除请假记录失败:', error)
    return NextResponse.json(
      { success: false, error: '删除请假记录失败' },
      { status: 500 }
    )
  }
}
