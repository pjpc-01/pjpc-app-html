import { NextRequest, NextResponse } from 'next/server'
import { requireRoles } from '@/lib/api-auth'
import { getPocketBase } from '@/lib/pocketbase'
import { authenticateAdmin } from '@/lib/auth-utils'
import { materializeMonth, monthKey } from '@/lib/timetable-month'

/**
 * 把某个月「沿用的课表」落成该月自己的快照。
 * 页面在第一次改动该月时先调用这里，之后才写/改/删；历史月份的行不受影响。
 */
export async function POST(request: NextRequest) {
  const gate = await requireRoles(request, ['admin', 'teacher', 'office_admin'])
  if ('error' in gate) return gate.error
  try {
    const body = await request.json().catch(() => ({} as any))
    const month = String(body?.month || monthKey())

    const pb = await getPocketBase()
    if (!pb.authStore.isValid) await authenticateAdmin(pb)

    const result = await materializeMonth(pb, month)
    return NextResponse.json({ success: true, month, ...result })
  } catch (error) {
    console.error('落盘月度时间表失败:', error)
    return NextResponse.json(
      { success: false, error: error instanceof Error ? error.message : '落盘失败' },
      { status: 500 },
    )
  }
}
