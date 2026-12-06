import { NextRequest, NextResponse } from 'next/server'
import { requireRoles } from '@/lib/api-auth'
import { getAdminToken } from '@/lib/pb-admin-token'
import { PB_URL } from '@/lib/pb-fetch'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

/** 后台看聊天照片（messages 集合规则 null，直连 /api/files 会 403） */
export async function GET(request: NextRequest) {
  const gate = await requireRoles(request, ['admin', 'boss', 'office_admin', 'teacher'])
  if ('error' in gate) return gate.error

  const id = String(request.nextUrl.searchParams.get('id') || '').trim()
  const file = String(request.nextUrl.searchParams.get('f') || '').trim()
  if (!/^[A-Za-z0-9]+$/.test(id) || !/^[A-Za-z0-9._-]+$/.test(file) || file.includes('..')) {
    return NextResponse.json({ error: '参数不对' }, { status: 400 })
  }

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
