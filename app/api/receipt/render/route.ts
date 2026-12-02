import { NextRequest, NextResponse } from 'next/server'
import { PB_URL } from '@/lib/pb-fetch'
import { renderHtmlToPdf, pdfResponseFrom } from '@/lib/render-html-pdf'
import { requireRoles } from '@/lib/api-auth'
import { getAdminToken } from '@/lib/pb-admin-token'
import { generateReceiptHTML } from '@/lib/pdf-generator'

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


async function pbGet(token: string, collection: string, query: Record<string, string>) {
  const params = new URLSearchParams(query)
  const res = await fetch(`${PB_URL}/api/collections/${collection}/records?${params}`, {
    headers: { Authorization: token },
    cache: 'no-store',
  })
  if (!res.ok) throw new Error(`PB ${collection} ${res.status}`)
  return res.json()
}

/** 按学生分行选收据抬头；没有对应就退回默认设置 */
function pickPreset(settings: any[], center: string) {
  if (!settings.length) return null
  const byCenter = settings.find((s) => String(s.name || '').toUpperCase() === String(center || '').toUpperCase())
  if (byCenter) return byCenter
  return settings.find((s) => s.isDefault) || settings[0]
}

async function renderPdf(receiptNumber: string): Promise<{ pdf: Buffer; name: string }> {
  const token = await getAdminToken()
  const auth = token.startsWith('Bearer') ? token : `Bearer ${token}`

  const res = await pbGet(auth, 'receipts', {
    filter: `receiptNumber="${receiptNumber}" && deleted!=true`,
    perPage: '1',
  })
  const receipt = res?.items?.[0]
  if (!receipt) throw Object.assign(new Error(`找不到收据 ${receiptNumber}`), { code: 404 })

  // 学生姓名 + 分行（决定抬头）
  let studentName = receipt.studentId || ''
  let center = ''
  if (receipt.studentId) {
    try {
      const st = await fetch(`${PB_URL}/api/collections/students/records/${receipt.studentId}`, {
        headers: { Authorization: auth },
        cache: 'no-store',
      })
      if (st.ok) {
        const s = await st.json()
        studentName = s?.student_name || s?.name || studentName
        center = s?.center || ''
      }
    } catch {
      /* 学生查不到就用票面姓名 */
    }
  }

  const settingsRes = await pbGet(auth, 'receipt_settings', { perPage: '50', sort: '-created' })
  const preset = pickPreset(settingsRes?.items || [], center)
  if (!preset) throw Object.assign(new Error('没有收据设置'), { code: 500 })

  const html = generateReceiptHTML(receipt as any, preset as any, studentName)

  const pdfBuffer = await renderHtmlToPdf(html, { settleMs: 250 })
  return { pdf: pdfBuffer, name: `Receipt_${receiptNumber}.pdf` }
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
  const number = (req.nextUrl.searchParams.get('receiptNumber') || '').trim().toUpperCase()
  if (!number) return NextResponse.json({ error: 'receiptNumber required' }, { status: 400 })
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
  const number = String(body?.receiptNumber || '').trim().toUpperCase()
  if (!number) return NextResponse.json({ error: 'receiptNumber required' }, { status: 400 })
  try {
    return pdfResponseFrom(await renderPdf(number))
  } catch (e: any) {
    return NextResponse.json({ error: e?.message || 'render failed' }, { status: e?.code || 500 })
  }
}
