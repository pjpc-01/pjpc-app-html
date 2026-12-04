/**
 * 浏览器端「把一张表拉完」—— 走 /api/pocketbase-proxy，真分页。
 *
 * 以前前端到处写 `?perPage=500`，意思是「我猜不会超过 500 条」。猜小了就是静默少算：
 * 发票 663 行、课表 1127 行、积分流水 9875 行 —— 首页统计、课表、积分榜都吃过亏。
 *
 * 用法：
 *   const rows = await fetchAllPaged('invoices', `sort=-created&filter=${encodeURIComponent('deleted!=true')}`)
 */

import { paginateAll } from './paginate'

export interface FetchAllOptions {
  pageSize?: number
  maxPages?: number
  /** 中止用（页面卸载时） */
  signal?: AbortSignal
}

export async function fetchAllPaged<T = any>(
  collection: string,
  query = '',
  opts: FetchAllOptions = {}
): Promise<T[]> {
  const raw = String(query || '').replace(/^\?/, '')
  const kept = raw
    .split('&')
    .filter(Boolean)
    .filter(kv => !/^(page|perPage|skipTotal)=/i.test(kv))
    .join('&')

  return paginateAll<T>(async (page, perPage) => {
    const qs = [kept, `page=${page}`, `perPage=${perPage}`].filter(Boolean).join('&')
    const res = await fetch(`/api/pocketbase-proxy/api/collections/${collection}/records?${qs}`, {
      cache: 'no-store',
      signal: opts.signal,
    })
    if (!res.ok) throw new Error(`取 ${collection} 失败：HTTP ${res.status}`)
    const d = await res.json().catch(() => null)
    return { items: d?.items || [], totalItems: d?.totalItems }
  }, { pageSize: opts.pageSize, maxPages: opts.maxPages })
}
