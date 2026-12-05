"use client"

/**
 * PDF → 图片（浏览器端）
 *
 * 报告里上传的 PDF 只显示成一个附件卡片，内容看不到。这里用 pdf.js 把 PDF 每一页
 * 渲染成 JPEG dataURL，交给 generateReportHTML 当成图片插进报告（预览 + 导出 PDF 都可见）。
 *
 * ⚠️ 一定要在父层（React）先渲染好再传进 generateReportHTML —— 不要放进 iframe 里异步渲染，
 *    否则 html2canvas 截图时会跟渲染赛跑，导出 PDF 出现空白页。
 * ⚠️ worker 必须放在 public/ 下（public/pdf.worker.min.mjs），否则 pdf.js 在 next 里会报
 *    "Setting up fake worker failed"。
 */

let pdfjsPromise: Promise<any> | null = null

async function loadPdfjs() {
  if (!pdfjsPromise) {
    pdfjsPromise = import("pdfjs-dist").then((m: any) => {
      const lib = m.default || m
      lib.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs"
      return lib
    })
  }
  return pdfjsPromise
}

/** 一个 PDF 档名 → 各页的 JPEG dataURL 数组 */
export type PdfPageImages = Record<string, string[]>

/**
 * 把 URL 指向的 PDF 渲染成 dataURL 数组。
 * @param url   可直接 fetch 的 URL（走 proxy 的 /api/files/...）
 * @param maxPages 最多渲染几页（默认 8，防止大档案把页面拖死）
 * @param scale  渲染倍率（2 ≈ 清晰；调小=档案小）
 */
export async function renderPdfPages(url: string, maxPages = 6, scale = 1.5, timeoutMs = 15000): Promise<string[]> {
  if (typeof window === "undefined") return []

  /**
   * 整个转图过程都有硬性时限（2026-12-06 实测教训）：
   * 报销单那种 6MB 扫描件，pdf.js 在这一步会既不出图也不报错，
   * 页面就一直「PDF 转图中…」。超时后返回空数组，调用方退回链接，至少不卡界面。
   */
  const work = async (): Promise<string[]> => {
    const pdfjsLib = await loadPdfjs()

    // 自己 fetch 成 bytes 再交给 pdf.js：传 { url } 让 pdf.js 自己流式取档时，
    // 大档会卡在 range/stream 上（没有 resolve 也没有 reject）。
    const res = await fetch(url, { credentials: "same-origin" })
    if (!res.ok) throw new Error(`PDF fetch ${res.status}`)
    const bytes = new Uint8Array(await res.arrayBuffer())

    let doc: any = null
    try {
      doc = await pdfjsLib.getDocument({ data: bytes }).promise
      const out: string[] = []
      const n = Math.min(doc.numPages, maxPages)
      for (let i = 1; i <= n; i++) {
        const page = await doc.getPage(i)
        const viewport = page.getViewport({ scale })
        const canvas = document.createElement("canvas")
        canvas.width = Math.floor(viewport.width)
        canvas.height = Math.floor(viewport.height)
        const ctx = canvas.getContext("2d")
        if (!ctx) continue
        ctx.fillStyle = "#ffffff"
        ctx.fillRect(0, 0, canvas.width, canvas.height)
        await page.render({ canvasContext: ctx, viewport, canvas } as any).promise
        out.push(canvas.toDataURL("image/jpeg", 0.8))
        page.cleanup?.()
        // 手动放掉画布像素，否则多页扫描件会把渲染进程吃爆（实测会把整个标签页弄死）
        canvas.width = 0
        canvas.height = 0
      }
      return out
    } finally {
      try { await doc?.destroy() } catch { /* noop */ }
    }
  }

  return await Promise.race([
    work().catch((e) => {
      console.warn("[pdf-raster] 转图失败:", e)
      return [] as string[]
    }),
    new Promise<string[]>((resolve) =>
      setTimeout(() => {
        console.warn("[pdf-raster] 转图超时，退回链接:", url.split("/").pop())
        resolve([])
      }, timeoutMs)
    ),
  ])
}

/** 报告有多个 PDF 时，一次全部渲染好 */
export async function renderAllReportPdfs(
  jobs: { filename: string; url: string }[],
  maxPages = 8,
  scale = 2,
): Promise<PdfPageImages> {
  const result: PdfPageImages = {}
  for (const j of jobs) {
    try {
      result[j.filename] = await renderPdfPages(j.url, maxPages, scale)
    } catch (e: any) {
      const msg = (e && (e.message || e.name)) || String(e)
      console.error("[pdf-raster] 渲染失败:", j.filename, "→", msg, e)
      result[j.filename] = []
    }
  }
  return result
}
