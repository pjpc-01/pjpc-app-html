import { NextRequest, NextResponse } from 'next/server'
import { PB_URL, pbFetchRaw } from '@/lib/pb-fetch'
import { requireRoles } from '@/lib/api-auth'
import { getAdminToken } from '@/lib/pb-admin-token'
import { notifyRoles } from '@/lib/notify'
import { pendingRedeemCost } from '@/lib/contribution'
import { pbEsc } from '@/lib/pb-filter'

/**
 * 学生用「贡献积分」兑换私人物品。
 *
 * 余额 = students.contribution_points（每笔投入按比率入账，每笔兑换/退回都写 contribution_point_logs）
 * 申请时只检查「余额 − 待批占用」够不够，不动余额；批准时才真扣，拒绝时退。
 */
export async function POST(request: NextRequest) {
  const gate = await requireRoles(request, ['student', 'admin'])
  if ('error' in gate) return gate.error

  let body: any = {}
  try { body = await request.json() } catch { return NextResponse.json({ success: false, error: '请求格式不对' }, { status: 400 }) }

  const isStaff = gate.session.role === 'admin'
  const sid = isStaff ? String(body.studentId || '') : String(gate.session.studentId || '')
  const itemId = String(body.itemId || '')
  if (!sid) return NextResponse.json({ success: false, error: '这个账号还没绑定学生资料，请联系老师' }, { status: 403 })
  if (!itemId) return NextResponse.json({ success: false, error: '没有指定物品' }, { status: 400 })

  try {
    const token = await getAdminToken()
    const H = { 'Content-Type': 'application/json', Authorization: token }
    const get = async (path: string) => {
      const r = await pbFetchRaw(`/api/collections/${path}`, { token: token })
      return r.ok ? r.json() : { items: [] }
    }

    const [student, item, logs, reds] = await Promise.all([
      (async () => {
        const r = await pbFetchRaw(`/api/collections/students/records/${encodeURIComponent(sid)}`, { token: token })
        return r.ok ? r.json() : null
      })(),
      (async () => {
        const r = await pbFetchRaw(`/api/collections/reward_items/records/${encodeURIComponent(itemId)}`, { token: token })
        return r.ok ? r.json() : null
      })(),
      get(`contribution_logs/records?perPage=200&filter=${encodeURIComponent(`student="${pbEsc(sid)}" && kind="donate"`)}`),
      get(`reward_redemptions/records?perPage=200&filter=${encodeURIComponent(`student="${pbEsc(sid)}"`)}`),
    ])

    if (!student) return NextResponse.json({ success: false, error: '找不到学生资料' }, { status: 404 })
    if (!item) return NextResponse.json({ success: false, error: '找不到这个物品' }, { status: 404 })
    if ((item.status || 'active') !== 'active') return NextResponse.json({ success: false, error: '这个物品已经下架了' }, { status: 400 })
    if (item.proposed_by && String(item.proposed_by) !== sid) {
      return NextResponse.json({ success: false, error: `这是 ${item.proposed_by_name || '其他同学'} 申请的私人物品，只有本人可以兑换` }, { status: 403 })
    }
    if (item.stock !== undefined && item.stock !== null && Number(item.stock) <= 0) {
      return NextResponse.json({ success: false, error: '这个物品已经换完了' }, { status: 400 })
    }

    const donated = (logs.items || []).filter((x: any) => String(x.status || '') !== 'refunded').reduce((a: number, x: any) => a + Number(x.points || 0), 0)
    const spent = (reds.items || []).filter((x: any) => x.status !== 'rejected').reduce((a: number, x: any) => a + Number(x.cost || 0), 0)
    const held = await pendingRedeemCost(token, sid)
    const balanceNow = Number(student.contribution_points || 0)
    const available = balanceNow - held
    const cost = Number(item.cost_points || 0)

    if (cost <= 0) return NextResponse.json({ success: false, error: '这个物品没有标价，请联系老师' }, { status: 400 })
    if (cost > available) {
      return NextResponse.json({ success: false, error: `你的贡献积分只剩 ${available}（余额 ${balanceNow}，待批占用 ${held}），不够换这个（要 ${cost}）` }, { status: 400 })
    }

    const rRes = await pbFetchRaw(`/api/collections/reward_redemptions/records`, { method: 'POST', token: token, body: {
        student: sid, student_name: student.name || '',
        item: itemId, item_name: item.name || '',
        cost, status: 'pending', note: String(body.note || '').slice(0, 200),
      } })
    if (!rRes.ok) {
      const b = await rRes.json().catch(() => ({}))
      return NextResponse.json({ success: false, error: b?.message || '提交兑换失败' }, { status: 500 })
    }
    const rec = await rRes.json()

    return NextResponse.json({
      success: true,
      redemption: rec,
      balance: { balance: balanceNow, held: held + cost, available: available - cost, contributed: donated, spent },
    })

    // 通知老师和行政：有新的兑换申请要批
    await notifyRoles(token, ['admin', 'teacher', 'office_admin'], {
      title: `新的兑换申请：${student.name || ''}`,
      body: `${item.name || ''} · ${cost} 贡献积分`,
      kind: 'redemption',
      link: '/contribution-management',
      actor: student.name || '',
      center: student.center || '',
    }).catch(() => {})
  } catch (e) {
    return NextResponse.json({ success: false, error: e instanceof Error ? e.message : '操作失败' }, { status: 500 })
  }
}
