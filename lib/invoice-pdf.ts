import { pbFetchRaw } from '@/lib/pb-fetch'
import { getAdminToken } from '@/lib/pb-admin-token'
import { renderHtmlToPdf } from '@/lib/render-html-pdf'
import { generateInvoiceHTML } from '@/lib/pdf-generator'

/**
 * 发票 PDF 的唯一实现（2026-12-07 抽出来）
 *
 * 原来只写在 /api/invoice/render 里（后台「打印发票」走这条），
 * 家长端下载 PDF 时如果不复用，就会长出第二套发票排版 —— 正是 2026-11-24 犯过的错。
 * 所以现在只有这一个函数出票：发票管理、家长端、助理脚本，全部调它。
 *
 * 模板 = lib/pdf-generator 的 generateInvoiceHTML（网页打印用的同一份 HTML），
 * 抬头来自 invoice_settings（按学生分行挑，挑不到用默认）。
 */

async function pbGet(token: string, collection: string, query: Record<string, string>) {
  const params = new URLSearchParams(query)
  const res = await pbFetchRaw(`/api/collections/${collection}/records?${params}`, { token })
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

/** 票号 → { pdf, name }。找不到票 / 没抬头都抛错（带 code 好给 HTTP 状态） */
export async function renderInvoicePdf(invoiceNumber: string): Promise<{ pdf: Buffer; name: string }> {
  const token = await getAdminToken()

  const inv = await pbGet(token, 'invoices', {
    filter: `invoiceNumber="${String(invoiceNumber).replace(/"/g, '')}" && deleted!=true`,
    perPage: '1',
  })
  const invoice = inv?.items?.[0]
  if (!invoice) throw Object.assign(new Error(`找不到发票 ${invoiceNumber}`), { code: 404 })

  let center = ''
  if (invoice.studentId) {
    try {
      const st = await pbFetchRaw(`/api/collections/students/records/${invoice.studentId}`, { token })
      if (st.ok) center = (await st.json())?.center || ''
    } catch {
      /* 学生查不到就用默认抬头 */
    }
  }

  const settingsRes = await pbGet(token, 'invoice_settings', { perPage: '50', sort: '-created' })
  const preset = pickPreset(settingsRes?.items || [], center)
  if (!preset) throw Object.assign(new Error('没有发票设置'), { code: 500 })

  const html = generateInvoiceHTML(invoice as any, preset as any)
  const pdf = await renderHtmlToPdf(html, { settleMs: 250 })
  return { pdf, name: `Invoice_${invoiceNumber}.pdf` }
}
