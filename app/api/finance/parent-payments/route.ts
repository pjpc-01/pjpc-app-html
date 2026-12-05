import { NextRequest, NextResponse } from 'next/server'
import { requireRoles } from '@/lib/api-auth'
import { getAdminToken } from '@/lib/pb-admin-token'
import { pbFetchRaw } from '@/lib/pb-fetch'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

/**
 * 财务侧「家长缴费」待审列表（2026-12-06）
 * GET /api/finance/parent-payments?status=pending|approved|rejected|all
 *
 * 家长提交的是转账凭证截图，审核通过才会写真正的 payments（见 review 路由）。
 * 这里只读，不改任何账。
 */

export async function GET(request: NextRequest) {
  const gate = await requireRoles(request, ['admin', 'boss', 'office_admin'])
  if ('error' in gate) return gate.error

  const status = new URL(request.url).searchParams.get('status') || 'pending'
  const token = await getAdminToken()

  const parts = ['status != "deleted"']
  if (status !== 'all') parts.push(`status = "${status}"`)

  const res = await pbFetchRaw(
    `/api/collections/parent_payments/records?perPage=200&sort=-created&filter=${encodeURIComponent(parts.join(' && '))}`,
    { token }
  )
  const items = res.ok ? (await res.json())?.items || [] : []

  // 同一张账单可能被家长重复提交，列表里给个提示
  const counts: Record<string, number> = {}
  for (const r of items) counts[r.invoice_id || ''] = (counts[r.invoice_id || ''] || 0) + 1

  return NextResponse.json({
    success: true,
    rows: items.map((r: any) => ({
      id: r.id,
      parentEmail: r.parent_email || '',
      parentName: r.parent_name || '',
      studentName: r.student_name || '',
      studentId: r.student_id || '',
      invoiceId: r.invoice_id || '',
      invoiceNo: r.invoice_no || '',
      amount: Number(r.amount || 0),
      paidDate: r.paid_date || '',
      method: r.method || '',
      reference: r.reference || '',
      note: r.note || '',
      status: r.status || '',
      reviewNote: r.review_note || '',
      reviewedBy: r.reviewed_by || '',
      reviewedAt: r.reviewed_at || '',
      paymentId: r.payment_id || '',
      created: r.created || '',
      duplicates: (counts[r.invoice_id || ''] || 1) - 1,
      proof: r.proof ? `/api/parent-payments/proof?id=${r.id}` : '',
    })),
  })
}
