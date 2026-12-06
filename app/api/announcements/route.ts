import { NextRequest, NextResponse } from 'next/server'
import { requireRoles } from '@/lib/api-auth'
import { getPocketBase, authenticateAdmin } from '@/lib/pocketbase'
import { localDateKey } from '@/lib/date-utils'
import { isActivityCurrent } from '@/lib/activity-window'

export const dynamic = 'force-dynamic'

// 公告数据源统一为 activities 集合（PB 没有 announcements 表）。
// TV 看板 / 教育概览都从 activities 读活动与公告。
export async function GET(request: NextRequest) {
  // parent 也要读：家长端「公告」页就是打这个接口，不加家长等于那页永远空白
  const gate = await requireRoles(request, ['admin', 'teacher', 'office_admin', 'parent'])
  if ('error' in gate) return gate.error
  try {
    const pb = await getPocketBase()
    await authenticateAdmin()

    const { searchParams } = new URL(request.url)
    const page = parseInt(searchParams.get('page') || '1')
    const perPage = parseInt(searchParams.get('per_page') || '50')
    const center = searchParams.get('center')

    let filter = ''
    if (center && center !== 'all') {
      filter = `(center = "${center}" || center = "all")`
    }

    const acts = await pb.collection('activities').getList(page, perPage, {
      ...(filter ? { filter } : {}),
      sort: '-date',
    })

    // 家长只看公告类：activities 里同时存着「预约参观」这类招生记录，
    // 带的是别人的姓名和电话，推给家长既是内容错也是隐私问题。
    // 已过期的活动不再当公告挂在这里（老板 2026-12-07：公告栏还有旧的已过 event）
    const current = acts.items.filter((a: any) => isActivityCurrent(a))

    const visible = gate.session.role === 'parent'
      ? current.filter((a: any) => String(a.category || '').trim() && String(a.category) !== '其他')
      : current

    const items = visible.map((a: any) => ({
      id: a.id,
      title: a.title || '',
      content: a.description || '',
      priority: 'normal',
      type: a.category || 'general',
      date: a.date,
      center: a.center || 'all',
      created: a.created,
    }))

    return NextResponse.json({
      success: true,
      data: {
        items,
        totalItems: acts.totalItems,
        page: acts.page,
        perPage: acts.perPage,
        totalPages: acts.totalPages,
      },
    })
  } catch (error) {
    console.error('❌ 获取公告列表失败:', error)
    return NextResponse.json(
      { error: '获取公告列表失败', details: error instanceof Error ? error.message : '未知错误' },
      { status: 500 }
    )
  }
}

// 新建公告 = 新建活动（写入 activities）
export async function POST(request: NextRequest) {
  // parent 也要读：家长端「公告」页就是打这个接口，不加家长等于那页永远空白
  const gate = await requireRoles(request, ['admin', 'teacher', 'office_admin', 'parent'])
  if ('error' in gate) return gate.error
  try {
    const pb = await getPocketBase()
    await authenticateAdmin()

    const body = await request.json()
    const { title, content, type = 'general', publish_date, center } = body

    if (!title) {
      return NextResponse.json({ error: '缺少必需字段: title' }, { status: 400 })
    }

    const record = await pb.collection('activities').create({
      title,
      description: content || '',
      category: type,
      center: center || 'all',
      date: publish_date || localDateKey(),
    })

    return NextResponse.json({ success: true, data: record })
  } catch (error) {
    console.error('❌ 创建公告失败:', error)
    return NextResponse.json(
      { error: '创建公告失败', details: error instanceof Error ? error.message : '未知错误' },
      { status: 500 }
    )
  }
}
