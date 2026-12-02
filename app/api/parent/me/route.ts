import { NextRequest, NextResponse } from 'next/server'
import { requireRoles } from '@/lib/api-auth'
import { getParentScope } from '@/lib/parent-scope'
import { getAdminToken } from '@/lib/pb-admin-token'

/**
 * GET /api/parent/me
 *
 * 家长端唯一的数据入口：告诉页面「我是哪位家长、我有哪几个孩子」。
 *
 * 为什么要有这个接口：以前家长页在浏览器里自己拼两条查询
 * （parents?filter=email=… 然后 student_parents?filter=parentId=…），
 * 而 117 个家长账号里有 75 个的登录邮箱是「手机号@parent.pjpc」、parents.email 是空的，
 * 按邮箱查永远查不到 → 页面拿不到孩子 → 全站空白，只报一句「还没绑定」。
 * 现在解析统一放在服务端（lib/parent-scope.ts，邮箱查不到就用手机号兜底），
 * 页面只负责渲染。
 */
export async function GET(request: NextRequest) {
  const gate = await requireRoles(request, ['parent'])
  if ('error' in gate) return gate.error

  const email = String(gate.session.email || '')
  if (!email) {
    return NextResponse.json({ success: false, error: '这个账号没有邮箱，请联系中心' }, { status: 400 })
  }

  try {
    const scope = await getParentScope(email)
    if (!scope) {
      return NextResponse.json(
        { success: false, error: '这个账号还没绑定家长资料，请联系中心' },
        { status: 403 }
      )
    }
    if (scope.childIds.length === 0) {
      return NextResponse.json(
        { success: false, error: '这个账号还没关联孩子，请联系中心' },
        { status: 403 }
      )
    }

    const token = await getAdminToken()
    const filter = scope.childIds.map((id) => `id="${id}"`).join('||')
    const res = await fetch(
      `${process.env.POCKETBASE_URL || 'http://127.0.0.1:8090'}/api/collections/students/records` +
        `?perPage=50&filter=${encodeURIComponent(filter)}`,
      { headers: { Authorization: `Bearer ${token}` } }
    )
    const data = res.ok ? await res.json() : { items: [] }
    const linksRes = await fetch(
      `${process.env.POCKETBASE_URL || 'http://127.0.0.1:8090'}/api/collections/student_parents/records` +
        `?perPage=200&filter=${encodeURIComponent(`parentId="${scope.parentId}"`)}`,
      { headers: { Authorization: `Bearer ${token}` } }
    )
    const links = linksRes.ok ? await linksRes.json() : { items: [] }
    const relByChild: Record<string, string> = {}
    for (const l of links?.items || []) relByChild[String(l.studentId)] = String(l.relationship || '')

    const children = (data?.items || []).map((s: any) => ({
      id: s.id,
      name: s.name || '',
      grade: s.grade || s.standard || '',
      school: s.school || '',
      center: s.center || '',
      centerId: s.centerId || '',
      status: s.status || 'active',
      parentRelationship: relByChild[s.id] || scope.parentRecord?.relationship || '',
    }))

    return NextResponse.json({
      success: true,
      parentId: scope.parentId,
      parentName: scope.parentName,
      children,
    })
  } catch (e: any) {
    return NextResponse.json({ success: false, error: String(e?.message || e) }, { status: 500 })
  }
}
