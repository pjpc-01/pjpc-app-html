/**
 * 钱的第一组测试：金额计算（lib/finance-calc.ts）。
 *
 * 规矩：这里断言的每个数都是「口径」，不是实现细节。改了算法先问这是不是要改口径，
 * 口径真变了才改期望值 —— 别为了让测试过而改测试。
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  round2, sumLines, subtotalOf, discountTotalOf, discountValueOf,
  applyItemDiscounts, invoiceTotals, withDiscountLine, monthKeyOf, invoiceMonthKey,
} from '../lib/finance-calc'

test('round2 一律两位小数', () => {
  assert.equal(round2(0.1 + 0.2), 0.3)
  assert.equal(round2(725), 725)
  assert.equal(round2('652.5'), 652.5)
  assert.equal(round2(null), 0)
  assert.equal(round2(undefined), 0)
  assert.equal(round2('abc'), 0)
})

test('明细相加 = 总计；小计只算非折扣行', () => {
  const lines = [
    { name: 'Daycare & tuition', amount: 725 },
    { name: 'Material & Progress Fee', amount: 180 },
    { name: '学生折扣', amount: -72.5 },
  ]
  assert.equal(sumLines(lines), 832.5)
  assert.equal(subtotalOf(lines), 905)
  assert.equal(discountTotalOf(lines), 72.5)
})

test('折扣值：钱 / 百分比 / 不能超过原价', () => {
  assert.equal(discountValueOf(725, 72.5, 'amount'), 72.5)
  assert.equal(discountValueOf(1000, 10, 'percent'), 100)
  assert.equal(discountValueOf(725, 50, 'percent'), 362.5)
  // 折扣大于原价就封顶在原价，不能倒贴
  assert.equal(discountValueOf(100, 150, 'amount'), 100)
  assert.equal(discountValueOf(100, 110, 'percent'), 100)
  // 0 / 负数 / 脏值 → 0
  assert.equal(discountValueOf(500, 0, 'amount'), 0)
  assert.equal(discountValueOf(500, -30, 'amount'), 0)
  assert.equal(discountValueOf(500, null, 'amount'), 0)
})

test('单个项目的折扣展开成负数明细行，总额仍等于明细相加', () => {
  // 契约：amount 是这一行的合计（单价×数量已乘好），quantity 只用来显示。
  // 调用方 hooks/useStudentFees.getStudentFeeLines 就是按这个形状给的。
  const lines = [
    { name: 'Meal', amount: 80, quantity: 10, unitPrice: 8 },
    { name: 'Tuition', amount: 725 },
  ]
  const out = applyItemDiscounts(lines, { Meal: { value: 50, type: 'percent' } })
  assert.equal(out.length, 3)          // 原两行 + Meal 折扣一行
  assert.equal(out[1].name, 'Meal 折扣')
  assert.equal(out[1].amount, -40)     // 80 的一半
  assert.equal(sumLines(out), 765)
  assert.equal(subtotalOf(out), 805)
})

test('invoiceTotals：不给设定值就用明细里的折扣行', () => {
  const lines = [
    { name: '学费', amount: 725 },
    { name: '学生折扣', amount: -72.5 },
  ]
  const t = invoiceTotals(lines)
  assert.deepEqual(t, { subtotal: 725, discount: 72.5, total: 652.5 })
})

test('invoiceTotals：给了学费设定就以设定为准（用来发现过期的折扣行）', () => {
  const lines = [
    { name: '学费', amount: 725 },
    { name: '学生折扣', amount: -72.5 }, // 票里的旧折扣
  ]
  const t = invoiceTotals(lines, 200, 'amount') // 设定已改成 200
  assert.equal(t.subtotal, 725)
  assert.equal(t.discount, 200)
  assert.equal(t.total, 525)
})

test('withDiscountLine：折扣行永远只有一条，按最新设定重写', () => {
  const lines = [
    { name: '学费', amount: 725 },
    { name: '学生折扣', amount: -72.5 },
  ]
  const out = withDiscountLine(lines, 50, 'percent')
  const discountLines = out.filter(l => String(l.name).includes('折扣'))
  assert.equal(discountLines.length, 1)
  assert.equal(discountLines[0].amount, -362.5)
  assert.equal(sumLines(out), 362.5)
  // 折扣设成 0 = 去掉折扣行
  const cleared = withDiscountLine(out, 0, 'amount')
  assert.equal(cleared.filter(l => String(l.name).includes('折扣')).length, 0)
  assert.equal(sumLines(cleared), 725)
})

test('月份：日期取本地月，不要 UTC', () => {
  assert.equal(monthKeyOf('2026-09-14'), '2026-09')
  assert.equal(monthKeyOf('2026/09/14'), '2026-09')
  assert.equal(monthKeyOf('2026-12'), '2026-12')
  assert.equal(monthKeyOf(''), '')
  assert.equal(monthKeyOf(null), '')
})

test('发票归月：账期优先，没有账期才退回开具日', () => {
  assert.equal(invoiceMonthKey({ period: '2026-12', issueDate: '2026-11-25' }), '2026-12')
  assert.equal(invoiceMonthKey({ issueDate: '2026-11-25' }), '2026-11')
  assert.equal(invoiceMonthKey(null), '')
})
