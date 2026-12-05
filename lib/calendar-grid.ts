/**
 * 月历格子计算 —— 全站唯一一份（2026-12-07 收口）
 *
 * 以前每个页面各写一遍「这个月第一天是星期几、要不要补空格」，
 * 6 个页面 6 份实现，还混着 UTC / 本地两种算法，很容易出现「某个月 1 号跑到别的格子里」。
 * 现在统一走这里：
 *   - 计算用 UTC，避免时区把日期串位（PB 全是 UTC，前端本机是 +08）
 *   - 星期几用「周一开头」为准，和排班、接送、家长端一致
 */

export function pad2(n: number): string {
  return String(n).padStart(2, "0")
}

/** 今天的日期键（YYYY-MM-DD），按马来西亚 +08 算，不看浏览器时区 */
export function todayKey(): string {
  return new Date(Date.now() + 8 * 3600 * 1000).toISOString().slice(0, 10)
}

/** YYYY-MM-DD */
export function dateKey(year: number, month: number, day: number): string {
  return `${year}-${pad2(month)}-${pad2(day)}`
}

/** 某年某月的所有格子：null = 补位空格，其余是 'YYYY-MM-DD' */
export function monthCells(year: number, month: number, weekStartsOn: 0 | 1 = 1): (string | null)[] {
  const first = new Date(Date.UTC(year, month - 1, 1))
  const dow = first.getUTCDay() // 0=周日
  const offset = weekStartsOn === 1 ? (dow + 6) % 7 : dow
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate()
  const cells: (string | null)[] = Array(offset).fill(null)
  for (let d = 1; d <= daysInMonth; d++) cells.push(dateKey(year, month, d))
  while (cells.length % 7 !== 0) cells.push(null)
  return cells
}

/** 星期表头 */
export function weekdayLabels(weekStartsOn: 0 | 1 = 1): string[] {
  const sun = ["日", "一", "二", "三", "四", "五", "六"]
  return weekStartsOn === 1 ? [...sun.slice(1), sun[0]] : sun
}

/** 'YYYY-MM' 加减月份 */
export function shiftMonth(ym: string, delta: number): string {
  const y = Number(ym.slice(0, 4))
  const m = Number(ym.slice(5, 7))
  const d = new Date(Date.UTC(y, m - 1 + delta, 1))
  return `${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}`
}

/** 该月的起止日期键（含） */
export function monthRange(ym: string): { start: string; end: string } {
  const y = Number(ym.slice(0, 4))
  const m = Number(ym.slice(5, 7))
  return { start: dateKey(y, m, 1), end: dateKey(y, m, new Date(Date.UTC(y, m, 0)).getUTCDate()) }
}

/** 星期几（1=周一 … 7=周日），按日期键算，UTC 安全 */
export function weekdayOf(key: string): number {
  const dow = new Date(key + "T00:00:00Z").getUTCDay()
  return dow === 0 ? 7 : dow
}

/** 带前后补齐的整月格子（含上下月的日期，供「月历要显示邻月灰格」的页面用） */
export function monthCellsExtended(year: number, month: number, weekStartsOn: 0 | 1 = 1): string[] {
  const first = new Date(Date.UTC(year, month - 1, 1))
  const dow = first.getUTCDay()
  const offset = weekStartsOn === 1 ? (dow + 6) % 7 : dow
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate()
  const total = Math.ceil((offset + daysInMonth) / 7) * 7
  const start = new Date(Date.UTC(year, month - 1, 1 - offset))
  const out: string[] = []
  for (let i = 0; i < total; i++) {
    const d = new Date(start)
    d.setUTCDate(start.getUTCDate() + i)
    out.push(d.toISOString().slice(0, 10))
  }
  return out
}
