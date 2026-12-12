import { pbFetchRaw, pbListAll } from '@/lib/pb-fetch'
import { getAdminToken } from '@/lib/pb-admin-token'
import { gradeCanon } from '@/lib/grades'

/**
 * 学生的整周课表（2026-12-07 抽出来）
 *
 * 学生端 /my/timetable 和家长端 /parent/timetable 必须一模一样，
 * 所以只有这一份实现：按学生年级找课程 → 找这些课程的排课 → 归到「星期」。
 *
 * 排课表的日期有两种存法：真实日期（date）和每周固定（day_of_week），
 * 而且 day_of_week 里混着 Mon / Monday / 周一 / 星期一，统一走 DAY_ALIAS。
 */
export const DAY_ORDER = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'] as const

export const DAY_ALIAS: Record<string, string> = {
  Mon: 'Monday', Tue: 'Tuesday', Wed: 'Wednesday', Thu: 'Thursday', Fri: 'Friday', Sat: 'Saturday', Sun: 'Sunday',
  周一: 'Monday', 周二: 'Tuesday', 周三: 'Wednesday', 周四: 'Thursday', 周五: 'Friday', 周六: 'Saturday', 周日: 'Sunday',
  星期一: 'Monday', 星期二: 'Tuesday', 星期三: 'Wednesday', 星期四: 'Thursday', 星期五: 'Friday', 星期六: 'Saturday', 星期日: 'Sunday',
}

export const DAY_ZH: Record<string, string> = {
  Monday: '星期一', Tuesday: '星期二', Wednesday: '星期三', Thursday: '星期四',
  Friday: '星期五', Saturday: '星期六', Sunday: '星期日',
}

export type WeekRow = {
  id: string
  date: string
  day_of_week: string
  day: string        // 归一化后的星期（Monday..Sunday）
  day_zh: string
  start_time: string
  end_time: string
  course: string
  teacher: string
  room: string
}

/** 某天是星期几（登录后显示当天用）；输入日期字符串 */
export function weekdayOf(dateStr: string): string {
  const key = String(dateStr || '').slice(0, 10)
  if (!key) return ''
  const d = new Date(key + 'T00:00:00')
  if (Number.isNaN(d.getTime())) return ''
  return DAY_ORDER[(d.getDay() + 6) % 7]
}

/** 把 day_of_week 的乱写法归一成 Monday..Sunday */
export function dayKey(raw: string): string {
  const v = String(raw || '').trim()
  if (!v) return ''
  return DAY_ALIAS[v] || (DAY_ORDER.includes(v as any) ? v : '')
}

/**
 * 同一门课同一时段会在多个中心/多行重复（真实日期那批 + 每周固定模板那批），
 * 「今天」这种按天筛完必须再去一次重，否则一节课会列七八行（学生端实测 08:30 BM 重复 5 次）。
 */
export function uniqueClasses(rows: WeekRow[]): WeekRow[] {
  const seen = new Set<string>()
  const out: WeekRow[] = []
  for (const r of rows) {
    const k = `${r.course}|${r.start_time}|${r.end_time}|${r.teacher}`
    if (seen.has(k)) continue
    seen.add(k)
    out.push(r)
  }
  return out
}

/**
 * 按年级出整周课表
 *
 * month：默认当月（+08）。排课表里同一年级跨了整整一学年（8 月到次年 1 月都有），
 * 全取出来会让同一个「周一 10:00」堆上五门课。只取当月（当月没数据就顺延到下个月，
 * 再没有就退回上月）才不会糊成一团。
 */
export async function buildWeekSchedule(gradeRaw: string, month?: string): Promise<WeekRow[]> {
  const token = await getAdminToken()
  const canon = gradeCanon(gradeRaw)

  const coursesRes = await pbFetchRaw(
    '/api/collections/courses/records?perPage=300&fields=id,title,subject,grade_level',
    { token }
  )
  const courses: any[] = coursesRes.ok ? (await coursesRes.json())?.items || [] : []

  // 课表上千行，必须真分页（perPage=500 会截断成半张课表）
  const schedules = await pbListAll<any>(
    'schedules',
    'fields=id,course_id,course_title,date,day_of_week,start_time,end_time,teacher_name,room',
    { token }
  )

  const myCourseIds = new Set(
    courses.filter((c) => gradeCanon(c.grade_level) === canon).map((c) => c.id)
  )
  const titleOf = new Map(courses.map((c) => [c.id, c.title]))

  const nowMY = new Date(Date.now() + 8 * 3600 * 1000)
  const thisMonth = `${nowMY.getUTCFullYear()}-${String(nowMY.getUTCMonth() + 1).padStart(2, '0')}`
  const wantMonth = (month && /^\d{4}-\d{2}$/.test(month)) ? month : thisMonth

  const seen = new Set<string>()
  const rows = schedules
    .filter((s: any) => myCourseIds.has(s.course_id))
    // 同一门课同一时段会在多个中心/多行重复，学生只看一行
    .filter((s: any) => {
      // 带老师：双师（同一节两位老师）要保留两行，课表那边会并成「SC + DLP」；不带老师会被砍掉一位
      const k = `${s.course_id}|${String(s.date || '').slice(0, 10)}|${s.day_of_week}|${s.start_time}|${s.teacher_name || ''}`
      if (seen.has(k)) return false
      seen.add(k)
      return true
    })
    .map((s: any) => {
      const day = weekdayOf(s.date) || dayKey(s.day_of_week)
      return {
        id: s.id,
        date: String(s.date || '').slice(0, 10),
        day_of_week: s.day_of_week || '',
        day,
        day_zh: DAY_ZH[day] || day || '',
        start_time: s.start_time || '',
        end_time: s.end_time || '',
        course: titleOf.get(s.course_id) || s.course_title || '',
        teacher: s.teacher_name || '',
        room: s.room || '',
      }
    })
    .filter((r) => r.day)

  // 有真实日期的按月份收；没有日期的（纯每周固定模板）永远保留
  const dated = rows.filter((r) => r.date)
  const undated = rows.filter((r) => !r.date)

  const inMonth = (m: string) => dated.filter((r) => r.date.startsWith(m))
  const shift = (m: string, delta: number) => {
    const [y, mm] = m.split('-').map(Number)
    const d = new Date(Date.UTC(y, mm - 1 + delta, 1))
    return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`
  }
  const candidates = [wantMonth, shift(wantMonth, 1), shift(wantMonth, -1)]
  for (const m of candidates) {
    const hit = inMonth(m)
    if (hit.length) return [...hit, ...undated]
  }
  return [...dated, ...undated]
}
