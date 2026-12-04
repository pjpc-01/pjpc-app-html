/**
 * 发票状态口径（lib/invoice-status.ts）—— 全站唯一的「逾期 / 应收 / 未收」算法。
 * 这三个数以前三个页面各算一遍，出现过 39,099.50 / 38,147.50 / 38,149.50 三个版本。
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  isInvoiceOverdue, daysOverdue, invoiceReceivable,
  paymentsReceived, refundsTotal, computeUnreceived, INVOICE_VOID_STATUSES,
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

test('作废状态清单本身是口径的一部分', () => {
  assert.deepEqual(INVOICE_VOID_STATUSES, ['cancelled', 'draft', 'carried_forward'])
})
