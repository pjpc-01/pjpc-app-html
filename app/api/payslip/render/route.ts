import { NextRequest, NextResponse } from 'next/server'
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

const PB_URL = 'http://127.0.0.1:8090'

let browserPromise: Promise<any> | null = null
async function getBrowser() {
  if (!browserPromise) {
    browserPromise = (async () => {
      const { chromium } = await import('playwright')
      return chromium.launch({ args: ['--no-sandbox', '--disable-dev-shm-usage'] })
    })().catch((e) => {
      browserPromise = null
      throw e
    })
  }
  return browserPromise
}

async function pbGet(auth: string, collection: string, query: Record<string, string>) {
  const params = new URLSearchParams(query)
  const res = await fetch(`${PB_URL}/api/collections/${collection}/records?${params}`, {
    headers: { Authorization: auth },
    cache: 'no-store',
  })
  if (!res.ok) throw new Error(`PB ${collection} ${res.status}`)
  return res.json()
}

async function renderPdf(recordId: string, teacherId: string, year: number, month: number): Promise<{ pdf: Buffer; name: string }> {
  const raw = await getAdminToken()
  const auth = raw.startsWith('Bearer') ? raw : `Bearer ${raw}`

  let record: any = null
  if (recordId) {
    const r = await fetch(`${PB_URL}/api/collections/teacher_salary_records/records/${recordId}?expand=teacher_id`, {
      headers: { Authorization: auth },
      cache: 'no-store',
    })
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

  const browser = await getBrowser()
  const ctx = await browser.newContext()
  try {
    const page = await ctx.newPage()
    await page.setContent(html, { waitUntil: 'load' })
    await page.waitForTimeout(250)
    const pdf = await page.pdf({
      format: 'A4',
      printBackground: true,
      margin: { top: '0mm', right: '0mm', bottom: '0mm', left: '0mm' },
    })
    const who = String(teacher.name || record.teacher_id || record.id).replace(/[^\w\u4e00-\u9fa5-]+/g, '_')
    return { pdf: Buffer.from(pdf), name: `Payslip_${who}_${record.year}-${String(record.month).padStart(2, '0')}.pdf` }
  } finally {
    await ctx.close().catch(() => {})
  }
}

function respond(entry: { pdf: Buffer; name: string }) {
  return new NextResponse(new Uint8Array(entry.pdf), {
    status: 200,
    headers: {
      'Content-Type': 'application/pdf',
      'Content-Disposition': `inline; filename="${entry.name}"`,
      'Cache-Control': 'no-store',
    },
  })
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
    return respond(await renderPdf(recordId, teacherId, year, month))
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
    return respond(await renderPdf(recordId, teacherId, year, month))
  } catch (e: any) {
    return NextResponse.json({ error: e?.message || 'render failed' }, { status: e?.code || 500 })
  }
}
