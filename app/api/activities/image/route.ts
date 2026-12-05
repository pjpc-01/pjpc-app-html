import { NextRequest, NextResponse } from 'next/server'
import { requireRoles } from '@/lib/api-auth'
import { getAdminToken } from '@/lib/pb-admin-token'
import { PB_URL } from '@/lib/pb-fetch'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 60

/**
 * 活动照片（2026-12-07）
 * POST /api/activities/image   multipart: id=<活动id>, file=<图片>
 *
 * 用途：假期营/活动海报，传一张图进 activities.image。
 * 大屏 slideshow 的「活动预告」会优先放这张图，没有图才显示文字列表。
 *
 * 规矩：管理员/行政/老师可传；一次一张，覆盖旧的；只收图片，上限 10MB。
 */
export async function POST(request: NextRequest) {
  const gate = await requireRoles(request, ['admin', 'teacher', 'office_admin'])
  if ('error' in gate) return gate.error

  let form: FormData
  try {
    form = await request.formData()
  } catch {
    return NextResponse.json({ error: '表单格式不对' }, { status: 400 })
  }

  const id = String(form.get('id') || '').trim()
  const file = form.get('file')
  if (!id) return NextResponse.json({ error: '缺少活动 id' }, { status: 400 })
  if (!(file instanceof File) || file.size === 0) return NextResponse.json({ error: '没有选图片' }, { status: 400 })
  if (!/^image\//.test(file.type || '')) return NextResponse.json({ error: '只收图片' }, { status: 400 })
  if (file.size > 10 * 1024 * 1024) return NextResponse.json({ error: '图片不能超过 10MB' }, { status: 400 })

  const token = await getAdminToken()
  const auth = { Authorization: 'Bearer ' + token.replace(/^Bearer\s+/i, '') }

  // 覆盖：先清空（PB 传空字符串等于删除旧档）
  const clear = new FormData()
  clear.set('image', '')
  await fetch(`${PB_URL}/api/collections/activities/records/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    headers: auth,
    body: clear,
    cache: 'no-store',
  }).catch(() => null)

  const fd = new FormData()
  fd.append('image', file, file.name || 'poster.jpg')

  const res = await fetch(`${PB_URL}/api/collections/activities/records/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    headers: auth,
    body: fd,
    cache: 'no-store',
  })
  const data = await res.json().catch(() => null)
  if (!res.ok) return NextResponse.json({ error: data?.message || '上传失败' }, { status: 400 })

  return NextResponse.json({ success: true, image: data?.image || '' })
}

/** DELETE /api/activities/image?id=xxx —— 删掉海报 */
export async function DELETE(request: NextRequest) {
  const gate = await requireRoles(request, ['admin', 'teacher', 'office_admin'])
  if ('error' in gate) return gate.error

  const id = String(request.nextUrl.searchParams.get('id') || '').trim()
  if (!id) return NextResponse.json({ error: '缺少活动 id' }, { status: 400 })

  const token = await getAdminToken()
  const fd = new FormData()
  fd.set('image', '')
  const res = await fetch(`${PB_URL}/api/collections/activities/records/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    headers: { Authorization: 'Bearer ' + token.replace(/^Bearer\s+/i, '') },
    body: fd,
    cache: 'no-store',
  })
  if (!res.ok) return NextResponse.json({ error: '删除失败' }, { status: 400 })
  return NextResponse.json({ success: true })
}
