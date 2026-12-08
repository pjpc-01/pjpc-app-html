import { NextRequest, NextResponse } from 'next/server'
import { requireRoles } from '@/lib/api-auth'
import { getPocketBase } from '@/lib/pocketbase'
import { authenticateAdmin } from '@/lib/auth-utils'
import { TeacherSalaryStructure, TeacherSalaryRecord } from '@/lib/pocketbase-schema'
import { getSocsoEmployee, getSocsoEmployer, getEisContribution } from '@/lib/perkeso-rates'
import { localDateKey } from '@/lib/date-utils'

// 获取教师薪资结构
export async function GET(request: NextRequest) {
  try {
    const gate = await requireRoles(request, ['admin', 'office_admin'])
    if ('error' in gate) return gate.error
    const pb = await getPocketBase()
    await authenticateAdmin(pb)

    const { searchParams } = new URL(request.url)
    const teacherId = searchParams.get('teacher_id')
    const type = searchParams.get('type') || 'structure' // structure | record

    if (type === 'structure') {
      // 获取薪资结构
      let filter = 'status = "active"'
      if (teacherId) {
        filter += ` && teacher_id = "${teacherId}"`
      }

      const records = await pb.collection('teacher_salary_structures').getList(1, 100, {
        filter,
        sort: '-effective_date'
      })

      // 手动 join 教师名字（因为 teacher_id 是 text 字段不是 relation）
      const teacherIds = [...new Set(records.items.map(r => r.teacher_id).filter(Boolean))]
      const teachers = teacherIds.length > 0
        ? await pb.collection('teachers').getList(1, 100, {
            filter: teacherIds.map(id => `id = "${id}"`).join(' || ')
          })
        : { items: [] }
      const teacherMap = new Map(teachers.items.map(t => [t.id, { name: t.name, email: t.email, epfNo: t.epfNo, socsoNo: t.socsoNo, bankName: t.bankName, bankAccountNo: t.bankAccountNo }]))

      const data = records.items.map(r => ({
        ...r,
        expand: {
          teacher_id: teacherMap.get(r.teacher_id) || { name: '未知教师', email: '', epfNo: 0, socsoNo: 0, bankName: '', bankAccountNo: 0 }
        }
      }))

      return NextResponse.json({
        success: true,
        data,
        total: records.totalItems
      })
    } else if (type === 'hours') {
      // 按老师+年月计算工时：只认排班（2026-11-17 起打卡不参与），与 auto-generate 一致
      const teacherId = searchParams.get('teacher_id')
      const year = parseInt(searchParams.get('year') || '0')
      const month = parseInt(searchParams.get('month') || '0')
      // teacher_id 可以不传：不传就一次算整月所有老师（页面批量用，省掉 11 个来回）
      if (!year || !month) {
        return NextResponse.json({ success: false, error: '缺少必要参数' }, { status: 400 })
      }
      const startDate = `${year}-${month.toString().padStart(2, '0')}-01`
      // 月末用排他上限「下月1日」：PB date 存成带空格的字符串，date <= "月末" 会比不掉最后一天
      const nextMonth = month === 12 ? 1 : month + 1
      const nextYear = month === 12 ? year + 1 : year
      const endExclusive = `${nextYear}-${String(nextMonth).padStart(2, '0')}-01`
      const schedules = await pb.collection('schedules').getList(1, 2000, {
        filter:
          `date >= "${startDate}" && date < "${endExclusive}"` +
          (teacherId ? ` && teacher_id = "${teacherId}"` : '')
      })

      // 同一老师同一天同时段重复排班（两条不同课程撞时段）只算一次，避免双算 —— slotKey 必须带老师
      const perTeacher: Record<string, { byDate: Record<string, number>; seen: Set<string> }> = {}
      schedules.items.forEach((schedule: any) => {
        const tid = String(schedule.teacher_id || '')
        if (!tid) return
        if (!(schedule.start_time && schedule.end_time)) return
        const start = new Date(`2000-01-01T${schedule.start_time}`)
        const end = new Date(`2000-01-01T${schedule.end_time}`)
        const hours = (end.getTime() - start.getTime()) / (1000 * 60 * 60)
        if (hours < 0 || hours > 24) return
        const dateStr = String(schedule.date || '').split(' ')[0]
        const bucket = perTeacher[tid] || { byDate: {}, seen: new Set<string>() }
        perTeacher[tid] = bucket
        const slotKey = `${dateStr}|${schedule.start_time}|${schedule.end_time}`
        if (bucket.seen.has(slotKey)) return
        bucket.seen.add(slotKey)
        bucket.byDate[dateStr] = (bucket.byDate[dateStr] || 0) + hours
      })

      const summarize = (byDate: Record<string, number>) => {
        let totalHours = 0
        let overtimeHours = 0
        for (const dateStr of Object.keys(byDate)) {
          const dayHours = byDate[dateStr]
          totalHours += dayHours
          if (dayHours > 8) overtimeHours += dayHours - 8
        }
        return { totalHours: Math.round(totalHours * 100) / 100, overtimeHours: Math.round(overtimeHours * 100) / 100 }
      }

      // 2026-11-17 起：时薪工时只认排班，打卡一律不参与（老板：不要算打卡的）
      if (teacherId) {
        const bucket = perTeacher[teacherId]
        return NextResponse.json({ success: true, data: summarize(bucket?.byDate || {}) })
      }
      const byTeacher: Record<string, { totalHours: number; overtimeHours: number }> = {}
      for (const tid of Object.keys(perTeacher)) byTeacher[tid] = summarize(perTeacher[tid].byDate)
      return NextResponse.json({ success: true, data: { byTeacher } })
    } else {
      // 获取薪资记录
      let filter = 'deleted != true'
      const deleted = searchParams.get('deleted')
      if (deleted === '1') {
        filter = 'deleted = true'
      }
      if (teacherId) {
        filter += ` && teacher_id = "${teacherId}"`
      }

      const year = searchParams.get('year')
      const month = searchParams.get('month')
      if (year) {
        filter += ` && year = ${year}`
      }
      if (month) {
        filter += ` && month = ${month}`
      }
      // 状态筛选（paid / draft）—— 原来没接，前端加了「状态」下拉但接口不认
      const statusParam = searchParams.get('status')
      if (statusParam) {
        filter += ` && status = "${statusParam}"`
      }

      const page = parseInt(searchParams.get('page') || '1')
      // 兼容 limit / perPage / per_page（前端历史上三种叫法都出现过）
      const limit = parseInt(searchParams.get('limit') || searchParams.get('perPage') || searchParams.get('per_page') || '20')

      const records = await pb.collection('teacher_salary_records').getList(page, limit, {
        filter,
        sort: '-year,-month'
      })

      // 手动 join 教师名字（text 字段不支持 expand）
      const recordTeacherIds = [...new Set(records.items.map(r => r.teacher_id).filter(Boolean))]
      const allTeachers = recordTeacherIds.length > 0
        ? await pb.collection('teachers').getList(1, 100, {
            filter: recordTeacherIds.map(id => `id = "${id}"`).join(' || ')
          })
        : { items: [] }
      const allTeacherMap = new Map(allTeachers.items.map(t => [t.id, { name: t.name, email: t.email, phone: t.phone || '', epfNo: t.epfNo, socsoNo: t.socsoNo, bankName: t.bankName, bankAccountNo: t.bankAccountNo }]))

      const recordsData = records.items.map(r => ({
        ...r,
        payslip_no: r.bank_reference || r.payslip_no || `PS-${r.year}${String(r.month).padStart(2,'0')}`,
        expand: {
          teacher_id: allTeacherMap.get(r.teacher_id) || { name: '未知教师', email: '', epfNo: 0, socsoNo: 0, bankName: '', bankAccountNo: 0 }
        }
      }))

      // 顶部卡片要的是「筛选条件下全部记录的合计」，不是当前这一页（20 条）的合计
      let summary = null
      try {
        const allRows = await pb.collection('teacher_salary_records').getFullList({ filter, fields: 'gross_salary,net_salary' })
        const gross = allRows.reduce((a: number, r: any) => a + Number(r.gross_salary || 0), 0)
        const net = allRows.reduce((a: number, r: any) => a + Number(r.net_salary || 0), 0)
        summary = {
          count: allRows.length,
          gross: Math.round(gross * 100) / 100,
          net: Math.round(net * 100) / 100,
          average: allRows.length ? Math.round((net / allRows.length) * 100) / 100 : 0,
        }
      } catch { /* 汇总失败不影响列表 */ }

      return NextResponse.json({
        success: true,
        data: recordsData,
        total: records.totalItems,
        page,
        totalPages: records.totalPages,
        summary
      })
    }
  } catch (error) {
    console.error('获取教师薪资数据失败:', error)
    return NextResponse.json(
      { success: false, error: '获取教师薪资数据失败' },
      { status: 500 }
    )
  }
}

// 创建薪资结构
export async function POST(request: NextRequest) {
  try {
    const gate = await requireRoles(request, ['admin', 'office_admin'])
    if ('error' in gate) return gate.error
    const pb = await getPocketBase()
    await authenticateAdmin(pb)

    const body = await request.json()
    const { type, data } = body

    if (type === 'structure') {
      // 创建薪资结构
      const salaryStructure: Partial<TeacherSalaryStructure> = {
        teacher_id: data.teacher_id,
        base_salary: data.base_salary ?? 0,
        hourly_rate: data.hourly_rate ?? 0,
        overtime_rate: data.overtime_rate,
        allowance_items: data.allowance_items || [],
        bonus_items: data.bonus_items || [],
        epf_rate: data.epf_rate || 0.11,
        epf_employer_rate: data.epf_employer_rate || 0.13,
        socso_rate: data.socso_rate || 0.005,
        eis_rate: data.eis_rate || 0.002,
        tax_rate: data.tax_rate || 0,
        pcb_enabled: data.pcb_enabled ?? false,
        pcb_rate: data.pcb_rate ?? 0,
        pcb_amount: data.pcb_amount ?? 0,
        no_statutory: data.no_statutory ?? false,
        salary_type: data.salary_type || 'monthly',
        effective_date: data.effective_date || localDateKey(),
        end_date: data.end_date,
        status: 'active',
        notes: data.notes
      }

      const record = await pb.collection('teacher_salary_structures').create(salaryStructure)

      return NextResponse.json({
        success: true,
        data: record,
        message: '薪资结构创建成功'
      })
    } else if (type === 'record') {
      // 生成 payslip serial number
      const year = data.year
      const month = data.month
      const count = await pb.collection('teacher_salary_records').getList(1, 1, {
        filter: `year = ${year} && month = ${month}`
      })
      const seq = String((count.totalItems || 0) + 1).padStart(3, '0')
      const payslipNo = `PS-${year}${String(month).padStart(2, '0')}-${seq}`

      // 创建薪资记录
      const grossSalary = data.gross_salary || 0
      // 时薪/佣金、或勾了「不缴法定」→ 雇主缴纳一律 0。
      // 前端本来就按这个规则算好传过来（时薪是 0），这里别再拿 13% 盖掉它。
      const isHourly = data.salary_type === 'hourly' || data.salary_type === 'commission'
      const statEmployer = !isHourly && !data.no_statutory
      const pick = (sent: any, fallback: number) => (statEmployer ? (typeof sent === 'number' ? sent : fallback) : 0)
      const salaryRecord: any = {
        teacher_id: data.teacher_id,
        salary_period: data.salary_period,
        year: data.year,
        month: data.month,
        payment_date: data.payment_date || null,
        base_salary: data.base_salary,
        hours_worked: data.hours_worked || 0,
        overtime_hours: data.overtime_hours || 0,
        overtime_pay: data.overtime_pay || 0,
        allowances: data.allowances || 0,
        allowance_items: data.allowance_items || [],
        bonus_items: data.bonus_items || [],
        gross_salary: grossSalary,
        epf_deduction: data.epf_deduction || 0,
        socso_deduction: data.socso_deduction || 0,
        eis_deduction: data.eis_deduction || 0,
        tax_deduction: data.tax_deduction || 0,
        other_deductions: data.other_deductions || 0,
        net_salary: data.net_salary,
        bonus: data.bonus || 0,
        commission: data.commission || 0,
        salary_type: data.salary_type || 'monthly',
        epf_employer: pick(data.epf_employer, grossSalary * (data.epf_employer_rate || 0.13)),
        socso_employer: pick(data.socso_employer, getSocsoEmployer(grossSalary)),
        eis_employer: pick(data.eis_employer, getEisContribution(grossSalary)),
        bank_reference: payslipNo,
        status: 'paid',
        notes: data.notes,
        created_by: data.created_by
      }

      const record = await pb.collection('teacher_salary_records').create(salaryRecord)

      return NextResponse.json({
        success: true,
        data: record,
        message: '薪资记录创建成功'
      })
    }

    return NextResponse.json(
      { success: false, error: '无效的请求类型' },
      { status: 400 }
    )
  } catch (error: any) {
    // 打印 PB 的具体校验错误，方便定位（原来看不到原因）
    console.error('创建教师薪资数据失败:', error?.response || error)
    const detail = error?.response?.errors
      ? Object.entries(error.response.errors).map(([k, v]: any) => `${k}: ${v?.message || ''}`).join('; ')
      : (error?.message || '未知错误')
    return NextResponse.json(
      { success: false, error: `创建薪资数据失败: ${detail}` },
      { status: 500 }
    )
  }
}

// 更新薪资数据
export async function PUT(request: NextRequest) {
  try {
    const gate = await requireRoles(request, ['admin', 'office_admin'])
    if ('error' in gate) return gate.error
    const pb = await getPocketBase()
    await authenticateAdmin(pb)

    const body = await request.json()
    const { type, id, data } = body

    if (type === 'structure') {
      // 更新薪资结构
      const record = await pb.collection('teacher_salary_structures').update(id, data)
      return NextResponse.json({
        success: true,
        data: record,
        message: '薪资结构更新成功'
      })
    } else if (type === 'record') {
      // 更新薪资记录
      const record = await pb.collection('teacher_salary_records').update(id, data)
      return NextResponse.json({
        success: true,
        data: record,
        message: '薪资记录更新成功'
      })
    }

    return NextResponse.json(
      { success: false, error: '无效的请求类型' },
      { status: 400 }
    )
  } catch (error) {
    console.error('更新教师薪资数据失败:', error)
    return NextResponse.json(
      { success: false, error: '更新教师薪资数据失败' },
      { status: 500 }
    )
  }
}

// 删除薪资数据
export async function DELETE(request: NextRequest) {
  try {
    const gate = await requireRoles(request, ['admin', 'office_admin'])
    if ('error' in gate) return gate.error
    const pb = await getPocketBase()
    await authenticateAdmin(pb)

    const { searchParams } = new URL(request.url)
    const id = searchParams.get('id')
    const type = searchParams.get('type')

    if (!id || !type) {
      return NextResponse.json(
        { success: false, error: '缺少必要参数' },
        { status: 400 }
      )
    }

    if (type === 'structure') {
      await pb.collection('teacher_salary_structures').delete(id)
    } else if (type === 'record') {
      // 软删除:默认移入回收站;action=restore 还原;action=permanent 彻底删
      const action = searchParams.get('action') || 'soft'
      if (action === 'permanent') {
        await pb.collection('teacher_salary_records').delete(id)
      } else {
        await pb.collection('teacher_salary_records').update(id, { deleted: action !== 'restore' })
      }
    }

    return NextResponse.json({
      success: true,
      message: '删除成功'
    })
  } catch (error) {
    console.error('删除教师薪资数据失败:', error)
    return NextResponse.json(
      { success: false, error: '删除教师薪资数据失败' },
      { status: 500 }
    )
  }
}
