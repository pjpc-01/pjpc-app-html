import { pbFetchRaw } from '@/lib/pb-fetch'
import { getAdminToken } from '@/lib/pb-admin-token'
import { renderHtmlToPdf } from '@/lib/render-html-pdf'
import { generateReceiptHTML } from '@/lib/pdf-generator'

/**
 * 收据 PDF 的唯一实现（2026-12-28 抽出）
 * 后台 /api/receipt/render 与家长端 /api/parent/receipt/pdf 共用。
 * 模板仍是 lib/pdf-generator 的 generateReceiptHTML，不要另写一套。
 */

async function pbGet(token: string, collection: string, query: Record<string, string>) {
  const params = new URLSearchParams(query)
  const res = await pbFetchRaw(`/api/collections/${collection}/records?${params}`, { token })
  if (!res.ok) throw new Error(`PB ${collection} ${res.status}`)
  return res.json()
}

function pickPreset(settings: any[], center: string) {
  if (!settings.length) return null
  const byCenter = settings.find((s) => String(s.name || '').toUpperCase() === String(center || '').toUpperCase())
  if (byCenter) return byCenter
  return settings.find((s) => s.isDefault) || settings[0]
}

async function renderReceiptRecord(receipt: any): Promise<{ pdf: Buffer; name: string }> {
  const token = await getAdminToken()
  const receiptNumber = String(receipt?.receiptNumber || '')

  let studentName = receipt.studentId || ''
  let center = ''
  if (receipt.studentId) {
    try {
      const st = await pbFetchRaw(`/api/collections/students/records/${receipt.studentId}`, { token })
      if (st.ok) {
        const s = await st.json()
        studentName = s?.student_name || s?.name || studentName
        center = s?.center || ''
      }
    } catch {
      /* 学生查不到就用票面姓名 */
    }
  }

  const settingsRes = await pbGet(token, 'receipt_settings', { perPage: '50', sort: '-created' })
  const preset = pickPreset(settingsRes?.items || [], center)
  if (!preset) throw Object.assign(new Error('没有收据设置'), { code: 500 })

  const html = generateReceiptHTML(receipt as any, preset as any, studentName)
  const pdf = await renderHtmlToPdf(html, { settleMs: 250 })
  return { pdf, name: `Receipt_${receiptNumber}.pdf` }
}

/** 收据号 → { pdf, name } */
export async function renderReceiptPdf(receiptNumber: string): Promise<{ pdf: Buffer; name: string }> {
  const token = await getAdminToken()
  const res = await pbGet(token, 'receipts', {
    filter: `receiptNumber="${String(receiptNumber).replace(/"/g, '')}" && deleted!=true`,
    perPage: '1',
  })
  const receipt = res?.items?.[0]
  if (!receipt) throw Object.assign(new Error(`找不到收据 ${receiptNumber}`), { code: 404 })
  return renderReceiptRecord(receipt)
}

/** 收据 id → { pdf, name }（家长端按记录 id 下载） */
export async function renderReceiptPdfById(id: string): Promise<{ pdf: Buffer; name: string; receipt: any }> {
  const token = await getAdminToken()
  const res = await pbFetchRaw(`/api/collections/receipts/records/${encodeURIComponent(id)}`, { token })
  if (!res.ok) throw Object.assign(new Error('找不到收据'), { code: 404 })
  const receipt = await res.json()
  if (receipt?.deleted === true || receipt?.status === 'cancelled') {
    throw Object.assign(new Error('这张收据已作废'), { code: 400 })
  }
  const out = await renderReceiptRecord(receipt)
  return { ...out, receipt }
}
