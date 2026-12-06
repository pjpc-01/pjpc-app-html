import { NextRequest, NextResponse } from 'next/server'
import { requireRoles } from '@/lib/api-auth'
import { getParentScope } from '@/lib/parent-scope'
import { getAdminToken } from '@/lib/pb-admin-token'
import { pbFetchRaw } from '@/lib/pb-fetch'
import { renderHtmlToPdf } from '@/lib/render-html-pdf'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 60

/**
 * GET /api/parent/invoice/pdf?id=<invoiceId>
 *
 * 家长端「下载这张账单的 PDF」。
 * 规矩：只能下自己孩子的票，别人家 id 直接 403；已作废/已删的也拒。
 */

const money = (n: number) => Number(n || 0).toLocaleString('en-MY', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const esc = (s: any) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
const dmy = (v?: string) => {
  const s = String(v || '').slice(0, 10)
  return s ? `${s.slice(8, 10)}/${s.slice(5, 7)}/${s.slice(0, 4)}` : '—'
}

export async function GET(request: NextRequest) {
  const gate = await requireRoles(request, ['parent'])
  if ('error' in gate) return gate.error
  const email = String((gate.session as any).email || '')
  if (!email) return NextResponse.json({ success: false, error: '账号没有邮箱' }, { status: 400 })

  const id = String(new URL(request.url).searchParams.get('id') || '').trim()
  if (!id) return NextResponse.json({ success: false, error: '缺少账单 id' }, { status: 400 })

  try {
    const scope = await getParentScope(email)
    if (!scope || !scope.childIds.length) {
      return NextResponse.json({ success: false, error: '没有关联孩子' }, { status: 403 })
    }
    const token = await getAdminToken()
    const auth = { Authorization: 'Bearer ' + String(token).replace(/^Bearer\s+/i, '') }
    const PB = process.env.PB_URL_INTERNAL || 'http://127.0.0.1:8090'

    const invRes = await fetch(`${PB}/api/collections/invoices/records/${encodeURIComponent(id)}`, { headers: auth, cache: 'no-store' })
    if (!invRes.ok) return NextResponse.json({ success: false, error: '找不到这张账单' }, { status: 404 })
    const inv: any = await invRes.json()

    if (inv.deleted === true || inv.status === 'cancelled') {
      return NextResponse.json({ success: false, error: '这张账单已作废' }, { status: 400 })
    }
    if (!scope.childIds.includes(String(inv.studentId || ''))) {
      return NextResponse.json({ success: false, error: '不是你的孩子' }, { status: 403 })
    }

    const payRes = await pbFetchRaw(
      `/api/collections/payments/records?perPage=200&sort=date&filter=${encodeURIComponent(`invoiceId="${inv.id}" && deleted!=true`)}`,
      { token }
    )
    const pays: any[] = payRes.ok ? (await payRes.json())?.items || [] : []
    const paid = pays.reduce((s, p) => s + Number(p.amount || 0), 0)
    const total = Number(inv.totalAmount ?? inv.amount ?? 0)
    const due = Math.max(0, total - paid)

    const items: any[] = Array.isArray(inv.items) ? inv.items : []
    const rows = items.length
      ? items
          .map(
            (it, i) => `<tr>
        <td class="idx">${i + 1}</td>
        <td class="name">${esc(it.name || '')}${Number(it.quantity || 1) > 1 ? ` x ${esc(it.quantity)}` : ''}</td>
        <td class="amt ${Number(it.amount) < 0 ? 'neg' : ''}">${Number(it.amount) < 0 ? '-' : ''}${money(Math.abs(Number(it.amount || 0)))}</td>
      </tr>`
          )
          .join('')
      : `<tr><td class="idx">1</td><td class="name">${esc(inv.period || 'Tuition')}</td><td class="amt">${money(total)}</td></tr>`

    const payRows = pays.length
      ? pays
          .map(
            (p) => `<tr>
        <td>${dmy(p.date)}</td>
        <td>${esc(p.voucher_no || p.method || '—')}</td>
        <td class="amt">${money(Number(p.amount || 0))}</td>
      </tr>`
          )
          .join('')
      : '<tr><td colspan="3" class="none">No payment recorded yet</td></tr>'

    const html = `<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8" />
<style>
  * { box-sizing: border-box; }
  body { margin:0; padding:14mm 14mm 16mm; font-family: "Noto Sans SC","Microsoft YaHei",Arial,sans-serif; color:#1f2430; font-size:11pt; }
  .head { display:flex; justify-content:space-between; align-items:flex-start; border-bottom:2px solid #1f2430; padding-bottom:8px; }
  .brand { font-size:15pt; font-weight:700; }
  .brand small { display:block; font-size:8.5pt; font-weight:400; color:#6b7280; margin-top:2px; }
  .doc { text-align:right; }
  .doc .t { font-size:9pt; color:#6b7280; letter-spacing:2px; }
  .doc .n { font-size:13pt; font-weight:700; margin-top:2px; }
  .meta { display:flex; gap:10mm; margin-top:8mm; }
  .meta > div { flex:1; }
  .meta .k { font-size:8pt; color:#6b7280; }
  .meta .v { font-size:10.5pt; margin-top:2px; }
  table { width:100%; border-collapse:collapse; margin-top:8mm; }
  th { text-align:left; font-size:8.5pt; color:#6b7280; font-weight:600; border-bottom:1px solid #d7dbe3; padding:0 0 5px; }
  td { padding:7px 0; border-bottom:1px solid #eef0f4; font-size:10.5pt; vertical-align:top; }
  td.idx { width:8mm; color:#9aa1ae; }
  td.amt, th.amt { text-align:right; width:30mm; font-variant-numeric:tabular-nums; }
  td.neg { color:#0f766e; }
  td.none { color:#9aa1ae; text-align:center; padding:14px 0; }
  .sum { margin-top:6mm; margin-left:auto; width:70mm; }
  .sum div { display:flex; justify-content:space-between; padding:4px 0; font-size:10.5pt; }
  .sum .line { border-top:1px solid #d7dbe3; margin-top:3px; padding-top:6px; font-size:12pt; font-weight:700; }
  .h2 { font-size:9pt; color:#6b7280; letter-spacing:1px; margin-top:9mm; }
  .note { margin-top:10mm; font-size:8.5pt; color:#6b7280; line-height:1.6; }
</style></head>
<body>
  <div class="head">
    <div class="brand">PJPC 温馨小屋<small>PJPC An-Qin Centre</small></div>
    <div class="doc">
      <div class="t">INVOICE</div>
      <div class="n">${esc(inv.invoiceNumber || '')}</div>
    </div>
  </div>

  <div class="meta">
    <div><div class="k">学生 Student</div><div class="v">${esc(inv.studentName || '')}</div></div>
    <div><div class="k">学号 ID</div><div class="v">${esc(inv.studentNumber || '—')}</div></div>
    <div><div class="k">账期 Period</div><div class="v">${esc(inv.period || '—')}</div></div>
  </div>
  <div class="meta" style="margin-top:5mm">
    <div><div class="k">账单日期 Issued</div><div class="v">${dmy(inv.issueDate)}</div></div>
    <div><div class="k">到期日 Due</div><div class="v">${dmy(inv.dueDate)}</div></div>
    <div><div class="k">状态 Status</div><div class="v">${due <= 0 ? '已结清 Paid' : '未结清 Unpaid'}</div></div>
  </div>

  <table>
    <thead><tr><th>#</th><th>项目 Item</th><th class="amt">金额 (RM)</th></tr></thead>
    <tbody>${rows}</tbody>
  </table>

  <div class="sum">
    <div><span>合计 Total</span><span>RM ${money(total)}</span></div>
    <div><span>已付 Paid</span><span>RM ${money(paid)}</span></div>
    <div class="line"><span>未付 Balance</span><span>RM ${money(due)}</span></div>
  </div>

  <div class="h2">收款记录 PAYMENTS</div>
  <table>
    <thead><tr><th>日期</th><th>方式 / 凭证</th><th class="amt">金额 (RM)</th></tr></thead>
    <tbody>${payRows}</tbody>
  </table>

  <div class="note">
    PJPC 系统生成，供家长核对。如有疑问请通过 App 内「消息」联系中心。<br />
    Generated ${new Date(Date.now() + 8 * 3600 * 1000).toISOString().slice(0, 16).replace('T', ' ')} (+08)
  </div>
</body></html>`

    const pdf = await renderHtmlToPdf(html, { settleMs: 250 })
    const name = `${String(inv.invoiceNumber || 'invoice').replace(/[^\w-]/g, '_')}.pdf`
    return new Response(new Uint8Array(pdf), {
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': `attachment; filename="${name}"`,
        'Cache-Control': 'no-store',
      },
    })
  } catch (e: any) {
    console.error('[parent invoice pdf]', e)
    return NextResponse.json({ success: false, error: e?.message || '生成失败' }, { status: 500 })
  }
}
