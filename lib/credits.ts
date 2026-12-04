/**
 * 学生待抵扣余额（多收结转）的唯一实现。
 *
 * 背景：家长有时按折扣前的原价转钱，票面后来变小 → 系统多收了钱。多收的钱不能凭空消失，
 * 也不能靠人记，所以记成 student_credits 一条记录，下期开票时自动抵掉。
 *
 * 一条记录的生命周期：
 *   unused（remaining > 0）→ 开票部分抵扣 → remaining 减少、usageLog 追加
 *   → remaining = 0 时 status = used
 *   → 家长退款 或 来源发票作废 → status = refunded / void，remaining = 0，谁都不能再用
 *
 * 三条硬规矩：
 *   1. 抵扣只能在这里扣，任何地方都不许直接改 remaining。
 *   2. 抵扣前必须先「抢占」（改 remaining 的人拿到最新值再写），避免两个请求抵用同一笔。
 *   3. 抵扣行要进 items（负数行），票面 totalAmount 与明细合计必须相等，绝不用金额兜底。
 */
import { getAdminToken } from './pb-admin-token'
import { pbListAll } from './pb-fetch'
import type {
  CreditUsageEntry,
  InvoiceLike,
  PbList,
  StudentCreditRecord,
} from '@/lib/types/finance'

const PB_URL = process.env.POCKETBASE_URL || process.env.NEXT_PUBLIC_POCKETBASE_URL || 'http://127.0.0.1:8090'

const round2 = (n: number) => Math.round((Number(n) || 0) * 100) / 100

async function pbJSON<T = unknown>(path: string, token: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${PB_URL}${path}`, {
    ...init,
    headers: { Authorization: token, 'Content-Type': 'application/json', ...(init?.headers || {}) },
    cache: 'no-store',
  })
  if (!res.ok) {
    const text = await res.text().catch(() => '')
    throw new Error(`PocketBase ${res.status} ${path} ${text.slice(0, 200)}`)
  }
  return (await res.json()) as T
}

/** 同一学生的抵扣串行执行：防止两个请求同时把同一笔余额抵掉 */
const locks = new Map<string, Promise<unknown>>()
async function withStudentLock<T>(studentId: string, fn: () => Promise<T>): Promise<T> {
  const prev = locks.get(studentId) || Promise.resolve()
  let release: () => void = () => {}
  const gate = new Promise<void>((r) => (release = r))
  locks.set(studentId, prev.then(() => gate))
  await prev.catch(() => {})
  try {
    return await fn()
  } finally {
    release()
    if (locks.get(studentId) === prev.then(() => gate)) locks.delete(studentId)
  }
}

export type CreditRow = {
  id: string
  studentId: string
  studentName: string
  amount: number
  remaining: number
  usedAmount: number
  status: string
  sourceInvoiceId: string
  sourceInvoiceNumber: string
  sourcePeriod: string
  usageLog: CreditUsageEntry[]
}

/** 某学生当前可用的抵扣（未抵扣且还有余额的），先抵最早的 */
export async function availableCredits(studentId: string, token?: string): Promise<CreditRow[]> {
  const tk = token || (await getAdminToken())
  const filter = encodeURIComponent(`studentId="${studentId}" && status="unused" && deleted=false`)
  // 注意：PB 0.39 这个库上 `sort=created` 会直接 400（系统字段排序踩过坑），改为取回后本地排序
  const data = await pbJSON<PbList<StudentCreditRecord>>(
    `/api/collections/student_credits/records?perPage=200&filter=${filter}`,
    tk,
  )
  return (data.items || [])
    .sort((a, b) => String(a.created).localeCompare(String(b.created)))
    .map((c) => ({
      ...c,
      id: c.id,
      studentId: c.studentId,
      studentName: c.studentName ?? '',
      amount: round2(c.amount ?? 0),
      remaining: round2(c.remaining ?? c.amount ?? 0),
      usedAmount: round2(c.usedAmount || 0),
      status: c.status ?? 'unused',
      sourceInvoiceId: c.sourceInvoiceId ?? '',
      sourceInvoiceNumber: c.sourceInvoiceNumber ?? '',
      sourcePeriod: c.sourcePeriod ?? '',
      usageLog: Array.isArray(c.usageLog) ? c.usageLog : [],
    }) as CreditRow)
    .filter((c) => c.remaining > 0.005)
}

export type ApplyResult = {
  applied: number
  credits: { id: string; sourceInvoiceNumber: string; amount: number }[]
  invoice?: InvoiceLike
}

/**
 * 把某学生手上的抵扣，自动抵到这张新发票上。
 * 只处理「还没收钱」的发票（issued / draft）；已付、作废的一律不碰。
 * 抵完会把负数行写进 items，并重算 totalAmount，保证明细合计 = 票面。
 */
export async function applyCreditsToInvoice(invoiceId: string, token?: string): Promise<ApplyResult> {
  const tk = token || (await getAdminToken())
  const invoice = await pbJSON<InvoiceLike>(`/api/collections/invoices/records/${invoiceId}`, tk)
  if (!invoice?.id) return { applied: 0, credits: [] }

  const status = String(invoice.status || '')
  if (['paid', 'cancelled', 'void', 'deleted'].includes(status)) return { applied: 0, credits: [] }
  if (invoice.deleted === true) return { applied: 0, credits: [] }

  const due = round2(Number(invoice.totalAmount) || 0)
  if (due <= 0) return { applied: 0, credits: [] }
  // 没有学生 ID 就没法串行加锁，也没法找抵扣 —— 宁可不动，也不要串到别人头上
  const studentId = String(invoice.studentId || '')
  if (!studentId) return { applied: 0, credits: [] }

  return withStudentLock(studentId, async () => {
    // 抢占：锁内重新读一次，拿到最新 remaining
    const credits = await availableCredits(studentId, tk)
    if (!credits.length) return { applied: 0, credits: [] }

    let left = due
    const used: { id: string; sourceInvoiceNumber: string; amount: number }[] = []
    const now = new Date().toISOString()

    for (const c of credits) {
      if (left <= 0.005) break
      // 来源就是这张票的不抵（同一张票不能抵自己）
      if (c.sourceInvoiceId === invoiceId) continue
      // 这条记录已经抵过这张票了（上次中途失败后重试）→ 不再重复扣
      if ((c.usageLog || []).some((u) => u.invoiceId === invoiceId)) continue
      const take = round2(Math.min(c.remaining, left))
      if (take <= 0) continue
      const newRemaining = round2(c.remaining - take)
      const log = [
        ...(c.usageLog || []),
        { invoiceId, invoiceNumber: invoice.invoiceNumber, amount: take, at: now },
      ]
      await pbJSON(`/api/collections/student_credits/records/${c.id}`, tk, {
        method: 'PATCH',
        body: JSON.stringify({
          remaining: newRemaining,
          usedAmount: round2((c.usedAmount || 0) + take),
          status: newRemaining <= 0.005 ? 'used' : 'unused',
          usedInvoiceId: invoiceId,
          usedInvoiceNumber: invoice.invoiceNumber,
          usedAt: now,
          usageLog: log,
        }),
      })
      used.push({ id: c.id, sourceInvoiceNumber: c.sourceInvoiceNumber, amount: take })
      left = round2(left - take)
    }

    if (!used.length) return { applied: 0, credits: [] }

    const applied = round2(used.reduce((s, u) => s + u.amount, 0))
    const items = Array.isArray(invoice.items) ? [...invoice.items] : []
    // 抵扣写成负数明细行：票面 = 明细合计，任何报表都不用再兜底
    items.push({ name: '上期多收抵扣', amount: -applied })
    const newTotal = round2(Math.max(0, due - applied))

    let updated: InvoiceLike
    try {
      updated = await pbJSON<InvoiceLike>(`/api/collections/invoices/records/${invoiceId}`, tk, {
        method: 'PATCH',
        body: JSON.stringify({ items, totalAmount: newTotal, amount: newTotal }),
      })
    } catch (err) {
      // 发票没写成功就把额度退回去 —— 否则出现「家长的钱被扣了、票面没变」，下期还会再扣一次
      for (const u of used) {
        const src = credits.find((c) => c.id === u.id)
        if (!src) continue
        try {
          await pbJSON(`/api/collections/student_credits/records/${u.id}`, tk, {
            method: 'PATCH',
            body: JSON.stringify({
              remaining: src.remaining,
              usedAmount: src.usedAmount,
              status: src.remaining <= 0.005 ? 'used' : 'unused',
              usageLog: src.usageLog,
            }),
          })
        } catch (e2) {
          console.error('[credits] 回滚失败，需人工核:', u.id, e2)
        }
      }
      throw err
    }

    return { applied, credits: used, invoice: updated }
  })
}

/**
 * 冲销：来源发票作废/删除，或家长退款时，把这笔余额封掉。
 * 已经抵用过的部分不追回（钱已经抵进票里了），只封剩余部分。
 */
export async function voidCreditsForSource(
  sourceInvoiceId: string,
  reason: 'void' | 'refunded',
  note: string,
  token?: string
): Promise<number> {
  const tk = token || (await getAdminToken())
  const filter = encodeURIComponent(`sourceInvoiceId="${sourceInvoiceId}" && deleted=false`)
  const data = await pbJSON<PbList<StudentCreditRecord>>(
    `/api/collections/student_credits/records?perPage=200&filter=${filter}`,
    tk,
  )
  let closed = 0
  for (const c of data.items || []) {
    if (String(c.status) === reason) continue
    if (round2(c.remaining ?? c.amount ?? 0) <= 0.005) continue
    await pbJSON(`/api/collections/student_credits/records/${c.id}`, tk, {
      method: 'PATCH',
      body: JSON.stringify({
        status: reason,
        remaining: 0,
        note: [c.note, note].filter(Boolean).join(' ｜ '),
      }),
    })
    closed += 1
  }
  return closed
}

/**
 * 一张「用过抵扣」的发票被作废/删除时，把它抵掉的额度退回去。
 * 不做这一步，票没了、额度也没了，家长的钱就凭空消失。
 */
export async function revertUsageForInvoice(invoiceId: string, token?: string): Promise<number> {
  const tk = token || (await getAdminToken())
  // 真分页（以前 perPage=500：抵扣记录超过 500 笔，退额度就会漏）
  const creditRows = await pbListAll<StudentCreditRecord>('student_credits', `filter=${encodeURIComponent('deleted=false')}`, { token: tk })
  let touched = 0
  for (const c of creditRows) {
    const log: CreditUsageEntry[] = Array.isArray(c.usageLog) ? c.usageLog : []
    const hit = log.filter((u) => u.invoiceId === invoiceId)
    if (!hit.length) continue
    const back = round2(hit.reduce((s, u) => s + Number(u.amount || 0), 0))
    const remaining = round2((Number(c.remaining ?? c.amount) || 0) + back)
    const usedAmount = round2(Math.max(0, (Number(c.usedAmount) || 0) - back))
    await pbJSON(`/api/collections/student_credits/records/${c.id}`, tk, {
      method: 'PATCH',
      body: JSON.stringify({
        remaining,
        usedAmount,
        status: remaining > 0.005 ? 'unused' : 'used',
        usageLog: log.filter((u) => u.invoiceId !== invoiceId),
      }),
    })
    touched += 1
  }

  // 票面也要还原：把「上期多收抵扣」行拿掉、总额加回去，
  // 否则票被恢复后仍然是折后价，而额度又退给了学生 → 同一笔钱算两次
  if (touched > 0) {
    try {
      const inv = await pbJSON<InvoiceLike>(`/api/collections/invoices/records/${invoiceId}`, tk)
      const items = Array.isArray(inv.items) ? inv.items : []
      const kept = items.filter((x) => !String(x?.name || '').includes('上期多收抵扣'))
      if (kept.length !== items.length) {
        const back = round2(items
          .filter((x) => String(x?.name || '').includes('上期多收抵扣'))
          .reduce((s, x) => s + Math.abs(Number(x.amount || 0)), 0))
        const newTotal = round2((Number(inv.totalAmount) || 0) + back)
        await pbJSON(`/api/collections/invoices/records/${invoiceId}`, tk, {
          method: 'PATCH',
          body: JSON.stringify({ items: kept, totalAmount: newTotal, amount: newTotal }),
        })
      }
    } catch (e) {
      console.warn('[credits] 还原票面失败:', e)
    }
  }

  return touched
}

/**
 * 反冲销：发票从回收站恢复时，把之前封掉的余额放回来（只放还有 remaining 抵扣空间的那部分）。
 * 不放在这里的话，「删了又恢复」会让家长的钱凭空消失。
 */
export async function reopenCreditsForSource(sourceInvoiceId: string, token?: string): Promise<number> {
  const tk = token || (await getAdminToken())
  const filter = encodeURIComponent(`sourceInvoiceId="${sourceInvoiceId}" && deleted=false && (status="void" || status="refunded")`)
  const data = await pbJSON<PbList<StudentCreditRecord>>(
    `/api/collections/student_credits/records?perPage=200&filter=${filter}`,
    tk,
  )
  let opened = 0
  for (const c of data.items || []) {
    const total = round2(c.amount ?? 0)
    const used = round2(c.usedAmount || 0)
    const back = round2(total - used)
    if (back <= 0.005) continue
    await pbJSON(`/api/collections/student_credits/records/${c.id}`, tk, {
      method: 'PATCH',
      body: JSON.stringify({ status: 'unused', remaining: back }),
    })
    opened += 1
  }
  return opened
}

/** 某学生待抵扣合计（给开票前预览、页面卡片用） */
export async function creditTotalForStudent(studentId: string, token?: string): Promise<number> {
  const list = await availableCredits(studentId, token)
  return round2(list.reduce((s, c) => s + c.remaining, 0))
}


/**
 * 补抵：把「票已经开出去了，钱才记进抵扣」这种情况补上。
 *
 * 开票那一刻会自动抵（applyCreditsToInvoice），但如果抵扣是开票之后才记账的
 * （家长按原价付款 → 记 student_credits 时票已经发出去好几天了），就没有任何东西
 * 会回头去抵 —— 2026-12 就是这样积了 5 笔 RM628。
 *
 * 规则（刻意保守，只碰完全没有收款痕迹的票）：
 *  - 只抵 status = "issued"（一分钱都没收过）的票；partially_paid / paid 一律不碰
 *  - 只抵账期 >= 抵扣来源账期的票（不回头改历史月份）
 *  - 一个学生只抵最早那一张未付票，剩下的留着下个月
 */
export async function sweepUnusedCredits(token?: string): Promise<{
  applied: number
  details: { studentName: string; invoiceNumber: string; applied: number }[]
  skipped: number
}> {
  const tk = token || (await getAdminToken())
  const filter = encodeURIComponent('status="unused" && deleted=false')
  const creditRows = await pbListAll<StudentCreditRecord>('student_credits', `filter=${filter}`, { token: tk })

  const byStudent = new Map<string, { name: string; minPeriod: string }>()
  for (const c of creditRows) {
    if (round2(c.remaining ?? c.amount ?? 0) <= 0.005) continue
    const prev = byStudent.get(c.studentId)
    const p = String(c.sourcePeriod || '')
    if (!prev) byStudent.set(c.studentId, { name: c.studentName || c.studentId, minPeriod: p })
    else if (p && (!prev.minPeriod || p < prev.minPeriod)) prev.minPeriod = p
  }

  let applied = 0
  let skipped = 0
  const details: { studentName: string; invoiceNumber: string; applied: number }[] = []

  for (const [studentId, info] of byStudent) {
    try {
      const invFilter = encodeURIComponent(`studentId="${studentId}" && deleted!=true && status="issued"`)
      const inv = await pbJSON<PbList<InvoiceLike>>(
        `/api/collections/invoices/records?perPage=100&filter=${invFilter}`,
        tk,
      )
      const candidates = (inv.items || [])
        .filter((i) => !info.minPeriod || String(i.period || '') >= info.minPeriod)
        .sort((a, b) => String(a.period || '').localeCompare(String(b.period || '')))
      const target = candidates[0]
      if (!target?.id) { skipped += 1; continue }
      const res = await applyCreditsToInvoice(target.id, tk)
      if (res.applied > 0) {
        applied = round2(applied + res.applied)
        details.push({ studentName: info.name, invoiceNumber: String(target.invoiceNumber || ''), applied: res.applied })
      } else {
        skipped += 1
      }
    } catch (err) {
      skipped += 1
    }
  }

  return { applied, details, skipped }
}
