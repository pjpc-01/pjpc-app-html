import { NextRequest, NextResponse } from 'next/server'
import { requireRoles } from '@/lib/api-auth'
import { getAdminToken } from '@/lib/pb-admin-token'
import { pbFetchRaw } from '@/lib/pb-fetch'
import { notify, userIdOfEmail } from '@/lib/notify'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 60

/**
 * 审核家长缴费凭证（2026-12-06）
 * POST /api/finance/parent-payments/review { id, action: 'approve' | 'reject', note?, amount?, invoiceId? }
 *
 * 通过 = 真的写一笔 payments。写 payments 之后 hooks 会自己：
 *   - 生成 voucher_no（RCV-YYYYMM-###）
 *   - 同步发票状态（payment-invoice-sync.pb.js）
 *   - 开收据（main.pb.js，RCP-YYYYMM-###）
 * 所以这里绝不能自己算收据号，也不能直接改发票状态。
 *
 * 金额默认按家长填的；财务可以把金额改成实收（例如少转了 20）。
 * 账单默认按家长选的；财务也可以改到另一张票（家长常把月份写错）。
 */

/** 给这条提交的家长发一条站内消息（找不到账号就跳过，绝不影响审核） */
async function notifyParent(token: string, sub: any, title: string, body: string, actor: string) {
  const uid = await userIdOfEmail(token, String(sub?.parent_email || ''))
  if (!uid) return
  await notify(token, {
    userId: uid,
    studentId: sub?.student_id || '',
    title,
    body,
    kind: 'payment',
    link: '/parent/payments',
    actor,
  })
}

export async function POST(request: NextRequest) {
  const gate = await requireRoles(request, ['admin', 'boss', 'office_admin'])
  if ('error' in gate) return gate.error
  const reviewer = String((gate.session as any).name || (gate.session as any).email || '财务')

  let body: any
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ success: false, error: '请求格式不对' }, { status: 400 })
  }

  const id = String(body?.id || '').trim()
  const action = String(body?.action || '').trim()
  const note = String(body?.note || '').trim().slice(0, 400)
  if (!id) return NextResponse.json({ success: false, error: '缺少 id' }, { status: 400 })
  if (!['approve', 'reject'].includes(action)) {
    return NextResponse.json({ success: false, error: 'action 只能是 approve / reject' }, { status: 400 })
  }

  const token = await getAdminToken()

  const subRes = await pbFetchRaw(`/api/collections/parent_payments/records/${encodeURIComponent(id)}`, { token })
  if (!subRes.ok) return NextResponse.json({ success: false, error: '找不到这条提交' }, { status: 404 })
  const sub: any = await subRes.json()

  if (sub.status === 'approved') {
    return NextResponse.json({ success: false, error: '这条已经审核通过了（' + (sub.payment_id || '') + '）' }, { status: 409 })
  }

  const nowIso = new Date().toISOString().replace('T', ' ').replace('Z', 'Z')

  /* ---------------- 驳回 ---------------- */
  if (action === 'reject') {
    const res = await pbFetchRaw(`/api/collections/parent_payments/records/${encodeURIComponent(id)}`, {
      token,
      method: 'PATCH',
      body: { status: 'rejected', review_note: note, reviewed_by: reviewer, reviewed_at: nowIso },
    })
    if (!res.ok) return NextResponse.json({ success: false, error: '驳回失败' }, { status: 400 })
    // 驳回必须通知家长：不然他只会看到「待核对」卡着，也不知道哪里错了
    await notifyParent(token, sub, '缴费凭证被驳回', `${sub.invoice_no || '账单'}${note ? '：' + note : ''}`, reviewer).catch(() => {})
    return NextResponse.json({ success: true, status: 'rejected' })
  }

  /* ---------------- 通过 = 写 payments ---------------- */
  const amount = Number(body?.amount ?? sub.amount ?? 0)
  const invoiceId = String(body?.invoiceId || sub.invoice_id || '').trim()
  if (!(amount > 0)) return NextResponse.json({ success: false, error: '金额要大于 0' }, { status: 400 })
  if (!invoiceId) return NextResponse.json({ success: false, error: '缺少账单' }, { status: 400 })

  const invRes = await pbFetchRaw(`/api/collections/invoices/records/${encodeURIComponent(invoiceId)}`, { token })
  if (!invRes.ok) return NextResponse.json({ success: false, error: '账单不存在' }, { status: 404 })
  const invoice: any = await invRes.json()

  const payBody: Record<string, any> = {
    invoiceId,
    amount,
    date: (sub.paid_date || nowIso).replace(' ', 'T'),
    method: sub.method || 'Bank Transfer',
    status: 'completed',
    notes:
      `家长转账凭证 · ${sub.parent_name || sub.parent_email || ''}` +
      (sub.reference ? ` · 参考号 ${sub.reference}` : '') +
      (sub.note ? ` · ${sub.note}` : ''),
  }

  const payRes = await pbFetchRaw('/api/collections/payments/records', { token, method: 'POST', body: payBody })
  const pay: any = await payRes.json().catch(() => null)
  if (!payRes.ok) {
    return NextResponse.json(
      { success: false, error: pay?.message || '写付款失败（可能是月结锁定）' },
      { status: 400 }
    )
  }

  // 收据：库里没有建收据的 hook（正式流程是前端 PaymentManagement 建完 payments 再建 receipts），
  // 所以这里必须自己补一条，否则家长收不到 RCP 号。receiptNumber 由 main.pb.js 按发票号生成。
  let receiptNo = ''
  try {
    const rcpRes = await pbFetchRaw('/api/collections/receipts/records', {
      token,
      method: 'POST',
      body: {
        paymentId: pay?.id || '',
        studentId: String(invoice?.studentId || sub.student_id || ''),
        totalAmount: amount,
        receipt_date: String(sub.paid_date || nowIso).slice(0, 10) + ' 00:00:00.000Z',
        status: 'issued',
        notes: `收据 - ${invoice?.invoiceNumber || sub.invoice_no || ''}`,
      },
    })
    if (rcpRes.ok) receiptNo = (await rcpRes.json())?.receiptNumber || ''
  } catch { /* 收据失败不该回滚已入账的付款，下面照样返回 */ }

  const upd = await pbFetchRaw(`/api/collections/parent_payments/records/${encodeURIComponent(id)}`, {
    token,
    method: 'PATCH',
    body: {
      status: 'approved',
      review_note: note,
      reviewed_by: reviewer,
      reviewed_at: nowIso,
      payment_id: pay?.id || '',
      invoice_id: invoiceId,
      invoice_no: invoice?.invoiceNumber || sub.invoice_no || '',
      amount,
    },
  })
  if (!upd.ok) {
    return NextResponse.json(
      { success: false, error: `付款已写入 ${pay?.voucher_no || pay?.id}，但标记提交状态失败，请手动标为已通过` },
      { status: 500 }
    )
  }

  await notifyParent(
    token,
    sub,
    '缴费已核对通过',
    `${invoice?.invoiceNumber || sub.invoice_no || '账单'} 收到 RM ${amount.toFixed(2)}${receiptNo ? '，收据 ' + receiptNo : ''}`,
    reviewer
  ).catch(() => {})

  return NextResponse.json({
    success: true,
    status: 'approved',
    paymentId: pay?.id || '',
    voucherNo: pay?.voucher_no || '',
    receiptNo,
    invoiceNo: invoice?.invoiceNumber || '',
  })
}
