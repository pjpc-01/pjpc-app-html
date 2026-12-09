// jspdf + html2canvas 加起来 ~500 KB，以前是顶层 import，于是**每个页面**的首屏都带着它
// （教师管理、学生列表根本不出 PDF，也一样下载）。改成用到时才 import。
// 类型用 import type，编译后被抹掉，不进包。
type JsPDFCtor = typeof import("jspdf").default
type Html2CanvasFn = typeof import("html2canvas").default

let _jsPdf: Promise<JsPDFCtor> | null = null
let _h2c: Promise<Html2CanvasFn> | null = null

/** 懒加载 jsPDF（首次出 PDF 时才拉 ~350 KB） */
async function getJsPDF(): Promise<JsPDFCtor> {
  if (!_jsPdf) _jsPdf = import("jspdf").then((m: any) => (m.jsPDF ?? m.default?.jsPDF ?? m.default) as JsPDFCtor)
  return _jsPdf
}

/** 懒加载 html2canvas */
async function getHtml2canvas(): Promise<Html2CanvasFn> {
  if (!_h2c) _h2c = import("html2canvas").then((m: any) => (m.default ?? m) as Html2CanvasFn)
  return _h2c
}
import { Invoice } from '@/hooks/useInvoices'
import { type InvoiceSettingsPreset } from '@/app/components/finance/invoice-management/InvoiceSettingsManager'
import { type ReportSettingsPreset } from '@/app/components/report/ReportSettingsManager'
import { type ReceiptSettingsPreset } from '@/app/components/finance/payment-management/ReceiptSettingsManager'
import { type PayslipSettingsPreset } from '@/app/components/report/PayslipSettingsManager'
import { StudentReport, ReportSubject } from '@/hooks/useStudentReports'
import { getSocsoEmployer, getEisContribution } from '@/lib/perkeso-rates'
import { scoreToGrade } from '@/lib/utils'
import { round2, sumLines, subtotalOf } from '@/lib/finance-calc'
import { invoiceView } from '@/lib/invoice-build'

// ── Enrichment（补习班）科目 ────────────────────────────────────────────────
// 以前这里写死了 57 个学生姓名 → 课程名的对照表（公开仓库里等于泄漏学生名单，
// 而且学生一转班就得改代码）。现在存在 students.enrichment_classes 字段，
// 由「学生档案」编辑，报告只负责显示。
export const resolveEnrichment = (_name?: string, enrichment?: string): string =>
  String(enrichment || '').trim()

// Enrichment 各科评价条目：把合并课程名拆成 [{subject, evaluation}]（供老师逐科写评价）
export const resolveEnrichmentSubjects = (_name?: string, enrichment?: string): { subject: string; evaluation: string }[] => {
  const merged = resolveEnrichment(undefined, enrichment)
  if (!merged) return []
  return merged.split(/[·,、]/).map(s => s.trim()).filter(Boolean)
    .map(subject => ({ subject, evaluation: '' }))
}

export type { InvoiceSettingsPreset } from '@/app/components/finance/invoice-management/InvoiceSettingsManager'
export type { ReceiptSettingsPreset } from '@/app/components/finance/payment-management/ReceiptSettingsManager'
export type { PayslipSettingsPreset } from '@/app/components/report/PayslipSettingsManager'

const getStatusText = (status: string): string => {
  const m: Record<string, string> = {
    draft: '草稿', issued: '已开具', sent: '已发送',
    pending: '待付款', overdue: '已逾期', paid: '已付款', cancelled: '已取消'
  }
  return m[status] || status
}

// ── Generate invoice HTML (same styling as preview) ──
export const generateInvoiceHTML = (invoice: Invoice, settings: InvoiceSettingsPreset): string => {
  // 明细/小计/总计一律走 lib/invoice-build 的 invoiceView（全站唯一出口）
  const { items, subtotal, total } = invoiceView(invoice as any)
  const statusText = getStatusText(invoice.status)
  const primaryColor = settings.primaryColor || '#1e40af'
  const secondaryColor = settings.secondaryColor || '#3b82f6'
  const accentColor = settings.accentColor || '#f59e0b'
  const schoolName = settings.schoolName || '智慧教育学校'

  return `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <title>发票 ${invoice.invoiceNumber}</title>
  <style>
    @page { margin: 0; size: A4; }
    * { margin: 0; padding: 0; box-sizing: border-box; }
    body {
      font-family: 'Microsoft YaHei', 'PingFang SC', 'Noto Sans SC', Arial, sans-serif;
      color: #1f2937;
      background: #fff;
      width: 794px;
      margin: 0 auto;
    }
    .invoice-wrapper {
      width: 100%;
      background: #fff;
      overflow: hidden;
    }
    .header {
      background: linear-gradient(135deg, ${primaryColor}, ${secondaryColor});
      color: #fff;
      padding: 32px 36px;
      display: flex;
      justify-content: space-between;
      align-items: center;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }
    .header-left { display: flex; align-items: center; gap: 20px; }
    .header-logo {
      width: 64px; height: 64px;
      background: rgba(255,255,255,0.2);
      border-radius: 12px;
      display: flex; align-items: center; justify-content: center;
      font-size: 28px; font-weight: bold; color: #fff;
      overflow: hidden;
      flex-shrink: 0;
    }
    .header-logo img { width: 100%; height: 100%; object-fit: contain; }
    .header-title h1 { font-size: 22px; font-weight: 700; letter-spacing: 1px; }
    .header-title p { font-size: 12px; opacity: 0.85; margin-top: 2px; }
    .header-badge {
      background: rgba(255,255,255,0.2);
      padding: 8px 20px;
      border-radius: 20px;
      font-size: 14px;
      font-weight: 600;
      border: 1px solid rgba(255,255,255,0.3);
      white-space: nowrap;
    }
    .body { padding: 28px 36px; position: relative; }
    .watermark {
      position: absolute;
      top: 50%; left: 50%;
      transform: translate(-50%, -50%) rotate(-30deg);
      font-size: 100px;
      font-weight: 900;
      color: ${primaryColor}0D;
      pointer-events: none;
      white-space: nowrap;
      z-index: 0;
    }
    .info-row {
      display: flex;
      justify-content: space-between;
      margin-bottom: 20px;
      gap: 24px;
      position: relative;
      z-index: 1;
    }
    .info-block { flex: 1; }
    .info-block h3 {
      font-size: 12px;
      text-transform: uppercase;
      color: #6b7280;
      letter-spacing: 1px;
      margin-bottom: 8px;
    }
    .info-block p { font-size: 14px; line-height: 1.6; color: #374151; }
    .info-block .highlight { font-size: 18px; font-weight: 700; color: ${primaryColor}; }
    .divider { border: none; border-top: 2px dashed #e5e7eb; margin: 16px 0; position: relative; z-index: 1; }
    .items-table { width: 100%; border-collapse: collapse; margin: 16px 0; position: relative; z-index: 1; }
    .items-table th {
      background: ${primaryColor}15;
      color: ${primaryColor};
      font-size: 12px;
      text-transform: uppercase;
      letter-spacing: 0.5px;
      padding: 12px 16px;
      text-align: left;
      border-bottom: 2px solid ${primaryColor}30;
    }
    .items-table th:last-child { text-align: right; }
    .items-table td {
      padding: 14px 16px;
      border-bottom: 1px solid #f3f4f6;
      font-size: 14px;
    }
    .items-table td:last-child { text-align: right; font-weight: 600; }
    .items-table tr:last-child td { border-bottom: none; }
    .totals {
      margin-top: 20px;
      padding-top: 16px;
      border-top: 2px solid #e5e7eb;
      position: relative;
      z-index: 1;
    }
    .total-line {
      display: flex; justify-content: flex-end; align-items: center;
      padding: 4px 0;
      font-size: 14px;
      color: #6b7280;
    }
    .total-line span:first-child { width: 120px; text-align: right; margin-right: 20px; }
    .total-line span:last-child { width: 120px; text-align: right; }
    .grand-total {
      display: flex; justify-content: flex-end; align-items: center;
      padding: 12px 0;
      font-size: 20px; font-weight: 700;
      color: ${primaryColor};
      border-top: 2px solid ${primaryColor};
      margin-top: 8px;
    }
    .grand-total span:first-child { width: 120px; text-align: right; margin-right: 20px; }
    .grand-total span:last-child { width: 120px; text-align: right; }
    .payment-info {
      margin-top: 24px;
      padding: 16px 20px;
      background: #f9fafb;
      border-radius: 8px;
      border-left: 4px solid ${accentColor};
      display: flex;
      gap: 40px;
      flex-wrap: wrap;
      position: relative;
      z-index: 1;
    }
    .payment-info h4 { font-size: 12px; color: #6b7280; margin-bottom: 4px; }
    .payment-info p { font-size: 14px; font-weight: 600; color: #374151; }
    .footer {
      margin-top: 24px;
      padding-top: 16px;
      border-top: 1px solid #e5e7eb;
      text-align: center;
      font-size: 12px;
      color: #9ca3af;
      line-height: 1.8;
      position: relative;
      z-index: 1;
    }
  </style>
</head>
<body>
  <div class="invoice-wrapper">
    <div class="header">
      <div class="header-left">
        <div class="header-logo">
          ${settings.schoolLogo ? `<img src="${settings.schoolLogo}" alt="logo" crossorigin="anonymous" />` : schoolName.charAt(0)}
        </div>
        <div class="header-title">
          <h1>${schoolName}</h1>
          <p>${settings.schoolNameEn || ''}</p>
        </div>
      </div>
      <div class="header-badge">发票 INVOICE</div>
    </div>

    <div class="body">
      <div class="watermark">${statusText}</div>

      <div class="info-row">
        <div class="info-block">
          <h3>发票号码 Invoice No</h3>
          <p class="highlight">${invoice.invoiceNumber}</p>
          <p style="margin-top:4px;font-size:12px;color:#9ca3af;">开具日期: ${invoice.issueDate}</p>
          <p style="font-size:12px;color:#9ca3af;">状态: ${statusText}</p>
        </div>
        <div class="info-block" style="text-align:right;">
          <h3>到期日期 Due Date</h3>
          <p class="highlight">${invoice.dueDate}</p>
        </div>
      </div>

      <div class="info-row">
        <div class="info-block">
          <h3>学生信息 Student</h3>
          <p><strong>${invoice.studentName}</strong> <span style="color:#6b7280;font-size:13px;">(${invoice.studentNumber || '-'})</span></p>
          <p>年级: ${invoice.studentGrade || '-'}</p>
        </div>
        <div class="info-block" style="text-align:right;">
          <h3>学校信息 School</h3>
          <p>${settings.schoolAddress || ''}</p>
          <p>${settings.schoolPhone || ''}</p>
          <p>${settings.schoolEmail || ''}</p>
        </div>
      </div>

      <hr class="divider" />

      <table class="items-table">
        <thead>
          <tr>
            <th>项目 Item</th>
            <th>金额 Amount (RM)</th>
          </tr>
        </thead>
        <tbody>
          ${items.map(item => `
          <tr>
            <td>${item.name}</td>
            <td>${(item.amount || 0).toFixed(2)}</td>
          </tr>`).join('')}
        </tbody>
      </table>

      <div class="totals">
        <div class="total-line">
          <span>小计 Subtotal</span>
          <span>RM ${subtotal.toFixed(2)}</span>
        </div>
        <div class="grand-total">
          <span>总计 Total</span>
          <span>RM ${total.toFixed(2)}</span>
        </div>
      </div>

      ${(invoice as any).latePaymentRule ? `
      <div style="margin-top:16px;padding:12px 16px;background:#fef2f2;border-radius:8px;border-left:4px solid #dc2626;font-size:12px;color:#991b1b;position:relative;z-index:1;">
        <strong>⚠️ 迟付款须知</strong><br/>
        ${(invoice as any).latePaymentRule}
      </div>` : ''}

      ${(settings.bankName || settings.bankAccount || settings.paymentTerms) ? `
      <div class="payment-info">
        ${(settings.bankName || settings.bankAccount) ? `
        <div>
          <h4>🏦 银行信息 Bank</h4>
          <p>${settings.bankName || ''}</p>
          ${settings.bankAccount ? `<p>账户: ${settings.bankAccount}</p>` : ''}
          ${settings.bankHolder ? `<p>户名: ${settings.bankHolder}</p>` : ''}
        </div>` : ''}
        ${settings.paymentTerms ? `
        <div>
          <h4>📝 付款须知</h4>
          <p>${settings.paymentTerms}</p>
        </div>` : ''}
      </div>` : ''}

      ${settings.receiptNote ? `
      <div style="margin-top:12px;padding:8px 12px;background:#fef3c7;border-radius:6px;font-size:12px;color:#92400e;position:relative;z-index:1;">
        📌 ${settings.receiptNote}
      </div>` : ''}

      <div class="footer">
        <p>${schoolName} ${settings.schoolAddress ? '| ' + settings.schoolAddress : ''}</p>
        ${settings.schoolPhone || settings.schoolEmail ? `<p>${settings.schoolPhone || ''} ${settings.schoolPhone && settings.schoolEmail ? '|' : ''} ${settings.schoolEmail || ''}</p>` : ''}
        ${settings.footerText ? `<p style="margin-top:6px;">${settings.footerText}</p>` : ''}
        ${settings.taxNumber ? `<p style="margin-top:4px;font-size:10px;color:#d1d5db;">税号: ${settings.taxNumber}</p>` : ''}
      </div>
    </div>
  </div>
</body>
</html>`
}

// ── PDF Generation: HTML → html2canvas → jsPDF ──
const A4_WIDTH_MM = 210
const A4_HEIGHT_MM = 297
const RENDER_WIDTH_PX = 794  // ~A4 width at 96dpi

// 位图输出格式（原先用 PNG，jsPDF 会写成未压缩 RGB，一张发票 ~10MB）
// 改 JPEG 后体积降至 1/20~1/40，A4@192dpi 下肉眼无差
const RASTER_MIME = 'image/jpeg' as const
const RASTER_QUALITY = 0.9
const RASTER_FORMAT = 'JPEG'

const generateInvoicePDFLegacy = async (invoice: Invoice, settings: InvoiceSettingsPreset): Promise<Blob> => {
  // 1. Generate HTML
  const html = generateInvoiceHTML(invoice, settings)

  // 2. Create hidden iframe to render full HTML document
  const iframe = document.createElement('iframe')
  iframe.style.position = 'fixed'
  iframe.style.left = '-9999px'
  iframe.style.top = '0'
  iframe.style.width = (RENDER_WIDTH_PX + 40) + 'px'
  iframe.style.height = '2000px'
  iframe.style.zIndex = '-1'
  document.body.appendChild(iframe)

  try {
    // Write HTML into iframe
    const iframeDoc = iframe.contentDocument || iframe.contentWindow!.document
    iframeDoc.open()
    iframeDoc.write(html)
    iframeDoc.close()

    // 3. Wait for fonts/images to load
    await new Promise((r) => setTimeout(r, 600))

    // 4. Capture the invoice-wrapper (not the body) to avoid centering offset
    const wrapper = iframeDoc.querySelector('.invoice-wrapper') as HTMLElement
    const canvas = await (await getHtml2canvas())(wrapper, {
      scale: 2,
      useCORS: true,
      allowTaint: true,
      backgroundColor: '#ffffff',
    })

    // 5. Calculate page dimensions
    const imgWidth = A4_WIDTH_MM
    const imgHeight = (canvas.height * imgWidth) / canvas.width
    const pageHeight = A4_HEIGHT_MM

    // 6. Create PDF - handle multi-page
    const pdf = new (await getJsPDF())('p', 'mm', 'a4')

    if (imgHeight <= pageHeight + 5) {
      // Single page
      pdf.addImage(canvas.toDataURL(RASTER_MIME, RASTER_QUALITY), RASTER_FORMAT, 0, 0, imgWidth, imgHeight)
    } else {
      // Multi-page: split canvas across pages
      let remainingHeight = canvas.height
      let srcY = 0
      let pageNum = 0

      while (remainingHeight > 0) {
        if (pageNum > 0) pdf.addPage()

        const srcH = Math.min(remainingHeight, Math.floor((pageHeight / imgHeight) * canvas.height))
        const pageCanvas = document.createElement('canvas')
        pageCanvas.width = canvas.width
        pageCanvas.height = srcH
        const ctx = pageCanvas.getContext('2d')!
        ctx.drawImage(canvas, 0, srcY, canvas.width, srcH, 0, 0, canvas.width, srcH)

        const pageImgData = pageCanvas.toDataURL(RASTER_MIME, RASTER_QUALITY)
        const pageImgH = (pageCanvas.height * imgWidth) / pageCanvas.width
        pdf.addImage(pageImgData, RASTER_FORMAT, 0, 0, imgWidth, pageImgH)

        srcY += srcH
        remainingHeight -= srcH
        pageNum++
      }
    }

    const blob = pdf.output('blob')
    return blob
  } finally {
    // Clean up
    if (iframe.parentNode) {
      document.body.removeChild(iframe)
    }
  }
}

// 发票 PDF：优先走服务端「真矢量」（文字可搜索/可复制/放大不糊），
// 失败或异常时自动回退到原来的整页截图方案 —— 保证开票流程永不因 PDF 挂掉。
export const generateInvoicePDF = async (invoice: Invoice, settings: InvoiceSettingsPreset): Promise<Blob> => {
  const html = generateInvoiceHTML(invoice, settings)
  try {
    const res = await fetch('/api/invoice/pdf-vector', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ html }),
    })
    if (!res.ok) throw new Error(`矢量接口返回 ${res.status}`)
    const buf = await res.arrayBuffer()
    const head = new TextDecoder().decode(buf.slice(0, 5))
    if (buf.byteLength < 1000 || head !== '%PDF-') throw new Error('矢量 PDF 内容异常')
    return new Blob([buf], { type: 'application/pdf' })
  } catch (e) {
    console.warn('[发票] 矢量 PDF 生成失败，回退截图方案：', e)
    return generateInvoicePDFLegacy(invoice, settings)
  }
}

export const downloadInvoicePDF = async (invoice: Invoice, settings: InvoiceSettingsPreset): Promise<void> => {
  try {
    const blob = await generateInvoicePDF(invoice, settings)
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = 'Invoice_' + invoice.invoiceNumber + '.pdf'
    document.body.appendChild(a)
    a.click()
    document.body.removeChild(a)
    setTimeout(() => URL.revokeObjectURL(url), 3000)
  } catch (e) {
    console.error('PDF download failed:', e)
    throw new Error('PDF download failed')
  }
}

// ── Receipt HTML Generation ──
export const generateReceiptHTML = (receipt: any, settings: ReceiptSettingsPreset, studentName: string): string => {
  const primaryColor = settings.primaryColor || '#1e40af'
  const secondaryColor = settings.secondaryColor || '#3b82f6'
  const accentColor = settings.accentColor || '#f59e0b'
  const schoolName = settings.schoolName || '智慧教育学校'
  const total = receipt.totalAmount || 0
  const statusText = receipt.status === 'issued' ? '已开具' : receipt.status === 'draft' ? '草稿' : receipt.status === 'cancelled' ? '已取消' : receipt.status

  const formatDate = (dateStr: string) => {
    if (!dateStr) return '-'
    try {
      const d = new Date(dateStr)
      return d.toLocaleDateString('zh-CN', { year: 'numeric', month: '2-digit', day: '2-digit' })
    } catch { return dateStr }
  }

  return `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <title>收据 ${receipt.receiptNumber}</title>
  <style>
    @page { margin: 0; size: A4; }
    * { margin: 0; padding: 0; box-sizing: border-box; }
    body {
      font-family: 'Microsoft YaHei', 'PingFang SC', 'Noto Sans SC', Arial, sans-serif;
      color: #1f2937;
      background: #fff;
      width: 794px;
      margin: 0 auto;
    }
    .receipt-wrapper {
      width: 100%;
      background: #fff;
      overflow: hidden;
    }
    .header {
      background: linear-gradient(135deg, ${primaryColor}, ${secondaryColor});
      color: #fff;
      padding: 32px 36px;
      display: flex;
      justify-content: space-between;
      align-items: center;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }
    .header-left { display: flex; align-items: center; gap: 20px; }
    .header-logo {
      width: 64px; height: 64px;
      background: rgba(255,255,255,0.2);
      border-radius: 12px;
      display: flex; align-items: center; justify-content: center;
      font-size: 28px; font-weight: bold; color: #fff;
      overflow: hidden;
      flex-shrink: 0;
    }
    .header-logo img { width: 100%; height: 100%; object-fit: contain; }
    .header-title h1 { font-size: 22px; font-weight: 700; letter-spacing: 1px; }
    .header-title p { font-size: 12px; opacity: 0.85; margin-top: 2px; }
    .header-badge {
      background: rgba(255,255,255,0.2);
      padding: 8px 20px;
      border-radius: 20px;
      font-size: 14px;
      font-weight: 600;
      border: 1px solid rgba(255,255,255,0.3);
      white-space: nowrap;
    }
    .body { padding: 28px 36px; }
    h2 {
      font-size: 16px;
      font-weight: 700;
      color: ${primaryColor};
      padding-bottom: 8px;
      border-bottom: 2px solid ${primaryColor}20;
      margin-top: 24px;
      margin-bottom: 16px;
    }
    h2:first-of-type { margin-top: 0; }
    .info-row {
      display: flex;
      justify-content: space-between;
      margin-bottom: 12px;
      gap: 24px;
    }
    .info-block { flex: 1; }
    .info-block h3 {
      font-size: 12px;
      text-transform: uppercase;
      color: #6b7280;
      letter-spacing: 1px;
      margin-bottom: 4px;
    }
    .info-block p { font-size: 14px; line-height: 1.6; color: #374151; }
    .info-block .highlight { font-size: 18px; font-weight: 700; color: ${primaryColor}; }
    .items-table { width: 100%; border-collapse: collapse; margin: 16px 0; }
    .items-table th {
      background: ${primaryColor}15;
      color: ${primaryColor};
      font-size: 12px;
      text-transform: uppercase;
      letter-spacing: 0.5px;
      padding: 12px 16px;
      text-align: left;
      border-bottom: 2px solid ${primaryColor}30;
    }
    .items-table th:last-child { text-align: right; }
    .items-table td {
      padding: 14px 16px;
      border-bottom: 1px solid #f3f4f6;
      font-size: 14px;
    }
    .items-table td:last-child { text-align: right; font-weight: 600; }
    .items-table tr:last-child td { border-bottom: none; }
    .grand-total {
      display: flex; justify-content: flex-end; align-items: center;
      padding: 12px 0;
      font-size: 20px; font-weight: 700;
      color: ${primaryColor};
      border-top: 2px solid ${primaryColor};
      margin-top: 8px;
    }
    .grand-total span:first-child { width: 120px; text-align: right; margin-right: 20px; }
    .grand-total span:last-child { width: 120px; text-align: right; }
    .footer {
      margin-top: 24px;
      padding-top: 16px;
      border-top: 1px solid #e5e7eb;
      text-align: center;
      font-size: 12px;
      color: #9ca3af;
      line-height: 1.8;
    }
    .notes {
      margin-top: 16px;
      padding: 12px 16px;
      background: #fef3c7;
      border-radius: 6px;
      font-size: 12px;
      color: #92400e;
    }
  </style>
</head>
<body>
  <div class="receipt-wrapper">
    <div class="header">
      <div class="header-left">
        <div class="header-logo">
          ${settings.schoolLogo ? `<img src="${settings.schoolLogo}" alt="logo" crossorigin="anonymous" />` : schoolName.charAt(0)}
        </div>
        <div class="header-title">
          <h1>${schoolName}</h1>
          <p>${settings.schoolNameEn || ''}</p>
        </div>
      </div>
      <div class="header-badge">收据 RECEIPT</div>
    </div>

    <div class="body">
      <h2>收据信息 Receipt Info</h2>

      <div class="info-row">
        <div class="info-block">
          <h3>收据号码 Receipt No</h3>
          <p class="highlight">${receipt.receiptNumber}</p>
        </div>
        <div class="info-block" style="text-align:right;">
          <h3>日期 Date</h3>
          <p class="highlight">${formatDate(receipt.receipt_date)}</p>
        </div>
      </div>

      <div class="info-row">
        <div class="info-block">
          <h3>学生 Student</h3>
          <p><strong>${studentName}</strong></p>
        </div>
        <div class="info-block" style="text-align:right;">
          <h3>状态 Status</h3>
          <p>${statusText}</p>
        </div>
      </div>

      <h2>付款明细 Payment Details</h2>

      <table class="items-table">
        <thead>
          <tr>
            <th>项目 Item</th>
            <th>金额 Amount (RM)</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td>学费付款 Tuition Payment</td>
            <td>${total.toFixed(2)}</td>
          </tr>
        </tbody>
      </table>

      <div class="grand-total">
        <span>合计 Total</span>
        <span>RM ${total.toFixed(2)}</span>
      </div>

      ${receipt.notes ? `<div class="notes">📌 ${receipt.notes}</div>` : ''}

      <div class="footer">
        <p>${schoolName} ${settings.schoolAddress ? '| ' + settings.schoolAddress : ''}</p>
        ${settings.schoolPhone || settings.schoolEmail ? `<p>${settings.schoolPhone || ''} ${settings.schoolPhone && settings.schoolEmail ? '|' : ''} ${settings.schoolEmail || ''}</p>` : ''}
        ${settings.footerText ? `<p style="margin-top:6px;">${settings.footerText}</p>` : ''}
        <p style="margin-top:6px;">此收据由 PJPC 系统自动生成</p>
      </div>
    </div>
  </div>
</body>
</html>`
}

// ── Receipt PDF Generation: HTML → html2canvas → jsPDF ──
export const generateReceiptPDF = async (receipt: any, settings: ReceiptSettingsPreset, studentName: string): Promise<Blob> => {
  const html = generateReceiptHTML(receipt, settings, studentName)

  const iframe = document.createElement('iframe')
  iframe.style.position = 'fixed'
  iframe.style.left = '-9999px'
  iframe.style.top = '0'
  iframe.style.width = (RENDER_WIDTH_PX + 40) + 'px'
  iframe.style.height = '2000px'
  iframe.style.zIndex = '-1'
  document.body.appendChild(iframe)

  try {
    const iframeDoc = iframe.contentDocument || iframe.contentWindow!.document
    iframeDoc.open()
    iframeDoc.write(html)
    iframeDoc.close()

    await new Promise((r) => setTimeout(r, 600))

    const wrapper = iframeDoc.querySelector('.receipt-wrapper') as HTMLElement
    const canvas = await (await getHtml2canvas())(wrapper, {
      scale: 2,
      useCORS: true,
      allowTaint: true,
      backgroundColor: '#ffffff',
    })

    const imgWidth = A4_WIDTH_MM
    const imgHeight = (canvas.height * imgWidth) / canvas.width
    const pageHeight = A4_HEIGHT_MM

    const pdf = new (await getJsPDF())('p', 'mm', 'a4')

    if (imgHeight <= pageHeight + 5) {
      pdf.addImage(canvas.toDataURL(RASTER_MIME, RASTER_QUALITY), RASTER_FORMAT, 0, 0, imgWidth, imgHeight)
    } else {
      let remainingHeight = canvas.height
      let srcY = 0
      let pageNum = 0
      while (remainingHeight > 0) {
        if (pageNum > 0) pdf.addPage()
        const srcH = Math.min(remainingHeight, Math.floor((pageHeight / imgHeight) * canvas.height))
        const pageCanvas = document.createElement('canvas')
        pageCanvas.width = canvas.width
        pageCanvas.height = srcH
        const ctx = pageCanvas.getContext('2d')!
        ctx.drawImage(canvas, 0, srcY, canvas.width, srcH, 0, 0, canvas.width, srcH)
        const pageImgData = pageCanvas.toDataURL(RASTER_MIME, RASTER_QUALITY)
        const pageImgH = (pageCanvas.height * imgWidth) / pageCanvas.width
        pdf.addImage(pageImgData, RASTER_FORMAT, 0, 0, imgWidth, pageImgH)
        srcY += srcH
        remainingHeight -= srcH
        pageNum++
      }
    }

    const blob = pdf.output('blob')
    return blob
  } finally {
    if (iframe.parentNode) {
      document.body.removeChild(iframe)
    }
  }
}

export const downloadReceiptPDF = async (receipt: any, settings: ReceiptSettingsPreset, studentName: string): Promise<void> => {
  try {
    const blob = await generateReceiptPDF(receipt, settings, studentName)
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = 'Receipt_' + receipt.receiptNumber + '.pdf'
    document.body.appendChild(a)
    a.click()
    document.body.removeChild(a)
    setTimeout(() => URL.revokeObjectURL(url), 3000)
  } catch (e) {
    console.error('Receipt PDF download failed:', e)
    throw new Error('Receipt PDF download failed')
  }
}

// ── Report Card HTML Generation ──
const scoreToEval = (score: number | null): string => {
  if (score === null || score === undefined) return "-"
  if (score >= 90) return "优秀"
  if (score >= 80) return "良好"
  if (score >= 60) return "及格"
  return "待加强"
}

const formatDate = (d: string) => {
  if (!d) return ""
  try {
    const date = new Date(d)
    return date.toLocaleDateString("zh-CN", { year: "numeric", month: "long", day: "numeric" })
  } catch { return d }
}

// English default content for the report body (shared: new-report prefill + PDF fallback)
export const REPORT_EN_DEFAULT = {
  growthMessage: 'Growth is not about being the best, but about being willing to keep trying and improving. {studentName}, keep going!',
  problems: ['Problem-solving in Science is not flexible enough and needs more thinking training.', 'Sometimes delays work, which affects its quality.', 'Reading is limited; the breadth of knowledge needs to be widened.'],
  improvements: ['Make a study plan to improve efficiency and reduce delay.', 'Do more practice and summarise problem-solving methods.', 'Read every day to broaden knowledge and keep reading notes.', 'Ask teachers or classmates promptly when facing problems.'],
  activities: ['Actively took part in activities organised by the centre.', 'Participated in class discussions and shared ideas.', 'Got along well with classmates and was helpful.'],
  goalAcademic: 'Work hard to improve results in all subjects and aim for the top of the class.',
  goalAbility: 'Take part in more activities to improve organisational and communication skills.',
  goalCharacter: 'Develop good learning and life habits and become an all-round student.',
  summary: 'This term I made progress in both studies and life, but also realised my weaknesses. I will hold myself to a higher standard and keep improving!',
}

export const generateReportHTML = (report: StudentReport, settings: ReportSettingsPreset, student?: { name?: string; student_id?: string; code?: string; dob?: string; grade?: string; avatar?: string }, options?: { hideGrowth?: boolean; lang?: 'zh' | 'en'; photoDataUrls?: Record<string, string>; pdfPageImages?: Record<string, string[]>; monthlyTests?: Array<{ subject: string; month: number; score: number }>; monthlyYear?: number }): string => {
  const color = settings.primaryColor || "#3b82f6"
  const lang: 'zh' | 'en' = options?.lang || ((report as any).language === 'en' ? 'en' : 'zh')
  const isEn = lang === 'en'
  const L = (zh: string, en: string) => isEn ? en : zh

  // ── English template support ──
  const EN_SUBJECT_NAMES: Record<string, string> = { '华文': 'Chinese', '国文': 'Bahasa Melayu', '英文': 'English', '科学': 'Science', '数学': 'Mathematics', '地理': 'Geography', '历史': 'History', '美术': 'Art', '音乐': 'Music', '体育': 'Physical Education', '道德': 'Moral Education' }
  const subjectLabel = (name: string) => isEn ? (EN_SUBJECT_NAMES[name] || name) : name

  // ⚠️ 学生自己的科目清单优先（老师可个别客制）；报告没有任何科目时才套用全站模板
  const presetSubjects: string[] = (settings as any).defaultSubjects || []
  const reportSubjectMap = new Map((report.subjects || []).map((s: any) => [s.name, s]))
  const subjects: any[] = (Array.isArray(report.subjects) && report.subjects.length > 0)
    ? report.subjects.map((rs: any) => ({
        name: rs.name,
        midterm: rs.midterm ?? null,
        final: rs.final ?? null,
        evaluation: rs.evaluation || (rs.final != null ? scoreToEval(rs.final) : ''),
      }))
    : presetSubjects.map(name => {
        const rs = reportSubjectMap.get(name)
        return { name, midterm: rs?.midterm ?? null, final: rs?.final ?? null, evaluation: rs?.evaluation || (rs?.final != null ? scoreToEval(rs.final) : '') }
      })

  // Compute averages
  const computeAvg = (key: 'midterm' | 'final') => {
    const scores = subjects.map(s => s[key]).filter(s => s !== null) as number[]
    if (scores.length === 0) return null
    return Math.round(scores.reduce((a, b) => a + b, 0) / scores.length * 10) / 10
  }
  const midtermAvg = computeAvg('midterm')
  const finalAvg = computeAvg('final')
  // ⚠️ 平均分 = 期末(final) 5科加起来除五（2026-09-28 用户要求）
  //    DB 的 overall_avg/final_avg 全是旧默认 0，`??` 不会兜底 0，所以直接按 final 现算
  const finalScoreList = subjects.map(s => s.final).filter((s: any) => s !== null && s !== undefined) as number[]
  const overallAvg = finalScoreList.length > 0
    ? Math.round(finalScoreList.reduce((a, b) => a + b, 0) / subjects.length * 10) / 10
    : null

  const subjectRows = subjects.map(subj => {
    const evalText = subj.evaluation || scoreToGrade(subj.final)
    const midGrade = subj.midterm != null ? scoreToGrade(subj.midterm) : null
    const finalGrade = subj.final != null ? scoreToGrade(subj.final) : null
    return `
      <tr>
        <td style="font-weight:600;color:#374151;">${subjectLabel(subj.name)}</td>
        <td style="text-align:center;">${subj.midterm ?? "—"}${midGrade ? ` <span class="grade-badge grade-${midGrade}">${midGrade}</span>` : ''}</td>
        <td style="text-align:center;">${subj.final ?? "—"}${finalGrade ? ` <span class="grade-badge grade-${finalGrade}">${finalGrade}</span>` : ''}</td>
        <td style="text-align:center;"><span class="eval-badge eval-grade">${evalText}</span></td>
      </tr>`
  }).join('')

  // ── 安亲班月测（每月自测，跟学校期中期末分开）──
  const monthlyData = (options?.monthlyTests || []).filter((r: any) => r && r.subject && r.score !== null && r.score !== undefined && Number.isFinite(Number(r.score)))
  let monthlySection = ''
  if (monthlyData.length > 0) {
    const monthSet = [...new Set(monthlyData.map((r: any) => Number(r.month)))].filter((m) => m >= 1 && m <= 12).sort((a, b) => a - b)
    const bySubject = new Map<string, Record<number, number>>()
    for (const r of monthlyData) {
      const m = bySubject.get(r.subject) || {}
      m[Number(r.month)] = Number(r.score)
      bySubject.set(r.subject, m)
    }
    const orderIdx = (name: string) => {
      const i = subjects.findIndex((x: any) => x.name === name)
      return i < 0 ? 99 : i
    }
    const rowNames = [...bySubject.keys()].sort((a, b) => orderIdx(a) - orderIdx(b))
    const cellColor = (v: number) => v >= 80 ? '#16a34a' : v >= 60 ? '#374151' : '#dc2626'
    const headCells = monthSet.map((m) => `<th style="font-size:11px;">${m}${L('月','')}</th>`).join('')
    const bodyRows = rowNames.map((name) => {
      const row = bySubject.get(name)!
      const vals = monthSet.map((m) => row[m]).filter((v) => v !== undefined)
      const avg = vals.length ? Math.round((vals.reduce((a, b) => a + b, 0) / vals.length) * 10) / 10 : null
      const tds = monthSet.map((m) => {
        const v = row[m]
        return `<td style="text-align:center;font-size:12px;color:${v === undefined ? '#9ca3af' : cellColor(v)};">${v === undefined ? '—' : v}</td>`
      }).join('')
      return `<tr><td style="font-weight:600;color:#374151;">${subjectLabel(name)}</td>${tds}<td style="text-align:center;font-weight:700;">${avg ?? '—'}</td></tr>`
    }).join('')
    const monthAvgCells = monthSet.map((m) => {
      const vals = monthlyData.filter((r: any) => Number(r.month) === m).map((r: any) => Number(r.score))
      const avg = vals.length ? Math.round((vals.reduce((a, b) => a + b, 0) / vals.length) * 10) / 10 : null
      return `<td style="text-align:center;font-size:12px;font-weight:600;color:#4b5563;">${avg ?? '—'}</td>`
    }).join('')
    const allVals = monthlyData.map((r: any) => Number(r.score))
    const grandAvg = allVals.length ? Math.round((allVals.reduce((a, b) => a + b, 0) / allVals.length) * 10) / 10 : null

    monthlySection = `
  <!-- Section 1b: Monthly tests (安亲班) -->
  <div class="card">
    <div class="section-label">📝 ${L('安亲班月测成绩', 'Tuition Centre Monthly Test')}<span style="font-size:11px;font-weight:400;color:#6b7280;margin-left:6px;">${options?.monthlyYear ? options.monthlyYear : ''} ${L('（安亲班每月自测，与学校期中期末分开）', '(centre-run monthly tests, separate from school exams)')}</span></div>
    <table>
      <tr><th>${L('学科','Subject')}</th>${headCells}<th style="font-size:11px;">${L('平均','Avg')}</th></tr>
      ${bodyRows}
      <tr><th style="background:#f9fafb;">${L('月均','Monthly Avg')}</th>${monthAvgCells}<th style="background:#f9fafb;text-align:center;">${grandAvg ?? '—'}</th></tr>
    </table>
  </div>
`
  }

  // Use preset content, fall back to report data
  const studentName = student?.name || ''
  // ⚠️ 正确优先级：本份报告自己的内容 > 模板默认值 > 代码内置默认
  //   （中文原先写反了：模板优先，导致老师在单个报告里改的"存在问题/改进措施"永远被模板覆盖）
  const growthMessage = isEn
    ? (report.growth_message || REPORT_EN_DEFAULT.growthMessage.replace('{studentName}', studentName))
    : ((report.growth_message || (settings as any).growthMessage || '').replace('{studentName}', studentName))
  const problems = isEn
    ? ((report.problems?.length ? report.problems : REPORT_EN_DEFAULT.problems))
    : ((report.problems?.length ? report.problems : ((settings as any).problems?.length ? (settings as any).problems : [])))
  const improvements = isEn
    ? ((report.improvements?.length ? report.improvements : REPORT_EN_DEFAULT.improvements))
    : ((report.improvements?.length ? report.improvements : ((settings as any).improvements?.length ? (settings as any).improvements : [])))
  const goalAcademic = isEn ? (report.future_goals_academic || REPORT_EN_DEFAULT.goalAcademic) : (report.future_goals_academic || (settings as any).futureGoalAcademic || '')
  const goalAbility = isEn ? (report.future_goals_ability || REPORT_EN_DEFAULT.goalAbility) : (report.future_goals_ability || (settings as any).futureGoalAbility || '')
  const goalCharacter = isEn ? (report.future_goals_character || REPORT_EN_DEFAULT.goalCharacter) : (report.future_goals_character || (settings as any).futureGoalCharacter || '')
  const summary = isEn ? (report.summary || REPORT_EN_DEFAULT.summary) : (report.summary || (settings as any).summary || '')

  const activitiesHTML = (report.activities || []).map(a =>
    `<li style="display:flex;align-items:flex-start;gap:8px;font-size:13px;color:#4b5563;margin-bottom:4px;">
      <span style="color:${color};flex-shrink:0;">✓</span>${a}
    </li>`
  ).join('')

  const problemsHTML = (problems || []).map((p: string) =>
    `<li style="display:flex;align-items:flex-start;gap:8px;font-size:13px;color:#4b5563;margin-bottom:4px;">
      <span style="color:#f97316;flex-shrink:0;">⚠</span>${p}
    </li>`
  ).join('')

  const improvementsHTML = (improvements || []).map((imp: string) =>
    `<li style="display:flex;align-items:flex-start;gap:8px;font-size:13px;color:#4b5563;margin-bottom:4px;">
      <span style="color:#22c55e;flex-shrink:0;">✓</span>${imp}
    </li>`
  ).join('')

  const age = student?.dob ? (() => {
    const birth = new Date(student.dob)
    const today = new Date()
    let age = today.getFullYear() - birth.getFullYear()
    const m = today.getMonth() - birth.getMonth()
    if (m < 0 || (m === 0 && today.getDate() < birth.getDate())) age--
    return age + (isEn ? " yrs old" : "岁")
  })() : "—"

  const logoBlock = (settings.schoolLogo || settings.schoolLogo2)
    ? `<div style="display:flex;justify-content:center;align-items:center;gap:10px;margin:0 auto 8px;">
        ${settings.schoolLogo ? `<div style="width:56px;height:56px;background:rgba(255,255,255,0.2);border-radius:10px;display:flex;align-items:center;justify-content:center;overflow:hidden;">
        <img src="${settings.schoolLogo}" alt="logo" style="width:100%;height:100%;object-fit:contain;" />
      </div>` : ''}
        ${settings.schoolLogo2 ? `<div style="width:56px;height:56px;background:rgba(255,255,255,0.2);border-radius:10px;display:flex;align-items:center;justify-content:center;overflow:hidden;">
        <img src="${settings.schoolLogo2}" alt="logo2" style="width:100%;height:100%;object-fit:contain;" />
      </div>` : ''}
      </div>`
    : ''

  return `<!DOCTYPE html>
<html>
<head><meta charset="utf-8"><title>${student?.name || "学生"} 报告</title>
<style>
  @page { margin: 0; size: A4; }
  * { margin: 0; padding: 0; box-sizing: border-box; }
  body {
    font-family: 'Microsoft YaHei','PingFang SC','Noto Sans SC',Arial,sans-serif;
    color:#374151; background:#fff; width:794px; margin:0 auto;
  }
  .report { width:100%; }
  .card {
    background:#fff; border-radius:12px; padding:20px 24px; margin-bottom:16px;
  }
  .header {
    background:linear-gradient(135deg,${color},${color}dd); color:#fff;
    padding:24px; text-align:center;
    -webkit-print-color-adjust: exact; print-color-adjust: exact;
  }
  .header h1 { font-size:24px; font-weight:700; }
  .header .school-name { font-size:14px; font-weight:600; opacity:0.9; margin-top:4px; }
  .header .subtitle { font-size:12px; opacity:0.75; margin-top:2px; }
  .section-label {
    background:${color}; color:#fff; padding:6px 14px; border-radius:8px;
    font-size:13px; font-weight:600; display:inline-flex; align-items:center; gap:6px; margin-bottom:12px;
    -webkit-print-color-adjust: exact; print-color-adjust: exact;
  }
  .section-label.orange { background:#f97316; }
  .section-label.green { background:#22c55e; }
  table { width:100%; border-collapse:collapse; margin:12px 0; }
  th {
    background:${color}15; color:${color};
    font-size:11px; text-transform:uppercase; padding:9px 12px; text-align:left;
    border-bottom:2px solid ${color}30;
    -webkit-print-color-adjust: exact; print-color-adjust: exact;
  }
  th:first-child { border-radius:8px 0 0 0; }
  th:last-child { border-radius:0 8px 0 0; }
  td { padding:10px 12px; border-bottom:1px solid #f3f4f6; font-size:13px; }
  tr:last-child td { border-bottom:none; }
  .eval-badge {
    display:inline-block; padding:2px 10px; border-radius:10px; font-size:11px; font-weight:600;
  }
  .eval-excellent { background:#d1fae5; color:#065f46; }
  .eval-good { background:#dbeafe; color:#1e40af; }
  .eval-pass { background:#fef3c7; color:#92400e; }
  .eval-fail { background:#fee2e2; color:#991b1b; }
  .eval-grade { background:#eef2ff; color:#3730a3; }
  .grade-badge {
    display:inline-block; min-width:20px; padding:1px 6px; border-radius:6px;
    font-size:10px; font-weight:700; text-align:center;
  }
  .grade-A { background:#dcfce7; color:#166534; }
  .grade-B { background:#dbeafe; color:#1e40af; }
  .grade-C { background:#fef9c3; color:#854d0e; }
  .grade-D { background:#ffedd5; color:#9a3412; }
  .grade-E { background:#fde68a; color:#92400e; }
  .grade-F { background:#fee2e2; color:#991b1b; }
  .stat-row { display:grid; grid-template-columns:repeat(3,1fr); gap:10px; margin-top:12px; }
  .stat {
    background:${color}; color:#fff; border-radius:10px; padding:14px; text-align:center;
    -webkit-print-color-adjust: exact; print-color-adjust: exact;
  }
  .stat .num { font-size:24px; font-weight:700; }
  .stat .label { font-size:10px; opacity:0.8; margin-top:2px; }
  .grid-2 { display:grid; grid-template-columns:1fr 1fr; gap:16px; }
  ul { list-style:none; padding:0; }
  .goal-box {
    background:#eff6ff; border:1px solid #bfdbfe; border-radius:10px; padding:14px;
  }
  .goal-box h4 { font-size:12px; font-weight:600; color:#1e40af; margin-bottom:6px; }
  .goal-box p { font-size:12px; color:#4b5563; line-height:1.5; }
  .footer {
    background:#374151; color:#fff; text-align:center; padding:12px;
    border-radius:12px; font-size:12px; font-weight:500;
    -webkit-print-color-adjust: exact; print-color-adjust: exact;
  }
  .growth-box {
    background:#eff6ff; border:1px solid #bfdbfe; border-radius:10px;
    padding:14px 16px; margin-top:12px; font-size:13px; color:#4b5563; line-height:1.6;
  }
  .student-info { display:flex; gap:16px; align-items:center; margin-bottom:4px; }
  .student-avatar {
    width:64px; height:64px; background:#e5e7eb; border-radius:10px;
    display:flex; align-items:center; justify-content:center;
    font-size:28px; color:#9ca3af; flex-shrink:0; overflow:hidden;
  }
  .student-avatar img { width:100%; height:100%; object-fit:cover; }
  .info-grid { font-size:13px; line-height:1.9; color:#4b5563; }
  .info-grid b { color:#1f2937; }
</style></head>
<body>
<div class="report">
  <div class="header">
    ${logoBlock}
    <h1>${isEn ? 'Student Report' : (settings.headerTitle || '学生报告')}</h1>
    ${settings.schoolName ? `<p class="school-name">${settings.schoolName}</p>` : ''}
    <p class="subtitle">${isEn ? '— All-Round Development · Healthy Growth · Pursuit of Excellence —' : (settings.headerSubtitle || '— 全面发展 · 健康成长 · 追求卓越 —')}</p>
  </div>

  <!-- Student Info -->
  <div class="card">
    <div class="student-info">
      <div class="student-avatar">
        ${student?.avatar ? `<img src="${student.avatar}" alt="" />` : '👤'}
      </div>
      <div class="info-grid">
        <b>${student?.name || "—"}</b><br/>
        ${L('编号','ID No.')}: ${student?.student_id || student?.code || "—"} · ${L('年级','Grade')}: ${student?.grade || "—"}<br/>
        ${L('年龄','Age')}: ${age}<br/>
        ${L('报告日期','Report Date')}: ${report.report_date ? formatDate(report.report_date) : "—"}
      </div>
    </div>
    ${(() => {
      // Hide growth message in iframe preview when editing (passed via options.hideGrowth)
      if (options?.hideGrowth) return ''
      // Show growth message only if growth section is enabled (or no sections config for backward compat)
      const secs = (settings.sections && settings.sections.length > 0) ? settings.sections : [{ id: "growth", type: "growth", enabled: true }]
      const growthSec = secs.find((s: any) => s.type === 'growth')
      if (!growthSec || !growthSec.enabled) return ''
      return growthMessage ? `
    <div class="growth-box">
      ❝ ${growthMessage} ❞
    </div>` : ''
    })()}
  </div>

  <!-- Section 1: Academic -->
  <div class="card">
    <div class="section-label">📚 ${L('一、学业表现','1. Academic Performance')}</div>
    <table>
      <tr><th>${L('学科','Subject')}</th><th>${L('期中','Midterm')}</th><th>${L('期末','Final')}</th><th>${L('评价','Evaluation')}</th></tr>
      ${subjectRows}
    </table>
    ${overallAvg !== null ? `
    <div class="stat-row">
      <div class="stat"><div class="num">${overallAvg}</div><div class="label">${L('平均分','Average Score')}</div></div>
      <div class="stat"><div class="num">${report.class_rank || "—"}</div><div class="label">${L('班级排名','Class Rank')}</div></div>
      <div class="stat"><div class="num">${report.improvement || "—"}</div><div class="label">${L('进步幅度','Improvement')}</div></div>
    </div>` : ''}
  </div>
${monthlySection}
  <!-- Section 2: Comprehensive -->
  <div class="card">
    <div class="section-label">⭐ ${L('二、综合素质','2. Overall Development')}</div>
    ${(report.activities || []).length > 0 ? `
    <p style="font-size:13px;font-weight:600;color:#4b5563;margin-bottom:4px;">${L('活动参与','Activities')}：</p>
    <ul>${activitiesHTML}</ul>` : ''}
    ${report.self_evaluation ? `
    <div style="margin-top:10px;">
      <p style="font-size:13px;font-weight:600;color:#4b5563;margin-bottom:4px;">${L('自我评价','Self-Evaluation')}：</p>
      <div style="background:#eff6ff;border:1px solid #bfdbfe;border-radius:8px;padding:10px 14px;font-size:13px;color:#4b5563;">${report.self_evaluation}</div>
    </div>` : ''}
    <div id="report-split"></div>
    ${report.teacher_comment ? `
    <div style="margin-top:10px;">
      <p style="font-size:13px;font-weight:600;color:#4b5563;margin-bottom:4px;">${L('老师评语',"Teacher's Comment")}：</p>
      <div style="background:#eff6ff;border:1px solid #bfdbfe;border-radius:8px;padding:10px 14px;font-size:13px;color:#4b5563;">${report.teacher_comment}</div>
    </div>` : ''}
    ${report.homework_comment ? `
    <div style="margin-top:10px;">
      <p style="font-size:13px;font-weight:600;color:#4b5563;margin-bottom:4px;">${L('功课班评语','Homework Class Comment')}：</p>
      <div style="background:#eef2ff;border:1px solid #c7d2fe;border-radius:8px;padding:10px 14px;font-size:13px;color:#4b5563;">${report.homework_comment}</div>
    </div>` : ''}
    ${(() => {
      // Enrichment Class：逐科显示。优先用报告的 enrichment[]；否则回退名单课程名
      const ecSubjects = Array.isArray(report.enrichment) && report.enrichment.length > 0
        ? report.enrichment
        : (report.enrichment_class || resolveEnrichment(student?.name, (student as any)?.enrichment_classes))
            .split(/[·,、]/)
            .map((s: string) => ({ subject: s.trim(), evaluation: '' }))
            .filter((o: any) => o.subject)
      if (!ecSubjects.length) return ''
      const ecRows = ecSubjects.map((ec: any) =>
        `<p style="margin:0;font-size:13px;color:#4b5563;line-height:1.6;"><b>${ec.subject}</b>${ec.evaluation ? ` — ${ec.evaluation}` : ''}</p>`
      ).join('')
      return `
    <div style="margin-top:10px;">
      <p style="font-size:13px;font-weight:600;color:#4b5563;margin-bottom:4px;">Enrichment Class：</p>
      <div style="background:#fef3c7;border:1px solid #fcd34d;border-radius:8px;padding:10px 14px;font-size:13px;color:#4b5563;">${ecRows}</div>
    </div>`
    })()}
    ${(() => {
      const photos = report.report_photos
        ? (Array.isArray(report.report_photos) ? report.report_photos : [report.report_photos])
        : []
      if (!photos.length) return ''
      const cid = "px7z29k647g5697"
      const imgs = photos.filter((fn: string) => !/\.pdf$/i.test(fn))
      const pdfs = photos.filter((fn: string) => /\.pdf$/i.test(fn))
      const photoImgs = imgs.map((fn, i) =>
        `<img src="/api/pocketbase-proxy/api/files/${cid}/${report.id}/${encodeURIComponent(fn)}" alt="report-photo-${i}" style="width:340px;height:255px;object-fit:contain;background:#f9fafb;border-radius:8px;border:1px solid #e5e7eb;" />`
      ).join('')
      const pdfRows = pdfs.map(fn => {
        const fileRow = `<div style="font-size:12px;color:#b91c1c;padding:4px 8px;background:#fef2f2;border:1px solid #fecaca;border-radius:6px;margin-bottom:6px;">PDF：${decodeURIComponent(String(fn))}</div>`
        // PDF 每一页的图（由 lib/pdf-raster.ts 在父层先渲染成 dataURL 才传进来）
        const pages = (options?.pdfPageImages || {})[String(fn)] || []
        if (!pages.length) return fileRow
        const pageImgs = pages.map((src: string, i: number) =>
          `<div style="display:flex;flex-direction:column;align-items:center;gap:2px;">
             <img src="${src}" alt="pdf-page-${i + 1}" style="width:340px;height:440px;object-fit:contain;background:#fff;border-radius:8px;border:1px solid #e5e7eb;" />
             <span style="font-size:10px;color:#9ca3af;">${L('第', 'p.')}${i + 1}${L('页', '')}${pages.length > 1 ? ' / ' + pages.length : ''}</span>
           </div>`).join('')
        return fileRow + `<div style="display:flex;flex-wrap:wrap;gap:8px;margin-bottom:8px;">${pageImgs}</div>`
      }).join('')
      return `
      <div style="margin-top:10px;">
        ${imgs.length ? `<p style="font-size:13px;font-weight:600;color:#4b5563;margin-bottom:4px;">${L('学习成果 / 活动照片','Work Photos')}：</p>
        <div style="display:flex;flex-wrap:wrap;gap:8px;">${photoImgs}</div>` : ''}
        ${pdfs.length ? `<p style="font-size:13px;font-weight:600;color:#4b5563;margin:8px 0 4px;">${L('附件 PDF','Attachments (PDF)')}：</p>${pdfRows}` : ''}
      </div>`
    })()}
  </div>

  <!-- 分页标记：homework class comment 之后强制第二页（PDF 生成时拆分用） -->
  <div id="report-split"></div>

  ${(() => {
    const secs = settings.sections && settings.sections.length > 0 ? settings.sections : [
      { id: "problems", type: "problems", title: "二、存在问题", enabled: true },
      { id: "improvements", type: "improvements", title: "三、改进措施与建议", enabled: true },
      { id: "goals", type: "goals", title: "四、未来目标", enabled: true },
      { id: "summary", type: "summary", title: "五、总结", enabled: false },
    ]
    // ⛔ 学生报告不显示「总结」（2026-09-28 用户要求）
    // ⛔ 4-6 年级报告不显示「存在问题」「改进措施」（2026-11-12 用户要求）
    const gRaw = String((student as any)?.grade || '').trim()
    const gNum = (() => {
      const m = gRaw.match(/(\d)/)
      if (m) return parseInt(m[1], 10)
      const cn: Record<string, number> = { '一': 1, '二': 2, '三': 3, '四': 4, '五': 5, '六': 6 }
      for (const k of Object.keys(cn)) if (gRaw.includes(k)) return cn[k]
      return 0
    })()
    const hidePI = gNum >= 4 && gNum <= 6
    return secs.filter((s: any) => s.enabled && s.type !== 'summary' && !(hidePI && (s.type === 'problems' || s.type === 'improvements'))).map((section: any) => {
      switch(section.type) {
        case 'problems':
          return `<div class="card">
            <div class="section-label orange">⚠ ${isEn ? 'Areas for Improvement' : section.title}</div>
            ${problems.length > 0 ? `<ul>${problemsHTML}</ul>` : '<p style="font-size:13px;color:#9ca3af;">暂无记录</p>'}
          </div>`
        case 'improvements':
          return `<div class="card">
            <div class="section-label green">✓ ${isEn ? 'Suggestions & Plans' : section.title}</div>
            ${improvements.length > 0 ? `<ul>${improvementsHTML}</ul>` : '<p style="font-size:13px;color:#9ca3af;">暂无记录</p>'}
          </div>`
        case 'goals':
          return `<div class="card">
            <div class="section-label" style="background:${color}">🏁 ${isEn ? 'Future Goals' : section.title}</div>
            <div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:12px;">
              <div class="goal-box">
                <h4>📖 ${L('学业提升','Academic Improvement')}</h4>
                <p>${goalAcademic || "提高各科成绩，争取进入班级前列。"}</p>
              </div>
              <div class="goal-box">
                <h4>🌟 ${L('综合能力','Overall Ability')}</h4>
                <p>${goalAbility || "积极参与更多课外活动，提升自己的组织和沟通能力。"}</p>
              </div>
              <div class="goal-box">
                <h4>💖 ${L('品格发展','Character Development')}</h4>
                <p>${goalCharacter || "培养良好的学习和生活习惯，做一个全面发展的学生。"}</p>
              </div>
            </div>
          </div>`
        case 'summary':
          return `<div class="card">
            <div class="section-label" style="background:${color}">📝 ${isEn ? 'Summary' : section.title}</div>
            <p style="font-size:13px;color:#4b5563;line-height:1.6;">${summary || "—"}</p>
          </div>`
        case 'text':
          if (!section.content) return ''
          return `<div class="card">
            <div class="section-label" style="background:${color}">📄 ${section.title}</div>
            <p style="font-size:13px;color:#4b5563;line-height:1.6;">${section.content}</p>
          </div>`
        default:
          return ''
      }
    }).join('')
  })()}

  <!-- Footer -->
  ${settings.schoolAddress || settings.schoolPhone ? `
  <div style="background:#f9fafb;border-radius:10px;padding:10px 16px;font-size:11px;color:#6b7280;text-align:center;margin-bottom:12px;">
    ${settings.schoolAddress || ''} ${settings.schoolAddress && settings.schoolPhone ? '·' : ''} ${settings.schoolPhone || ''}
  </div>` : ''}
  <div class="footer">${settings.footerText || L('自信自强 | 勤学善思 | 合作共进 | 全面发展','Confidence | Diligence | Cooperation | All-Round Development')}</div>
</div>
</body></html>`
}

// ── Report PDF Generation ──
export const generateReportPDF = async (report: StudentReport, settings: ReportSettingsPreset, student?: { name?: string; student_id?: string; code?: string; dob?: string; grade?: string; avatar?: string }, options?: { hideGrowth?: boolean; lang?: 'zh' | 'en'; pdfPageImages?: Record<string, string[]>; photoDataUrls?: Record<string, string>; monthlyTests?: Array<{ subject: string; month: number; score: number }>; monthlyYear?: number }): Promise<Blob> => {
  const html = generateReportHTML(report, settings, student, options)

  // Create hidden iframe to render full HTML
  const iframe = document.createElement('iframe')
  iframe.style.position = 'fixed'
  iframe.style.left = '-9999px'
  iframe.style.top = '0'
  iframe.style.width = '834px'
  iframe.style.height = '2000px'
  iframe.style.zIndex = '-1'
  document.body.appendChild(iframe)

  try {
    const iframeDoc = iframe.contentDocument || iframe.contentWindow!.document
    iframeDoc.open()
    iframeDoc.write(html)
    iframeDoc.close()

    // Wait for fonts/images to load
    await new Promise((r) => setTimeout(r, 600))

    const A4_WIDTH_MM = 210
    const A4_HEIGHT_MM = 297
    const pdf = new (await getJsPDF())('p', 'mm', 'a4')
    const imgWidth = A4_WIDTH_MM

    // 把 .report 从 #report-split 拆成两段：第一张 = 头部~homework comment，第二张 = 剩余
    const wrapper = iframeDoc.querySelector('.report') as HTMLElement || iframeDoc.body
    const split = iframeDoc.getElementById('report-split')

    const renderSegmentToPage = async (segmentEl: HTMLElement) => {
      const canvas = await (await getHtml2canvas())(segmentEl, {
        scale: 2,
        useCORS: true,
        allowTaint: true,
        backgroundColor: '#ffffff',
      })
      const imgHeight = (canvas.height * imgWidth) / canvas.width
      const pageHeight = A4_HEIGHT_MM

      if (imgHeight <= pageHeight + 5) {
        // Single page
        pdf.addImage(canvas.toDataURL(RASTER_MIME, RASTER_QUALITY), RASTER_FORMAT, 0, 0, imgWidth, imgHeight)
      } else {
        // Multi-page: split segment canvas across pages
        let remainingHeight = canvas.height
        let srcY = 0
        let pageNum = 0
        while (remainingHeight > 0) {
          if (pageNum > 0) pdf.addPage()
          const srcH = Math.min(remainingHeight, Math.floor((pageHeight / imgHeight) * canvas.height))
          const pageCanvas = document.createElement('canvas')
          pageCanvas.width = canvas.width
          pageCanvas.height = srcH
          const ctx = pageCanvas.getContext('2d')!
          ctx.drawImage(canvas, 0, srcY, canvas.width, srcH, 0, 0, canvas.width, srcH)
          const pageImgData = pageCanvas.toDataURL(RASTER_MIME, RASTER_QUALITY)
          const pageImgH = (pageCanvas.height * imgWidth) / pageCanvas.width
          pdf.addImage(pageImgData, RASTER_FORMAT, 0, 0, imgWidth, pageImgH)
          srcY += srcH
          remainingHeight -= srcH
          pageNum++
        }
      }
    }

    if (split) {
      // 拆多段：每段独立成页。取 wrapper 里所有 #report-split 作为断点
      const segments: HTMLElement[] = []
      let curSeg = iframeDoc.createElement('div')
      curSeg.className = 'report'
      segments.push(curSeg)

      const nodes = Array.from(wrapper.childNodes)
      for (const node of nodes) {
        if (node instanceof HTMLElement && node.id === 'report-split') {
          curSeg = iframeDoc.createElement('div')
          curSeg.className = 'report'
          segments.push(curSeg)
          continue
        }
        curSeg.appendChild(node)
      }

      for (const seg of segments) {
        wrapper.parentNode!.insertBefore(seg, wrapper)
      }
      if (wrapper.parentNode) wrapper.parentNode.removeChild(wrapper)

      for (let i = 0; i < segments.length; i++) {
        if (i > 0) pdf.addPage()
        await renderSegmentToPage(segments[i])
      }
    } else {
      // 无标记：保持原逻辑（整页截图 + 硬切）
      const canvas = await (await getHtml2canvas())(wrapper, {
        scale: 2,
        useCORS: true,
        allowTaint: true,
        backgroundColor: '#ffffff',
      })
      const imgHeight = (canvas.height * imgWidth) / canvas.width
      const pageHeight = A4_HEIGHT_MM

      if (imgHeight <= pageHeight + 5) {
        pdf.addImage(canvas.toDataURL(RASTER_MIME, RASTER_QUALITY), RASTER_FORMAT, 0, 0, imgWidth, imgHeight)
      } else {
        let remainingHeight = canvas.height
        let srcY = 0
        let pageNum = 0
        while (remainingHeight > 0) {
          if (pageNum > 0) pdf.addPage()
          const srcH = Math.min(remainingHeight, Math.floor((pageHeight / imgHeight) * canvas.height))
          const pageCanvas = document.createElement('canvas')
          pageCanvas.width = canvas.width
          pageCanvas.height = srcH
          const ctx = pageCanvas.getContext('2d')!
          ctx.drawImage(canvas, 0, srcY, canvas.width, srcH, 0, 0, canvas.width, srcH)
          const pageImgData = pageCanvas.toDataURL(RASTER_MIME, RASTER_QUALITY)
          const pageImgH = (pageCanvas.height * imgWidth) / pageCanvas.width
          pdf.addImage(pageImgData, RASTER_FORMAT, 0, 0, imgWidth, pageImgH)
          srcY += srcH
          remainingHeight -= srcH
          pageNum++
        }
      }
    }

    const blob = pdf.output('blob')
    return blob
  } finally {
    if (iframe.parentNode) {
      document.body.removeChild(iframe)
    }
  }
}

export const downloadReportPDF = async (report: StudentReport, settings: ReportSettingsPreset, student?: { name?: string; student_id?: string; code?: string; dob?: string; grade?: string; avatar?: string }, options?: { hideGrowth?: boolean; lang?: 'zh' | 'en'; pdfPageImages?: Record<string, string[]>; photoDataUrls?: Record<string, string>; monthlyTests?: Array<{ subject: string; month: number; score: number }>; monthlyYear?: number }): Promise<void> => {
  try {
    const blob = await generateReportPDF(report, settings, student, options)
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = 'Report_' + (student?.name || 'Student') + '.pdf'
    document.body.appendChild(a)
    a.click()
    document.body.removeChild(a)
    setTimeout(() => URL.revokeObjectURL(url), 3000)
  } catch (e) {
    console.error('Report PDF download failed:', e)
    throw new Error('Report PDF download failed')
  }
}

// ── Payslip / Salary PDF Generation ──

interface PayslipRecord {
  id?: string
  payslip_no?: string
  teacher_id?: string
  salary_period?: string
  year: number
  month: number
  base_salary: number
  overtime_pay: number
  allowances: number
  gross_salary: number
  epf_deduction: number
  epf_employer?: number
  socso_employer?: number
  eis_employer?: number
  socso_deduction: number
  eis_deduction: number
  tax_deduction: number
  other_deductions: number
  net_salary: number
  bonus?: number
  commission?: number
  allowance_fixed?: number
  allowance_transport?: number
  allowance_meal?: number
  allowance_other?: number
  allowance_travel?: number
  custom_bonuses?: { name: string; amount: number }[]
  status?: string
  payment_date?: string
  payment_method?: string
  bank_reference?: string
  notes?: string
}

const MONTH_NAMES = ['一月', '二月', '三月', '四月', '五月', '六月', '七月', '八月', '九月', '十月', '十一月', '十二月']

const renderItems = (
  title: string,
  items: { name: string; amount: number; taxable: boolean }[] | undefined,
  tagLabel: (item: any) => string
): string => {
  if (!items || items.length === 0) return ''
  const total = items.reduce((s: number, i: any) => s + (i.amount || 0), 0)
  const rows = items.map((item: any) => `<tr>
    <td style="padding-left:24px;">└ ${item.name || '—'} ${tagLabel(item)}</td>
    <td>${(item.amount || 0).toFixed(2)}</td>
  </tr>`).join('')
  return `<tr class="total-row">
    <td>${title}</td>
    <td><strong>${total.toFixed(2)}</strong></td>
  </tr>${rows}`
}

export const generatePayslipHTML = (
  record: PayslipRecord,
  settings: PayslipSettingsPreset,
  teacherName: string,
  teacherInfo?: { epfNo?: number | string; socsoNo?: number | string; bankName?: string; bankAccountNo?: number | string }
): string => {
  const primaryColor = settings.primaryColor || '#1e40af'
  const secondaryColor = settings.secondaryColor || '#3b82f6'
  const accentColor = settings.accentColor || '#f59e0b'
  const schoolName = settings.schoolName || '智慧教育学校'

  const monthName = MONTH_NAMES[(record.month || 1) - 1] || `${record.month}月`
  const totalDeductions = (record.epf_deduction || 0) + (record.socso_deduction || 0) + (record.eis_deduction || 0) + (record.tax_deduction || 0) + (record.other_deductions || 0)

  return `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <title>薪资单 ${teacherName} ${record.year}年${monthName}</title>
  <style>
    @page { margin: 0; size: A4; }
    * { margin: 0; padding: 0; box-sizing: border-box; }
    body {
      font-family: 'Microsoft YaHei', 'PingFang SC', 'Noto Sans SC', Arial, sans-serif;
      color: #1f2937;
      background: #fff;
      width: 794px;
      margin: 0 auto;
    }
    .payslip-wrapper { width: 100%; background: #fff; overflow: hidden; }
    .header {
      background: linear-gradient(135deg, ${primaryColor}, ${secondaryColor});
      color: #fff;
      padding: 32px 36px;
      display: flex;
      justify-content: space-between;
      align-items: center;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }
    .header-title h1 { font-size: 22px; font-weight: 700; letter-spacing: 1px; }
    .header-title p { font-size: 12px; opacity: 0.85; margin-top: 2px; }
    .header-badge {
      background: rgba(255,255,255,0.2);
      padding: 8px 20px;
      border-radius: 20px;
      font-size: 14px;
      font-weight: 600;
      border: 1px solid rgba(255,255,255,0.3);
      white-space: nowrap;
    }
    .body { padding: 28px 36px; position: relative; }
    .info-row { display: flex; justify-content: space-between; margin-bottom: 20px; gap: 24px; }
    .info-block { flex: 1; }
    .info-block h3 {
      font-size: 12px; text-transform: uppercase; color: #6b7280;
      letter-spacing: 1px; margin-bottom: 8px;
    }
    .info-block p { font-size: 14px; line-height: 1.6; color: #374151; }
    .info-block .highlight { font-size: 18px; font-weight: 700; color: ${primaryColor}; }
    .divider { border: none; border-top: 2px dashed #e5e7eb; margin: 16px 0; }
    .section-title {
      font-size: 15px; font-weight: 700; color: ${primaryColor};
      padding: 8px 0; margin-bottom: 12px;
      border-bottom: 2px solid ${primaryColor}30;
    }
    .items-table { width: 100%; border-collapse: collapse; margin: 12px 0; }
    .items-table th {
      background: ${primaryColor}15; color: ${primaryColor};
      font-size: 12px; text-transform: uppercase; letter-spacing: 0.5px;
      padding: 10px 16px; text-align: left;
      border-bottom: 2px solid ${primaryColor}30;
      -webkit-print-color-adjust: exact; print-color-adjust: exact;
    }
    .items-table th:last-child { text-align: right; }
    .items-table td { padding: 12px 16px; border-bottom: 1px solid #f3f4f6; font-size: 14px; }
    .items-table td:last-child { text-align: right; font-weight: 600; }
    .items-table tr:last-child td { border-bottom: none; }
    .total-row td {
      border-top: 2px solid ${primaryColor};
      font-weight: 700; font-size: 15px; color: ${primaryColor};
      padding: 12px 16px;
    }
    .net-salary-row td {
      border-top: 2px solid ${primaryColor};
      background: ${primaryColor}10;
      font-weight: 800; font-size: 18px; color: ${primaryColor};
      padding: 14px 16px;
      -webkit-print-color-adjust: exact; print-color-adjust: exact;
    }
    .net-salary-row td:last-child { color: ${primaryColor}; font-size: 20px; }
    .deductions-table { width: 100%; border-collapse: collapse; margin: 12px 0; }
    .deductions-table th {
      background: #dc262615; color: #dc2626;
      font-size: 12px; text-transform: uppercase; letter-spacing: 0.5px;
      padding: 10px 16px; text-align: left;
      border-bottom: 2px solid #dc262630;
      -webkit-print-color-adjust: exact; print-color-adjust: exact;
    }
    .deductions-table th:last-child { text-align: right; }
    .deductions-table td { padding: 12px 16px; border-bottom: 1px solid #f3f4f6; font-size: 14px; }
    .deductions-table td:last-child { text-align: right; font-weight: 600; }
    .deductions-table tr:last-child td { border-bottom: none; }
    .deductions-total td {
      border-top: 2px solid #dc2626;
      font-weight: 700; font-size: 15px; color: #dc2626;
      padding: 12px 16px;
    }
    .payment-info {
      margin-top: 24px; padding: 16px 20px;
      background: #f9fafb; border-radius: 8px;
      border-left: 4px solid ${accentColor};
      display: flex; gap: 40px; flex-wrap: wrap;
    }
    .payment-info h4 { font-size: 12px; color: #6b7280; margin-bottom: 4px; }
    .payment-info p { font-size: 14px; font-weight: 600; color: #374151; }
    .footer {
      margin-top: 24px; padding-top: 16px;
      border-top: 1px solid #e5e7eb;
      text-align: center; font-size: 12px; color: #9ca3af; line-height: 1.8;
    }
  </style>
</head>
<body>
  <div class="payslip-wrapper">
    <div class="header">
      <div style="display:flex;align-items:center;gap:20px;">
        <div style="width:64px;height:64px;background:rgba(255,255,255,0.2);border-radius:12px;display:flex;align-items:center;justify-content:center;font-size:28px;font-weight:bold;color:#fff;overflow:hidden;flex-shrink:0;">
          ${settings.schoolLogo ? `<img src="${settings.schoolLogo}" alt="logo" style="width:100%;height:100%;object-fit:contain;" crossorigin="anonymous" />` : schoolName.charAt(0)}
        </div>
        <div>
          <h1 style="font-size:22px;font-weight:700;letter-spacing:1px;">${schoolName}</h1>
          <p style="font-size:12px;opacity:0.85;margin-top:2px;">${settings.schoolNameEn || '智慧教育 · 卓越未来'}</p>
        </div>
      </div>
      <div style="background:rgba(255,255,255,0.2);padding:8px 20px;border-radius:20px;font-size:14px;font-weight:600;border:1px solid rgba(255,255,255,0.3);white-space:nowrap;">
        ${record.payslip_no ? `<div style="font-size:10px;opacity:0.8;text-align:center;">No.</div><div>${record.payslip_no}</div>` : 'PAYSLIP / 薪资单'}
      </div>
    </div>

    <div class="body">
      <div class="info-row">
        <div class="info-block">
          <h3>教师信息 Teacher</h3>
          <p class="highlight">${teacherName}</p>
          ${teacherInfo ? `
          <div style="margin-top:6px;font-size:11px;color:#6b7280;line-height:1.6;">
            ${teacherInfo.epfNo ? `<span style="margin-right:12px;">EPF: ${teacherInfo.epfNo}</span>` : ''}
            ${teacherInfo.socsoNo ? `<span style="margin-right:12px;">SOCSO: ${teacherInfo.socsoNo}</span>` : ''}
            ${teacherInfo.bankName ? `<br/>银行: ${teacherInfo.bankName}` : ''}
            ${teacherInfo.bankAccountNo ? ` · ${teacherInfo.bankAccountNo}` : ''}
          </div>` : ''}
        </div>
        <div class="info-block" style="text-align:right;">
          <h3>公司信息 Company</h3>
          <div style="font-size:11px;color:#6b7280;line-height:1.6;">
            ${settings.companyRegNo ? `<span>SSM: ${settings.companyRegNo}</span><br/>` : ''}
            ${settings.employerEpfNo ? `<span>EPF Majikan: ${settings.employerEpfNo}</span><br/>` : ''}
            ${settings.employerSocsoNo ? `<span>PERKESO: ${settings.employerSocsoNo}</span>` : ''}
          </div>
        </div>
        <div class="info-block" style="text-align:right;">
          <h3>薪资期间 Period</h3>
          <p class="highlight">${record.year}年 ${monthName}</p>
          ${record.payment_date ? `<p style="font-size:11px;color:#374151;margin-top:3px;">发薪日: ${String(record.payment_date).slice(0, 10)}</p>` : ''}
        </div>
      </div>

      <hr class="divider" />

      <div class="section-title">💰 薪资构成 Salary Breakdown</div>
      <table class="items-table">
        <thead>
          <tr>
            <th>项目 Item</th>
            <th>金额 Amount (RM)</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td>基本薪资 Base Salary</td>
            <td>${(record.base_salary || 0).toFixed(2)}</td>
          </tr>
          ${(() => {
            // 时薪制：底薪是 0，薪资单上只有 1060 看不出怎么算的 —— 把工时×时薪写出来
            const hrs = Number((record as any).hours_worked) || 0
            const base = Number(record.base_salary) || 0
            if (!(hrs > 0) || base > 0) return ''
            const rate = (Number(record.gross_salary) || 0) / hrs
            return `<tr><td>工时 × 时薪 Hours × Rate</td><td>${hrs} h × RM ${rate.toFixed(2)}</td></tr>`
          })()}
          ${renderItems(
            '津贴 Allowances',
            ((record as any).allowance_items || []).filter((a: any) => a.taxable !== false),
            () => ''
          )}
          ${record.overtime_pay ? `<tr>
            <td>加班费 Overtime Pay</td>
            <td>${(record.overtime_pay || 0).toFixed(2)}</td>
          </tr>` : ''}
          ${record.commission ? `<tr>
            <td>佣金 Commission</td>
            <td>${(record.commission || 0).toFixed(2)}</td>
          </tr>` : ''}
          <tr class="total-row">
            <td>总薪资 Gross Salary</td>
            <td>${(record.gross_salary || 0).toFixed(2)}</td>
          </tr>
        </tbody>
      </table>

      <div style="display:flex; gap:16px;">
        ${(() => {
          const showEmp = settings.showEmployerEPF
          const gross = record.gross_salary || 0
          // 雇主缴纳照记录里的数字，不拿 13% 兜底 —— 时薪的雇主缴纳就是 0
          const empEPF = Number(record.epf_employer) || 0
          const empSOCSO = Number((record as any).socso_employer) || 0
          const empEIS = Number((record as any).eis_employer) || 0
          const empTotal = empEPF + empSOCSO + empEIS
          const empHtml = showEmp && empTotal > 0
            ? '<div style="flex:1;">' +
              '<div class="section-title" style="color:#059669;border-bottom-color:#05966930;">🏢 雇主缴纳 Employer</div>' +
              '<table class="items-table" style="width:100%;"><tbody>' +
              '<tr><td>EPF 雇主公积 (Employer)</td><td>' + empEPF.toFixed(2) + '</td></tr>' +
              '<tr><td>SOCSO 雇主社保 (Employer)</td><td>' + empSOCSO.toFixed(2) + '</td></tr>' +
              '<tr><td>EIS 雇主就业险 (Employer)</td><td>' + empEIS.toFixed(2) + '</td></tr>' +
              '<tr class="total-row"><td>雇主缴纳总计 Total Employer</td><td>' + empTotal.toFixed(2) + '</td></tr>' +
              '</tbody></table></div>'
            : ''
          const dedHtml = '<div style="flex:1;">' +
            '<div class="section-title" style="color:#dc2626;border-bottom-color:#dc262630;">📋 扣款 Deductions</div>' +
            '<table class="deductions-table" style="width:100%;"><tbody>' +
            ((record.epf_deduction || 0) > 0 ? '<tr><td>EPF 雇员 (Employee)</td><td>' + (record.epf_deduction || 0).toFixed(2) + '</td></tr>' : '') +
            ((record.socso_deduction || 0) > 0 ? '<tr><td>SOCSO 社会保险</td><td>' + (record.socso_deduction || 0).toFixed(2) + '</td></tr>' : '') +
            ((record.eis_deduction || 0) > 0 ? '<tr><td>EIS 就业保险</td><td>' + (record.eis_deduction || 0).toFixed(2) + '</td></tr>' : '') +
            ((record.tax_deduction || 0) > 0 ? '<tr><td>PCB 预扣税 Tax</td><td>' + (record.tax_deduction || 0).toFixed(2) + '</td></tr>' : '') +
            (record.other_deductions ? '<tr><td>其他扣款 Other</td><td>' + (record.other_deductions || 0).toFixed(2) + '</td></tr>' : '') +
            '<tr class="deductions-total"><td>扣款总计 Total Deductions</td><td>' + totalDeductions.toFixed(2) + '</td></tr>' +
            '</tbody></table></div>'
          return empHtml + dedHtml + '</div>'
        })()}
      </div>

      <table class="items-table">
        <tbody>
          <tr class="net-salary-row">
            <td>💰 净薪资 Net Salary</td>
            <td style="font-size:16px;">RM ${(record.net_salary || 0).toFixed(2)}</td>
          </tr>
          ${(() => {
            const ai = (record as any).allowance_items || []
            const bi = (record as any).bonus_items || []
            const nonTaxAllowances = ai.filter((a: any) => a.taxable === false)
            const totalNonTax = nonTaxAllowances.reduce((s: number, a: any) => s + (a.amount || 0), 0)
            const totalBonus = bi.reduce((s: number, b: any) => s + (b.amount || 0), 0)
            const extra = totalNonTax + totalBonus
            if (extra === 0) return ''
            let html = ''
            if (nonTaxAllowances.length > 0) {
              html += `<tr class="total-row"><td>加项津贴 Extra Allowances</td><td><strong>${totalNonTax.toFixed(2)}</strong></td></tr>`
              for (const a of nonTaxAllowances)
                html += `<tr><td style="padding-left:24px;">└ ${a.name || '—'}</td><td>${(a.amount || 0).toFixed(2)}</td></tr>`
            }
            if (bi.length > 0) {
              html += `<tr class="total-row"><td>加项奖金 Extra Bonus</td><td><strong>${totalBonus.toFixed(2)}</strong></td></tr>`
              for (const b of bi)
                html += `<tr><td style="padding-left:24px;">└ ${b.name || '—'}</td><td>${(b.amount || 0).toFixed(2)}</td></tr>`
            }
            return html
          })()}
          <tr class="net-salary-row">
            <td style="font-weight:bold;font-size:20px;">💰 Total 总计</td>
            <td style="font-weight:bold;font-size:20px;">RM ${(() => {
              const ai = (record as any).allowance_items || []
              const bi = (record as any).bonus_items || []
              let extra = 0
              for (const a of ai) { if (a.taxable === false) extra += a.amount || 0 }
              for (const b of bi) { extra += b.amount || 0 }
              return ((record.net_salary || 0) + extra).toFixed(2)
            })()}</td>
          </tr>
        </tbody>
      </table>

      ${record.payment_method ? `
      <div class="payment-info">
        <div>
          <h4>🏦 发放方式 Payment Method</h4>
          <p>${record.payment_method}</p>
        </div>
      </div>` : ''}

      ${record.notes ? `
      <div style="margin-top:12px;padding:8px 12px;background:#fef3c7;border-radius:6px;font-size:12px;color:#92400e;">
        📌 备注: ${record.notes}
      </div>` : ''}

      <div class="footer">
        <p>${schoolName} | 薪资单 Payslip</p>
        ${settings.schoolAddress ? `<p>${settings.schoolAddress} | ${settings.schoolPhone || ''}</p>` : ''}
        ${settings.footerText ? `<p style="margin-top:6px;">${settings.footerText}</p>` : ''}
        <p style="margin-top:4px;font-size:10px;color:#d1d5db;">本薪资单为内部文件，请妥善保管 · This payslip is an internal document</p>
      </div>
    </div>
  </div>
</body>
</html>`
}

export const generatePayslipPDF = async (
  record: PayslipRecord,
  settings: PayslipSettingsPreset,
  teacherName: string,
  teacherInfo?: { epfNo?: number | string; socsoNo?: number | string; bankName?: string; bankAccountNo?: number | string }
): Promise<Blob> => {
  const html = generatePayslipHTML(record, settings, teacherName, teacherInfo)

  const iframe = document.createElement('iframe')
  iframe.style.position = 'fixed'
  iframe.style.left = '-9999px'
  iframe.style.top = '0'
  iframe.style.width = '834px'
  iframe.style.height = '2000px'
  iframe.style.zIndex = '-1'
  document.body.appendChild(iframe)

  try {
    const iframeDoc = iframe.contentDocument || iframe.contentWindow!.document
    iframeDoc.open()
    iframeDoc.write(html)
    iframeDoc.close()

    await new Promise((r) => setTimeout(r, 600))

    const wrapper = iframeDoc.querySelector('.payslip-wrapper') as HTMLElement
    const canvas = await (await getHtml2canvas())(wrapper, {
      scale: 2,
      useCORS: true,
      allowTaint: true,
      backgroundColor: '#ffffff',
    })

    const A4_WIDTH_MM = 210
    const A4_HEIGHT_MM = 297
    const imgWidth = A4_WIDTH_MM
    const imgHeight = (canvas.height * imgWidth) / canvas.width
    const pageHeight = A4_HEIGHT_MM

    const pdf = new (await getJsPDF())('p', 'mm', 'a4')

    if (imgHeight <= pageHeight + 5) {
      pdf.addImage(canvas.toDataURL(RASTER_MIME, RASTER_QUALITY), RASTER_FORMAT, 0, 0, imgWidth, imgHeight)
    } else {
      let remainingHeight = canvas.height
      let srcY = 0
      let pageNum = 0
      while (remainingHeight > 0) {
        if (pageNum > 0) pdf.addPage()
        const srcH = Math.min(remainingHeight, Math.floor((pageHeight / imgHeight) * canvas.height))
        const pageCanvas = document.createElement('canvas')
        pageCanvas.width = canvas.width
        pageCanvas.height = srcH
        const ctx = pageCanvas.getContext('2d')!
        ctx.drawImage(canvas, 0, srcY, canvas.width, srcH, 0, 0, canvas.width, srcH)
        const pageImgData = pageCanvas.toDataURL(RASTER_MIME, RASTER_QUALITY)
        const pageImgH = (pageCanvas.height * imgWidth) / pageCanvas.width
        pdf.addImage(pageImgData, RASTER_FORMAT, 0, 0, imgWidth, pageImgH)
        srcY += srcH
        remainingHeight -= srcH
        pageNum++
      }
    }

    return pdf.output('blob')
  } finally {
    if (iframe.parentNode) {
      document.body.removeChild(iframe)
    }
  }
}

export const downloadPayslipPDF = async (
  record: PayslipRecord,
  settings: PayslipSettingsPreset,
  teacherName: string,
  teacherInfo?: { epfNo?: number | string; socsoNo?: number | string; bankName?: string; bankAccountNo?: number | string }
): Promise<void> => {
  try {
    const blob = await generatePayslipPDF(record, settings, teacherName, teacherInfo)
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `Payslip_${teacherName.replace(/\\s+/g, '_')}_${record.year}_${record.month}.pdf`
    document.body.appendChild(a)
    a.click()
    document.body.removeChild(a)
    setTimeout(() => URL.revokeObjectURL(url), 3000)
  } catch (e) {
    console.error('Payslip PDF download failed:', e)
    throw new Error('Payslip PDF download failed')
  }
}

export const printReportPDF = async (report: StudentReport, settings: ReportSettingsPreset, student?: { name?: string; student_id?: string; code?: string; dob?: string; grade?: string; avatar?: string }): Promise<void> => {
  try {
    const blob = await generateReportPDF(report, settings, student)
    const url = URL.createObjectURL(blob)
    const w = window.open(url, '_blank')
    if (w) {
      w.onload = () => {
        w.print()
        setTimeout(() => {
          w.close()
          URL.revokeObjectURL(url)
        }, 1000)
      }
    }
  } catch (e) {
    console.error('Report PDF print failed:', e)
    throw new Error('Report PDF print failed')
  }
}

export const printInvoicePDF = async (invoice: Invoice, settings: InvoiceSettingsPreset): Promise<void> => {
  try {
    const blob = await generateInvoicePDF(invoice, settings)
    const url = URL.createObjectURL(blob)
    const w = window.open(url, '_blank')
    if (w) {
      w.onload = () => {
        w.print()
        setTimeout(() => {
          w.close()
          URL.revokeObjectURL(url)
        }, 1000)
      }
    }
  } catch (e) {
    console.error('PDF print failed:', e)
    throw new Error('PDF print failed')
  }
}
