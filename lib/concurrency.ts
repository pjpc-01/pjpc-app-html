/**
 * 有限并发（不是 Promise.all 全放，也不是 for 循环一个个等）。
 *
 * 为什么需要：以前到处是
 *   for (const row of rows) { await pbFetch(...) }
 * 一百条记录 = 一百次串行往返，接口就从 200ms 变成 5 秒。改成 Promise.all 又会把 PB 打爆
 * （连接池 + SQLite 写锁），所以要有上限：默认 6 条并发。
 *
 * 用法：
 *   const saved = await mapLimit(rows, 6, (row) => saveOne(row))
 */

export async function mapLimit<T, R>(
  items: readonly T[],
  limit: number,
  worker: (item: T, index: number) => Promise<R>,
  opts: { stopOnError?: boolean } = {}
): Promise<R[]> {
  const list = Array.from(items)
  const concurrency = Math.max(1, Math.min(Math.floor(limit) || 1, list.length || 1))
  const results = new Array<R>(list.length)
  let cursor = 0

  const runOne = async (index: number) => {
    results[index] = await worker(list[index], index)
  }

  const workers = Array.from({ length: concurrency }, async () => {
    while (true) {
      const index = cursor++
      if (index >= list.length) return
      try {
        await runOne(index)
      } catch (err) {
        if (opts.stopOnError) throw err
        // 默认：单条失败不拖垮整批，错误留在原位（undefined），由调用方按需检查
        results[index] = undefined as unknown as R
        void err
      }
    }
  })

  await Promise.all(workers)
  return results
}

/** 顺序执行（需要严格按顺序时才用），语法糖，避免又写出 for + await */
export async function mapSeries<T, R>(items: readonly T[], worker: (item: T, index: number) => Promise<R>): Promise<R[]> {
  return mapLimit(items, 1, worker, { stopOnError: true })
}

/** 小批量分批（每批内部并行、批之间串行），适合写库避免写锁争抢 */
export async function mapBatched<T, R>(
  items: readonly T[],
  batchSize: number,
  worker: (item: T, index: number) => Promise<R>
): Promise<R[]> {
  const list = Array.from(items)
  const out: R[] = []
  const size = Math.max(1, Math.floor(batchSize) || 1)
  for (let i = 0; i < list.length; i += size) {
    const batch = list.slice(i, i + size)
    const res = await Promise.all(batch.map((item, j) => worker(item, i + j)))
    out.push(...res)
  }
  return out
}
