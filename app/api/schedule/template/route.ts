import { NextRequest, NextResponse } from 'next/server'
import { requireRoles } from '@/lib/api-auth'
import { getPocketBase } from '@/lib/pocketbase'
import { authenticateAdmin } from '@/lib/auth-utils'
import { resolveTimetable, listTimetableMonths, monthKey } from '@/lib/timetable-month'

// 取某个月的课程时间表（没有就自动沿用更早的最近一个月）
export async function GET(request: NextRequest) {
  const gate = await requireRoles(request, ['admin', 'teacher', 'office_admin'])
  if ('error' in gate) return gate.error
  try {
    const { searchParams } = new URL(request.url)
    const month = searchParams.get('month') || monthKey()

    const pb = await getPocketBase()
    if (!pb.authStore.isValid) await authenticateAdmin(pb)

    const [resolved, months] = await Promise.all([
      resolveTimetable(pb, month),
      listTimetableMonths(pb),
    ])

    return NextResponse.json({
      success: true,
      month: resolved.month,
      sourceMonth: resolved.sourceMonth,
      inherited: resolved.inherited,
      months,
      items: resolved.records,
    })
  } catch (error) {
    console.error('读取月度时间表失败:', error)
    return NextResponse.json(
      { success: false, error: error instanceof Error ? error.message : '读取失败' },
      { status: 500 },
    )
  }
}
