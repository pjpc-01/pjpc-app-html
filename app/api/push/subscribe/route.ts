import { NextRequest, NextResponse } from 'next/server'
import { requireRoles } from '@/lib/api-auth'
import { getAdminToken } from '@/lib/pb-admin-token'
import { PB_URL } from '@/lib/pb-fetch'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const ALL_ROLES = ['parent', 'student', 'teacher', 'admin', 'office_admin', 'boss', 'accountant', 'supervisor']

/**
 * 浏览器 / iOS PWA 的 Web Push 订阅。
 * 一条设备订阅按 endpoint 唯一：同一台设备重复点「开启」只更新，不堆重复记录。
 */
export async function POST(request: NextRequest) {
  const gate = await requireRoles(request, ALL_ROLES)
  if ('error' in gate) return gate.error

  const body = await request.json().catch(() => null)
  const sub = body?.subscription || body
  const endpoint = String(sub?.endpoint || '').trim()
  const p256dh = String(sub?.keys?.p256dh || '').trim()
  const authKey = String(sub?.keys?.auth || '').trim()
  if (!endpoint || !p256dh || !authKey) {
    return NextResponse.json({ success: false, error: '订阅资料不完整' }, { status: 400 })
  }
  if (endpoint.length > 1024 || p256dh.length > 255 || authKey.length > 120) {
    return NextResponse.json({ success: false, error: '订阅资料太长' }, { status: 400 })
  }

  try {
    const token = await getAdminToken()
    const H = { 'Content-Type': 'application/json', Authorization: 'Bearer ' + String(token).replace(/^Bearer\s+/i, '') }
    const s = gate.session as any
    const userId = String(s?.id || '')
    if (!userId) return NextResponse.json({ success: false, error: '没有登录账号' }, { status: 400 })

    const existingRes = await fetch(
      `${PB_URL}/api/collections/push_subscriptions/records?perPage=1&filter=${encodeURIComponent(`endpoint="${endpoint.replace(/"/g, '')}"`)}`,
      { headers: H, cache: 'no-store' }
    )
    const existing = existingRes.ok ? (await existingRes.json())?.items?.[0] : null
    const data = {
      user_id: userId,
      endpoint,
      p256dh,
      auth_key: authKey,
      user_agent: String(request.headers.get('user-agent') || '').slice(0, 400),
    }
    const res = existing
      ? await fetch(`${PB_URL}/api/collections/push_subscriptions/records/${existing.id}`, {
          method: 'PATCH', headers: H, body: JSON.stringify(data),
        })
      : await fetch(`${PB_URL}/api/collections/push_subscriptions/records`, {
          method: 'POST', headers: H, body: JSON.stringify(data),
        })
    if (!res.ok) return NextResponse.json({ success: false, error: `保存订阅失败（${res.status}）` }, { status: 500 })
    return NextResponse.json({ success: true })
  } catch (e: any) {
    return NextResponse.json({ success: false, error: String(e?.message || e) }, { status: 500 })
  }
}

export async function DELETE(request: NextRequest) {
  const gate = await requireRoles(request, ALL_ROLES)
  if ('error' in gate) return gate.error
  const endpoint = String(new URL(request.url).searchParams.get('endpoint') || '').trim()
  if (!endpoint) return NextResponse.json({ success: false, error: '缺少 endpoint' }, { status: 400 })
  try {
    const token = await getAdminToken()
    const H = { Authorization: 'Bearer ' + String(token).replace(/^Bearer\s+/i, '') }
    const userId = String((gate.session as any)?.id || '')
    const r = await fetch(
      `${PB_URL}/api/collections/push_subscriptions/records?perPage=10&filter=${encodeURIComponent(`endpoint="${endpoint.replace(/"/g, '')}"`)}`,
      { headers: H, cache: 'no-store' }
    )
    const items = r.ok ? (await r.json())?.items || [] : []
    for (const item of items) {
      if (String(item.user_id) !== userId) continue
      await fetch(`${PB_URL}/api/collections/push_subscriptions/records/${item.id}`, { method: 'DELETE', headers: H })
    }
    return NextResponse.json({ success: true })
  } catch (e: any) {
    return NextResponse.json({ success: false, error: String(e?.message || e) }, { status: 500 })
  }
}
