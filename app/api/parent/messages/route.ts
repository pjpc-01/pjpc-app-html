import { NextRequest, NextResponse } from 'next/server'
import { requireRoles } from '@/lib/api-auth'
import { getParentScope } from '@/lib/parent-scope'
import { getAdminToken } from '@/lib/pb-admin-token'
import { PB_URL } from '@/lib/pb-fetch'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 60

/**
 * 家长端「联系中心」对话（2026-12-07）
 *
 * messages 集合规则全 null，家长 token 直查 403 → 全部走服务端代取。
 * 一个家长一条线：thread_key = parent:<parents.id>，不分孩子。
 * 照片只收图片（作业照 / 上课照），收据走缴费页上传，不在这里重复。
 */

const PB = PB_URL

function threadOf(parentId: string) {
  return `parent:${parentId}`
}

async function adminHeaders(json = true) {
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

  const key = threadOf(scope.parentId)
  const res = await fetch(
    `${PB}/api/collections/messages/records?perPage=200&sort=created&filter=${encodeURIComponent(`thread_key="${key}"`)}`,
    { headers: await adminHeaders(false), cache: 'no-store' }
  )
  const items = res.ok ? (await res.json())?.items || [] : []

  // 中心发来的，家长一打开就算已读
  const unread = items.filter((m: any) => m.sender_role === 'staff' && !m.read_by_parent)
  if (unread.length) {
    const token = await getAdminToken()
    await Promise.all(
      unread.map((m: any) =>
        fetch(`${PB}/api/collections/messages/records/${m.id}`, {
          method: 'PATCH',
          headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({ read_by_parent: true }),
        }).catch(() => {})
      )
    )
  }

  return NextResponse.json({
    success: true,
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

  const studentId = String(form.get('studentId') || '').trim()
  let studentName = ''
  if (studentId) {
    if (!scope.childIds.includes(studentId)) {
      return NextResponse.json({ success: false, error: '不是你的孩子' }, { status: 403 })
    }
    const token = await getAdminToken()
    const sres = await fetch(`${PB}/api/collections/students/records/${studentId}`, {
      headers: { Authorization: `Bearer ${token}` },
      cache: 'no-store',
    })
    const s = sres.ok ? await sres.json() : null
    studentName = s?.student_name || s?.name || ''
  }

  const fd = new FormData()
  fd.append('thread_key', threadOf(scope.parentId))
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

  const token = await getAdminToken()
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
  const rec = await res.json()
  return NextResponse.json({ success: true, id: rec.id })
}
