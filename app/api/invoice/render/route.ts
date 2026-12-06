import { NextRequest, NextResponse } from 'next/server'
import { pdfResponseFrom } from '@/lib/render-html-pdf'
import { requireRoles } from '@/lib/api-auth'
import { renderInvoicePdf } from '@/lib/invoice-pdf'

/**
 * 发票 PDF（系统自己的模板，唯一出口）
 *
 * 为什么要这条路由：网页里「打印发票」是前端排版（lib/pdf-generator 的 generateInvoiceHTML）
 * 再用 Chromium 出 PDF。别的程序（院长助理、脚本、bot）没有浏览器，拿不到票，
 * 就会自己去写一套排版脚本 —— 2026-11-24 就是这么长出一份第二套发票模板的。
 * 现在统一走这里：系统模板 → 服务端 Chromium → 矢量 PDF。
 *
 * 用法：
 *   POST /api/invoice/render  {"invoiceNumber":"INV-202701-001"}
 *   GET  /api/invoice/render?invoiceNumber=INV-202701-001
 * 鉴权：登录角色（admin/office_admin/teacher）或 x-pjpc-internal 内部令牌
 */

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 60


/** 院长助理用 x-pjpc-agent-token 调；和登录态等价 */
function isAgent(req: NextRequest): boolean {
  const key = process.env.PJPC_AGENT_TOKEN || ''
  return !!key && req.headers.get('x-pjpc-agent-token') === key
}

export async function GET(req: NextRequest) {
  if (!isAgent(req)) {
    const gate = await requireRoles(req, ['admin', 'office_admin', 'teacher'])
    if ('error' in gate) return gate.error
  }
  const number = req.nextUrl.searchParams.get('invoiceNumber') || ''
  if (!number) return NextResponse.json({ error: 'invoiceNumber required' }, { status: 400 })
  try {
    return pdfResponseFrom(await renderInvoicePdf(number))
  } catch (e: any) {
    return NextResponse.json({ error: e?.message || 'render failed' }, { status: e?.code || 500 })
  }
}

export async function POST(req: NextRequest) {
  if (!isAgent(req)) {
    const gate = await requireRoles(req, ['admin', 'office_admin', 'teacher'])
    if ('error' in gate) return gate.error
  }
  let body: any = {}
  try {
    body = await req.json()
  } catch {
    /* 空 body → 下面报 400 */
  }
  const number = String(body?.invoiceNumber || '').trim()
  if (!number) return NextResponse.json({ error: 'invoiceNumber required' }, { status: 400 })
  try {
    return pdfResponseFrom(await renderInvoicePdf(number))
  } catch (e: any) {
    return NextResponse.json({ error: e?.message || 'render failed' }, { status: e?.code || 500 })
  }
}
