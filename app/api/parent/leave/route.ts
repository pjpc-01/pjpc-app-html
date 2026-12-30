import { NextRequest, NextResponse } from 'next/server'
import { requireRoles } from '@/lib/api-auth'
import { getParentScope } from '@/lib/parent-scope'
import { getAdminToken } from '@/lib/pb-admin-token'
import { PB_URL } from '@/lib/pb-fetch'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

/**
 * GET /api/parent/leave?studentId=
 *
 * 家长看自己孩子的请假记录（2026-12 加）——
 * 以前提交完就没了：批没批、几天、谁批的，家长端一概看不到。
 * 只读；提交仍走 POST /api/student-leave。
 */
export async function GET(request: NextRequest) {
  const gate = await requireRoles(request, ['parent'])
  if ('error' in gate) return gate.error

  const email = String((gate.session as any).email || '')
  if (!email) return NextResponse.json({ success: false, error: '账号没有邮箱' }, { status: 400 })

  try {
    const scope = await getParentScope(email)
    if (!scope || !scope.childIds.length) {
      return NextResponse.json({ success: false, error: '没有关联孩子' }, { status: 403 })
    }
    const asked = String(request.nextUrl.searchParams.get('studentId') || '').trim()
    if (asked && !scope.childIds.includes(asked)) {
      return NextResponse.json({ success: false, error: '不是你的孩子' }, { status: 403 })
    }

    const token = await getAdminToken()
    const auth = { Authorization: 'Bearer ' + String(token).replace(/^Bearer\s+/i, '') }
    const ids = asked ? [asked] : scope.childIds
    const filter = `(${ids.map((id) => `student_id="${id}"`).join('||')})`
    const res = await fetch(
      `${PB_URL}/api/collections/student_leave_record/records?perPage=100&sort=-start_date&filter=${encodeURIComponent(filter)}`,
      { headers: auth, cache: 'no-store' }
    )
    if (!res.ok) return NextResponse.json({ success: false, error: '读取请假记录失败' }, { status: 502 })
    const data: any = await res.json()

    // 学生姓名（家长端要显示是哪个孩子提的）
    const names: Record<string, string> = {}
    if (ids.length) {
      const sres = await fetch(
        `${PB_URL}/api/collections/students/records?perPage=100&fields=id,name&filter=${encodeURIComponent(`(${ids.map((id) => `id="${id}"`).join('||')})`)}`,
        { headers: auth, cache: 'no-store' }
      )
      if (sres.ok) {
        const sj: any = await sres.json()
        for (const s of sj?.items || []) names[s.id] = s.name || ''
      }
    }

    return NextResponse.json({
      success: true,
      items: (data?.items || []).map((r: any) => ({
        id: r.id,
        studentId: r.student_id || '',
        studentName: names[r.student_id] || '',
        type: r.leave_type || '',
        start: String(r.start_date || '').slice(0, 10),
        end: String(r.end_date || '').slice(0, 10),
        days: Number(r.total_days || 0),
        reason: r.reason || '',
        status: r.status || '',
        appliedDate: String(r.applied_date || r.created || '').slice(0, 10),
        appliedAt: r.applied_date || r.created || '',
        approvedBy: r.approved_by || '',
        approvedDate: String(r.approved_date || '').slice(0, 10),
        rejectionReason: r.rejection_reason || '',
      })),
    })
  } catch (e: any) {
    return NextResponse.json({ success: false, error: String(e?.message || e) }, { status: 500 })
  }
}
