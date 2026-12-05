import { NextRequest, NextResponse } from 'next/server'
import { requireRoles } from '@/lib/api-auth'
import { getPocketBase, authenticateAdmin } from '@/lib/pocketbase'
import { getParentScope } from '@/lib/parent-scope'

export const dynamic = 'force-dynamic'

// GET — 查询每日日志
export async function GET(request: NextRequest) {
  const gate = await requireRoles(request, ['admin', 'teacher', 'office_admin', 'parent'])
  if ('error' in gate) return gate.error
  const session: any = gate.session
  try {
    const pb = await getPocketBase()
    const { searchParams } = new URL(request.url)
    const date = searchParams.get('date')
    const studentId = searchParams.get('studentId')
    const teacherId = searchParams.get('teacherId')
    const centerId = searchParams.get('centerId')
    const page = parseInt(searchParams.get('page') || '1')
    const perPage = parseInt(searchParams.get('perPage') || '100')

    await authenticateAdmin()

    let filter = ''
    const conditions = []

    // 家长只能看自己孩子的日志（2026-12-06）：以前这个接口只开给 admin/teacher/office_admin，
    // 家长 token 拿 403，而家长端把失败静默成空列表 → 永远显示「老师还没填日志」。
    if (session.role === 'parent') {
      const scope = await getParentScope(String(session.email || ''))
      if (!scope || !scope.childIds.length) {
        return NextResponse.json({ success: true, data: { items: [], totalItems: 0, page: 1, perPage: 0 } })
      }
      let ids = scope.childIds
      if (studentId) {
        if (!scope.childIds.includes(studentId)) {
          return NextResponse.json({ error: '不是你的孩子' }, { status: 403 })
        }
        ids = [studentId]
      }
      conditions.push(`(${ids.map((id) => `studentId = "${id}"`).join(' || ')})`)
    } else if (studentId) {
      conditions.push(`studentId = "${studentId}"`)
    }

    if (date) conditions.push(`date >= "${String(date).slice(0, 10)} 00:00:00" && date <= "${String(date).slice(0, 10)} 23:59:59"`)
    if (teacherId) conditions.push(`teacherId = "${teacherId}"`)
    if (centerId) conditions.push(`centerId = "${centerId}"`)
    if (conditions.length > 0) filter = conditions.join(' && ')

    const result = await pb.collection('daily_logs').getList(page, perPage, {
      filter,
      sort: '-created',
      expand: 'studentId,teacherId,centerId',
    })

    return NextResponse.json({ success: true, data: result })
  } catch (error) {
    console.error('❌ 获取每日日志失败:', error)
    return NextResponse.json(
      { error: '获取每日日志失败', details: error instanceof Error ? error.message : '未知错误' },
      { status: 500 }
    )
  }
}

// POST — 创建每日日志
export async function POST(request: NextRequest) {
  const gate = await requireRoles(request, ['admin', 'teacher', 'office_admin'])
  if ('error' in gate) return gate.error
  try {
    const pb = await getPocketBase()
    const body = await request.json()
    const { studentId, teacherId, date, homework_done, nap, meal, mood, behavior_note, centerId } = body

    if (!studentId || !date) {
      return NextResponse.json({ error: '缺少必需字段: studentId, date' }, { status: 400 })
    }

    await authenticateAdmin()

    // 检查是否已有今天的日志（同一学生同一天）
    try {
      const existing = await pb.collection('daily_logs').getList(1, 1, {
        filter: `studentId = "${studentId}" && date >= "${String(date).slice(0, 10)} 00:00:00" && date <= "${String(date).slice(0, 10)} 23:59:59"`,
      })
      if (existing.items.length > 0) {
        return NextResponse.json(
          { error: '该学生今天已有日志记录', data: existing.items[0] },
          { status: 409 }
        )
      }
    } catch {
      // 未找到，继续创建
    }

    const log = await pb.collection('daily_logs').create({
      studentId,
      teacherId: teacherId || '',
      date,
      homework_done: homework_done ?? false,
      nap: nap ?? false,
      meal: meal || '',
      mood: mood || '',
      behavior_note: behavior_note || '',
      centerId: centerId || '',
      parent_viewed: false,
    })

    return NextResponse.json({ success: true, data: log })
  } catch (error) {
    console.error('❌ 创建每日日志失败:', error)
    return NextResponse.json(
      { error: '创建每日日志失败', details: error instanceof Error ? error.message : '未知错误' },
      { status: 500 }
    )
  }
}

// PATCH — 更新每日日志
export async function PATCH(request: NextRequest) {
  const gate = await requireRoles(request, ['admin', 'teacher', 'office_admin'])
  if ('error' in gate) return gate.error
  try {
    const pb = await getPocketBase()
    const body = await request.json()
    const { id, ...updateData } = body

    if (!id) {
      return NextResponse.json({ error: '缺少日志ID' }, { status: 400 })
    }

    await authenticateAdmin()

    const log = await pb.collection('daily_logs').update(id, updateData)
    return NextResponse.json({ success: true, data: log })
  } catch (error) {
    console.error('❌ 更新每日日志失败:', error)
    return NextResponse.json(
      { error: '更新每日日志失败', details: error instanceof Error ? error.message : '未知错误' },
      { status: 500 }
    )
  }
}
