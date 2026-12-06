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
