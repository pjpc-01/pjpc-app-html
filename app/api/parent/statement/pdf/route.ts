import { NextRequest, NextResponse } from 'next/server'
import { requireRoles } from '@/lib/api-auth'
import { getParentScope } from '@/lib/parent-scope'
import { getAdminToken } from '@/lib/pb-admin-token'
import { pbFetchRaw } from '@/lib/pb-fetch'
import { renderHtmlToPdf, pdfResponse } from '@/lib/render-html-pdf'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 60

/**
 * GET /api/parent/statement/pdf?ids=<studentId,studentId>
 *
 * 家长端「对账单下载」。参考图那边是两页 Customer Statement（日期/项目/借方/贷方/余额）。
 *
 * 规矩：
 *  - 只能导出自己孩子的；ids 传了别的孩子 id 直接 403（childIds 里没有就拒）
 *  - 余额口径与页面一致：发票总额已经含「上期多收抵扣」，所以每笔收款只抵到该票剩余为止，
 *    超出部分记作「多付，已抵下期」，不再重复减。（详见 skill pjpc-parent-portal）
 */
const money = (n: number) => n.toLocaleString('en-MY', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

function esc(s: any) {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
}

function dmy(v?: string) {
  const s = String(v || '').slice(0, 10)
  return s ? `${s.slice(8, 10)}/${s.slice(5, 7)}/${s.slice(0, 4)}` : '—'
}

export async function GET(request: NextRequest) {
  const gate = await requireRoles(request, ['parent'])
  if ('error' in gate) return gate.error

  const email = String((gate.session as any).email || '')
  if (!email) return NextResponse.json({ success: false, error: '账号没有邮箱' }, { status: 400 })

  try {
    const scope = await getParentScope(email)
    if (!scope || !scope.childIds.length) {
      return NextResponse.json({ success: false, error: '没有关联孩子' }, { status: 403 })
    }

    const want = (new URL(request.url).searchParams.get('ids') || '').split(',').map((s) => s.trim()).filter(Boolean)
    const ids = want.length ? want : scope.childIds
    if (ids.some((id) => !scope.childIds.includes(id))) {
      return NextResponse.json({ success: false, error: '不是你的孩子' }, { status: 403 })
    }

    const token = await getAdminToken()

    const invFilter = `(${ids.map((id) => `studentId="${id}"`).join('||')}) && status!='cancelled' && deleted!=true`
    const invRes = await pbFetchRaw(
      `/api/collections/invoices/records?perPage=500&sort=issueDate&filter=${encodeURIComponent(invFilter)}`,
      { token }
    )
    const invoices: any[] = invRes.ok ? (await invRes.json())?.items || [] : []

    let pays: any[] = []
    if (invoices.length) {
      // OR 链必须包括号：a||b && deleted!=true 会被解析成 a || (b && deleted!=true)
      const payFilter = `(${invoices.map((i) => `invoiceId="${i.id}"`).join('||')}) && deleted!=true`
      const pageSize = 500
      for (let page = 1; page <= 10; page++) {
        const r = await pbFetchRaw(
          `/api/collections/payments/records?perPage=${pageSize}&page=${page}&sort=date&filter=${encodeURIComponent(payFilter)}`,
          { token }
        )
        if (!r.ok) break
        const d = await r.json()
        pays = pays.concat(d?.items || [])
        if (page >= (d?.totalPages || 1)) break
      }
    }

    // 学生名（抬头用）
    const nameById: Record<string, string> = {}
    if (ids.length) {
      const sRes = await pbFetchRaw(
        `/api/collections/students/records?perPage=50&filter=${encodeURIComponent(
          ids.map((id) => `id="${id}"`).join('||')
        )}&fields=id,name`,
        { token }
      )
      for (const s of (sRes.ok ? (await sRes.json())?.items || [] : [])) nameById[s.id] = s.name
    }

    // 台账
    type Row = { d: string; label: string; debit: number; credit: number }
    const rows: Row[] = []
    const remaining: Record<string, number> = {}
    for (const i of invoices) remaining[i.id] = Number(i.totalAmount || 0)

    for (const i of invoices) {
      rows.push({
        d: String(i.issueDate || '').slice(0, 10),
        label: `${nameById[i.studentId] || ''} ${i.period || ''} · ${i.invoiceNumber}`.trim(),
        debit: Number(i.totalAmount || 0),
        credit: 0,
      })
    }

    const byInvoice: Record<string, string> = {}
    for (const i of invoices) byInvoice[i.id] = nameById[i.studentId] || ''

    for (const p of [...pays].sort((a, b) => (String(a.date || '') < String(b.date || '') ? -1 : 1))) {
      const k = p.invoiceId || ''
      const amt = Number(p.amount || 0)
      const cap = k && k in remaining ? remaining[k] : amt
      const applied = Math.min(amt, Math.max(0, cap))
      if (k && k in remaining) remaining[k] = Math.max(0, remaining[k] - applied)
      const extra = amt - applied
      rows.push({
        d: String(p.date || '').slice(0, 10),
        label: `${byInvoice[k] || ''} Payment${p.voucher_no ? ' · ' + p.voucher_no : ''}`.trim() + (extra > 0.005 ? ` (overpaid ${money(extra)}, carried forward)` : ''),
        debit: 0,
        credit: applied,
      })
    }

    rows.sort((a, b) => (a.d < b.d ? -1 : a.d > b.d ? 1 : a.credit > 0 ? 1 : -1))
    let bal = 0
    const ledger = rows.map((r) => {
      bal += r.debit - r.credit
      return { ...r, bal }
    })
    const dueTotal = ledger.length ? ledger[ledger.length - 1].bal : 0

    const today = new Date(Date.now() + 8 * 3600 * 1000).toISOString().slice(0, 10)
    const kids = ids.map((id) => nameById[id]).filter(Boolean).join('  ·  ')

    const html = `<!doctype html><html><head><meta charset="utf-8">
<style>
  @page { size: A4; margin: 18mm 16mm; }
  body { font-family: "Noto Sans SC","PingFang SC",Arial,sans-serif; color:#1d1d1f; font-size:11px; }
  .head { display:flex; justify-content:space-between; align-items:flex-start; border-bottom:1px solid #ddd; padding-bottom:10px; }
  .t { font-size:16px; font-weight:700; letter-spacing:.3px; }
  .s { color:#8a8a8a; font-size:10px; margin-top:3px; }
  table { width:100%; border-collapse:collapse; margin-top:14px; }
  th { text-align:left; font-size:9.5px; color:#8a8a8a; font-weight:600; border-bottom:1px solid #ddd; padding:6px 4px; }
  td { padding:6px 4px; border-bottom:1px solid #f2f2f0; vertical-align:top; }
  .num { text-align:right; font-variant-numeric:tabular-nums; white-space:nowrap; }
  .cr { color:#1f7a4d; }
  .tot { margin-top:12px; display:flex; justify-content:flex-end; gap:24px; font-size:12px; }
  .tot b { font-size:14px; }
  .foot { margin-top:18px; color:#9a9a9a; font-size:9px; }
</style></head><body>
  <div class="head">
    <div>
      <div class="t">PJPC 对账单 · Customer Statement</div>
      <div class="s">${esc(kids)}</div>
    </div>
    <div class="s" style="text-align:right">
      <div>家长 Parent: ${esc(scope.parentName || '')}</div>
      <div>打印日期 Printed: ${dmy(today)}</div>
    </div>
  </div>

  <table>
    <thead><tr><th style="width:70px">日期 Date</th><th>项目 Description</th><th class="num" style="width:80px">借方 Debit</th><th class="num" style="width:80px">贷方 Credit</th><th class="num" style="width:80px">余额 Balance</th></tr></thead>
    <tbody>
      ${ledger
        .map(
          (r) => `<tr>
        <td>${dmy(r.d)}</td>
        <td>${esc(r.label)}</td>
        <td class="num">${r.debit ? money(r.debit) : ''}</td>
        <td class="num cr">${r.credit ? money(r.credit) : ''}</td>
        <td class="num">${money(r.bal)}</td>
      </tr>`
        )
        .join('')}
    </tbody>
  </table>

  <div class="tot"><span>应付余额 Balance (Due)</span><b>RM ${money(dueTotal)}</b></div>
  <div class="foot">此对账单由系统生成，金额以中心账簿为准。All amounts are in Malaysian Ringgit (RM).</div>
</body></html>`

    const pdf = await renderHtmlToPdf(html)
    return pdfResponse(pdf, `PJPC-Statement-${today}.pdf`)
  } catch (e: any) {
    return NextResponse.json({ success: false, error: String(e?.message || e) }, { status: 500 })
  }
}
