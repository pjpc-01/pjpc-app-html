/**
 * 活动报名的「按天选档」（2026-12-07）
 *
 * 老板给的 Google Form 是这张表：一个活动 + 每一天选一档，家长签名同意。
 * 档位固定 5 个（表里就这 5 种），不要自己发明：
 *   full_programme  全天 + 参加活动
 *   full_no_programme 全天、不参加活动（只是留在中心）
 *   half_lunch      半天 + 含午餐
 *   half_no_lunch   半天 + 不含午餐
 *   absent          缺席
 *
 * 假期营那种 7–18 号的活动只排周一到周五（表里 12/12、13/12 周末没有列）。
 * 家长端、后台、对名单都用这一份，别再各自写一遍。
 */
export const DAY_MODES = [
  { key: 'full_programme', zh: '全天参加活动', en: 'Full day + programme' },
  { key: 'full_no_programme', zh: '全天不参加活动', en: 'Full day, no programme' },
  { key: 'half_lunch', zh: '半天含午餐', en: 'Half day + lunch' },
  { key: 'half_no_lunch', zh: '半天不含午餐', en: 'Half day, no lunch' },
  { key: 'absent', zh: '缺席', en: 'Absent' },
] as const

export type DayMode = (typeof DAY_MODES)[number]['key']

export const MODE_KEYS: string[] = DAY_MODES.map((m) => m.key)

export function modeLabel(key: string, lang: 'zh' | 'en' = 'zh'): string {
  const hit = DAY_MODES.find((m) => m.key === key)
  if (!hit) return ''
  return lang === 'en' ? hit.en : hit.zh
}

/** "YYYY-MM-DD" + n 天 */
function addDays(ymd: string, n: number): string {
  const [y, m, d] = ymd.split('-').map(Number)
  const dt = new Date(Date.UTC(y, m - 1, d + n))
  return dt.toISOString().slice(0, 10)
}

/** 0=周日 … 6=周六 */
function dow(ymd: string): number {
  const [y, m, d] = ymd.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay()
}

/**
 * 活动铺成「要选档的每一天」。
 * 单日活动 → 就那一天；跨天活动 → date 到 end_date，默认跳过周末（假期营口径）。
 * includeWeekend=true 才把周末算进去（真正的周末活动）。
 */
export function activityDays(dateRaw: string, endDateRaw?: string, includeWeekend = false): string[] {
  const start = String(dateRaw || '').slice(0, 10)
  if (!/^\d{4}-\d{2}-\d{2}$/.test(start)) return []
  const end = String(endDateRaw || '').slice(0, 10)
  const last = /^\d{4}-\d{2}-\d{2}$/.test(end) && end >= start ? end : start

  const out: string[] = []
  let cur = start
  let guard = 0
  while (cur <= last && guard < 120) {
    const d = dow(cur)
    if (includeWeekend || (d !== 0 && d !== 6)) out.push(cur)
    cur = addDays(cur, 1)
    guard++
  }
  return out
}

/**
 * 这个活动开放哪几档 —— 老板建活动时自己在后台勾，不勾就默认 5 档全开。
 * 存在 `activities.reg_options`（json 数组，值就是上面的 key），老数据没有这个字段也不影响。
 */
export function optionsFor(act: { reg_options?: any } | null | undefined): string[] {
  const raw = act?.reg_options
  const arr = Array.isArray(raw) ? raw.map(String) : (typeof raw === 'string' ? (() => { try { const v = JSON.parse(raw); return Array.isArray(v) ? v.map(String) : [] } catch { return [] } })() : [])
  const picked = arr.filter((k) => MODE_KEYS.includes(k))
  return picked.length ? picked : [...MODE_KEYS]
}

/** 报名还开不开：活动没关报名、也没过截止日（截止日当天 23:59 前都算开） */
export function registrationOpen(act: { reg_enabled?: boolean; reg_deadline?: string } | null | undefined, todayYmd: string): boolean {
  if (act?.reg_enabled === false) return false
  const dl = String(act?.reg_deadline || '').slice(0, 10)
  if (/^\d{4}-\d{2}-\d{2}$/.test(dl) && todayYmd > dl) return false
  return true
}

/** 这一档算不算「来中心」（缺席不算） */
export function modeCounts(mode: string): boolean {
  return mode !== 'absent'
}
