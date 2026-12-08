import { NextRequest, NextResponse } from 'next/server'
import { requireRoles } from '@/lib/api-auth'
import { getAdminToken } from '@/lib/pb-admin-token'
import { pbListAll, PB_URL } from '@/lib/pb-fetch'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 60

/**
 * GET /api/student/billing
 *
 * 学生端「我的账单」（2026-12-07）。家长端早有缴费页，学生端一直没有。
 * 学生只能看自己的（session.studentId），服务端代取 —— invoices/payments 的规则只开给管理员。
 *
 * 余额口径跟家长端一致：每笔收款只抵到该票剩余（见 skill pjpc-parent-portal），不多减。
 */
export async function GET(request: NextRequest) {
  const gate = await requireRoles(request, ['student'])
  if ('error' in gate) return gate.error

  const sid = String((gate.session as any).studentId || '')
  if (!sid) return NextResponse.json({ success: false, error: '这个账号还没绑定学生资料' }, { status: 403 })

  try {
    const token = await getAdminToken()

    const invoices = await pbListAll<any>(
      'invoices',
      `filter=${encodeURIComponent(`studentId="${sid}" && deleted!=true`)}&sort=-issueDate&fields=id,invoiceNumber,studentId,period,issueDate,dueDate,totalAmount,status,items,notes`,
      { token }
    )

    // payments 没有 studentId 字段，只能按「这几张票的 id」去捞款（invoiceId 是文本）
    const invIds = invoices.map((i: any) => String(i.id)).filter(Boolean)
    const pays = invIds.length
      ? await pbListAll<any>(
          'payments',
          `filter=${encodeURIComponent(invIds.map((id: string) => `invoiceId="${id}"`).join('||'))}&sort=-date&fields=id,invoiceId,amount,date,voucher_no,method,status`,
          { token }
        )
      : []

    // 每笔收款只抵到该票剩余（家长端同一套算法）
    const remaining = new Map<string, number>()
    for (const inv of invoices) remaining.set(String(inv.id), Number(inv.totalAmount || 0))
    for (const p of pays) {
      const key = String(p.invoiceId || '')
      if (!key || !remaining.has(key)) continue
      const left = remaining.get(key)!
      remaining.set(key, Math.max(0, left - Number(p.amount || 0)))
    }

    const rows = invoices.map((inv: any) => {
      const total = Number(inv.totalAmount || 0)
      const due = remaining.get(String(inv.id)) ?? total
      const cancelled = inv.status === 'cancelled'
      return {
        id: inv.id,
        invoiceNumber: inv.invoiceNumber || '',
        period: inv.period || '',
        issueDate: String(inv.issueDate || '').slice(0, 10),
        dueDate: String(inv.dueDate || '').slice(0, 10),
        total,
        paid: Math.max(0, total - due),
        due: cancelled ? 0 : due,
        status: cancelled ? 'cancelled' : due <= 0.005 ? 'paid' : 'unpaid',
        notes: inv.notes || '',
      }
    })

    const unpaid = rows.filter((r) => r.status === 'unpaid')
    return NextResponse.json({
      success: true,
      rows,
      summary: {
        totalDue: Number(unpaid.reduce((s, r) => s + r.due, 0).toFixed(2)),
        unpaidCount: unpaid.length,
        overdueCount: unpaid.filter((r) => r.dueDate && r.dueDate < new Date(Date.now() + 8 * 3600 * 1000).toISOString().slice(0, 10)).length,
      },
    })
  } catch (e: any) {
    return NextResponse.json({ success: false, error: String(e?.message || e) }, { status: 500 })
  }
}
