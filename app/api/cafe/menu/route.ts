import { NextRequest, NextResponse } from 'next/server'
import { pbFetch, pbList } from '@/lib/pb-fetch'
import { requireRoles } from '@/lib/api-auth'

/**
 * 学生咖啡馆菜单（2026-12-15 建）
 *  - GET  免登录：扫码点餐页用
 *  - POST / PATCH / DELETE：登录后（学生 / 老师 / 管理员）维护菜单
 */
const EDIT_ROLES = ['admin', 'office_admin', 'teacher', 'student']

export async function GET() {
  try {
    const items = await pbList<any>('cafe_menu', 'perPage=200&sort=sort,name')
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
    const rec = await pbFetch(`/api/collections/cafe_menu/records/${id}`, { method: 'PATCH', body: data })
    return NextResponse.json({ success: true, item: rec })
  } catch (e: any) {
    return NextResponse.json({ success: false, error: String(e?.message || e) }, { status: 400 })
  }
}

export async function DELETE(request: NextRequest) {
  const gate = await requireRoles(request, EDIT_ROLES)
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
