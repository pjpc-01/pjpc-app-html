import { NextRequest, NextResponse } from 'next/server'
import { requireRoles } from '@/lib/api-auth'
import { getParentScope } from '@/lib/parent-scope'
import { getAdminToken } from '@/lib/pb-admin-token'
import { renderReceiptPdfById } from '@/lib/receipt-pdf'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 60

/**
 * GET /api/parent/receipt/pdf?id=<receiptId>
 * 家长下载收据 —— 与后台收据打印走同一个 lib/receipt-pdf，只做归属校验。
 */
export async function GET(request: NextRequest) {
  const gate = await requireRoles(request, ['parent'])
  if ('error' in gate) return gate.error
  const email = String((gate.session as any).email || '')
  if (!email) return NextResponse.json({ success: false, error: '账号没有邮箱' }, { status: 400 })

  const id = String(new URL(request.url).searchParams.get('id') || '').trim()
  if (!id) return NextResponse.json({ success: false, error: '缺少收据 id' }, { status: 400 })

  try {
    const scope = await getParentScope(email)
    if (!scope || !scope.childIds.length) {
      return NextResponse.json({ success: false, error: '没有关联孩子' }, { status: 403 })
    }

    const token = await getAdminToken()
    const PB = process.env.PB_URL_INTERNAL || 'http://127.0.0.1:8090'
    const auth = { headers: { Authorization: 'Bearer ' + String(token).replace(/^Bearer\s+/i, '') }, cache: 'no-store' as const }

    const rRes = await fetch(`${PB}/api/collections/receipts/records/${encodeURIComponent(id)}`, auth)
    if (!rRes.ok) return NextResponse.json({ success: false, error: '找不到这张收据' }, { status: 404 })
    const receipt: any = await rRes.json()
    if (receipt?.deleted === true || receipt?.status === 'cancelled') {
      return NextResponse.json({ success: false, error: '这张收据已作废' }, { status: 400 })
    }

    // 收据 → 付款 → 发票 → 学生，必须是自己孩子
    const pRes = await fetch(`${PB}/api/collections/payments/records/${encodeURIComponent(String(receipt.paymentId || ''))}`, auth)
    const payment: any = pRes.ok ? await pRes.json() : null
    const iRes = payment?.invoiceId
      ? await fetch(`${PB}/api/collections/invoices/records/${encodeURIComponent(String(payment.invoiceId))}`, auth)
      : null
    const invoice: any = iRes?.ok ? await iRes.json() : null
    if (!invoice || !scope.childIds.includes(String(invoice.studentId || ''))) {
      return NextResponse.json({ success: false, error: '不是你的孩子' }, { status: 403 })
    }

    const { pdf, name } = await renderReceiptPdfById(id)
    return new Response(new Uint8Array(pdf), {
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': `attachment; filename="${name.replace(/"/g, '')}"`,
        'Cache-Control': 'no-store',
      },
    })
  } catch (e: any) {
    console.error('[parent receipt pdf]', e)
    return NextResponse.json({ success: false, error: e?.message || '生成失败' }, { status: e?.code || 500 })
  }
}
