import { NextRequest, NextResponse } from 'next/server'
import { pbFetch, pbFetchRaw, pbList } from '@/lib/pb-fetch'
import { requireRoles } from '@/lib/api-auth'

/**
 * 学生咖啡馆菜单（2026-12-15 建）
 *  - GET  免登录：扫码点餐页用
 *  - POST / PATCH / DELETE：登录后（学生 / 老师 / 管理员）维护菜单
 */
const EDIT_ROLES = ['admin', 'office_admin', 'teacher', 'student']

export async function GET() {
  try {
    const rows = await pbList<any>('cafe_menu', 'perPage=200&sort=sort,name')
    // 有上传过照片（image 文件字段）的，photo 统一指向站内图片路由
    const items = rows.map((r) => (r.image ? { ...r, photo: `/api/cafe/photo/${r.id}?v=${encodeURIComponent(String(r.image))}` } : r))
    return NextResponse.json({ success: true, items })
  } catch (e: any) {
    return NextResponse.json({ success: false, error: String(e?.message || e), items: [] })
  }
}

export async function POST(request: NextRequest) {
  const gate = await requireRoles(request, EDIT_ROLES)
  if ('error' in gate) return gate.error
  const b = await request.json().catch(() => ({}))
  const name = String(b.name || '').trim()
  const price = Number(b.price)
  if (!name) return NextResponse.json({ success: false, error: '名称必填' }, { status: 400 })
  if (!Number.isFinite(price) || price < 0) return NextResponse.json({ success: false, error: '价格不对' }, { status: 400 })
  try {
    const rec = await pbFetch('/api/collections/cafe_menu/records', {
      method: 'POST',
      body: {
        name,
        price,
        category: String(b.category || '').trim(),
        desc: String(b.desc || '').trim(),
        photo: String(b.photo || '').trim(),
        available: b.available !== false,
        sort: Number(b.sort || 0),
      },
    })
    return NextResponse.json({ success: true, item: rec })
  } catch (e: any) {
    return NextResponse.json({ success: false, error: String(e?.message || e) }, { status: 400 })
  }
}

export async function PATCH(request: NextRequest) {
  const gate = await requireRoles(request, EDIT_ROLES)
  if ('error' in gate) return gate.error
  const b = await request.json().catch(() => ({}))
  const id = String(b.id || '')
  if (!id) return NextResponse.json({ success: false, error: '缺 id' }, { status: 400 })
  const data: Record<string, unknown> = {}
  if (b.name !== undefined) data.name = String(b.name).trim()
  if (b.price !== undefined) data.price = Number(b.price)
  if (b.category !== undefined) data.category = String(b.category || '').trim()
  if (b.desc !== undefined) data.desc = String(b.desc || '').trim()
  if (b.photo !== undefined) data.photo = String(b.photo || '').trim()
  if (b.available !== undefined) data.available = Boolean(b.available)
  if (b.sort !== undefined) data.sort = Number(b.sort || 0)
  try {
    // 照片上传：前端传 data URL（已压到 420px），存进 PB 的 image 文件字段
    const m = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/.exec(String(b.photoData || ''))
    if (m) {
      const buf = Buffer.from(m[2], 'base64')
      if (buf.length > 480 * 1024) return NextResponse.json({ success: false, error: '照片太大' }, { status: 400 })
      const form = new FormData()
      form.append('image', new Blob([buf], { type: m[1] }), 'photo.jpg')
      const up = await pbFetchRaw(`/api/collections/cafe_menu/records/${id}`, { method: 'PATCH', body: form })
      if (!up.ok) throw new Error('照片上传失败')
      const uploaded = await up.json()
      if (uploaded?.image) data.photo = `/api/cafe/photo/${id}?v=${encodeURIComponent(String(uploaded.image))}`
    }
    const rec = await pbFetch(`/api/collections/cafe_menu/records/${id}`, { method: 'PATCH', body: data })
    return NextResponse.json({ success: true, item: rec })
  } catch (e: any) {
    return NextResponse.json({ success: false, error: String(e?.message || e) }, { status: 400 })
  }
}

export async function DELETE(request: NextRequest) {
  // 删菜只给老师/管理员；学生可以加菜、改价、上下架，但不能删
  const gate = await requireRoles(request, ['admin', 'office_admin', 'teacher'])
  if ('error' in gate) return gate.error
  const id = String(new URL(request.url).searchParams.get('id') || '')
  if (!id) return NextResponse.json({ success: false, error: '缺 id' }, { status: 400 })
  try {
    await pbFetch(`/api/collections/cafe_menu/records/${id}`, { method: 'DELETE' })
    return NextResponse.json({ success: true })
  } catch (e: any) {
    return NextResponse.json({ success: false, error: String(e?.message || e) }, { status: 400 })
  }
}
