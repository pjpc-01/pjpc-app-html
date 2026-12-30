/**
 * 教师年假 / 病假额度（马来西亚《1955 年就业法》最低标准）
 *
 * 年假：服务 <2 年 8 天；2–5 年 12 天；>5 年 16 天
 * 病假：服务 <2 年 14 天；2–5 年 18 天；>5 年 22 天
 *
 * 2026-12-30 老板确认的六位老师按各自年假周期（周年制）：
 *   Hin Choon Ping 12 / 2025-07 起；Mah Wei Leong 16 / 2025-07 起；
 *   NG SZE EN (Alicia) 12 / 2025-07 起；NG SHI JIE 8 / 2025-12 起；
 *   Thong Wei Ting 8 / 2025-11 起；Josephine (Joseph) 8 / 2026-04 起。
 * 名单外老师按 hireDate 自动套劳动法最低标准。
 */
export const TEACHER_LEAVE_QUOTA = {
  annual: 8,
  sick: 14,
} as const

export type TeacherLeaveKind = keyof typeof TEACHER_LEAVE_QUOTA

export type TeacherLeaveBalance = {
  quota: number
  approved: number
  pending: number
  remaining: number
}

type LeaveProfile = {
  name: string
  annual: number
  cycleStart: string
}

const PROFILES: Record<string, LeaveProfile> = {
  mt7osaldds8t16o: { name: 'Hin Choon Ping', annual: 12, cycleStart: '2025-07-01' },
  dyfrhmmr5mxuvn9: { name: 'Mah Wei Leong', annual: 16, cycleStart: '2025-07-01' },
  '1jm7uaduc52r2yk': { name: 'NG SZE EN (Alicia)', annual: 12, cycleStart: '2025-07-01' },
  '2lfn7uyp29txxa4': { name: 'NG SHI JIE', annual: 8, cycleStart: '2025-12-01' },
  voxd2bqzb5st8n7: { name: 'Thong Wei Ting', annual: 8, cycleStart: '2025-11-01' },
  yach06vagnk6f9r: { name: 'Josephine Pooi Yin Lee (Joseph)', annual: 8, cycleStart: '2026-04-01' },
}

const fmtDate = (ms: number) => {
  const d = new Date(ms)
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`
}

function parseDateKey(v: any): { y: number; m: number; d: number } | null {
  const s = String(v || '').slice(0, 10)
  const m = s.match(/^(\d{4})-(\d{2})-(\d{2})$/)
  if (!m) return null
  return { y: Number(m[1]), m: Number(m[2]), d: Number(m[3]) }
}

export function myDateKeyNow(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kuala_Lumpur', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date())
}

export function leaveYearOf(record: any): number {
  const s = String(record?.start_date || record?.created || '')
  const m = s.match(/^(\d{4})/)
  return m ? Number(m[1]) : 0
}

function fullYearsBetween(hire: string, asOf: string): number {
  const h = parseDateKey(hire), a = parseDateKey(asOf)
  if (!h || !a) return 0
  let years = a.y - h.y
  if (a.m < h.m || (a.m === h.m && a.d < h.d)) years--
  return Math.max(0, years)
}

function statutoryForYears(years: number): { annual: number; sick: number } {
  if (years >= 5) return { annual: 16, sick: 22 }
  if (years >= 2) return { annual: 12, sick: 18 }
  return { annual: 8, sick: 14 }
}

function quotaOf(teacher: any, asOf: string): { annual: number; sick: number } {
  const id = String(teacher?.id || '')
  const p = PROFILES[id]
  if (p) {
    const base = statutoryForYears(p.annual >= 16 ? 5 : p.annual >= 12 ? 2 : 0)
    return { annual: p.annual, sick: base.sick }
  }
  return statutoryForYears(fullYearsBetween(String(teacher?.hireDate || ''), asOf))
}

/** 每位老师的年假周期（周年制）：anchor 月日，从含 asOf 的那一年算起 */
export function cycleForTeacher(teacher: any, asOf: string = myDateKeyNow()): { start: string; end: string } {
  const id = String(teacher?.id || '')
  const p = PROFILES[id]
  const anchor = parseDateKey(p?.cycleStart || teacher?.hireDate || '')
  const a = parseDateKey(asOf) || parseDateKey(myDateKeyNow())!
  if (!anchor) return { start: `${a.y}-01-01`, end: `${a.y}-12-31` }
  let sy = a.y
  if (Date.UTC(a.y, a.m - 1, a.d) < Date.UTC(sy, anchor.m - 1, anchor.d)) sy--
  const startMs = Date.UTC(sy, anchor.m - 1, anchor.d)
  const endMs = Date.UTC(sy + 1, anchor.m - 1, anchor.d) - 86400000
  return { start: fmtDate(startMs), end: fmtDate(endMs) }
}

export function computeTeacherLeaveBalance(records: any[], teacher: any, asOf: string = myDateKeyNow()): Record<TeacherLeaveKind, TeacherLeaveBalance> {
  const quota = quotaOf(teacher, asOf)
  const cycle = cycleForTeacher(teacher, asOf)
  const out: Record<TeacherLeaveKind, TeacherLeaveBalance> = {
    annual: { quota: quota.annual, approved: 0, pending: 0, remaining: quota.annual },
    sick: { quota: quota.sick, approved: 0, pending: 0, remaining: quota.sick },
  }
  for (const r of records || []) {
    const kind = String(r?.leave_type || '') as TeacherLeaveKind
    if (!(kind in out)) continue
    const day = String(r?.start_date || '').slice(0, 10)
    if (!day || day < cycle.start || day > cycle.end) continue
    const status = String(r?.status || '')
    if (status !== 'approved' && status !== 'pending') continue
    const days = Number(r?.total_days || 0)
    if (!Number.isFinite(days) || days <= 0) continue
    out[kind][status === 'approved' ? 'approved' : 'pending'] += days
  }
  for (const kind of Object.keys(out) as TeacherLeaveKind[]) {
    const b = out[kind]
    b.approved = Math.round(b.approved * 100) / 100
    b.pending = Math.round(b.pending * 100) / 100
    b.remaining = Math.max(0, Math.round((b.quota - b.approved - b.pending) * 100) / 100)
  }
  return out
}

export function teacherIdOfRecord(record: any): string {
  const v = record?.teacher_id
  if (Array.isArray(v)) return String(v[0] || '')
  return String(v || '')
}
