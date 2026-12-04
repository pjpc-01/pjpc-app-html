/**
 * 分页取全量（lib/paginate.ts）—— 「把一张表拉完」这件事以前靠 perPage=500 猜。
 * 猜小了就静默截断（发票、积分流水都到过 500 以上），猜大了白拉。
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { paginateAll } from '../lib/paginate'

function fakeFetch(total: number, opts: { ignoreTotal?: boolean } = {}) {
  const calls: Array<[number, number]> = []
  const fn = async (page: number, perPage: number) => {
    calls.push([page, perPage])
    const start = (page - 1) * perPage
    const items = Array.from({ length: Math.max(0, Math.min(perPage, total - start)) }, (_, i) => ({
      id: `r${start + i}`,
      n: start + i,
    }))
    return { items, totalItems: opts.ignoreTotal ? undefined : total }
  }
  return { fn, calls }
}

test('600 条 → 三页拉完（200/页），不多不少', async () => {
  const { fn, calls } = fakeFetch(600)
  const all = await paginateAll(fn)
  assert.equal(all.length, 600)
  // 拿到 600 = totalItems 就停，不会再空跑第 4 页
  assert.deepEqual(calls, [[1, 200], [2, 200], [3, 200]])
  assert.equal(all[0].id, 'r0')
  assert.equal(all[599].id, 'r599')
})

test('刚好整页也停（不会漏最后一页，也不会无限循环）', async () => {
  const { fn } = fakeFetch(400)
  const all = await paginateAll(fn)
  assert.equal(all.length, 400)
})

test('一条都没有 → 只请求一次', async () => {
  const { fn, calls } = fakeFetch(0)
  const all = await paginateAll(fn)
  assert.equal(all.length, 0)
  assert.equal(calls.length, 1)
})

test('服务端不给 totalItems 也能拉完', async () => {
  const { fn } = fakeFetch(450, { ignoreTotal: true })
  assert.equal((await paginateAll(fn)).length, 450)
})

test('翻页期间有人新建记录 → 重复的不算两次', async () => {
  let call = 0
  const fn = async (page: number, perPage: number) => {
    call++
    if (call === 1) return { items: [{ id: 'a' }, { id: 'b' }], totalItems: 3 }
    // 第二页因为新增记录往前挤，b 又出现了一次
    return { items: [{ id: 'b' }, { id: 'c' }], totalItems: 4 }
  }
  const all = await paginateAll(fn, { pageSize: 2 })
  assert.deepEqual(all.map((x: { id: string }) => x.id), ['a', 'b', 'c'])
})

test('maxPages 兜底：服务端一直返回满页也不会无限跑', async () => {
  let calls = 0
  const fn = async (_page: number, perPage: number) => {
    calls++
    return { items: Array.from({ length: perPage }, (_, i) => ({ id: `x${_page}_${i}` })) }
  }
  const all = await paginateAll(fn, { pageSize: 5, maxPages: 3 })
  assert.equal(calls, 3)
  assert.equal(all.length, 15)
})

test('pageSize 超过 500 会被压回 500（PB 上限）', async () => {
  const { fn, calls } = fakeFetch(10)
  await paginateAll(fn, { pageSize: 9999 })
  assert.equal(calls[0][1], 500)
})

test('取数失败直接抛，不吞', async () => {
  const boom = async () => { throw new Error('PB 500') }
  await assert.rejects(() => paginateAll(boom), /PB 500/)
})
