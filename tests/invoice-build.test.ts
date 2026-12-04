/**
 * 开票唯一实现（lib/invoice-build.ts）—— 批量开票与学费卡单张开票都走这里。
 * 重点锁两件事：数量/六月付不能漏乘；折扣出问题时必须报 warning 而不是静默开 0 元票。
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { buildInvoiceLines, resolveInvoicePeriod, defaultInvoicePeriod } from '../lib/invoice-build'

test('日计项目带数量：8 × 3 = 24，且明细写明 ×3', () => {
  const r = buildInvoiceLines({ lines: [{ name: 'Meal', amount: 8, quantity: 3 }] })
  assert.equal(r.items.length, 1)
  assert.equal(r.items[0].amount, 24)
  assert.match(r.items[0].name, /×3/)
  assert.equal(r.total, 24)
})

test('数量缺省 = 1，一次性项目带标注', () => {
  const r = buildInvoiceLines({ lines: [{ name: 'Registration Fee', amount: 60, type: 'one-time' }] })
  assert.equal(r.items[0].amount, 60)
  assert.match(r.items[0].name, /一次性/)
})

test('六月付：标记的项目 ×6', () => {
  const r = buildInvoiceLines({
    lines: [{ id: 'fee1', name: 'Tuition', amount: 600 }],
    sixMonthFeeIds: ['fee1'],
  })
  assert.equal(r.items[0].amount, 3600)
  assert.match(r.items[0].name, /×6个月/)
})

test('六月付折扣率：percent 是小数（0.05 = 5%）', () => {
  const r = buildInvoiceLines({
    lines: [{ id: 'fee1', name: 'Tuition', amount: 600 }],
    sixMonthFeeIds: ['fee1'],
    sixMonthPayRate: 0.05,
    sixMonthPayRateType: 'percent',
  })
  assert.equal(r.subtotal, 3600)
  assert.equal(r.prepayDiscount, 180)
  assert.equal(r.total, 3420)
})

test('正常折扣：50% 不会触发警告', () => {
  const r = buildInvoiceLines({
    lines: [{ name: 'Tuition', amount: 725 }],
    discount: 50, discountType: 'percent',
  })
  assert.equal(r.discountAmount, 362.5)
  assert.equal(r.total, 362.5)
  assert.equal(r.warning, undefined)
})

test('RM110 折扣（本意是钱）不触发警告', () => {
  const r = buildInvoiceLines({
    lines: [{ name: 'Tuition (Primary)', amount: 360 }, { name: 'Full Daycare', amount: 25 }],
    discount: 110, discountType: 'amount',
  })
  assert.equal(r.subtotal, 385)
  assert.equal(r.discountAmount, 110)
  assert.equal(r.total, 275)
  assert.equal(r.warning, undefined)
})

test('折扣率 > 100% 必须报警（把金额填进了百分比框）', () => {
  const r = buildInvoiceLines({
    lines: [{ name: 'Tuition', amount: 385 }],
    discount: 110, discountType: 'percent',
  })
  assert.equal(r.total, 0)
  assert.ok(r.warning, '应当有 warning')
  assert.match(String(r.warning), /110%/)
})

test('折扣 ≥ 学费也必须报警（不能静默抵成 0）', () => {
  const r = buildInvoiceLines({
    lines: [{ name: 'Tuition', amount: 100 }],
    discount: 150, discountType: 'amount',
  })
  assert.equal(r.total, 0)
  assert.ok(r.warning)
})

test('账期：给了就用，没给用下个月，格式错也退回下个月', () => {
  assert.equal(resolveInvoicePeriod('2027-01'), '2027-01')
  assert.equal(resolveInvoicePeriod('2027-1'), defaultInvoicePeriod())
  assert.equal(resolveInvoicePeriod(null), defaultInvoicePeriod())
  assert.match(resolveInvoicePeriod(), /^\d{4}-\d{2}$/)
})

test('下个月永远是账期的「下一月」，跨年也对', () => {
  assert.equal(defaultInvoicePeriod(new Date(2026, 11, 5)), '2027-01') // 12 月 → 次年 1 月
  assert.equal(defaultInvoicePeriod(new Date(2026, 0, 5)), '2026-02')
})
