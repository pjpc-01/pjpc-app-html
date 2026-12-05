import { NextRequest, NextResponse } from 'next/server'
import { requireRoles } from '@/lib/api-auth'
import { getParentScope } from '@/lib/parent-scope'
import { getAdminToken } from '@/lib/pb-admin-token'
import { pbFetchRaw } from '@/lib/pb-fetch'

/**
 * GET /api/parent/student?id=<students.id>
 *
 * 家长端「学生资料」的数据出口。
 * 为什么要服务端代取：students 集合对家长 token 没读权限，而且不能把整条记录丢给前端
 * （里面有个别内部字段）。这里只回白名单字段，并且必须先确认这个孩子确实属于这个家长。
 * 归属校验用 getParentScope：email → parents → student_parents，跟 /api/parent/me 同一套口径。
 */
const FIELDS = [
  'id', 'name', 'student_id', 'grade', 'class_name', 'school', 'center', 'status',
  'gender', 'dob', 'nric', 'address', 'avatar',
  'fatherName', 'fatherPhone', 'motherName', 'motherPhone', 'parentPhone',
  'emergency_contacts', 'pickup_persons', 'healthInfo', 'is_peralihan',
] as const

export async function GET(request: NextRequest) {
  const gate = await requireRoles(request, ['parent'])
  if ('error' in gate) return gate.error

  const email = String((gate.session as any).email || '')
  if (!email) return NextResponse.json({ success: false, error: '账号没有邮箱' }, { status: 400 })

  const id = new URL(request.url).searchParams.get('id') || ''
  if (!id) return NextResponse.json({ success: false, error: '缺少 id' }, { status: 400 })

  try {
    const scope = await getParentScope(email)
    if (!scope) return NextResponse.json({ success: false, error: '没绑定家长资料' }, { status: 403 })
    // 只允许查自己的孩子，别让孩子 id 被枚举
    if (!scope.childIds.includes(id)) {
      return NextResponse.json({ success: false, error: '不是你的孩子' }, { status: 403 })
    }

    const token = await getAdminToken()
    const res = await pbFetchRaw(`/api/collections/students/records/${encodeURIComponent(id)}`, { token })
    if (!res.ok) return NextResponse.json({ success: false, error: '找不到学生资料' }, { status: 404 })
    const s: any = await res.json()

    const student: Record<string, unknown> = {}
    for (const k of FIELDS) student[k] = s[k] ?? null

    return NextResponse.json({ success: true, student, parentName: scope.parentName })
  } catch (e: any) {
    return NextResponse.json({ success: false, error: String(e?.message || e) }, { status: 500 })
  }
}
