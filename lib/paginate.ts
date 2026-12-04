/**
 * 分页取全量 —— 服务端唯一的「把一张表拉完」实现。
 *
 * 为什么需要：以前到处写 `perPage=500` / `perPage=1000`，意思都是「我猜这张表不会超过这么多」。
 * 猜小了就是静默截断（发票、积分流水、月测都到过 500 以上），猜大了白拉。更坏的是没人知道
 * 到底拉完没拉完。现在一律真分页：一页一页拿，拿满 totalItems 或拿到不满一页为止。
 *
 * 这里的 `paginateAll` 是纯逻辑（不分页的网络细节交给调用方注入的 fetchPage），所以能直接测。
 */

export interface PagedResponse<T> {
  items?: T[]
  totalItems?: number
  page?: number
  perPage?: number
}

export interface PaginateOptions {
  /** 每页多少条，默认 200；上限压到 500（实测本机 0.39.6 允许到 1000，但 500 在任何版本都安全） */
  pageSize?: number
  /** 兜底：最多拉多少页，防止死循环/失控，默认 100 页 = 2 万条 */
  maxPages?: number
  /** 按 id 去重（翻页期间有人新建记录会导致记录在页之间「平移」，出现重复） */
  dedupeBy?: string
}

/**
 * 逐页拉取直到取完。失败直接抛（调用方决定怎么处理）。
 */
export async function paginateAll<T = any>(
  fetchPage: (page: number, perPage: number) => Promise<PagedResponse<T>>,
  opts: PaginateOptions = {}
): Promise<T[]> {
  const pageSize = Math.min(Math.max(opts.pageSize ?? 200, 1), 500)
  const maxPages = Math.max(opts.maxPages ?? 100, 1)
  const dedupeBy = opts.dedupeBy === undefined ? 'id' : opts.dedupeBy

  const out: T[] = []
  const seen = new Set<string>()
  let totalItems: number | undefined

  for (let page = 1; page <= maxPages; page++) {
    const res = await fetchPage(page, pageSize)
    const items = Array.isArray(res?.items) ? res.items : []
    if (typeof res?.totalItems === 'number') totalItems = res.totalItems

    for (const item of items) {
      if (dedupeBy) {
        const key = String((item as Record<string, unknown>)?.[dedupeBy] ?? '')
        if (key) {
          if (seen.has(key)) continue
          seen.add(key)
        }
      }
      out.push(item)
    }

    // 拿到的比一页少 → 后面没有了
    if (items.length < pageSize) break
    // 已经够 totalItems → 不用再问
    if (typeof totalItems === 'number' && out.length >= totalItems) break
  }

  return out
}
