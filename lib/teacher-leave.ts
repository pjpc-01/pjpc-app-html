/**
 * 教师请假额度：年假 21 天、病假 14 天（沿用旧教师档案里的默认值）。
 * 剩余 = 额度 − 已批准 − 待审批；待审批先占用，拒绝后自动释放。
 */
export const TEACHER_LEAVE_QUOTA = {
  annual: 21,
  sick: 14,
} as const

export type TeacherLeaveKind = keyof typeof TEACHER_LEAVE_QUOTA

export type TeacherLeaveBalance = {
  quota: number
  approved: number
  pending: number
  remaining: number
}

export function teacherLeaveYearNow(): number {
  // 马来西亚时区的当前年份，避免服务器 UTC 跨年差一年
  return Number(new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kuala_Lumpur', year: 'numeric' }).format(new Date()))
}

export function leaveYearOf(record: any): number {
  const s = String(record?.start_date || record?.created || '')
  const m = s.match(/^(\d{4})/)
  return m ? Number(m[1]) : 0
}

export function computeTeacherLeaveBalance(records: any[], year: number): Record<TeacherLeaveKind, TeacherLeaveBalance> {
  const out: Record<TeacherLeaveKind, TeacherLeaveBalance> = {
    annual: { quota: TEACHER_LEAVE_QUOTA.annual, approved: 0, pending: 0, remaining: TEACHER_LEAVE_QUOTA.annual },
    sick: { quota: TEACHER_LEAVE_QUOTA.sick, approved: 0, pending: 0, remaining: TEACHER_LEAVE_QUOTA.sick },
  }
  for (const r of records || []) {
    const kind = String(r?.leave_type || '') as TeacherLeaveKind
    if (!(kind in out)) continue
    if (leaveYearOf(r) !== year) continue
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
