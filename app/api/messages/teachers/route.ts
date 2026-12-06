import { NextRequest, NextResponse } from 'next/server'
import { requireRoles } from '@/lib/api-auth'
import { getAdminToken } from '@/lib/pb-admin-token'
import { PB_URL } from '@/lib/pb-fetch'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

/**
 * 「谁能回家长」名单（2026-12-07）
 *
 * 老板要的是「特定老师」，不是全体老师 → 每个老师一个开关。
 * 名单页放在「家长沟通」页顶部，admin / boss / office_admin 才能改。
 */

export async function GET(request: NextRequest) {
  const gate = await requireRoles(request, ['admin', 'boss', 'office_admin'])
  if ('error' in gate) return gate.error

  const token = await getAdminToken()
  const res = await fetch(`${PB_URL}/api/collections/teachers/records?perPage=200&sort=name`, {
    headers: { Authorization: `Bearer ${token}` },
    cache: 'no-store',
  })
  const items = res.ok ? (await res.json())?.items || [] : []
  return NextResponse.json({
    success: true,
    teachers: items.map((t: any) => ({
      id: t.id,
      name: t.name || '',
      email: t.email || '',
      status: t.status || '',
      enabled: !!t.parentChatEnabled,
    })),
  })
}

export async function PATCH(request: NextRequest) {
  const gate = await requireRoles(request, ['admin', 'boss', 'office_admin'])
  if ('error' in gate) return gate.error

  const body = await request.json().catch(() => null)
  const id = String(body?.id || '').trim()
  const enabled = !!body?.enabled
  if (!id) return NextResponse.json({ success: false, error: '缺 id' }, { status: 400 })

  const token = await getAdminToken()
  const res = await fetch(`${PB_URL}/api/collections/teachers/records/${id}`, {
    method: 'PATCH',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ parentChatEnabled: enabled }),
    cache: 'no-store',
  })
  if (!res.ok) return NextResponse.json({ success: false, error: '保存失败' }, { status: 500 })
  return NextResponse.json({ success: true })
}
