import { NextRequest, NextResponse } from 'next/server'
import { pbFetchRaw, pbListAll } from '@/lib/pb-fetch'
import { requireRoles } from '@/lib/api-auth'
import { getAdminToken } from '@/lib/pb-admin-token'
import { applyPoints } from '@/lib/points'
import { pbEsc } from '@/lib/pb-filter'

/**
 * 学生撤回自己投给「未完成物品」的贡献积分。
 *
 * 规则（2026-12-30 老板定的）：
 *  - 只有物品还没完成（status=active 且 current_points < target_points）才能撤回
 *  - 只能撤回自己的、还在 pending 的投入
 *  - 撤回 = 普通积分全额退回；物品 current_points 相应减少；该笔贡献流水标 refunded
 *  - 已完成 / 已下架 / 已退回的投入不可撤回
 */
export async function POST(request: NextRequest) {
  const gate = await requireRoles(request, ['student', 'admin', 'teacher', 'office_admin'])
  if ('error' in gate) return gate.error

  let body: any = {}
  try { body = await request.json() } catch { return NextResponse.json({ success: false, error: '请求格式不对' }, { status: 400 }) }

  const isStaff = gate.session.role !== 'student'
  const sid = isStaff ? String(body.studentId || '') : String(gate.session.studentId || '')
  const itemId = String(body.itemId || '')
  if (!sid) return NextResponse.json({ success: false, error: '这个账号还没绑定学生资料，请联系老师' }, { status: 403 })
  if (!itemId) return NextResponse.json({ success: false, error: '没有指定物品' }, { status: 400 })

  try {
    const token = await getAdminToken()

    // 1) 物品必须还没完成
    const itemRes = await pbFetchRaw(`/api/collections/contribution_items/records/${encodeURIComponent(itemId)}`, { token })
    if (!itemRes.ok) return NextResponse.json({ success: false, error: '找不到这个物品' }, { status: 404 })
    const item = await itemRes.json()
    const target = Number(item.target_points || 0)
    const current = Number(item.current_points || 0)
    const finished = String(item.status || 'active') === 'achieved' || (target > 0 && current >= target)
    if (finished || String(item.status || 'active') !== 'active') {
      return NextResponse.json({ success: false, error: '这个物品已经完成，不能撤回' }, { status: 400 })
    }

    // 2) 只撤回这个学生对该物品还在 pending 的投入
    const rows = await pbListAll<any>(
      'contribution_logs',
      `filter=${encodeURIComponent(`student="${pbEsc(sid)}" && item="${pbEsc(itemId)}" && kind="donate" && status="pending"`)}`,
      { token }
    )
    const total = rows.reduce((a, r) => a + Number(r.points || 0), 0)
    if (!rows.length || total <= 0) {
      return NextResponse.json({ success: false, error: '没有可撤回的投入' }, { status: 400 })
    }

    // 3) 普通积分退回（走唯一入口：串行锁 + 流水）
    const refunded = await applyPoints({
      studentId: sid,
      delta: total,
      reason: `撤回贡献：${item.name || '-'}`,
      token,
    })

    // 4) 物品进度减回去
    const nextCurrent = Math.max(0, current - total)
    await pbFetchRaw(`/api/collections/contribution_items/records/${encodeURIComponent(itemId)}`, {
      method: 'PATCH', token, body: { current_points: nextCurrent },
    })

    // 5) 该笔贡献流水标 refunded
    await Promise.all(rows.map(async (r) => {
      await pbFetchRaw(`/api/collections/contribution_logs/records/${encodeURIComponent(String(r.id))}`, {
        method: 'PATCH', token,
        body: { status: 'refunded', settled_at: new Date().toISOString() },
      })
    }))

    return NextResponse.json({
      success: true,
      refunded: total,
      points_before: refunded.before,
      points_after: refunded.after,
      item: { id: itemId, current_points: nextCurrent, target_points: target },
    })
  } catch (e) {
    return NextResponse.json({ success: false, error: e instanceof Error ? e.message : '撤回失败' }, { status: 500 })
  }
}
