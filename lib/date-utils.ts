/**
 * 日期工具 —— 全站只认「马来西亚本地日期」。
 *
 * 为什么要有这个文件：`new Date().toISOString().slice(0, 10)` 拿到的是 **UTC** 日期。
 * 马来西亚是 UTC+8，所以每天 00:00–08:00 之间它算出来的是「昨天」——
 * 早上 7 点收的款记成昨天、早班考勤算到前一天、月初第一天开票算到上个月。
 * 这类 bug 不报错、页面也不空白，只是数字悄悄错一天，最难查。
 *
 * 规则：凡是「日期」（不含时分秒、要跟数据库 date 字段比对的），一律用这里的函数。
 * 只有真的要 UTC 时间戳（API 之间传 created/updated）才用 toISOString()。
 */

/** 本地日期 YYYY-MM-DD（例：2026-12-01） */
export function localDateKey(d: Date = new Date()): string {
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

/** 本地账期 YYYY-MM（例：2026-12） */
export function localMonthKey(d: Date = new Date()): string {
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  return `${y}-${m}`
}

/** 本地日期 + 时间 YYYY-MM-DD HH:mm:ss（写审计/备注用，不带 Z） */
export function localDateTimeKey(d: Date = new Date()): string {
  const hh = String(d.getHours()).padStart(2, '0')
  const mm = String(d.getMinutes()).padStart(2, '0')
  const ss = String(d.getSeconds()).padStart(2, '0')
  return `${localDateKey(d)} ${hh}:${mm}:${ss}`
}

/** 把 "YYYY-MM-DD" / 日期字符串 或 Date 统一成本地日期 key */
export function toDateKey(value: string | Date | null | undefined): string {
  if (!value) return ''
  if (value instanceof Date) return localDateKey(value)
  const s = String(value)
  const m = s.match(/^(\d{4})-(\d{2})-(\d{2})/)
  if (m) return `${m[1]}-${m[2]}-${m[3]}`
  const d = new Date(s)
  return Number.isNaN(d.getTime()) ? '' : localDateKey(d)
}

/** 本地日期加减天数，返回 YYYY-MM-DD */
export function addDaysKey(days: number, from: Date = new Date()): string {
  const d = new Date(from)
  d.setDate(d.getDate() + days)
  return localDateKey(d)
}
