import { NextRequest, NextResponse } from 'next/server'
import { pdfResponseFrom } from '@/lib/render-html-pdf'
import { requireRoles } from '@/lib/api-auth'
import { renderReceiptPdf } from '@/lib/receipt-pdf'

/**
 * 收据 PDF（系统自己的模板，唯一出口）
 *
 * 为什么要这条路由：网页里「打印收据」是前端排版（lib/pdf-generator 的 generateReceiptHTML）
 * 再用浏览器出 PDF。别的程序（院长助理、脚本、bot）没有浏览器，拿不到收据，
 * 只能去付款页「下载PDF」里抠一份，或者自己另写一套排版 —— 2026-11-30 就是这么卡住的。
 * 现在统一走这里：系统模板 → 服务端 Chromium → 矢量 PDF。
 *
 * 用法：
 *   POST /api/receipt/render  {"receiptNumber":"RCP-2026-334"}
 *   GET  /api/receipt/render?receiptNumber=RCP-2026-334
 * 鉴权：登录角色（admin/office_admin/teacher）或 x-pjpc-agent-token 内部令牌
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
  const number = (req.nextUrl.searchParams.get('receiptNumber') || '').trim().toUpperCase()
  if (!number) return NextResponse.json({ error: 'receiptNumber required' }, { status: 400 })
  try {
    return pdfResponseFrom(await renderReceiptPdf(number))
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
  const number = String(body?.receiptNumber || '').trim().toUpperCase()
  if (!number) return NextResponse.json({ error: 'receiptNumber required' }, { status: 400 })
  try {
    return pdfResponseFrom(await renderReceiptPdf(number))
  } catch (e: any) {
    return NextResponse.json({ error: e?.message || 'render failed' }, { status: e?.code || 500 })
  }
}
