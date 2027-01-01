/**
 * 年级升级规则（年末升级 · 唯一源头）
 *
 * 老板口径（2026-12-12）：
 *   - Standard 1–5 自动 +1
 *   - Standard 6：勾了 peralihan → Peralihan；没勾 → Form 1
 *   - Peralihan → Form 1			（预备班只比同龄多一年，就一次）
 *   - Form 1–5 自动 +1；Form 6 不动（毕业由人决定，工具只提示）
 *   - 「明年新生」→ 按生日算（currentYear - 出生年：7–12 → Standard 1–6，13–17 → Form 1–5，18–19 → Form 6）
 *   - 已经停学（status != active）的不动
 *   - 设了「停学日期」且到期的 → 不升级，直接转停学
 *
 * ⚠️ 只做纯计算，不碰数据库 —— 写库在 app/api/admin/year-transition/route.ts。
 */

export type PromoAction = 'promote' | 'stop' | 'skip'

export interface PromoRow {
  id: string
  name: string
  student_id: string
  center: string
  status: string
  is_peralihan: boolean
  leave_date: string
  dob: string
  from: string
  to: string
  action: PromoAction
  reason: string
}

const NEXT_STD: Record<string, string> = {
  'Standard 1': 'Standard 2',
  'Standard 2': 'Standard 3',
  'Standard 3': 'Standard 4',
  'Standard 4': 'Standard 5',
  'Standard 5': 'Standard 6',
}

const NEXT_FORM: Record<string, string> = {
  'Form 1': 'Form 2',
  'Form 2': 'Form 3',
  'Form 3': 'Form 4',
  'Form 4': 'Form 5',
  'Form 5': 'Form 6',
}

/** 按生日算年级（学年 year 那一年 1 月时的读级） */
export function gradeFromDob(dob: string, year: number): string {
  const y = Number(String(dob || '').slice(0, 4))
  if (!y) return ''
  const age = year - y
  if (age >= 7 && age <= 12) return `Standard ${age - 6}`
  if (age >= 13 && age <= 17) return `Form ${age - 12}`
  if (age >= 18 && age <= 19) return 'Form 6'
  return ''
}

/**
 * 算一年后的变化。
 * @param students 原始 students 记录（grade 要已归一成 canonical）
 * @param year 升级后的学年，例如 2027（1 月开始）
 * @param asOf 判断停学到期用的日期（一般是升级生效日，YYYY-MM-DD）
 */
export function computePromotions(
  students: any[],
  year: number,
  asOf?: string
): PromoRow[] {
  const cutoff = asOf || `${year}-01-01`
  const rows: PromoRow[] = []

  for (const s of students) {
    const from = String(s.grade || '').trim()
    const base: Omit<PromoRow, 'to' | 'action' | 'reason'> = {
      id: s.id,
      name: s.name || '',
      student_id: s.student_id || '',
      center: s.center || '',
      status: s.status || '',
      is_peralihan: !!s.is_peralihan,
      leave_date: (s.leave_date || '').slice(0, 10),
      dob: (s.dob || '').slice(0, 10),
      from,
    }

    // 1) 停学日期到期 → 停学，不升级
    if (base.leave_date && base.leave_date <= cutoff) {
      rows.push({ ...base, to: from, action: 'stop', reason: `${base.leave_date} 已到停学日期` })
      continue
    }

    // 2) 已经不在读 → 不动
    if (base.status !== 'active') {
      rows.push({ ...base, to: from, action: 'skip', reason: `状态 ${base.status}，不升级` })
      continue
    }

    // 3) 明年新生 → 按生日进级
    if (from === '明年新生') {
      const g = gradeFromDob(base.dob, year)
      if (!g) {
        rows.push({ ...base, to: from, action: 'skip', reason: '明年新生但没有生日，无法按年龄算' })
      } else {
        rows.push({ ...base, to: g, action: 'promote', reason: '明年新生按生日进级' })
      }
      continue
    }

    // 3.5) 已经按 2027 年龄在正确年级（例如提前把「明年新生」转成 Standard 1）→ 不再重复升一格
    const expected = base.dob ? gradeFromDob(base.dob, year) : ''
    if (expected && expected === from) {
      rows.push({ ...base, to: from, action: 'skip', reason: `按生日 ${year} 年已在 ${expected}，不再升级` })
      continue
    }

    // 4) 小学 → 下一年级
    if (NEXT_STD[from]) {
      rows.push({ ...base, to: NEXT_STD[from], action: 'promote', reason: '小学升一级' })
      continue
    }

    // 5) 六年级 → 预备班 / 中一
    if (from === 'Standard 6') {
      rows.push({
        ...base,
        to: base.is_peralihan ? 'Peralihan' : 'Form 1',
        action: 'promote',
        reason: base.is_peralihan ? '六年级 + 勾了 peralihan → 预备班（多一年）' : '六年级 → 中一',
      })
      continue
    }

    // 6) 预备班 → 中一
    if (from === 'Peralihan') {
      rows.push({ ...base, to: 'Form 1', action: 'promote', reason: '预备班 → 中一' })
      continue
    }

    // 7) 中学 Form 1–3 → +1
    if (NEXT_FORM[from]) {
      rows.push({ ...base, to: NEXT_FORM[from], action: 'promote', reason: '中学升一级' })
      continue
    }

    // 8) Form 4/5/6 与空年级 → 不明自动
    if (from === 'Form 6') {
      rows.push({ ...base, to: from, action: 'skip', reason: '中六毕业，需人工决定去留' })
    } else {
      rows.push({ ...base, to: from, action: 'skip', reason: from ? `年级「${from}」不认识` : '没有年级' })
    }
  }

  return rows
}

export function promoStats(rows: PromoRow[]) {
  return {
    total: rows.length,
    promote: rows.filter(r => r.action === 'promote').length,
    stop: rows.filter(r => r.action === 'stop').length,
    skip: rows.filter(r => r.action === 'skip').length,
  }
}
