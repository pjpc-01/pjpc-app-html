import { NextRequest, NextResponse } from 'next/server'
import { requireRoles } from '@/lib/api-auth'
import { getParentScope } from '@/lib/parent-scope'
import { getAdminToken } from '@/lib/pb-admin-token'
import { renderInvoicePdf } from '@/lib/invoice-pdf'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 60

/**
 * GET /api/parent/invoice/pdf?id=<invoiceId>
 *
 * 家长端下载账单 —— **跟后台「发票管理」出的是同一份 PDF**。
 * 版式、抬头、编号全部来自 lib/invoice-pdf 的 renderInvoicePdf()（调用 generateInvoiceHTML），
 * 这里只负责两件事：
 *   1. 鉴权：必须是自己孩子的票（getParentScope），作废/已删的拒
 *   2. 把票号交给同一个渲染器，回 attachment 让浏览器直接下载
 *
 * 别再在这里另写一套发票排版 —— 2026-12-07 老板明确问过
 * 「是从发票管理生成还是又另外生成」，答案必须是同一个出口。
 */
export async function GET(request: NextRequest) {
  const gate = await requireRoles(request, ['parent'])
  if ('error' in gate) return gate.error

  const email = String((gate.session as any).email || '')
  if (!email) return NextResponse.json({ success: false, error: '账号没有邮箱' }, { status: 400 })

  const id = String(new URL(request.url).searchParams.get('id') || '').trim()
  if (!id) return NextResponse.json({ success: false, error: '缺少账单 id' }, { status: 400 })

  try {
    const scope = await getParentScope(email)
    if (!scope || !scope.childIds.length) {
      return NextResponse.json({ success: false, error: '没有关联孩子' }, { status: 403 })
    }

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
    if (!scope.childIds.includes(String(inv.studentId || ''))) {
      return NextResponse.json({ success: false, error: '不是你的孩子' }, { status: 403 })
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
    console.error('[parent invoice pdf]', e)
    return NextResponse.json({ success: false, error: e?.message || '生成失败' }, { status: e?.code || 500 })
  }
}
