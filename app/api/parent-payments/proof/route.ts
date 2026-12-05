import { NextRequest, NextResponse } from 'next/server'
import { requireRoles } from '@/lib/api-auth'
import { getAdminToken } from '@/lib/pb-admin-token'
import { PB_URL, pbFetchRaw } from '@/lib/pb-fetch'
import { getParentScope } from '@/lib/parent-scope'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

/**
 * GET /api/parent-payments/proof?id=<提交记录 id>
 *
 * parent_payments 集合所有 API 规则都是 null（只准服务端碰），所以图片也得从这里出。
 * 家长只能看自己孩子的；财务角色（admin/boss/office_admin）可以看全部。
 */
export async function GET(request: NextRequest) {
  const gate = await requireRoles(request, ['parent', 'admin', 'boss', 'office_admin'])
  if ('error' in gate) return gate.error
  const session: any = gate.session
  const id = String(new URL(request.url).searchParams.get('id') || '').trim()
  if (!id) return NextResponse.json({ success: false, error: '缺少 id' }, { status: 400 })

  const token = await getAdminToken()
  const res = await pbFetchRaw(`/api/collections/parent_payments/records/${encodeURIComponent(id)}`, { token })
  if (!res.ok) return NextResponse.json({ success: false, error: '找不到这条提交' }, { status: 404 })
  const rec: any = await res.json()

  if (session.role === 'parent') {
    const scope = await getParentScope(String(session.email || ''))
    if (!scope || !scope.childIds.includes(String(rec.student_id || ''))) {
      return NextResponse.json({ success: false, error: '不是你的孩子' }, { status: 403 })
    }
  }

  if (!rec.proof) return NextResponse.json({ success: false, error: '没有截图' }, { status: 404 })

  const fileRes = await fetch(
    `${PB_URL}/api/files/parent_payments/${encodeURIComponent(rec.id)}/${encodeURIComponent(rec.proof)}`,
    { headers: { Authorization: 'Bearer ' + token.replace(/^Bearer\s+/i, '') }, cache: 'no-store' }
  )
  if (!fileRes.ok) return NextResponse.json({ success: false, error: '图片读取失败' }, { status: 404 })

  const buf = Buffer.from(await fileRes.arrayBuffer())
  return new NextResponse(buf, {
    headers: {
      'Content-Type': fileRes.headers.get('Content-Type') || 'image/jpeg',
      'Cache-Control': 'private, max-age=300',
    },
  })
}
