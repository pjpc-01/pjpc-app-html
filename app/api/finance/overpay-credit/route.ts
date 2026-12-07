import { NextRequest, NextResponse } from 'next/server'
import { pbFetchRaw, PB_URL } from '@/lib/pb-fetch'
import { requireRoles } from '@/lib/api-auth'
import { getAdminToken } from '@/lib/pb-admin-token'

/**
 * POST /api/finance/overpay-credit  { invoiceId }
 *
 * 家长多付了钱（应付 918，实收 1000），多出来的 82 必须有个落点，否则账永远对不上。
 * 做法：把「实收 − 票面」记成一条 student_credits（下期开票自动抵扣）。
 *
 * 幂等：同一个 sourceInvoiceId 只会有一条，金额每次重算覆盖（只要还没被用掉）。
 * 只在收款 / 改收款 / 删收款之后调用，调用方是 hooks/usePayments.resyncInvoiceStatus。
 */

async function pb(path: string, token: string, init?: RequestInit) {
  // ⚠️ init 必须传下去：以前这里只写了 { token }，于是 PATCH / POST 全被当成 GET，
  // 多收转抵扣「算得出来、一条记录都写不进去」，返回体还挺像成功（creditId 空）。
  const res = await pbFetchRaw(path, {
    token,
    method: init?.method,
    body: init?.body,
    // 调用方传的是 JSON.stringify 过的字符串，pbFetchRaw 对字符串不会自己补 Content-Type，
    // 不补 PB 会回 400 Unsupported Content-Type
    headers: { 'Content-Type': 'application/json', ...((init?.headers as Record<string, string>) || {}) },
  })
  const text = await res.text()
  let data: any = null
  try { data = text ? JSON.parse(text) : null } catch { data = null }
  if (!res.ok) throw new Error(`${res.status} ${text.slice(0, 200)}`)
  return data
}

export async function POST(request: NextRequest) {
  const gate = await requireRoles(request, ['admin', 'office_admin'])
  if ('error' in gate) return gate.error

  try {
    const body = await request.json().catch(() => ({}))
    const invoiceId = String(body?.invoiceId || '')
    if (!invoiceId) return NextResponse.json({ success: false, error: '要指定发票' }, { status: 400 })

    const token = await getAdminToken()
    const inv = await pb(`/api/collections/invoices/records/${invoiceId}`, token)
    if (!inv?.id) return NextResponse.json({ success: false, error: '发票不存在' }, { status: 404 })

    const face = Number(inv.totalAmount || 0)
    const pays = await pb(
      `/api/collections/payments/records?perPage=200&filter=${encodeURIComponent(
        `invoiceId="${invoiceId}" && deleted != true && status != "failed" && status != "refunded"`
      )}`,
      token
    )
    const paid = (pays?.items || []).reduce((s: number, p: any) => s + (Number(p.amount) || 0), 0)
    const excess = Math.round((paid - face) * 100) / 100

    const existing = await pb(
      `/api/collections/student_credits/records?perPage=5&filter=${encodeURIComponent(
        `sourceInvoiceId="${invoiceId}" && deleted != true`
      )}`,
      token
    )
    const row = (existing?.items || [])[0]

    // 没多收：把之前记的、还没用掉的抵扣清掉（比如改了收款金额）
    if (excess <= 0.005) {
      if (row && Number(row.usedAmount || 0) === 0) {
        await pb(`/api/collections/student_credits/records/${row.id}`, token, {
          method: 'PATCH',
          body: JSON.stringify({ deleted: true, note: '多收金额已不存在（收款被修改）' }),
        })
        return NextResponse.json({ success: true, excess: 0, removed: true })
      }
      return NextResponse.json({ success: true, excess: 0 })
    }

    if (row) {
      if (Number(row.usedAmount || 0) > 0) {
        return NextResponse.json({ success: true, excess, kept: true, note: '这条抵扣已经用掉一部分，不再重算' })
      }
      await pb(`/api/collections/student_credits/records/${row.id}`, token, {
        method: 'PATCH',
        body: JSON.stringify({
          amount: excess,
          remaining: excess,
          usedAmount: 0,
          status: 'available',
          studentName: inv.studentName || row.studentName || '',
          note: `多收转抵扣（发票 ${inv.invoiceNumber || invoiceId} 实收 ${paid.toFixed(2)} / 应付 ${face.toFixed(2)}）`,
        }),
      })
      return NextResponse.json({ success: true, excess, updated: true })
    }

    const created = await pb('/api/collections/student_credits/records', token, {
      method: 'POST',
      body: JSON.stringify({
        studentId: inv.studentId || '',
        studentName: inv.studentName || '',
        center: inv.center || '',
        amount: excess,
        remaining: excess,
        usedAmount: 0,
        // ⚠️ 必须是 'unused'：lib/credits.ts 的 availableCredits 只认 unused，
        // 写成 'available' 的额度永远查不到，等于钱记了但抵不掉。
        status: 'unused',
        sourceInvoiceId: invoiceId,
        sourceInvoiceNumber: inv.invoiceNumber || '',
        sourcePeriod: inv.period || '',
        usageLog: [],
        note: `多收转抵扣（发票 ${inv.invoiceNumber || invoiceId} 实收 ${paid.toFixed(2)} / 应付 ${face.toFixed(2)}）`,
      }),
    })

    // 票已经开出去、这笔多收才记进来 → 立刻补抵到该学生最早那张未付票
    try {
      const { applyCreditsToInvoice } = await import('@/lib/credits')
      const invFilter = encodeURIComponent(`studentId="${inv.studentId}" && deleted!=true && status="issued"`)
      const pending = await pb(`/api/collections/invoices/records?perPage=100&filter=${invFilter}`, token)
      const target = (pending?.items || [])
        .filter((i: any) => String(i.period || '') >= String(inv.period || ''))
        .sort((a: any, b: any) => String(a.period || '').localeCompare(String(b.period || '')))[0]
      if (target) await applyCreditsToInvoice(target.id, token)
    } catch (e) {
      console.warn('[overpay-credit] 立即补抵失败，留给 sweep 处理', e)
    }

    return NextResponse.json({ success: true, excess, creditId: created?.id || '' })
  } catch (e: any) {
    console.error('[overpay-credit]', e)
    return NextResponse.json({ success: false, error: String(e?.message || e) }, { status: 500 })
  }
}
