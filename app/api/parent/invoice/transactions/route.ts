import { NextRequest, NextResponse } from 'next/server'
import { requireRoles } from '@/lib/api-auth'
import { getParentScope } from '@/lib/parent-scope'
import { getAdminToken } from '@/lib/pb-admin-token'
import { pbFetchRaw } from '@/lib/pb-fetch'
import { pbEsc } from '@/lib/pb-filter'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

/** 家长端：一张账单的付款 + 对应收据（Transactions 页签用） */
export async function GET(request: NextRequest) {
  const gate = await requireRoles(request, ['parent'])
  if ('error' in gate) return gate.error
  const email = String((gate.session as any).email || '')
  if (!email) return NextResponse.json({ success: false, error: '账号没有邮箱' }, { status: 400 })

  const invoiceId = String(new URL(request.url).searchParams.get('id') || '').trim()
  if (!invoiceId) return NextResponse.json({ success: false, error: '缺少账单 id' }, { status: 400 })

  try {
    const scope = await getParentScope(email)
    if (!scope || !scope.childIds.length) {
      return NextResponse.json({ success: false, error: '没有关联孩子' }, { status: 403 })
    }
    const token = await getAdminToken()

    const invRes = await pbFetchRaw(`/api/collections/invoices/records/${encodeURIComponent(invoiceId)}`, { token })
    if (!invRes.ok) return NextResponse.json({ success: false, error: '找不到这张账单' }, { status: 404 })
    const invoice: any = await invRes.json()
    if (!scope.childIds.includes(String(invoice.studentId || ''))) {
      return NextResponse.json({ success: false, error: '不是你的孩子' }, { status: 403 })
    }

    const payRes = await pbFetchRaw(
      `/api/collections/payments/records?perPage=100&filter=${encodeURIComponent(`invoiceId="${pbEsc(invoiceId)}" && deleted!=true`)}`,
      { token }
    )
    const payments: any[] = payRes.ok ? ((await payRes.json())?.items || []) : []

    let receipts: any[] = []
    if (payments.length) {
      const pf = `(${payments.map((p) => `paymentId="${pbEsc(p.id)}"`).join('||')}) && deleted!=true`
      const recRes = await pbFetchRaw(
        `/api/collections/receipts/records?perPage=200&filter=${encodeURIComponent(pf)}`,
        { token }
      )
      receipts = recRes.ok ? ((await recRes.json())?.items || []) : []
    }
    const byPayment = new Map<string, any>()
    for (const r of receipts) if (r.paymentId) byPayment.set(String(r.paymentId), r)

    // 家长上传的转账凭证（parent_payments.payment_id 关联到 payments）
    const submissionsRes = await pbFetchRaw(
      `/api/collections/parent_payments/records?perPage=100&filter=${encodeURIComponent(`invoice_id="${pbEsc(invoiceId)}" && status="approved"`)}`,
      { token }
    )
    const submissions: any[] = submissionsRes.ok ? ((await submissionsRes.json())?.items || []) : []
    const subByPayment = new Map<string, any>()
    for (const s of submissions) if (s.payment_id) subByPayment.set(String(s.payment_id), s)

    const rows = payments
      .map((p) => {
        const r = byPayment.get(String(p.id))
        return {
          id: p.id,
          date: p.date || '',
          amount: Number(p.amount || 0),
          method: p.method || '',
          voucher_no: p.voucher_no || '',
          status: p.status || '',
          notes: p.notes || '',
          updated: p.updated || '',
          reference: subByPayment.get(String(p.id))?.reference || '',
          proofId: subByPayment.get(String(p.id))?.proof ? String(subByPayment.get(String(p.id)).id) : "",
          receipt: r
            ? {
                id: r.id,
                receiptNumber: r.receiptNumber || '',
                totalAmount: Number(r.totalAmount || 0),
                receipt_date: r.receipt_date || '',
                status: r.status || '',
              }
            : null,
        }
      })
      .sort((a, b) => String(a.date || '').localeCompare(String(b.date || '')))

    return NextResponse.json({ success: true, rows })
  } catch (e: any) {
    console.error('[parent invoice transactions]', e)
    return NextResponse.json({ success: false, error: e?.message || '查询失败' }, { status: 500 })
  }
}
