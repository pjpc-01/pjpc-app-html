/**
 * 学生「在读 / 不在读」的唯一定义（2026-12-10）
 *
 * 以前每个页面各写一套：有的只挡 graduated，有的挡 graduated+deleted+inactive，
 * 结果停学（withdrawn）的学生在发卡下拉、无卡名单里到处冒出来。
 * 这里定死一份，页面需要全量（学生管理）时自己传 includeInactive，不要再各写一遍。
 */
export const INACTIVE_STUDENT_STATUS = new Set([
  'withdrawn',   // 停学 / 离校（最常被漏掉的那个）
  'inactive',    // 停用
  'deleted',     // 已删
  'transferred', // 转校
  'graduated',   // 毕业
])

/** 在读学生 = status 不属于上面任何一个（没填 status 视为在读） */
export function isActiveStudent(s: { status?: string } | null | undefined): boolean {
  return !INACTIVE_STUDENT_STATUS.has(String(s?.status || 'active').toLowerCase())
}
