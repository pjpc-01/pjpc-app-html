/**
 * 统一的「HTML → PDF」出口
 *
 * 为什么要有这个文件：发票 / 收据 / 学生报告 / 教师薪资单 / 发票矢量版 五个路由，
 * 每个都自己复制一份 chromium.launch + newPage + setContent + pdf 的样板（还有各自的
 * 超时、纸张、页边距），改一次要改五处，跑两个 PDF 就会开两个浏览器进程。
 *
 * 规矩：
 *  - 浏览器进程全局复用一份（进程退出/崩溃自动重建）
 *  - 纸张、页边距、背景只在这里定，路由不许自己写
 *  - 路由只负责：查数据 → 生成 HTML → 调 renderHtmlToPdf()
 *
 * 别把这个文件用在客户端：playwright 只能在 nodejs runtime 里跑。
 */

import type { Browser } from 'playwright'

export const PDF_RUNTIME = 'nodejs'

/** 默认 A4、零页边距、打印背景 —— 五类单据排版都是满版，页边距由 HTML 自己控制 */
const DEFAULT_PDF_OPTIONS = {
  format: 'A4' as const,
  printBackground: true,
  margin: { top: '0mm', right: '0mm', bottom: '0mm', left: '0mm' },
}

let browserPromise: Promise<Browser> | null = null

/** 复用同一个 Chromium；失败时清掉缓存，下一次重新拉起 */
export async function getPdfBrowser(): Promise<Browser> {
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

export interface RenderPdfOptions {
  /** setContent 的超时，默认 30 秒 */
  contentTimeoutMs?: number
  /** setContent 之后等图片/字体渲染的毫秒数（logo 是 base64，给 250ms 够了） */
  settleMs?: number
  /** 额外/覆盖 page.pdf 的参数 */
  pdf?: Record<string, unknown>
}

/**
 * 把一段完整 HTML 渲染成 PDF。
 * 调用方拿到 Buffer 后自己决定回文件流、base64 还是落盘。
 */
export async function renderHtmlToPdf(html: string, options: RenderPdfOptions = {}): Promise<Buffer> {
  const browser = await getPdfBrowser()
  const page = await browser.newPage()
  try {
    await page.setContent(html, {
      waitUntil: 'load',
      timeout: options.contentTimeoutMs ?? 30_000,
    })
    if (options.settleMs) await page.waitForTimeout(options.settleMs)
    const pdf = await page.pdf({ ...DEFAULT_PDF_OPTIONS, ...(options.pdf || {}) })
    return Buffer.from(pdf)
  } finally {
    // 页面必须关，否则长期运行会堆积渲染进程
    await page.close().catch(() => {})
  }
}

/** 统一响应：带下载文件名（中文/英文都安全） */
export function pdfResponse(buffer: Buffer, filename: string): Response {
  return new Response(new Uint8Array(buffer), {
    headers: {
      'Content-Type': 'application/pdf',
      'Content-Disposition': `inline; filename="${filename.replace(/[^\x20-\x7E]/g, '_')}"`,
      'Cache-Control': 'no-store',
    },
  })
}

/** 便捷版：renderXxx() 返回 { pdf, name } 时直接回响应 */
export function pdfResponseFrom(entry: { pdf: Buffer; name: string }): Response {
  return pdfResponse(entry.pdf, entry.name)
}
