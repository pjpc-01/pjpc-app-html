import { NextRequest, NextResponse } from 'next/server'
import { requireRoles } from '@/lib/api-auth'
import { getParentScope } from '@/lib/parent-scope'
import { getAdminToken } from '@/lib/pb-admin-token'
import { PB_URL } from '@/lib/pb-fetch'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

/**
 * 家长端看聊天照片（2026-12-07）
 * messages 集合规则是 null，/api/files 直连会 403 → 服务端校验归属后转发。
 */
export async function GET(request: NextRequest) {
  const gate = await requireRoles(request, ['parent'])
  if ('error' in gate) return gate.error
  const email = String((gate.session as any).email || '')
  const scope = await getParentScope(email)
  if (!scope) return NextResponse.json({ error: '找不到家长资料' }, { status: 403 })

  const id = String(request.nextUrl.searchParams.get('id') || '').trim()
  const file = String(request.nextUrl.searchParams.get('f') || '').trim()
  if (!/^[A-Za-z0-9]+$/.test(id) || !/^[A-Za-z0-9._-]+$/.test(file) || file.includes('..')) {
    return NextResponse.json({ error: '参数不对' }, { status: 400 })
  }

  const token = await getAdminToken()
  const recRes = await fetch(`${PB_URL}/api/collections/messages/records/${id}`, {
    headers: { Authorization: `Bearer ${token}` },
    cache: 'no-store',
  })
  if (!recRes.ok) return NextResponse.json({ error: '找不到' }, { status: 404 })
  const rec = await recRes.json()
  if (rec.parent_id !== scope.parentId) return NextResponse.json({ error: '不是你的消息' }, { status: 403 })

  const res = await fetch(`${PB_URL}/api/files/messages/${id}/${file}`, { cache: 'no-store' })
  if (!res.ok) return NextResponse.json({ error: '取图失败' }, { status: res.status })
  const buf = await res.arrayBuffer()
  return new NextResponse(buf, {
    status: 200,
    headers: {
      'Content-Type': res.headers.get('content-type') || 'image/jpeg',
      'Cache-Control': 'private, max-age=300',
    },
  })
}
