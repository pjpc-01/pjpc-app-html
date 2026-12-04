/**
 * 法定扣款（lib/perkeso-rates.ts）—— SOCSO / EIS / PCB。
 * 期望值按 PERKESO 官方表与 LHDN 计算法算出来的，不是抄实现。
 * PCB 的近似（EPF 11% 封顶 333.33、年 SOCSO 减免封顶 350、减免 9000）是现行实现口径，
 * 口径若要换（例如带配偶/子女减免）先改这里再改实现。
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { getSocsoEmployee, getSocsoEmployer, getEisContribution, getPCB } from '../lib/perkeso-rates'

test('SOCSO 员工：按 RM100 工资段查表', () => {
  assert.equal(getSocsoEmployee(100), 0.40)
  assert.equal(getSocsoEmployee(1000), 4.75)
  assert.equal(getSocsoEmployee(1500), 7.25)
  assert.equal(getSocsoEmployee(2000), 9.75)
})

test('SOCSO 雇主：同段、金额不同', () => {
  assert.equal(getSocsoEmployer(1000), 16.65)
  assert.equal(getSocsoEmployer(1500), 25.35)
})

test('SOCSO 天花板 RM6000 以上封顶', () => {
  const capped = getSocsoEmployee(7000)
  assert.equal(getSocsoEmployee(20000), capped, '超过 6000 应同值')
  assert.equal(getSocsoEmployer(20000), getSocsoEmployer(7000))
})

test('EIS 天花板后固定', () => {
  assert.equal(getEisContribution(7000), getEisContribution(20000))
  assert.ok(getEisContribution(3000) <= getEisContribution(7000))
})

test('PCB：低薪不扣（减免后为 0）', () => {
  assert.equal(getPCB(2000), 0)
  assert.equal(getPCB(3000), 0)
})

test('PCB：中高薪按分段法', () => {
  // 期望值按官方表手算：4000 → 应税年额 34,763.04、分段 3% 起 150 → 592.89 − 400 减免 = 192.89 /12
  assert.equal(Math.round(getPCB(4000) * 100) / 100, 16.07)
  assert.equal(Math.round(getPCB(5000) * 100) / 100, 108.52)
  assert.equal(Math.round(getPCB(8000) * 100) / 100, 508.63)
  assert.equal(Math.round(getPCB(10000) * 100) / 100, 921.88)
})

test('PCB 单调不减', () => {
  let prev = 0
  for (let s = 1000; s <= 20000; s += 500) {
    const v = getPCB(s)
    assert.ok(v >= prev - 0.0001, `工资 ${s} 的 PCB ${v} 小于 ${s - 500} 的 ${prev}`)
    prev = v
  }
})
