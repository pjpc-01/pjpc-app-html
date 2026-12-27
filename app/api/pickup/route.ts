import { NextRequest, NextResponse } from 'next/server'
import { requireRoles } from '@/lib/api-auth'
import { getPocketBase, authenticateAdmin } from '@/lib/pocketbase'

export const dynamic = 'force-dynamic'

// GET — 查询接送记录
export async function GET(request: NextRequest) {
  const gate = await requireRoles(request, ['admin', 'teacher', 'office_admin'])
  if ('error' in gate) return gate.error
  try {
    const pb = await getPocketBase()
    const { searchParams } = new URL(request.url)
    const studentId = searchParams.get('studentId')
    const date = searchParams.get('date')
    const status = searchParams.get('status')
    const page = parseInt(searchParams.get('page') || '1')
    const perPage = parseInt(searchParams.get('perPage') || '100')

    await authenticateAdmin()

    const conditions: string[] = []
    if (studentId) conditions.push(`studentId = "${studentId}"`)
    if (date) conditions.push(`pickup_date >= "${String(date).slice(0, 10)} 00:00:00" && pickup_date <= "${String(date).slice(0, 10)} 23:59:59"`)
    if (status) conditions.push(`status = "${status}"`)
    const filter = conditions.join(' && ')

    const result = await pb.collection('pickup_records').getList(page, perPage, {
      filter,
      sort: '-pickup_date,-pickup_time',
      expand: 'studentId,teacherId',
    })

    return NextResponse.json({ success: true, data: result })
  } catch (error) {
    console.error('❌ 获取接送记录失败:', error)
    return NextResponse.json(
      { error: '获取接送记录失败', details: error instanceof Error ? error.message : '未知错误' },
      { status: 500 }
    )
  }
}

// POST — 登记接送
export async function POST(request: NextRequest) {
  const gate = await requireRoles(request, ['admin', 'teacher', 'office_admin'])
  if ('error' in gate) return gate.error
  try {
    const pb = await getPocketBase()
    const body = await request.json()
    const { studentId, pickup_date, pickup_time, pickup_by, relationship, phone, vehicle_plate, notes, teacherId, parent_confirmed } = body

    if (!studentId || !pickup_date || !pickup_by) {
      return NextResponse.json({ error: '缺少必需字段: studentId, pickup_date, pickup_by' }, { status: 400 })
    }

    await authenticateAdmin()

    const record = await pb.collection('pickup_records').create({
      studentId,
      pickup_date,
      pickup_time: pickup_time || '',
      pickup_by,
      relationship: relationship || 'other',
      phone: phone || '',
      vehicle_plate: vehicle_plate || '',
      status: 'picked_up',
      notes: notes || '',
      teacherId: teacherId || '',
      parent_confirmed: parent_confirmed ?? false,
    })

    return NextResponse.json({ success: true, data: record })
  } catch (error) {
    console.error('❌ 登记接送失败:', error)
    return NextResponse.json(
      { error: '登记接送失败', details: error instanceof Error ? error.message : '未知错误' },
      { status: 500 }
    )
  }
}

// PATCH — 更新接送状态
export async function PATCH(request: NextRequest) {
  const gate = await requireRoles(request, ['admin', 'teacher', 'office_admin'])
  if ('error' in gate) return gate.error
  try {
    const pb = await getPocketBase()
    const body = await request.json()
    const { id, status, pickup_time, notes, parent_confirmed, pickup_by, pickup_date } = body

    if (!id) {
      return NextResponse.json({ error: '缺少必需字段: id' }, { status: 400 })
    }

    await authenticateAdmin()

    const updates: Record<string, unknown> = {}
    if (status) updates.status = status
    if (pickup_time !== undefined) updates.pickup_time = pickup_time
    if (notes !== undefined) updates.notes = notes
    if (parent_confirmed !== undefined) updates.parent_confirmed = parent_confirmed
    if (pickup_by !== undefined) updates.pickup_by = pickup_by
    if (pickup_date !== undefined) updates.pickup_date = pickup_date

    const record = await pb.collection('pickup_records').update(id, updates)
    return NextResponse.json({ success: true, data: record })
  } catch (error) {
    console.error('❌ 更新接送失败:', error)
    return NextResponse.json(
      { error: '更新接送失败', details: error instanceof Error ? error.message : '未知错误' },
      { status: 500 }
    )
  }
}

// DELETE — 删除接送记录
export async function DELETE(request: NextRequest) {
  const gate = await requireRoles(request, ['admin', 'teacher', 'office_admin'])
  if ('error' in gate) return gate.error
  try {
    const pb = await getPocketBase()
    const body = await request.json()
    const { id } = body
    if (!id) return NextResponse.json({ error: '缺少必需字段: id' }, { status: 400 })
    await authenticateAdmin()
    await pb.collection('pickup_records').delete(id)
    return NextResponse.json({ success: true })
  } catch (error) {
    console.error('❌ 删除接送失败:', error)
    return NextResponse.json(
      { error: '删除接送失败', details: error instanceof Error ? error.message : '未知错误' },
      { status: 500 }
    )
  }
}
