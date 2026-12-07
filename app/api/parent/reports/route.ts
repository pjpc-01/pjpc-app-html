import { NextRequest, NextResponse } from 'next/server'
import { requireRoles } from '@/lib/api-auth'
import { getAdminToken } from '@/lib/pb-admin-token'
import { pbListAll } from '@/lib/pb-fetch'
import { getParentScope } from '@/lib/parent-scope'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 60

/**
 * GET /api/parent/reports?studentId=
 * 家长端「报告」列表（student_reports）。学生 token 读不到该集合，服务端代取 + 只给自己的孩子。
 */
export async function GET(request: NextRequest) {
  const gate = await requireRoles(request, ['parent'])
  if ('error' in gate) return gate.error

  const email = String((gate.session as any).email || '')
  if (!email) return NextResponse.json({ success: false, error: '账号没有邮箱' }, { status: 400 })

  const scope = await getParentScope(email)
  if (!scope || !scope.childIds.length) {
    return NextResponse.json({ success: false, error: '这个账号还没绑定孩子' }, { status: 403 })
  }

  const wanted = String(new URL(request.url).searchParams.get('studentId') || '').trim()
  const studentId = wanted || scope.childIds[0]
  if (!scope.childIds.includes(studentId)) {
    return NextResponse.json({ success: false, error: '不是你的孩子' }, { status: 403 })
  }

  try {
    const token = await getAdminToken()
    const rows = await pbListAll<any>(
      'student_reports',
      `filter=${encodeURIComponent(`studentId="${studentId}"`)}&sort=-year`,
      { token }
    )
    return NextResponse.json({
      success: true,
      studentId,
      items: rows.map((r: any) => ({
        id: r.id,
        term: r.term || '',
        year: Number(r.year || 0),
        reportDate: r.report_date || '',
        overall: Number(r.overall_avg || 0),
        midterm: Number(r.midterm_avg || 0),
        final: Number(r.final_avg || 0),
        rank: Number(r.class_rank || 0),
        teacherComment: r.teacher_comment || '',
      })),
    })
  } catch (e: any) {
    return NextResponse.json({ success: false, error: String(e?.message || e) }, { status: 500 })
  }
}
