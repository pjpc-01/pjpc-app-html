/**
 * 量 PocketBase 的分页上限 + 验「真分页能拉全」。
 *
 * 用法：
 *   node --env-file=.env.local --import tsx scripts/check-pagination.mjs point_logs
 *   node --env-file=.env.local --import tsx scripts/check-pagination.mjs invoices
 *
 * 为什么要这个：perPage 超过服务端上限会被静默压回，响应照样 200。
 * 上限按版本不同（0.39.6 实测 1000，老版本常见 500），别背数字，量一次。
 */
import { pbFetch, pbListAll } from '../lib/pb-fetch.ts'

const coll = process.argv[2]
if (!coll) {
  console.error('用法: node --env-file=.env.local --import tsx scripts/check-pagination.mjs <collection>')
  process.exit(1)
}

const probe = await pbFetch(`/api/collections/${coll}/records?perPage=1&fields=id`)
const total = Number(probe.totalItems || 0)
console.log(`集合 ${coll}：totalItems = ${total}\n`)

let cap = 0
for (const pp of [200, 500, 1000, 2000, 5000]) {
  const r = await pbFetch(`/api/collections/${coll}/records?perPage=${pp}&fields=id`)
  const n = r.items.length
  const clamped = total > pp && n < pp
  console.log(`  请求 perPage=${String(pp).padEnd(5)} → 返回 ${String(n).padEnd(5)} ${clamped ? '← 被服务端压回' : ''}`)
  if (!clamped) cap = pp
}
console.log(`  → 本机实际上限：${cap || '未测出'}（超过这个数会被静默压回）\n`)

const all = await pbListAll(coll, 'fields=id', { pageSize: 200 })
const uniq = new Set(all.map(x => x.id)).size
const oneShot = await pbFetch(`/api/collections/${coll}/records?perPage=5000&fields=id`)
console.log(`pbListAll → ${all.length} 条（唯一 id ${uniq}）`)
console.log(`单次请求 → ${oneShot.items.length} 条`)
console.log(all.length === total ? `✓ 拉全了（totalItems ${total}）` : `✗ 差 ${total - all.length} 条`)
process.exit(all.length === total && uniq === all.length ? 0 : 1)
