import { NextRequest, NextResponse } from 'next/server'
import { requireRoles } from '@/lib/api-auth'
import { getAdminToken } from '@/lib/pb-admin-token'
import { performCheckin } from '@/lib/attendance-checkin'

// POST — 统一考勤打卡 + 积分联动
// 核心逻辑在 lib/attendance-checkin.ts（学生卡「手机打卡」共用同一份，别在这里加逻辑）
export async function POST(request: NextRequest) {
  const gate = await requireRoles(request, ['admin', 'teacher', 'office_admin'])
  if ('error' in gate) return gate.error
  try {
    const body = await request.json()
    const {
      person_id, person_type = 'student', person_name,
      center, method = 'nfc', notes = '',
    } = body

    if (!person_id) {
      return NextResponse.json({ error: '缺少必需参数: person_id' }, { status: 400 })
    }

    let token: string
    try { token = await getAdminToken() }
    catch { return NextResponse.json({ error: 'PocketBase 认证失败' }, { status: 401 }) }

    const out = await performCheckin({
      token,
      personId: String(person_id),
      personName: person_name,
      personType: person_type === 'teacher' ? 'teacher' : 'student',
      center,
      method,
      notes,
    })
    return NextResponse.json(out.body, { status: out.status })
  } catch (error: any) {
    console.error('考勤打卡失败:', error)
    return NextResponse.json({ error: error.message }, { status: 500 })
  }
}
