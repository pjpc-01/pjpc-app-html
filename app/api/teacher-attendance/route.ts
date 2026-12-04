import { NextRequest, NextResponse } from 'next/server'
import { requireRoles } from '@/lib/api-auth'
import { getPocketBase } from '@/lib/pocketbase'
import { localDateKey } from '@/lib/date-utils'

export async function POST(request: NextRequest) {
  const gate = await requireRoles(request, ['admin', 'teacher', 'office_admin'])
  if ('error' in gate) return gate.error
  try {
    const body = await request.json()
    
    const { 
      teacherId, 
      teacherName,
      centerId, 
      centerName,
      branchId,      
      branchName,    
      type,          // 'check-in', 'check-out', 'mark-absence'
      timestamp, 
      deviceId, 
      deviceName,
      method,        // 'manual', 'nfc_card_number', 'url'
      status,        // 'success', 'failed'
      // WiFi网络验证相关字段
      wifiNetwork,
      wifiVerified,
      networkInfo,
      // 缺席相关字段
      studentId,
      studentName,
      absenceReason,
      absenceDetail,
      absenceDate
    } = body

    // 验证必需字段
    if (!teacherId || !teacherName || !centerId || !type) {
      console.error('❌ 缺少必需字段:', { teacherId, teacherName, centerId, type })
      return NextResponse.json(
        { error: '缺少必需字段: teacherId, teacherName, centerId, type' },
        { status: 400 }
      )
    }

    // 使用优化的PocketBase实例（自动处理认证）
    const pb = await getPocketBase()

    if (type === 'mark-absence') {
      // 标记学生缺席
      if (!studentId || !studentName || !absenceReason || !absenceDate) {
        return NextResponse.json(
          { error: '标记缺席缺少必需字段: studentId, studentName, absenceReason, absenceDate' },
          { status: 400 }
        )
      }

      // 创建学生缺席记录
      const absenceData = {
        student_id: studentId,
        student_name: studentName,
        branch_code: branchId || centerId,
        branch_name: branchName || centerName || centerId,
        date: absenceDate,
        status: 'absent',
        reason: absenceReason,
        reason_detail: absenceDetail || '',
        marked_by: teacherId,
        marked_at: new Date().toISOString(),
        notes: `由教师 ${teacherName} 标记，原因: ${absenceReason}`
      }

      const record = await pb.collection('student_attendance').create(absenceData)

      return NextResponse.json({
        success: true,
        data: record,
        message: '学生缺席记录已保存'
      })
    } else {
      // 教师智能签到/签退逻辑（完全按照学生逻辑）
      const today = localDateKey(new Date(timestamp || new Date()))
      const checkinTimestamp = new Date(timestamp || new Date()).toISOString()
      
      // 检查今天是否已有考勤记录
      // 使用日期范围查询，因为date字段可能包含时间
      const startOfDay = `${today} 00:00:00`
      const endOfDay = `${today} 23:59:59`
      const existingRecords = await pb.collection('teacher_attendance').getList(1, 1, {
        filter: `teacher_id = "${teacherId}" && (branch_code = "${branchId || centerId}" || branch_name = "${branchName || centerName || centerId}") && date >= "${startOfDay}" && date <= "${endOfDay}"`,
        sort: '-created'
      })
      
      
      let record = null
      let action = ''
      
      if (existingRecords.items.length === 0) {
        // 第一次操作 - 签到
        const attendanceData = {
          teacher_id: teacherId,
          teacher_name: teacherName,
          branch_code: branchId || centerId,
          branch_name: branchName || centerName || centerId,
          date: today,
          check_in: checkinTimestamp,
          check_out: null,
          status: 'present',
          method: method || 'manual',
          device_info: deviceName || 'unknown',
          notes: `桌面端签到 - ${method || 'manual'}`
        }
        
        record = await pb.collection('teacher_attendance').create(attendanceData)
        action = '签到'
        
      } else {
        // 已有记录，检查是否可以签退
        const existingRecord = existingRecords.items[0]
        
        
        if (existingRecord.check_out) {
          // 已经完成签到签退，创建新的记录（允许多次签到签退）
          
          const attendanceData = {
            teacher_id: teacherId,
            teacher_name: teacherName,
            branch_code: branchId || centerId,
            branch_name: branchName || centerName || centerId,
            date: today,
            check_in: checkinTimestamp,
            check_out: null,
            status: 'present',
            method: method || 'manual',
            device_info: deviceName || 'unknown',
            notes: `桌面端签到 - ${method || 'manual'} (第${existingRecords.items.length + 1}次)`
          }
          
          record = await pb.collection('teacher_attendance').create(attendanceData)
          action = '签到'
          
        } else {
          // 可以签退
          
          const updateData = {
            check_out: checkinTimestamp,
            notes: existingRecord.notes + ` | 桌面端签退 - ${method || 'manual'}`,
            device_info: existingRecord.device_info + ` | 签退设备: ${deviceName || 'unknown'}`
          }
          
          
          record = await pb.collection('teacher_attendance').update(existingRecord.id, updateData)
          
          
          action = '签退'
        }
      }

      return NextResponse.json({
        success: true,
        data: record,
        action: action,
        message: `教师${action}记录已保存`
      })
    }

  } catch (error: any) {
    console.error('❌ 教师考勤记录失败:', error)
    console.error('❌ 错误详情:', {
      message: error.message,
      status: error.status,
      data: error.data,
      stack: error.stack
    })
    return NextResponse.json(
      { 
        error: '教师考勤记录失败', 
        details: error.message || '未知错误',
        status: error.status,
        data: error.data
      },
      { status: 500 }
    )
  }
}

export async function GET(request: NextRequest) {
  const gate = await requireRoles(request, ['admin', 'teacher', 'office_admin'])
  if ('error' in gate) return gate.error
  try {
    const { searchParams } = new URL(request.url)
    const centerId = searchParams.get('center')
    const date = searchParams.get('date') || localDateKey()
    const startDate = searchParams.get('startDate')
    const endDate = searchParams.get('endDate')
    const teacherName = searchParams.get('teacherName')
    const status = searchParams.get('status')
    const type = searchParams.get('type') // 'teacher' 或 'student'
    

    // 使用优化的PocketBase实例（自动处理认证）
    const pb = await getPocketBase()

    if (type === 'teacher') {
      // 构建过滤条件
      let filter = ''
      if (centerId) {
        filter += `(branch_code = "${centerId}" || branch_name = "${centerId}")`
      }
      if (date) {
        if (filter) filter += ' && '
        // 原写法 (date ~ X || date >= X || date <= X) 恒真（>=/<= 必有一个成立）→ 等于不过滤
        const d0 = String(date).slice(0, 10)
        filter += `date >= "${d0} 00:00:00" && date <= "${d0} 23:59:59"`
      }
      if (startDate) {
        if (filter) filter += ' && '
        filter += `date >= "${String(startDate).slice(0, 10)} 00:00:00"`
      }
      if (endDate) {
        if (filter) filter += ' && '
        filter += `date <= "${String(endDate).slice(0, 10)} 23:59:59"`
      }
      if (teacherName) {
        if (filter) filter += ' && '
        filter += `teacher_name ~ "${teacherName}"`
      }
      if (status) {
        if (filter) filter += ' && '
        filter += `status = "${status}"`
      }
      
      
      // 查询教师考勤记录 - 先获取所有记录进行调试
      const page = parseInt(searchParams.get('page') || '1')
      const pageSize = parseInt(searchParams.get('pageSize') || '50')
      const limit = pageSize
      const offset = (page - 1) * pageSize
      
      
      // 应用过滤条件，但使用更宽松的日期匹配
      const allRecords = await pb.collection('teacher_attendance').getList(page, limit, {
        filter: filter || undefined,
        sort: '-created'
      })
      
      
      // 额外调试：检查是否有任何教师考勤记录
      const allTeacherRecords = await pb.collection('teacher_attendance').getList(1, 5, {
        sort: '-created'
      })
      if (allTeacherRecords.items.length > 0) {
      } else {
      }
      
      // 检查不同日期的教师考勤记录
      const recentRecords = await pb.collection('teacher_attendance').getList(1, 10, {
        sort: '-created'
      })
      recentRecords.items.forEach((record, index) => {
      })
      
      const todayRecords = allRecords.items

      return NextResponse.json({
        success: true,
        records: todayRecords,
        total: allRecords.totalItems,
        message: '教师考勤数据获取成功'
      })
    } else {
      // 获取学生考勤数据（包括缺席记录）
      const filter = `date >= "${date} 00:00:00" && date <= "${date} 23:59:59"`
      const records = await pb.collection('student_attendance').getList(1, 100, {
        filter,
        sort: '-created'
      })

      return NextResponse.json({
        success: true,
        data: records.items,
        message: '学生考勤数据获取成功'
      })
    }

  } catch (error: any) {
    console.error('获取考勤数据失败:', error)
    return NextResponse.json(
      { 
        error: '获取考勤数据失败', 
        details: error.message || '未知错误'
      },
      { status: 500 }
    )
  }
}
