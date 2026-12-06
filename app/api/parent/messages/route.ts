import { NextRequest, NextResponse } from 'next/server'
import { requireRoles } from '@/lib/api-auth'
import { getParentScope } from '@/lib/parent-scope'
import { getAdminToken } from '@/lib/pb-admin-token'
import { PB_URL } from '@/lib/pb-fetch'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 60

/**
 * 家长端「消息」（2026-12-07，会话制）
 *
 * 参考 App：列表一行 = 一个会话（一天一个），点进去看那天的记录；
 * 也能自己「新增」开一个会话专门谈另一件事（比如只谈 12 月账单）。
 *
 *   GET                     → 会话列表（带最后一句 + 未读）
 *   GET  ?session=<id>      → 某个会话的消息（顺手标已读）
 *   POST ?action=session    → 手动开新会话（JSON: {title}）
 *   POST                    → 发消息（multipart: sessionId? + body + photos[]）
 */

const PB = PB_URL

function todayStr() {
  return new Date(Date.now() + 8 * 3600 * 1000).toISOString().slice(0, 10)
}

function nextDayStr(day: string) {
  const d = new Date(`${day}T00:00:00.000Z`)
  d.setUTCDate(d.getUTCDate() + 1)
  return d.toISOString().slice(0, 10)
}

async function hdrs(json = true) {
  const token = await getAdminToken()
  const h: Record<string, string> = { Authorization: `Bearer ${token}` }
  if (json) h['Content-Type'] = 'application/json'
  return h
}

export async function GET(request: NextRequest) {
  const gate = await requireRoles(request, ['parent'])
  if ('error' in gate) return gate.error
  const email = String((gate.session as any).email || '')
  const scope = await getParentScope(email)
  if (!scope) return NextResponse.json({ success: false, error: '找不到家长资料' }, { status: 403 })

  const sessionId = String(request.nextUrl.searchParams.get('session') || '').trim()

  if (!sessionId) {
    const sres = await fetch(
      `${PB}/api/collections/message_sessions/records?perPage=100&sort=-session_date&filter=${encodeURIComponent(
        `parent_id="${scope.parentId}"`
      )}`,
      { headers: await hdrs(false), cache: 'no-store' }
    )
    const sessions = sres.ok ? (await sres.json())?.items || [] : []

    const mres = await fetch(
      `${PB}/api/collections/messages/records?perPage=500&filter=${encodeURIComponent(
        `parent_id="${scope.parentId}" && sender_role="staff" && read_by_parent=false`
      )}`,
      { headers: await hdrs(false), cache: 'no-store' }
    )
    const unreadRows = mres.ok ? (await mres.json())?.items || [] : []
    const unreadBy: Record<string, number> = {}
    for (const r of unreadRows) unreadBy[r.session_id || ''] = (unreadBy[r.session_id || ''] || 0) + 1

    return NextResponse.json({
      success: true,
      sessions: sessions.map((s: any) => ({
        id: s.id,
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

  const sessRes = await fetch(`${PB}/api/collections/message_sessions/records/${sessionId}`, {
    headers: await hdrs(false),
    cache: 'no-store',
  })
  if (!sessRes.ok) return NextResponse.json({ success: false, error: '找不到会话' }, { status: 404 })
  const session = await sessRes.json()
  if (session.parent_id !== scope.parentId) {
    return NextResponse.json({ success: false, error: '不是你的会话' }, { status: 403 })
  }

  const res = await fetch(
    `${PB}/api/collections/messages/records?perPage=200&sort=created&filter=${encodeURIComponent(
      `session_id="${sessionId}"`
    )}`,
    { headers: await hdrs(false), cache: 'no-store' }
  )
  const items = res.ok ? (await res.json())?.items || [] : []

  const token = await getAdminToken()
  await Promise.all(
    items
      .filter((m: any) => m.sender_role === 'staff' && !m.read_by_parent)
      .map((m: any) =>
        fetch(`${PB}/api/collections/messages/records/${m.id}`, {
          method: 'PATCH',
          headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({ read_by_parent: true }),
        }).catch(() => {})
      )
  )

  return NextResponse.json({
    success: true,
    session: { id: session.id, title: session.title || '', date: String(session.session_date || '').slice(0, 10) },
    messages: items.map((m: any) => ({
      id: m.id,
      role: m.sender_role,
      name: m.sender_name || '',
      body: m.body || '',
      photos: Array.isArray(m.photos) ? m.photos : [],
      createdAt: m.created || '',
    })),
  })
}

export async function POST(request: NextRequest) {
  const gate = await requireRoles(request, ['parent'])
  if ('error' in gate) return gate.error
  const email = String((gate.session as any).email || '')
  const scope = await getParentScope(email)
  if (!scope) return NextResponse.json({ success: false, error: '找不到家长资料' }, { status: 403 })

  if (request.nextUrl.searchParams.get('action') === 'session') {
    const body = await request.json().catch(() => null)
    const title = String(body?.title || '').trim().slice(0, 120)
    const res = await fetch(`${PB}/api/collections/message_sessions/records`, {
      method: 'POST',
      headers: await hdrs(),
      body: JSON.stringify({
        parent_id: scope.parentId,
        parent_name: scope.parentName || '',
        title,
        auto: false,
        session_date: `${todayStr()} 00:00:00.000Z`,
        last_at: new Date().toISOString().replace('T', ' '),
        last_body: '',
        closed: false,
      }),
      cache: 'no-store',
    })
    if (!res.ok) return NextResponse.json({ success: false, error: '开不了新会话' }, { status: 500 })
    const rec = await res.json()
    return NextResponse.json({ success: true, id: rec.id })
  }

  const form = await request.formData().catch(() => null)
  if (!form) return NextResponse.json({ success: false, error: '格式不对' }, { status: 400 })

  const body = String(form.get('body') || '').trim()
  const photos = form.getAll('photos').filter((f) => f instanceof File && (f as File).size > 0) as File[]
  if (!body && photos.length === 0) {
    return NextResponse.json({ success: false, error: '写点内容或传张照片' }, { status: 400 })
  }
  if (photos.length > 3) return NextResponse.json({ success: false, error: '照片最多 3 张' }, { status: 400 })
  for (const p of photos) {
    if (!p.type.startsWith('image/')) return NextResponse.json({ success: false, error: '只能传图片' }, { status: 400 })
    if (p.size > 5 * 1024 * 1024) return NextResponse.json({ success: false, error: '单张超过 5MB' }, { status: 400 })
  }

  const token = await getAdminToken()

  let sessionId = String(form.get('sessionId') || '').trim()
  if (sessionId) {
    const chk = await fetch(`${PB}/api/collections/message_sessions/records/${sessionId}`, {
      headers: { Authorization: `Bearer ${token}` },
      cache: 'no-store',
    })
    const rec = chk.ok ? await chk.json() : null
    if (!rec || rec.parent_id !== scope.parentId) {
      return NextResponse.json({ success: false, error: '不是你的会话' }, { status: 403 })
    }
  } else {
    const day = todayStr()
    const fr = await fetch(
      `${PB}/api/collections/message_sessions/records?perPage=1&filter=${encodeURIComponent(
        `parent_id="${scope.parentId}" && auto=true && session_date>="${day} 00:00:00.000Z" && session_date<"${nextDayStr(day)} 00:00:00.000Z"`
      )}`,
      { headers: { Authorization: `Bearer ${token}` }, cache: 'no-store' }
    )
    const existing = fr.ok ? (await fr.json())?.items?.[0] : null
    if (existing) {
      sessionId = existing.id
    } else {
      const cr = await fetch(`${PB}/api/collections/message_sessions/records`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          parent_id: scope.parentId,
          parent_name: scope.parentName || '',
          title: '',
          auto: true,
          session_date: `${day} 00:00:00.000Z`,
          last_at: new Date().toISOString().replace('T', ' '),
          last_body: '',
          closed: false,
        }),
        cache: 'no-store',
      })
      if (!cr.ok) return NextResponse.json({ success: false, error: '开会话失败' }, { status: 500 })
      sessionId = (await cr.json()).id
    }
  }

  const studentId = String(form.get('studentId') || '').trim()
  let studentName = ''
  if (studentId) {
    if (!scope.childIds.includes(studentId)) {
      return NextResponse.json({ success: false, error: '不是你的孩子' }, { status: 403 })
    }
    const sres = await fetch(`${PB}/api/collections/students/records/${studentId}`, {
      headers: { Authorization: `Bearer ${token}` },
      cache: 'no-store',
    })
    const s = sres.ok ? await sres.json() : null
    studentName = s?.student_name || s?.name || ''
  }

  const fd = new FormData()
  fd.append('thread_key', `parent:${scope.parentId}`)
  fd.append('session_id', sessionId)
  fd.append('parent_id', scope.parentId)
  fd.append('parent_name', scope.parentName || '')
  fd.append('sender_role', 'parent')
  fd.append('sender_id', scope.parentId)
  fd.append('sender_name', scope.parentName || '')
  fd.append('body', body)
  fd.append('read_by_parent', 'true')
  fd.append('read_by_staff', 'false')
  if (studentId) {
    fd.append('student_id', studentId)
    fd.append('student_name', studentName)
  }
  for (const p of photos) fd.append('photos', p, p.name || 'photo.jpg')

  const res = await fetch(`${PB}/api/collections/messages/records`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
    body: fd,
    cache: 'no-store',
  })
  if (!res.ok) {
    const t = await res.text().catch(() => '')
    return NextResponse.json({ success: false, error: `发送失败 ${res.status} ${t.slice(0, 120)}` }, { status: 500 })
  }

  await fetch(`${PB}/api/collections/message_sessions/records/${sessionId}`, {
    method: 'PATCH',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      last_at: new Date().toISOString().replace('T', ' '),
      last_body: body || '［照片］',
      last_role: 'parent',
    }),
  }).catch(() => {})

  const rec = await res.json()
  return NextResponse.json({ success: true, id: rec.id, sessionId })
}
