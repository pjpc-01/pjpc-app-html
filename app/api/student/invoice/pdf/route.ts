import { NextRequest, NextResponse } from 'next/server'
import { requireRoles } from '@/lib/api-auth'
import { getAdminToken } from '@/lib/pb-admin-token'
import { renderInvoicePdf } from '@/lib/invoice-pdf'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 60

/**
 * GET /api/student/invoice/pdf?id=<invoiceId>
 *
 * 学生端下载自己的账单 —— **跟后台「发票管理」、家长端出的是同一份 PDF**（lib/invoice-pdf 唯一出票口）。
 * 这里只做鉴权：这票必须是 session.studentId 的，作废/已删的拒。
 */
export async function GET(request: NextRequest) {
  const gate = await requireRoles(request, ['student'])
  if ('error' in gate) return gate.error

  const sid = String((gate.session as any).studentId || '')
  if (!sid) return NextResponse.json({ success: false, error: '这个账号还没绑定学生资料' }, { status: 403 })

  const id = String(new URL(request.url).searchParams.get('id') || '').trim()
  if (!id) return NextResponse.json({ success: false, error: '缺少账单 id' }, { status: 400 })

  try {
    const token = await getAdminToken()
    const PB = process.env.PB_URL_INTERNAL || 'http://127.0.0.1:8090'
    const invRes = await fetch(`${PB}/api/collections/invoices/records/${encodeURIComponent(id)}`, {
      headers: { Authorization: 'Bearer ' + String(token).replace(/^Bearer\s+/i, '') },
      cache: 'no-store',
    })
    if (!invRes.ok) return NextResponse.json({ success: false, error: '找不到这张账单' }, { status: 404 })
    const inv: any = await invRes.json()

    if (inv.deleted === true || inv.status === 'cancelled') {
      return NextResponse.json({ success: false, error: '这张账单已作废' }, { status: 400 })
    }
    if (String(inv.studentId || '') !== sid) {
      return NextResponse.json({ success: false, error: '不是你的账单' }, { status: 403 })
    }

    const { pdf, name } = await renderInvoicePdf(String(inv.invoiceNumber || ''))
    return new Response(new Uint8Array(pdf), {
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': `attachment; filename="${name.replace(/"/g, '')}"`,
        'Cache-Control': 'no-store',
      },
    })
  } catch (e: any) {
    console.error('[student invoice pdf]', e)
    return NextResponse.json({ success: false, error: e?.message || '生成失败' }, { status: e?.code || 500 })
  }
}
