import { NextRequest, NextResponse } from 'next/server'
import { requireRoles } from '@/lib/api-auth'
import { getAdminToken } from '@/lib/pb-admin-token'
import { PB_URL, pbFetchRaw } from '@/lib/pb-fetch'
import { notify, userIdOfEmail } from '@/lib/notify'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 60

/**
 * 后台「家长沟通」（2026-12-07）
 *
 * GET  ?view=threads    → 会话列表（每个家长一条，带最后一句 + 未读数）
 * GET  ?parent=<id>     → 某个家长的全部消息（并把对方发来的标成已读）
 * POST                  → 中心回复（multipart：parentId + body + photos[]）
 *
 * 权限：admin / boss / office_admin 全开；
 *       老师只有在 teachers.parentChatEnabled = true 时才能进（老板要「特定老师」）。
 */

const PB = PB_URL

async function staffGate(request: NextRequest): Promise<{ ok: true; name: string; role: string; userId: string } | { error: NextResponse }> {
  const gate = await requireRoles(request, ['admin', 'boss', 'office_admin', 'teacher'])
  if ('error' in gate) return { error: gate.error }
  const session = gate.session as any
  const role = String(session.role || '')
  const email = String(session.email || '')
  const name = String(session.name || session.username || email || '')

  const userId = String(session.id || '')

  if (role !== 'teacher') return { ok: true, name, role, userId }

  const token = await getAdminToken()
  const res = await fetch(
    `${PB}/api/collections/teachers/records?perPage=1&filter=${encodeURIComponent(`email="${email.replace(/"/g, '')}"`)}`,
    { headers: { Authorization: `Bearer ${token}` }, cache: 'no-store' }
  )
  const t = res.ok ? (await res.json())?.items?.[0] : null
  if (!t?.parentChatEnabled) {
    return { error: NextResponse.json({ success: false, error: '没有家长沟通权限' }, { status: 403 }) }
  }
  return { ok: true, name: t.name || name, role, userId }
}

export async function GET(request: NextRequest) {
  const g = await staffGate(request)
  if ('error' in g) return g.error

  const token = await getAdminToken()
  const view = request.nextUrl.searchParams.get('view') || ''
  const parentId = String(request.nextUrl.searchParams.get('parent') || '').trim()

  if (view === 'threads') {
    const res = await fetch(`${PB}/api/collections/messages/records?perPage=500&sort=-created`, {
      headers: { Authorization: `Bearer ${token}` },
      cache: 'no-store',
    })
    const items = res.ok ? (await res.json())?.items || [] : []
    const map = new Map<string, any>()
    for (const m of items) {
      const key = m.thread_key || `parent:${m.parent_id || ''}`
      const cur = map.get(key)
      const unread = m.sender_role === 'parent' && !m.read_by_staff ? 1 : 0
      if (!cur) {
        map.set(key, {
          parentId: m.parent_id || '',
          parentName: m.parent_name || '家长',
          lastBody: m.body || (Array.isArray(m.photos) && m.photos.length ? '［照片］' : ''),
          lastRole: m.sender_role,
          lastAt: m.created || '',
          unread,
        })
      } else {
        cur.unread += unread
      }
    }
    const threads = [...map.values()].sort((a, b) => String(b.lastAt).localeCompare(String(a.lastAt)))
    return NextResponse.json({ success: true, threads })
  }

  if (!parentId) return NextResponse.json({ success: false, error: '缺 parent' }, { status: 400 })

  const res = await fetch(
    `${PB}/api/collections/messages/records?perPage=200&sort=created&filter=${encodeURIComponent(`thread_key="parent:${parentId}"`)}`,
    { headers: { Authorization: `Bearer ${token}` }, cache: 'no-store' }
  )
  const items = res.ok ? (await res.json())?.items || [] : []

  const unread = items.filter((m: any) => m.sender_role === 'parent' && !m.read_by_staff)
  await Promise.all(
    unread.map((m: any) =>
      fetch(`${PB}/api/collections/messages/records/${m.id}`, {
        method: 'PATCH',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ read_by_staff: true }),
      }).catch(() => {})
    )
  )

  return NextResponse.json({
    success: true,
    messages: items.map((m: any) => ({
      id: m.id,
      role: m.sender_role,
      name: m.sender_name || '',
      body: m.body || '',
      photos: Array.isArray(m.photos) ? m.photos : [],
      studentName: m.student_name || '',
      createdAt: m.created || '',
    })),
  })
}

export async function POST(request: NextRequest) {
  const g = await staffGate(request)
  if ('error' in g) return g.error

  const form = await request.formData().catch(() => null)
  if (!form) return NextResponse.json({ success: false, error: '格式不对' }, { status: 400 })

  const parentId = String(form.get('parentId') || '').trim()
  const body = String(form.get('body') || '').trim()
  const photos = form.getAll('photos').filter((f) => f instanceof File && (f as File).size > 0) as File[]
  if (!parentId) return NextResponse.json({ success: false, error: '缺 parentId' }, { status: 400 })
  if (!body && photos.length === 0) return NextResponse.json({ success: false, error: '写点内容' }, { status: 400 })

  const token = await getAdminToken()
  const pres = await fetch(`${PB}/api/collections/parents/records/${parentId}`, {
    headers: { Authorization: `Bearer ${token}` },
    cache: 'no-store',
  })
  if (!pres.ok) return NextResponse.json({ success: false, error: '找不到这个家长' }, { status: 404 })
  const parent = await pres.json()

  const fd = new FormData()
  fd.append('thread_key', `parent:${parentId}`)
  fd.append('parent_id', parentId)
  fd.append('parent_name', parent.name || '')
  fd.append('sender_role', 'staff')
  fd.append('sender_id', g.userId)
  fd.append('sender_name', g.name)
  fd.append('body', body)
  fd.append('read_by_parent', 'false')
  fd.append('read_by_staff', 'true')
  for (const p of photos) fd.append('photos', p, p.name || 'photo.jpg')

  const res = await fetch(`${PB}/api/collections/messages/records`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
    body: fd,
    cache: 'no-store',
  })
  if (!res.ok) return NextResponse.json({ success: false, error: `回复失败 ${res.status}` }, { status: 500 })

  // 站内通知家长（失败不影响发送）
  const parentEmail = String(parent.email || (parent.phone ? `${String(parent.phone).replace(/\D/g, '')}@parent.pjpc` : ''))
  const uid = parentEmail ? await userIdOfEmail(token, parentEmail).catch(() => '') : ''
  if (uid) {
    await notify(token, {
      userId: uid,
      title: '中心回复了你的消息',
      body: body.slice(0, 80) || '［照片］',
      kind: 'message',
      link: '/parent/messages',
    }).catch(() => {})
  }

  return NextResponse.json({ success: true })
}
