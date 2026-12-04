/**
 * 有限并发（lib/concurrency.ts）—— 以前 `for (const row of rows) { await ... }`
 * 一百条记录串行一百次，接口从 200ms 变 5 秒。
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mapLimit, mapSeries, mapBatched } from '../lib/concurrency'

const sleep = (ms: number) => new Promise(r => setTimeout(r, ms))

test('结果顺序与输入一致（哪怕完成顺序不同）', async () => {
  const out = await mapLimit([3, 1, 2], 3, async (n) => {
    await sleep(n * 5)
    return n * 10
  })
  assert.deepEqual(out, [30, 10, 20])
})

test('并发不超过上限', async () => {
  let running = 0
  let peak = 0
  await mapLimit(Array.from({ length: 20 }, (_, i) => i), 4, async () => {
    running++
    peak = Math.max(peak, running)
    await sleep(3)
    running--
  })
  assert.ok(peak <= 4, `峰值 ${peak} 超过 4`)
  assert.ok(peak >= 2, `峰值 ${peak} 没跑起来`)
})

test('全量执行，一条不漏', async () => {
  const seen: number[] = []
  await mapLimit([1, 2, 3, 4, 5, 6, 7], 2, async (n) => { seen.push(n) })
  assert.deepEqual(seen.sort((a, b) => a - b), [1, 2, 3, 4, 5, 6, 7])
})

test('默认单条失败不拖垮整批，其它照跑', async () => {
  const out = await mapLimit([1, 2, 3], 2, async (n) => {
    if (n === 2) throw new Error('boom')
    return n
  })
  assert.equal(out[0], 1)
  assert.equal(out[2], 3)
})

test('stopOnError: true 时直接抛', async () => {
  await assert.rejects(
    () => mapLimit([1, 2, 3], 1, async (n) => { if (n === 2) throw new Error('boom'); return n }, { stopOnError: true }),
    /boom/
  )
})

test('空数组不挂', async () => {
  assert.deepEqual(await mapLimit([], 5, async () => 1), [])
})

test('mapSeries 严格顺序执行', async () => {
  const order: number[] = []
  await mapSeries([3, 2, 1], async (n) => { order.push(n) })
  assert.deepEqual(order, [3, 2, 1])
})

test('mapBatched 每批并行、批间串行', async () => {
  const order: number[] = []
  const out = await mapBatched([1, 2, 3, 4, 5], 2, async (n) => {
    await sleep(2)
    order.push(n)
    return n * 2
  })
  assert.deepEqual(out, [2, 4, 6, 8, 10])
  assert.deepEqual(order.slice(0, 2).sort(), [1, 2])
})
