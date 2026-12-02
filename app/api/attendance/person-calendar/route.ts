import { NextRequest, NextResponse } from 'next/server'
import { requireRoles } from '@/lib/api-auth'
import { getAdminToken } from '@/lib/pb-admin-token'
import { toLocalMonthKey } from "@/lib/utils"
import { pbEsc } from '@/lib/pb-filter'

const PB_URL = 'http://127.0.0.1:8090'

async function pbAuth(): Promise<string> {
  return getAdminToken()
}

// GET — 单人月度考勤日历
// Query: ?person_id=B10&person_type=student&month=2026-07
export async function GET(request: NextRequest) {
  const gate = await requireRoles(request, ['admin', 'teacher', 'office_admin'])
  if ('error' in gate) return gate.error
  try {
    const token = await pbAuth()
    const { searchParams } = new URL(request.url)
    const person_id = searchParams.get('person_id')
    const person_type = searchParams.get('person_type') || 'student'
    const month = searchParams.get('month') || toLocalMonthKey()

    if (!person_id) {
      return NextResponse.json({ error: '缺少 person_id' }, { status: 400 })
    }

    const isTeacher = person_type === 'teacher'
    const collection = isTeacher ? 'teacher_attendance' : 'student_attendance'
    const idField = isTeacher ? 'teacher_id' : 'student_id'

    // Fetch all records for this person in the given month
    // 用 date（考勤日期）过滤而不是 created（写入时间，补录会串月）；
    // 上限用「下月 1 日」排他，避免 toISOString 的 UTC 偏移把月末最后一天漏掉
    const startDate = `${month}-01`
    const [y, m] = month.split('-').map(Number)
    const nextMonthStart = m === 12 ? `${y + 1}-01-01` : `${y}-${String(m + 1).padStart(2, '0')}-01`

    const filter = `${idField}="${person_id}" && date >= "${startDate}" && date < "${nextMonthStart}"`

    const url = `${PB_URL}/api/collections/${collection}/records?perPage=500&sort=date,created&filter=${encodeURIComponent(filter)}`
    const res = await fetch(url, { headers: { Authorization: token } }).then(r => r.json())

    // Build calendar map: date → { check_ins: [...], check_outs: [...] }
    const calendar: Record<string, { check_ins: string[]; check_outs: string[] }> = {}

    for (const r of (res.items || [])) {
      const date = (r.date || r.created || '').split('T')[0].split(' ')[0]
      if (!date) continue

      if (!calendar[date]) calendar[date] = { check_ins: [], check_outs: [] }

      const notes = r.notes || ''
      // 一行可能同时含签到+签退（2026-09-28 修复后的模型）；老脏数据的 [签退] 行把离开时间存在 check_in
      if (notes.startsWith('[签退]')) {
        if (r.check_in) calendar[date].check_outs.push(r.check_in)
      } else {
        if (r.check_in) calendar[date].check_ins.push(r.check_in)
        if (r.check_out) calendar[date].check_outs.push(r.check_out)
      }
    }

    // Also get person name
    const personCollection = isTeacher ? 'teachers' : 'students'
    const personRes = await fetch(
      `${PB_URL}/api/collections/${personCollection}/records?perPage=1&filter=id="${pbEsc(person_id)}"`,
      { headers: { Authorization: token } }
    ).then(r => r.json())
    const personName = personRes.items?.[0]?.name || person_id

    return NextResponse.json({
      success: true,
      person_id,
      person_type,
      person_name: personName,
      month,
      calendar,
      total_days: Object.keys(calendar).length,
    })
  } catch (error: any) {
    console.error('个人考勤报告失败:', error)
    return NextResponse.json({ error: error.message }, { status: 500 })
  }
}
