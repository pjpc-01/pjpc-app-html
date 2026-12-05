import { NextRequest, NextResponse } from 'next/server'
import { requireRoles } from '@/lib/api-auth'
import { getAdminToken } from '@/lib/pb-admin-token'
import { PB_URL, pbFetchRaw } from '@/lib/pb-fetch'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 60

/**
 * 每日日志照片（2026-12-06）
 * POST /api/daily-logs/photo   multipart: id=<日志id>, files=<1..3 张图>, replace=1 可选
 *
 * 背景：daily_logs.photo 是 file 字段（maxSelect 3 / 5MB），但老师端一直没有上传入口，
 * 整张表 0 条记录，家长端「每日日志」永远是空的。
 *
 * 规矩：只有老师/行政能传；replace=1 表示覆盖（默认追加，最多 3 张）。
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
  const replace = String(form.get('replace') || '') === '1'
  const files = form.getAll('files').filter((f): f is File => f instanceof File && f.size > 0)

  if (!id) return NextResponse.json({ error: '缺少日志 id' }, { status: 400 })
  if (!files.length) return NextResponse.json({ error: '没有选照片' }, { status: 400 })
  if (files.length > 3) return NextResponse.json({ error: '一次最多 3 张' }, { status: 400 })
  for (const f of files) {
    if (!/^image\//.test(f.type || '')) return NextResponse.json({ error: '只收图片' }, { status: 400 })
    if (f.size > 5 * 1024 * 1024) return NextResponse.json({ error: '单张不能超过 5MB' }, { status: 400 })
  }

  const token = await getAdminToken()

  // 覆盖模式：先清空旧文件（PB 传空字符串等于删除）
  if (replace) {
    const clear = new FormData()
    clear.set('photo', '')
    const r = await fetch(`${PB_URL}/api/collections/daily_logs/records/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      headers: { Authorization: 'Bearer ' + token.replace(/^Bearer\s+/i, '') },
      body: clear,
      cache: 'no-store',
    })
    if (!r.ok) return NextResponse.json({ error: '清空旧照片失败' }, { status: 400 })
  }

  const fd = new FormData()
  for (const f of files) fd.append('photo', f, f.name || 'photo.jpg')

  const res = await fetch(`${PB_URL}/api/collections/daily_logs/records/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    headers: { Authorization: 'Bearer ' + token.replace(/^Bearer\s+/i, '') },
    body: fd,
    cache: 'no-store',
  })
  const data = await res.json().catch(() => null)
  if (!res.ok) {
    return NextResponse.json({ error: data?.message || '上传失败' }, { status: 400 })
  }

  return NextResponse.json({ success: true, photo: data?.photo || [] })
}
