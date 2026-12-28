import { NextRequest, NextResponse } from 'next/server'
import { requireRoles } from '@/lib/api-auth'
import { getAdminToken } from '@/lib/pb-admin-token'
import { pbFetchRaw } from '@/lib/pb-fetch'
import { pbEsc } from '@/lib/pb-filter'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

/**
 * GET /api/login-logs?userId=&role=&q=&limit=
 * 只给管理员看；所有角色（家长 / 学生 / 老师 / 行政 / 管理员）都记在 login_logs。
 */
export async function GET(request: NextRequest) {
  const gate = await requireRoles(request, ['admin'])
  if ('error' in gate) return gate.error

  const sp = new URL(request.url).searchParams
  const userId = String(sp.get('userId') || '').trim()
  const role = String(sp.get('role') || '').trim()
  const q = String(sp.get('q') || '').trim()
  const limit = Math.min(300, Math.max(1, Number(sp.get('limit') || 100)))

  const parts: string[] = []
  if (userId) parts.push(`user_id="${pbEsc(userId)}"`)
  if (role) parts.push(`role="${pbEsc(role)}"`)
  if (q) {
    const term = pbEsc(q)
    parts.push(`(user_name~"${term}"||email~"${term}")`)
  }
  const filter = parts.join('&&')

  try {
    const token = await getAdminToken()
    const res = await pbFetchRaw(
      `/api/collections/login_logs/records?perPage=${limit}&sort=-created${filter ? `&filter=${encodeURIComponent(filter)}` : ''}`,
      { token }
    )
    if (!res.ok) {
      return NextResponse.json({ success: false, error: `读取登录记录失败（${res.status}）` }, { status: res.status })
    }
    const data = await res.json()
    return NextResponse.json({
      success: true,
      logs: Array.isArray(data?.items) ? data.items : [],
      totalItems: Number(data?.totalItems || 0),
    })
  } catch (e: any) {
    return NextResponse.json({ success: false, error: String(e?.message || e) }, { status: 500 })
  }
}
