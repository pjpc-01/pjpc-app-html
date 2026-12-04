/**
 * 发票逾期判定 —— 全站唯一口径（2026-09-30 建立）
 *
 * 背景：系统从不把 invoices.status 置成 'overdue'（只有手动/半自动标记），
 * 所以「按 status === 'overdue' 数」的页面永远显示 0，而按到期日算的财务概览显示 3 →
 * 同一件事两个数。统一为：**未付清 且 到期日已过 = 逾期**。
 *
 * 兼容 camelCase（hook 映射后）与 snake_case（PB 原始记录）。
 */
import { localDateKey } from '@/lib/date-utils'
import type { InvoiceLike, PaymentLike, RefundLike } from '@/lib/types/finance'

export function isInvoiceOverdue(inv: InvoiceLike | null | undefined, todayISO?: string): boolean {
  if (!inv) return false
  const status = String(inv.status || '').toLowerCase()
  // carried_forward = 余额已并进下月新单（新单会算），再算这张就是重复计
  if (status === 'paid' || status === 'cancelled' || status === 'draft' || status === 'carried_forward') return false
  const due = inv.dueDate || inv.due_date
  if (!due) return false
  const today = todayISO || localDateKey()
  return String(due).slice(0, 10) < String(today).slice(0, 10)
}

/** 逾期天数（未逾期返回 0） */
export function daysOverdue(inv: InvoiceLike | null | undefined, todayISO?: string): number {
  const due = inv?.dueDate || inv?.due_date
  if (!due || !isInvoiceOverdue(inv, todayISO)) return 0
  const today = todayISO || localDateKey()
  const ms = new Date(String(today).slice(0, 10)).getTime() - new Date(String(due).slice(0, 10)).getTime()
  return Math.max(0, Math.round(ms / 86400000))
}

// ─── 未收金额（全站唯一口径，别再各页自己算）───────────────────────────────
// 2026-10-06：三个页面三个数（39,099.50 / 38,147.50 / 38,149.50）就是各写各的算法造成的。
// 权威口径 = 应收（开票总额） − 实收（收款 − 退款）。
// ⚠️ 不要用「逐张 max(0, 票额 − 已收) 再求和」：某张多收的零头会被丢掉，
//    总数会比真实值偏高（实测 +2.00 / +952 就是这么来的）。

/** 不计入应收的发票状态
 *  - cancelled / draft：没开出去
 *  - carried_forward：余额已经并进下个月的新单，再算一次就是重复计（2026-11-21 定案）
 */
export const INVOICE_VOID_STATUSES = ["cancelled", "draft", "carried_forward"]

/** 应收 = 开票总额（排除作废/草稿/已删） */
export function invoiceReceivable(invoices: InvoiceLike[] = []): number {
  return invoices
    .filter((i) => i && !i.deleted && !INVOICE_VOID_STATUSES.includes(String(i.status)))
    .reduce((s, i) => s + (Number(i.totalAmount ?? i.total_amount ?? i.amount) || 0), 0)
}

/** 实收 = 收款（只认 completed） */
export function paymentsReceived(payments: PaymentLike[] = []): number {
  return payments
    .filter((p) => p && !p.deleted && (!p.status || p.status === "completed"))
    .reduce((s, p) => s + (Number(p.amount) || 0), 0)
}

/** 退款合计（完成的） */
export function refundsTotal(refunds: RefundLike[] = []): number {
  return refunds
    .filter((r) => r && !r.deleted && (!r.status || r.status === "completed"))
    .reduce((s, r) => s + (Number(r.amount) || 0), 0)
}

// ─── 发票状态派生（全站唯一口径，2026-12-04 收敛）─────────────────────────────
// 以前「收了钱以后发票该是什么状态」在三处各写一遍：hooks/usePayments.resyncInvoiceStatus、
// pb_hooks/payment-invoice-sync.pb.js、以及助理脚本。前两处曾经漂移过一次（前端那句少传
// fullList，导致从来没重算过，21 张票钱收满了还挂 issued）。
//
// 现在：**TS 侧只认这个函数**；PB hook 是它的镜像（PB 的 JSVM 不能 import TS，只能照抄），
// 改规则必须两边一起改 —— 这条写在 hook 顶部注释里。

/** 收满的判定容差（PB 里是 float，1 分钱以内算收满） */
export const PAID_TOLERANCE = 0.01

/** 这些状态一律冻结，钱再多也不许复活（作废票被钱「救活」是财务事故） */
export const FROZEN_STATUSES = ['cancelled', 'void', 'carried_forward']

/**
 * 由「票面 + 已收 + 当前状态」推导发票状态。
 *   票面 > 0 且 已收 >= 票面 − 0.01 → paid
 *   已收 > 0                        → partially_paid
 *   已收 = 0                        → 原来 paid / partially_paid 才回落 issued
 *   冻结状态                        → 原样返回
 */
export function deriveInvoiceStatus(
  opts: { face: number | string | null | undefined; paid: number | string | null | undefined; current: string },
): string {
  const current = String(opts.current || '')
  if (FROZEN_STATUSES.includes(current)) return current
  const face = Number(opts.face) || 0
  const paid = Number(opts.paid) || 0
  if (face > 0 && paid >= face - PAID_TOLERANCE) return 'paid'
  if (paid > 0) return 'partially_paid'
  if (current === 'paid' || current === 'partially_paid') return 'issued'
  return current
}

/** 未收金额 = 应收 − （实收 − 退款），不为负 */
export function computeUnreceived(
  invoices: InvoiceLike[] = [],
  payments: PaymentLike[] = [],
  refunds: RefundLike[] = [],
): number {
  return Math.max(0, invoiceReceivable(invoices) - (paymentsReceived(payments) - refundsTotal(refunds)))
}
