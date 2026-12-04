/**
 * 发票状态口径（lib/invoice-status.ts）—— 全站唯一的「逾期 / 应收 / 未收」算法。
 * 这三个数以前三个页面各算一遍，出现过 39,099.50 / 38,147.50 / 38,149.50 三个版本。
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  isInvoiceOverdue, daysOverdue, invoiceReceivable,
  paymentsReceived, refundsTotal, computeUnreceived, INVOICE_VOID_STATUSES,
  deriveInvoiceStatus, FROZEN_STATUSES, PAID_TOLERANCE,
} from '../lib/invoice-status'

const TODAY = '2026-12-04'

test('逾期：未付清且到期日已过才算', () => {
  assert.equal(isInvoiceOverdue({ status: 'issued', dueDate: '2026-12-03' }, TODAY), true)
  assert.equal(isInvoiceOverdue({ status: 'issued', dueDate: '2026-12-04' }, TODAY), false) // 当天不算逾期
  assert.equal(isInvoiceOverdue({ status: 'issued', dueDate: '2026-12-07' }, TODAY), false)
})

test('逾期：已付 / 作废 / 草稿 / 结转 都不算', () => {
  for (const status of ['paid', 'cancelled', 'draft', 'carried_forward']) {
    assert.equal(isInvoiceOverdue({ status, dueDate: '2026-01-01' }, TODAY), false, status)
  }
  assert.equal(isInvoiceOverdue(null, TODAY), false)
  assert.equal(isInvoiceOverdue({ status: 'issued' }, TODAY), false) // 没到期日
})

test('逾期天数', () => {
  assert.equal(daysOverdue({ status: 'issued', dueDate: '2026-11-24' }, TODAY), 10)
  assert.equal(daysOverdue({ status: 'issued', dueDate: '2026-12-04' }, TODAY), 0)
  assert.equal(daysOverdue({ status: 'paid', dueDate: '2026-11-01' }, TODAY), 0)
})

test('应收：排除作废/草稿/结转/已删', () => {
  const invoices = [
    { status: 'issued', totalAmount: 725 },
    { status: 'paid', totalAmount: 4092.5 },
    { status: 'cancelled', totalAmount: 999 },
    { status: 'draft', totalAmount: 888 },
    { status: 'carried_forward', totalAmount: 777 },
    { status: 'issued', totalAmount: 666, deleted: true },
  ]
  assert.equal(invoiceReceivable(invoices), 725 + 4092.5)
  assert.equal(invoiceReceivable([]), 0)
  // 兼容 PB 原始字段名
  assert.equal(invoiceReceivable([{ status: 'issued', total_amount: 100 }]), 100)
})

test('实收：只认 completed（没有 status 也算）', () => {
  assert.equal(paymentsReceived([
    { amount: 100 },
    { amount: 50, status: 'completed' },
    { amount: 30, status: 'pending' },
    { amount: 20, status: 'failed' },
    { amount: 999, deleted: true },
  ]), 150)
})

test('退款合计', () => {
  assert.equal(refundsTotal([
    { amount: 40, status: 'completed' },
    { amount: 999, deleted: true },
  ]), 40)
})

test('未收 = 应收 −（实收 − 退款），不为负', () => {
  const invoices = [{ status: 'issued', totalAmount: 1000 }]
  assert.equal(computeUnreceived(invoices, [{ amount: 400 }], [{ amount: 100 }]), 700)
  // 多收了也不能变成负数
  assert.equal(computeUnreceived(invoices, [{ amount: 1500 }], []), 0)
})

// ─── 状态派生（PB hook payment-invoice-sync.pb.js 是这段的镜像）───────────────

test('收满 → paid（1 分钱以内算收满）', () => {
  assert.equal(deriveInvoiceStatus({ face: 725, paid: 725, current: 'issued' }), 'paid')
  assert.equal(deriveInvoiceStatus({ face: 725, paid: 724.99, current: 'issued' }), 'paid')
  assert.equal(deriveInvoiceStatus({ face: 725, paid: 724.5, current: 'issued' }), 'partially_paid')
  assert.equal(PAID_TOLERANCE, 0.01)
})

test('收了一部分 → partially_paid；一分没收 → 保持原状', () => {
  assert.equal(deriveInvoiceStatus({ face: 725, paid: 300, current: 'issued' }), 'partially_paid')
  assert.equal(deriveInvoiceStatus({ face: 725, paid: 0, current: 'issued' }), 'issued')
  assert.equal(deriveInvoiceStatus({ face: 725, paid: 0, current: 'overdue' }), 'overdue')
})

test('钱被删掉了 → paid/partially_paid 回落 issued（不能一直挂着已付清）', () => {
  assert.equal(deriveInvoiceStatus({ face: 725, paid: 0, current: 'paid' }), 'issued')
  assert.equal(deriveInvoiceStatus({ face: 725, paid: 0, current: 'partially_paid' }), 'issued')
})

test('作废/结转的票不许被钱复活', () => {
  for (const st of FROZEN_STATUSES) {
    assert.equal(deriveInvoiceStatus({ face: 725, paid: 725, current: st }), st, st)
  }
  assert.deepEqual(FROZEN_STATUSES, ['cancelled', 'void', 'carried_forward'])
})

test('票面 0（还没定价）不算收满', () => {
  assert.equal(deriveInvoiceStatus({ face: 0, paid: 0, current: 'issued' }), 'issued')
  assert.equal(deriveInvoiceStatus({ face: 0, paid: 50, current: 'issued' }), 'partially_paid')
})

test('多收也还是 paid（多出来的钱走 student_credits 结转，不改状态）', () => {
  assert.equal(deriveInvoiceStatus({ face: 725, paid: 900, current: 'issued' }), 'paid')
})

test('作废状态清单本身是口径的一部分', () => {
  assert.deepEqual(INVOICE_VOID_STATUSES, ['cancelled', 'draft', 'carried_forward'])
})
