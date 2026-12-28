import { NextRequest, NextResponse } from 'next/server'
import { requireRoles } from '@/lib/api-auth'
import { getAdminToken } from '@/lib/pb-admin-token'
import { pbListAll } from '@/lib/pb-fetch'
import { scoreToGrade } from '@/lib/utils'
import { getParentScope } from '@/lib/parent-scope'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 60

/**
 * GET /api/parent/academic?studentId=
 *
 * 家长端「成绩」两个来源一起给（2026-12-06）：
 *   grades              = 学校成绩（科目 / 学期 / 分数 / 等级）
 *   monthly_test_scores = 安亲班月测（科目 / 年 / 月 / 分数 / 满分）
 *
 * 学生 token 直查这两个集合都会被规则挡住（只有管理员能读），
 * 所以统一由服务端代取，并用 getParentScope 校验只能看自己的孩子。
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
    const [grades, monthly] = await Promise.all([
      pbListAll<any>('grades', `filter=${encodeURIComponent(`studentId="${studentId}"`)}&sort=-year`, { token }),
      pbListAll<any>('monthly_test_scores', `filter=${encodeURIComponent(`studentId="${studentId}"`)}&sort=-year`, { token }),
    ])

    return NextResponse.json({
      success: true,
      studentId,
      grades: grades.map((g: any) => ({
        id: g.id,
        subject: g.subject || '',
        term: g.term || '',
        year: Number(g.year || 0),
        score: g.score === null || g.score === undefined ? null : Number(g.score),
        letter: g.score === null || g.score === undefined ? (g.grade_letter || '') : scoreToGrade(Number(g.score)),
        comment: g.teacher_comment || '',
      })),
      monthly: monthly.map((m: any) => ({
        id: m.id,
        subject: m.subject || '',
        year: Number(m.year || 0),
        month: Number(m.month || 0),
        score: m.score === null || m.score === undefined ? null : Number(m.score),
        fullMarks: Number(m.full_marks || 0),
        notes: m.notes || '',
      })),
    })
  } catch (e: any) {
    return NextResponse.json({ success: false, error: String(e?.message || e) }, { status: 500 })
  }
}
