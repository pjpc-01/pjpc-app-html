import type PocketBase from 'pocketbase'

/**
 * 课程时间表「按月一份」的读取与落盘规则（老板 2026-11-28 定的）：
 *
 *   1. 每个月都有一份自己的时间表（schedules.timetable_month = "YYYY-MM"）。
 *   2. 新月份不用手动建：没有自己的记录时，自动沿用「最近一个更早月份」的课表。
 *   3. 一旦在某个月改东西（增/改/删），先把沿用的那份复制成该月自己的快照，再改；
 *      历史月份的行不动，所以过去的月份永远留得住。
 */

export const TEMPLATE_FILTER = 'schedule_type = "course_schedule" && day_of_week != ""'

export interface MonthResolution {
  month: string
  sourceMonth: string | null
  inherited: boolean
  records: any[]
}

export function monthKey(d: Date = new Date()): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
}

export function shiftMonth(month: string, delta: number): string {
  const [y, m] = month.split('-').map(Number)
  const d = new Date(y, m - 1 + delta, 1)
  return monthKey(d)
}

/** 该月有自己记录的月份清单（升序） */
export async function listTimetableMonths(pb: PocketBase): Promise<string[]> {
  const rows = await pb.collection('schedules').getFullList({
    filter: `${TEMPLATE_FILTER} && timetable_month != ""`,
    fields: 'timetable_month',
  })
  return Array.from(new Set(rows.map((r: any) => r.timetable_month))).sort()
}

/** 取某个月的课表；该月没有自己的记录就沿用更早的最近一个月 */
export async function resolveTimetable(pb: PocketBase, month: string): Promise<MonthResolution> {
  const own = await pb.collection('schedules').getFullList({
    filter: `${TEMPLATE_FILTER} && timetable_month = "${month}"`,
  })
  if (own.length > 0) {
    return { month, sourceMonth: month, inherited: false, records: own }
  }
  const all = await pb.collection('schedules').getFullList({
    filter: `${TEMPLATE_FILTER} && timetable_month != ""`,
    sort: '-timetable_month',
  })
  const older = all.filter((r: any) => (r.timetable_month || '') < month)
  const sourceMonth = older.length ? older[0].timetable_month : null
  return {
    month,
    sourceMonth,
    inherited: sourceMonth !== null,
    records: sourceMonth ? older.filter((r: any) => r.timetable_month === sourceMonth) : [],
  }
}

// 复制时只带这些真实字段（course_title 之类不是 PB 字段，写进去会被丢）
const CLONE_FIELDS = [
  'teacher_id', 'teacher_name', 'date', 'start_time', 'end_time', 'center', 'room',
  'status', 'is_overtime', 'hourly_rate', 'total_hours', 'schedule_type', 'notes',
  'class_id', 'course_id', 'day_of_week',
]

/**
 * 把「沿用的那份」落成该月自己的快照。
 * 该月已经有自己的记录 → 什么都不做（幂等，重复调用安全）。
 */
export async function materializeMonth(
  pb: PocketBase,
  month: string,
): Promise<{ created: number; sourceMonth: string | null; already: boolean; mapping: Record<string, string> }> {
  const resolved = await resolveTimetable(pb, month)
  if (!resolved.inherited) {
    return { created: 0, sourceMonth: resolved.sourceMonth, already: true, mapping: {} }
  }
  if (!resolved.sourceMonth) {
    return { created: 0, sourceMonth: null, already: false, mapping: {} }
  }
  let created = 0
  const mapping: Record<string, string> = {}
  for (const rec of resolved.records) {
    const payload: Record<string, any> = { timetable_month: month }
    for (const f of CLONE_FIELDS) {
      if (rec[f] !== undefined && rec[f] !== null) payload[f] = rec[f]
    }
    const createdRec = await pb.collection('schedules').create(payload)
    mapping[rec.id] = createdRec.id
    created++
  }
  return { created, sourceMonth: resolved.sourceMonth, already: false, mapping }
}
