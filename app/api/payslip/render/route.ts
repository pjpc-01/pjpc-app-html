import { NextRequest, NextResponse } from 'next/server'
import { PB_URL, pbFetchRaw } from '@/lib/pb-fetch'
import { renderHtmlToPdf, pdfResponseFrom } from '@/lib/render-html-pdf'
import { requireRoles } from '@/lib/api-auth'
import { getAdminToken } from '@/lib/pb-admin-token'
import { generatePayslipHTML } from '@/lib/pdf-generator'

/**
 * 教师薪资单 PDF（系统自己的模板，唯一出口）
 *
 * 网页里「薪资单预览 / 打印」是前端排版（lib/pdf-generator 的 generatePayslipHTML）
 * 再用浏览器出 PDF，别的程序（院长助理、脚本、bot）拿不到。和发票、收据、学生报告一样，
 * 这里补上服务端出口：系统模板 → 服务端 Chromium → 矢量 PDF。
 *
 * 用法：
 *   POST /api/payslip/render {"recordId":"..."}
 *   POST /api/payslip/render {"teacherId":"...","year":2026,"month":11}
 *   GET  /api/payslip/render?recordId=...
 * 鉴权：登录角色（admin/office_admin）或 x-pjpc-agent-token 内部令牌
 */

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 60


async function pbGet(auth: string, collection: string, query: Record<string, string>) {
  const params = new URLSearchParams(query)
  const res = await pbFetchRaw(`/api/collections/${collection}/records?${params}`, { token: auth })
  if (!res.ok) throw new Error(`PB ${collection} ${res.status}`)
  return res.json()
}

async function renderPdf(recordId: string, teacherId: string, year: number, month: number): Promise<{ pdf: Buffer; name: string; html: string }> {
  const raw = await getAdminToken()
  // pbFetchRaw 自己会加 Bearer 前缀，只传裸 token
  const auth = raw

  let record: any = null
  if (recordId) {
    const r = await pbFetchRaw(`/api/collections/teacher_salary_records/records/${recordId}?expand=teacher_id`, { token: auth })
    if (r.ok) record = await r.json()
  } else if (teacherId) {
    const filter = [`teacher_id="${teacherId}"`, 'deleted!=true']
    if (year) filter.push(`year=${year}`)
    if (month) filter.push(`month=${month}`)
    const res = await pbGet(auth, 'teacher_salary_records', {
      filter: filter.join(' && '),
      sort: '-year,-month',
      perPage: '1',
      expand: 'teacher_id',
    })
    record = res?.items?.[0]
  }
  if (!record) throw Object.assign(new Error('找不到薪资单'), { code: 404 })

  const teacher = record.expand?.teacher_id || {}

  // 抬头预设：落在 salary_settings（payslip_settings 是空壳集合，别用）；有分行对应就用分行的
  let preset: any = null
  try {
    const all = await pbGet(auth, 'salary_settings', { perPage: '50', sort: '-created' })
    const items = all?.items || []
    const center = String(teacher.centerId || teacher.center || '').toUpperCase()
    preset =
      items.find((s: any) => String(s.name || '').toUpperCase() === center) ||
      items.find((s: any) => s.isDefault) ||
      items[0]
  } catch {
    /* 下面兜底报错 */
  }
  if (!preset) throw Object.assign(new Error('没有薪资单设置'), { code: 500 })

  const html = generatePayslipHTML(
    record as any,
    preset as any,
    teacher.name || '教师',
    {
      epfNo: teacher.epfNo,
      socsoNo: teacher.socsoNo,
      bankName: teacher.bankName,
      bankAccountNo: teacher.bankAccountNo,
    }
  )

  const who = String(teacher.name || record.teacher_id || record.id).replace(/[^\w\u4e00-\u9fa5-]+/g, '_')
  const pdfBuffer = await renderHtmlToPdf(html, { settleMs: 250 })
  return { pdf: pdfBuffer, name: `Payslip_${who}_${record.year}-${String(record.month).padStart(2, '0')}.pdf`, html }
}

function isAgent(req: NextRequest): boolean {
  const key = process.env.PJPC_AGENT_TOKEN || ''
  return !!key && req.headers.get('x-pjpc-agent-token') === key
}

export async function GET(req: NextRequest) {
  if (!isAgent(req)) {
    const gate = await requireRoles(req, ['admin', 'office_admin'])
    if ('error' in gate) return gate.error
  }
  const sp = req.nextUrl.searchParams
  const recordId = (sp.get('recordId') || '').trim()
  const teacherId = (sp.get('teacherId') || '').trim()
  const year = Number(sp.get('year') || 0)
  const month = Number(sp.get('month') || 0)
  if (!recordId && !teacherId) {
    return NextResponse.json({ error: 'recordId 或 teacherId 必填' }, { status: 400 })
  }
  try {
    const out = await renderPdf(recordId, teacherId, year, month)
    // ?format=html 给脚本/验收用：看的就是出 PDF 的同一份排版
    if (sp.get('format') === 'html') {
      return new NextResponse(out.html, { headers: { 'content-type': 'text/html; charset=utf-8' } })
    }
    return pdfResponseFrom(out)
  } catch (e: any) {
    return NextResponse.json({ error: e?.message || 'render failed' }, { status: e?.code || 500 })
  }
}

export async function POST(req: NextRequest) {
  if (!isAgent(req)) {
    const gate = await requireRoles(req, ['admin', 'office_admin'])
    if ('error' in gate) return gate.error
  }
  let body: any = {}
  try {
    body = await req.json()
  } catch {
    /* 空 body → 下面报 400 */
  }
  const recordId = String(body?.recordId || '').trim()
  const teacherId = String(body?.teacherId || '').trim()
  const year = Number(body?.year || 0)
  const month = Number(body?.month || 0)
  if (!recordId && !teacherId) {
    return NextResponse.json({ error: 'recordId 或 teacherId 必填' }, { status: 400 })
  }
  try {
    return pdfResponseFrom(await renderPdf(recordId, teacherId, year, month))
  } catch (e: any) {
    return NextResponse.json({ error: e?.message || 'render failed' }, { status: e?.code || 500 })
  }
}
