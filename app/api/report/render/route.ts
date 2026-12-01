import { NextRequest, NextResponse } from 'next/server'
import { requireRoles } from '@/lib/api-auth'
import { getAdminToken } from '@/lib/pb-admin-token'
import { generateReportHTML } from '@/lib/pdf-generator'

/**
 * 学生报告 PDF（系统自己的模板，唯一出口）
 *
 * 网页里「打印报告」是前端排版（lib/pdf-generator 的 generateReportHTML）再用浏览器出 PDF，
 * 别的程序（院长助理、脚本、bot）拿不到。和发票、收据一样，这里补上服务端出口：
 * 系统模板 → 服务端 Chromium → 矢量 PDF。
 *
 * 已知边界：报告里挂的「附件 PDF」需要在浏览器端把每页渲染成图（lib/pdf-raster.ts），
 * 服务端没有 canvas，这几页不会嵌进 PDF，只保留文件名提示。图片照片正常嵌入。
 *
 * 用法：
 *   POST /api/report/render {"reportId":"..."}
 *   POST /api/report/render {"studentId":"...","year":2026}   ← 按学生+年份找那份报告
 *   GET  /api/report/render?reportId=...
 * 鉴权：登录角色（admin/office_admin/teacher）或 x-pjpc-agent-token 内部令牌
 */

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 60

const PB_URL = 'http://127.0.0.1:8090'
const REPORTS_CID = 'px7z29k647g5697'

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

function mimeOf(name: string) {
  const e = name.toLowerCase().split('.').pop() || ''
  if (e === 'png') return 'image/png'
  if (e === 'webp') return 'image/webp'
  if (e === 'gif') return 'image/gif'
  return 'image/jpeg'
}

/** PB 文件 → data URL（服务端没有登录 cookie，只能自己取字节再内嵌） */
async function fileToDataUrl(auth: string, cid: string, recId: string, filename: string) {
  const url = `${PB_URL}/api/files/${cid}/${recId}/${encodeURIComponent(filename)}`
  const res = await fetch(url, { headers: { Authorization: auth }, cache: 'no-store' })
  if (!res.ok) return ''
  const buf = Buffer.from(await res.arrayBuffer())
  return `data:${mimeOf(filename)};base64,${buf.toString('base64')}`
}

async function renderPdf(reportId: string, studentId: string, year: number): Promise<{ pdf: Buffer; name: string }> {
  const raw = await getAdminToken()
  const auth = raw.startsWith('Bearer') ? raw : `Bearer ${raw}`

  // 找报告
  let report: any = null
  if (reportId) {
    const r = await fetch(`${PB_URL}/api/collections/student_reports/records/${reportId}?expand=studentId`, {
      headers: { Authorization: auth },
      cache: 'no-store',
    })
    if (r.ok) report = await r.json()
  } else if (studentId) {
    const filter = [`studentId="${studentId}"`, 'deleted!=true']
    if (year) filter.push(`year=${year}`)
    const res = await pbGet(auth, 'student_reports', {
      filter: filter.join(' && '),
      sort: '-year,-created',
      perPage: '1',
      expand: 'studentId',
    })
    report = res?.items?.[0]
  }
  if (!report) throw Object.assign(new Error('找不到学生报告'), { code: 404 })

  // 学生
  const student = report.expand?.studentId || {}
  const sid = report.studentId || student.id || ''

  // 头像（内嵌，避免服务端无登录态取不到）
  let avatar = ''
  if (student.avatar && sid) {
    avatar = await fileToDataUrl(auth, 'students', sid, String(student.avatar))
  }

  // 安亲班月测（和网页同一份数据）
  let monthlyTests: Array<{ subject: string; month: number; score: number }> = []
  if (sid) {
    try {
      const yr = Number(report.year) || new Date().getFullYear()
      const res = await pbGet(auth, 'monthly_test_scores', {
        filter: `studentId="${sid}" && year=${yr}`,
        perPage: '200',
      })
      monthlyTests = (res?.items || [])
        .filter((x: any) => x && x.subject && x.score !== null && x.score !== undefined)
        .map((x: any) => ({ subject: String(x.subject), month: Number(x.month), score: Number(x.score) }))
    } catch {
      /* 月测读不到就不显示那一块 */
    }
  }

  // 抬头设置
  let preset: any = null
  try {
    const def = await pbGet(auth, 'report_settings', { filter: 'isDefault=true', perPage: '1' })
    preset = def?.items?.[0]
  } catch {
    /* 下面兜底 */
  }
  if (!preset) {
    const all = await pbGet(auth, 'report_settings', { perPage: '1', sort: '-created' })
    preset = all?.items?.[0]
  }
  if (!preset) throw Object.assign(new Error('没有报告设置'), { code: 500 })

  let html = generateReportHTML(
    report as any,
    preset as any,
    {
      name: student.name || '',
      student_id: student.student_id || student.code || '',
      dob: student.dob || '',
      grade: student.grade || '',
      avatar,
    },
    { pdfPageImages: {}, monthlyTests, monthlyYear: Number(report.year) || 0 }
  )

  // 报告照片：模板里写的是 /api/pocketbase-proxy/... 相对地址，服务端取不到 → 换成 data URL
  const photos = report.report_photos
    ? (Array.isArray(report.report_photos) ? report.report_photos : [report.report_photos])
    : []
  for (const fn of photos) {
    if (/\.pdf$/i.test(String(fn))) continue
    const key = `/api/pocketbase-proxy/api/files/${REPORTS_CID}/${report.id}/${encodeURIComponent(String(fn))}`
    if (!html.includes(key)) continue
    const dataUrl = await fileToDataUrl(auth, REPORTS_CID, report.id, String(fn))
    if (dataUrl) html = html.split(key).join(dataUrl)
  }

  const browser = await getBrowser()
  const ctx = await browser.newContext()
  try {
    const page = await ctx.newPage()
    await page.setContent(html, { waitUntil: 'load' })
    await page.waitForTimeout(300)
    const pdf = await page.pdf({
      format: 'A4',
      printBackground: true,
      margin: { top: '0mm', right: '0mm', bottom: '0mm', left: '0mm' },
    })
    return { pdf: Buffer.from(pdf), name: `Report_${sid || report.id}.pdf` }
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
    const gate = await requireRoles(req, ['admin', 'office_admin', 'teacher'])
    if ('error' in gate) return gate.error
  }
  const sp = req.nextUrl.searchParams
  const reportId = (sp.get('reportId') || '').trim()
  const studentId = (sp.get('studentId') || '').trim()
  const year = Number(sp.get('year') || 0)
  if (!reportId && !studentId) {
    return NextResponse.json({ error: 'reportId 或 studentId 必填' }, { status: 400 })
  }
  try {
    return respond(await renderPdf(reportId, studentId, year))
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
  const reportId = String(body?.reportId || '').trim()
  const studentId = String(body?.studentId || '').trim()
  const year = Number(body?.year || 0)
  if (!reportId && !studentId) {
    return NextResponse.json({ error: 'reportId 或 studentId 必填' }, { status: 400 })
  }
  try {
    return respond(await renderPdf(reportId, studentId, year))
  } catch (e: any) {
    return NextResponse.json({ error: e?.message || 'render failed' }, { status: e?.code || 500 })
  }
}
