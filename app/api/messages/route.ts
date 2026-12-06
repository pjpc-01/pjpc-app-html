import { NextRequest, NextResponse } from 'next/server'
import { requireRoles } from '@/lib/api-auth'
import { getAdminToken } from '@/lib/pb-admin-token'
import { PB_URL } from '@/lib/pb-fetch'
import { notify, userIdOfEmail } from '@/lib/notify'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 60

/**
 * 后台「家长沟通」（2026-12-07，会话制）
 *
 * 会话 = 一天一个（自动），家长也能手动开一个专门谈另一件事。
 * 后台按会话列出，不按家长聚合 —— 同一家长的两件事不会挤在一条线里。
 *
 * GET  ?view=threads        → 会话列表（最后一句 + 未读）
 * GET  ?session=<id>        → 某会话消息（并把家长发来的标已读）
 * POST                      → 回复（multipart: sessionId + body + photos[]）
 *
 * 权限：admin / boss / office_admin 全开；老师要 teachers.parentChatEnabled。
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
  const sessionId = String(request.nextUrl.searchParams.get('session') || '').trim()

  if (view === 'threads') {
    const sres = await fetch(`${PB}/api/collections/message_sessions/records?perPage=200&sort=-session_date`, {
      headers: { Authorization: `Bearer ${token}` },
      cache: 'no-store',
    })
    const sessions = sres.ok ? (await sres.json())?.items || [] : []

    const mres = await fetch(
      `${PB}/api/collections/messages/records?perPage=500&filter=${encodeURIComponent('sender_role="parent" && read_by_staff=false')}`,
      { headers: { Authorization: `Bearer ${token}` }, cache: 'no-store' }
    )
    const unreadRows = mres.ok ? (await mres.json())?.items || [] : []
    const unreadBy: Record<string, number> = {}
    for (const r of unreadRows) unreadBy[r.session_id || ''] = (unreadBy[r.session_id || ''] || 0) + 1

    return NextResponse.json({
      success: true,
      threads: sessions.map((s: any) => ({
        id: s.id,
        parentId: s.parent_id || '',
        parentName: s.parent_name || '家长',
        title: s.title || '',
        date: String(s.session_date || '').slice(0, 10),
        auto: !!s.auto,
        lastBody: s.last_body || '',
        lastRole: s.last_role || '',
        lastAt: s.last_at || s.created || '',
        unread: unreadBy[s.id] || 0,
      })),
    })
  }

  if (!sessionId) return NextResponse.json({ success: false, error: '缺 session' }, { status: 400 })

  const sessRes = await fetch(`${PB}/api/collections/message_sessions/records/${sessionId}`, {
    headers: { Authorization: `Bearer ${token}` },
    cache: 'no-store',
  })
  if (!sessRes.ok) return NextResponse.json({ success: false, error: '找不到会话' }, { status: 404 })
  const session = await sessRes.json()

  const res = await fetch(
    `${PB}/api/collections/messages/records?perPage=200&sort=created&filter=${encodeURIComponent(`session_id="${sessionId}"`)}`,
    { headers: { Authorization: `Bearer ${token}` }, cache: 'no-store' }
  )
  const items = res.ok ? (await res.json())?.items || [] : []

  await Promise.all(
    items
      .filter((m: any) => m.sender_role === 'parent' && !m.read_by_staff)
      .map((m: any) =>
        fetch(`${PB}/api/collections/messages/records/${m.id}`, {
          method: 'PATCH',
          headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({ read_by_staff: true }),
        }).catch(() => {})
      )
  )

  return NextResponse.json({
    success: true,
    session: {
      id: session.id,
      parentId: session.parent_id || '',
      parentName: session.parent_name || '家长',
      title: session.title || '',
      date: String(session.session_date || '').slice(0, 10),
    },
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

  const sessionId = String(form.get('sessionId') || '').trim()
  const body = String(form.get('body') || '').trim()
  const photos = form.getAll('photos').filter((f) => f instanceof File && (f as File).size > 0) as File[]
  if (!sessionId) return NextResponse.json({ success: false, error: '缺 sessionId' }, { status: 400 })
  if (!body && photos.length === 0) return NextResponse.json({ success: false, error: '写点内容' }, { status: 400 })
  if (photos.length > 3) return NextResponse.json({ success: false, error: '照片最多 3 张' }, { status: 400 })

  const token = await getAdminToken()
  const sessRes = await fetch(`${PB}/api/collections/message_sessions/records/${sessionId}`, {
    headers: { Authorization: `Bearer ${token}` },
    cache: 'no-store',
  })
  if (!sessRes.ok) return NextResponse.json({ success: false, error: '找不到会话' }, { status: 404 })
  const session = await sessRes.json()
  const parentId = String(session.parent_id || '')

  const pres = await fetch(`${PB}/api/collections/parents/records/${parentId}`, {
    headers: { Authorization: `Bearer ${token}` },
    cache: 'no-store',
  })
  const parent = pres.ok ? await pres.json() : null

  const fd = new FormData()
  fd.append('thread_key', `parent:${parentId}`)
  fd.append('session_id', sessionId)
  fd.append('parent_id', parentId)
  fd.append('parent_name', session.parent_name || '')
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

  await fetch(`${PB}/api/collections/message_sessions/records/${sessionId}`, {
    method: 'PATCH',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      last_at: new Date().toISOString().replace('T', ' '),
      last_body: body || '［照片］',
      last_role: 'staff',
    }),
  }).catch(() => {})

  // 站内通知家长（失败不影响发送）
  const parentEmail = String(parent?.email || '')
  const uid = parentEmail ? await userIdOfEmail(token, parentEmail).catch(() => '') : ''
  if (uid) {
    await notify(token, {
      userId: uid,
      title: '中心回复了你的消息',
      body: body.slice(0, 80) || '［照片］',
      kind: 'message',
      link: sessionId ? `/parent/messages/${sessionId}` : '/parent/messages',
    }).catch(() => {})
  }

  return NextResponse.json({ success: true })
}
