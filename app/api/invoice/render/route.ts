import { NextRequest, NextResponse } from 'next/server'
import { PB_URL } from '@/lib/pb-fetch'
import { renderHtmlToPdf, pdfResponseFrom } from '@/lib/render-html-pdf'
import { requireRoles } from '@/lib/api-auth'
import { getAdminToken } from '@/lib/pb-admin-token'
import { generateInvoiceHTML } from '@/lib/pdf-generator'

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


async function pbGet(token: string, collection: string, query: Record<string, string>) {
  const params = new URLSearchParams(query)
  const res = await fetch(`${PB_URL}/api/collections/${collection}/records?${params}`, {
    headers: { Authorization: token },
    cache: 'no-store',
  })
  if (!res.ok) throw new Error(`PB ${collection} ${res.status}`)
  return res.json()
}

/** 按学生分行选发票抬头；没有对应就退回默认设置 */
function pickPreset(settings: any[], center: string) {
  if (!settings.length) return null
  const byCenter = settings.find((s) => String(s.name || '').toUpperCase() === String(center || '').toUpperCase())
  if (byCenter) return byCenter
  return settings.find((s) => s.isDefault) || settings[0]
}

async function renderPdf(invoiceNumber: string): Promise<{ pdf: Buffer; name: string }> {
  const token = await getAdminToken()

  const inv = await pbGet(token, 'invoices', {
    filter: `invoiceNumber="${invoiceNumber}" && deleted!=true`,
    perPage: '1',
  })
  const invoice = inv?.items?.[0]
  if (!invoice) throw Object.assign(new Error(`找不到发票 ${invoiceNumber}`), { code: 404 })

  // 学生分行 → 抬头
  let center = ''
  if (invoice.studentId) {
    try {
      const st = await fetch(`${PB_URL}/api/collections/students/records/${invoice.studentId}`, {
        headers: { Authorization: token },
        cache: 'no-store',
      })
      if (st.ok) center = (await st.json())?.center || ''
    } catch {
      /* 学生查不到就用默认抬头 */
    }
  }

  const settingsRes = await pbGet(token, 'invoice_settings', { perPage: '50', sort: '-created' })
  const preset = pickPreset(settingsRes?.items || [], center)
  if (!preset) throw Object.assign(new Error('没有发票设置'), { code: 500 })

  const html = generateInvoiceHTML(invoice as any, preset as any)

  const pdfBuffer = await renderHtmlToPdf(html, { settleMs: 250 })
  return { pdf: pdfBuffer, name: `Invoice_${invoiceNumber}.pdf` }
}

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
    return pdfResponseFrom(await renderPdf(number))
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
    return pdfResponseFrom(await renderPdf(number))
  } catch (e: any) {
    return NextResponse.json({ error: e?.message || 'render failed' }, { status: e?.code || 500 })
  }
}
