import { NextRequest, NextResponse } from 'next/server'
import { requireRoles } from '@/lib/api-auth'
import { getAdminToken } from '@/lib/pb-admin-token'
import { PB_URL } from '@/lib/pb-fetch'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 60

/**
 * 活动海报（2026-12-07）
 * POST /api/activities/image   multipart: id=<活动id>, file=<图片>（可重复传多张）
 *
 * 一个活动可以挂多张海报（假期营一档记录、两张图，老板 2026-12-07 定的口径）。
 * 默认「追加」：旧海报留着，新的接在后面，最多 5 张。
 * 要整组替换就带 replace=1。
 */

const MAX = 5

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
  if (!id) return NextResponse.json({ error: '缺少活动 id' }, { status: 400 })
  const replace = String(form.get('replace') || '') === '1'

  const files = form.getAll('file').filter((f) => f instanceof File && (f as File).size > 0) as File[]
  if (!files.length) return NextResponse.json({ error: '没有选图片' }, { status: 400 })
  for (const f of files) {
    if (!/^image\//.test(f.type || '')) return NextResponse.json({ error: '只收图片' }, { status: 400 })
    if (f.size > 10 * 1024 * 1024) return NextResponse.json({ error: '图片不能超过 10MB' }, { status: 400 })
  }

  const token = await getAdminToken()
  const auth = { Authorization: 'Bearer ' + token.replace(/^Bearer\s+/i, '') }

  // 追加模式：先把现有文件名取出来，跟新文件一起提交（PB 的 file 字段是整组替换）
  let keep: string[] = []
  if (!replace) {
    const cur = await fetch(`${PB_URL}/api/collections/activities/records/${encodeURIComponent(id)}`, {
      headers: auth,
      cache: 'no-store',
    })
    const rec = cur.ok ? await cur.json() : null
    keep = Array.isArray(rec?.image) ? rec.image.filter(Boolean) : (rec?.image ? [rec.image] : [])
  }

  if (keep.length + files.length > MAX) {
    return NextResponse.json({ error: `最多 ${MAX} 张海报` }, { status: 400 })
  }

  const fd = new FormData()
  for (const k of keep) fd.append('image', k)
  for (const f of files) fd.append('image', f, f.name || 'poster.jpg')

  const res = await fetch(`${PB_URL}/api/collections/activities/records/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    headers: auth,
    body: fd,
    cache: 'no-store',
  })
  const data = await res.json().catch(() => null)
  if (!res.ok) return NextResponse.json({ error: data?.message || '上传失败' }, { status: 400 })

  const images = Array.isArray(data?.image) ? data.image : (data?.image ? [data.image] : [])
  return NextResponse.json({ success: true, image: images[0] || '', images })
}

/** DELETE /api/activities/image?id=xxx&f=<文件名> —— 删一张；不带 f 就全删 */
export async function DELETE(request: NextRequest) {
  const gate = await requireRoles(request, ['admin', 'teacher', 'office_admin'])
  if ('error' in gate) return gate.error

  const id = String(request.nextUrl.searchParams.get('id') || '').trim()
  const f = String(request.nextUrl.searchParams.get('f') || '').trim()
  if (!id) return NextResponse.json({ error: '缺少活动 id' }, { status: 400 })

  const token = await getAdminToken()
  const auth = { Authorization: 'Bearer ' + token.replace(/^Bearer\s+/i, '') }

  let keep: string[] = []
  if (f) {
    const cur = await fetch(`${PB_URL}/api/collections/activities/records/${encodeURIComponent(id)}`, {
      headers: auth,
      cache: 'no-store',
    })
    const rec = cur.ok ? await cur.json() : null
    const all: string[] = Array.isArray(rec?.image) ? rec.image : (rec?.image ? [rec.image] : [])
    keep = all.filter((x) => x !== f)
  }

  const fd = new FormData()
  if (keep.length) for (const k of keep) fd.append('image', k)
  else fd.set('image', '')

  const res = await fetch(`${PB_URL}/api/collections/activities/records/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    headers: auth,
    body: fd,
    cache: 'no-store',
  })
  if (!res.ok) return NextResponse.json({ error: '删除失败' }, { status: 400 })
  return NextResponse.json({ success: true })
}
