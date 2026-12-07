import { NextRequest, NextResponse } from 'next/server'
import { requireRoles } from '@/lib/api-auth'
import { getAdminToken } from '@/lib/pb-admin-token'
import { PB_URL } from '@/lib/pb-fetch'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 120

/**
 * 活动相册（2026-12-07）
 *
 * 为什么不用每日日志：daily_logs 是一条记录挂一个学生，一次活动 20 个孩子
 * 就得传 20 遍，还得逐个挑人。相册是**一条活动一批照片**，传一次全班/全营都能看。
 *
 * POST /api/activities/photos   multipart: id=<活动id>, file=<图片>（可重复，一次几十张）
 *                               replace=1 表示整组替换，否则追加
 * DELETE /api/activities/photos?id=xxx&f=<文件名>   删一张；不带 f 全删
 *
 * 照片与海报分开存：`image` = 海报（大屏用，最多 5 张），`photos` = 相册（最多 100 张）。
 */

const MAX = 100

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
  if (!files.length) return NextResponse.json({ error: '没有选照片' }, { status: 400 })
  for (const f of files) {
    if (!/^image\//.test(f.type || '')) return NextResponse.json({ error: '只收图片' }, { status: 400 })
    if (f.size > 10 * 1024 * 1024) return NextResponse.json({ error: '单张不能超过 10MB' }, { status: 400 })
  }

  const token = await getAdminToken()
  const auth = { Authorization: 'Bearer ' + token.replace(/^Bearer\s+/i, '') }

  // PB 的 file 字段是整组替换，追加模式必须把现有文件名一起提交
  let keep: string[] = []
  if (!replace) {
    const cur = await fetch(`${PB_URL}/api/collections/activities/records/${encodeURIComponent(id)}`, {
      headers: auth,
      cache: 'no-store',
    })
    const rec = cur.ok ? await cur.json() : null
    keep = Array.isArray(rec?.photos) ? rec.photos.filter(Boolean) : (rec?.photos ? [rec.photos] : [])
  }

  if (keep.length + files.length > MAX) {
    return NextResponse.json({ error: `一个活动最多 ${MAX} 张照片` }, { status: 400 })
  }

  const fd = new FormData()
  for (const k of keep) fd.append('photos', k)
  for (const f of files) fd.append('photos', f, f.name || 'photo.jpg')

  const res = await fetch(`${PB_URL}/api/collections/activities/records/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    headers: auth,
    body: fd,
    cache: 'no-store',
  })
  const data = await res.json().catch(() => null)
  if (!res.ok) return NextResponse.json({ error: data?.message || '上传失败' }, { status: 400 })

  const photos = Array.isArray(data?.photos) ? data.photos : (data?.photos ? [data.photos] : [])
  return NextResponse.json({ success: true, photos })
}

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
    const all: string[] = Array.isArray(rec?.photos) ? rec.photos : (rec?.photos ? [rec.photos] : [])
    keep = all.filter((x) => x !== f)
  }

  const fd = new FormData()
  if (keep.length) for (const k of keep) fd.append('photos', k)
  else fd.set('photos', '')

  const res = await fetch(`${PB_URL}/api/collections/activities/records/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    headers: auth,
    body: fd,
    cache: 'no-store',
  })
  if (!res.ok) return NextResponse.json({ error: '删除失败' }, { status: 400 })
  return NextResponse.json({ success: true, photos: keep })
}
