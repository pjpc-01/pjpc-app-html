/**
 * 活动/公告的「还在不在有效期内」（2026-12-07）
 *
 * 为什么：公告栏、学生端公告、教育概览「最新公告」都读 activities，
 * 各自 sort=-date 没过滤，已过期的活动（例如 10 月的预约参观、上个月的假期营）一直挂在公告里。
 * 一处判定，别每个页面各写一遍。
 *
 * 规则：用 end_date（跨天活动）否则 date；当天仍算有效，过了那天就不显示。
 */

export function todayKeyMY(): string {
  return new Date(Date.now() + 8 * 3600 * 1000).toISOString().slice(0, 10)
}

export function activityLastDay(a: any): string {
  return String(a?.end_date || a?.date || '').slice(0, 10)
}

/** 活动是否还没结束（没有日期的一律保留，避免把手工补的记录藏掉） */
export function isActivityCurrent(a: any, today: string = todayKeyMY()): boolean {
  const last = activityLastDay(a)
  if (!last) return true
  return last >= today
}

/**
 * 把活动铺成「一天一条」，日历格子用（2026-12-07 加）
 *
 * 为什么：假期营 12/07–12/18 只存一条记录，日历如果只按 date 放，
 * 家长端 / 教育概览就只看到 7 号一个点。凡是要画格子的地方都必须摊开。
 *
 * 返回：{ "2026-12-07": [活动, ...], ... }；同一天多条按原顺序。
 * guard 90 天：防脏数据（end_date 写成 2099）把循环拖爆。
 */
export function activityByDay<T extends { date?: string; end_date?: string }>(
  list: T[],
  maxDays = 90
): Record<string, T[]> {
  const map: Record<string, T[]> = {}
  for (const a of list || []) {
    const start = String((a as any)?.date || '').slice(0, 10)
    if (!start) continue
    const endRaw = String((a as any)?.end_date || '').slice(0, 10)
    const end = endRaw && endRaw >= start ? endRaw : start
    let cur = new Date(start + 'T00:00:00Z').getTime()
    const stop = new Date(end + 'T00:00:00Z').getTime()
    let guard = 0
    while (cur <= stop && guard++ < maxDays) {
      const k = new Date(cur).toISOString().slice(0, 10)
      ;(map[k] = map[k] || []).push(a)
      cur += 86400000
    }
  }
  return map
}
