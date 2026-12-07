import { NextRequest, NextResponse } from 'next/server'
import { requireRoles } from '@/lib/api-auth'
import { getParentScope } from '@/lib/parent-scope'
import { getAdminToken } from '@/lib/pb-admin-token'
import { PB_URL } from '@/lib/pb-fetch'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 60

/**
 * 家长端「活动报名」（2026-12-06）
 *
 * activities 集合的读取规则只开给管理员，家长 token 直查 403 → 全部走服务端代取。
 * 报名记录写在 activity_registrations（规则全 null，只有服务端能碰）：
 *   pending（家长刚报）→ confirmed（中心确认，等于回执）/ cancelled（任一方取消）
 *
 * 规则：
 *  - 只能给自己孩子报名；studentId 不在自己名下 → 403
 *  - 已报（pending/confirmed）同一个活动 + 同一个孩子 → 不再重复建，返回现有那条
 *  - 取消只改状态，不删记录（要留痕）
 */

const PB = PB_URL

function today() {
  return new Date(Date.now() + 8 * 3600 * 1000).toISOString().slice(0, 10)
}

async function adminPath(path: string, init?: RequestInit) {
  const token = await getAdminToken()
  return fetch(`${PB}${path}`, {
    ...init,
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', ...(init?.headers || {}) },
    cache: 'no-store',
  })
}

export async function GET(request: NextRequest) {
  const gate = await requireRoles(request, ['parent'])
  if ('error' in gate) return gate.error
  const email = String((gate.session as any).email || '')
  const scope = await getParentScope(email)
  if (!scope) return NextResponse.json({ success: false, error: '找不到家长资料' }, { status: 403 })

  const childIds = scope.childIds || []
  const t = today()

  const actsRes = await adminPath(
    `/api/collections/activities/records?perPage=100&sort=date&filter=${encodeURIComponent(`(date >= "${t}" || end_date >= "${t}")`)}`
  )
  const acts = actsRes.ok ? (await actsRes.json())?.items || [] : []

  const regFilter = childIds.length
    ? `(${childIds.map((id) => `student_id="${id}"`).join('||')}) && status != "cancelled"`
    : 'id=""'
  const regRes = await adminPath(
    `/api/collections/activity_registrations/records?perPage=200&filter=${encodeURIComponent(regFilter)}`
  )
  const regs = regRes.ok ? (await regRes.json())?.items || [] : []

  return NextResponse.json({
    success: true,
    activities: acts.map((a: any) => ({
      id: a.id,
      title: a.title || '',
      date: String(a.date || '').slice(0, 10),
      endDate: a.end_date ? String(a.end_date).slice(0, 10) : '',
      time: a.time || '',
      center: a.center || '',
      category: a.category || '',
      description: a.description || '',
      // 相册（老师一次传一批，家长直接看）
      photos: Array.isArray(a.photos) ? a.photos.filter(Boolean) : (a.photos ? [a.photos] : []),
      poster: Array.isArray(a.image) ? (a.image[0] || '') : (a.image || ''),
    })),
    registrations: regs.map((r: any) => ({
      id: r.id,
      activityId: String(r.activity_id || ''),
      studentId: String(r.student_id || ''),
      studentName: r.student_name || '',
      status: r.status || '',
      note: r.note || '',
    })),
  })
}

export async function POST(request: NextRequest) {
  const gate = await requireRoles(request, ['parent'])
  if ('error' in gate) return gate.error
  const email = String((gate.session as any).email || '')
  const scope = await getParentScope(email)
  if (!scope) return NextResponse.json({ success: false, error: '找不到家长资料' }, { status: 403 })

  const body = await request.json().catch(() => ({} as any))
  const activityId = String(body.activityId || '').trim()
  const studentId = String(body.studentId || '').trim()
  const note = String(body.note || '').slice(0, 300)
  if (!activityId || !studentId) {
    return NextResponse.json({ success: false, error: '活动和孩子都要选' }, { status: 400 })
  }
  if (!(scope.childIds || []).includes(studentId)) {
    return NextResponse.json({ success: false, error: '这个孩子不在你的名下' }, { status: 403 })
  }

  const actRes = await adminPath(`/api/collections/activities/records/${activityId}`)
  if (!actRes.ok) return NextResponse.json({ success: false, error: '活动不存在' }, { status: 404 })
  const act = await actRes.json()
  if (String(act?.date || '').slice(0, 10) < today()) {
    return NextResponse.json({ success: false, error: '活动已经过了' }, { status: 400 })
  }

  // 已经报过（待确认或已确认）就不重复建
  const dupRes = await adminPath(
    `/api/collections/activity_registrations/records?perPage=1&filter=${encodeURIComponent(
      `activity_id="${activityId}" && student_id="${studentId}" && status != "cancelled"`
    )}`
  )
  const dup = dupRes.ok ? (await dupRes.json())?.items?.[0] : null
  if (dup) {
    return NextResponse.json({ success: true, id: dup.id, status: dup.status, duplicated: true })
  }

  const stuRes = await adminPath(`/api/collections/students/records/${studentId}`)
  const stu = stuRes.ok ? await stuRes.json() : null

  const createRes = await adminPath(`/api/collections/activity_registrations/records`, {
    method: 'POST',
    body: JSON.stringify({
      activity_id: activityId,
      student_id: studentId,
      student_name: String(stu?.name || ''),
      parent_email: email,
      parent_name: String(scope.parentName || ''),
      status: 'pending',
      note,
    }),
  })
  if (!createRes.ok) {
    const err = await createRes.text().catch(() => '')
    return NextResponse.json({ success: false, error: '报名没存上：' + err.slice(0, 200) }, { status: 500 })
  }
  const rec = await createRes.json()
  return NextResponse.json({ success: true, id: rec.id, status: rec.status })
}

/** 家长取消自己的报名（只改状态，记录留着） */
export async function DELETE(request: NextRequest) {
  const gate = await requireRoles(request, ['parent'])
  if ('error' in gate) return gate.error
  const email = String((gate.session as any).email || '')
  const scope = await getParentScope(email)
  if (!scope) return NextResponse.json({ success: false, error: '找不到家长资料' }, { status: 403 })

  const id = String(request.nextUrl.searchParams.get('id') || '')
  if (!id) return NextResponse.json({ success: false, error: '缺 id' }, { status: 400 })

  const res = await adminPath(`/api/collections/activity_registrations/records/${id}`)
  if (!res.ok) return NextResponse.json({ success: false, error: '找不到这条报名' }, { status: 404 })
  const rec = await res.json()
  if (!(scope.childIds || []).includes(String(rec.student_id || ''))) {
    return NextResponse.json({ success: false, error: '不是你的报名' }, { status: 403 })
  }
  if (String(rec.status || '') === 'confirmed') {
    return NextResponse.json({ success: false, error: '已经确认了，要找中心取消' }, { status: 400 })
  }

  const patch = await adminPath(`/api/collections/activity_registrations/records/${id}`, {
    method: 'PATCH',
    body: JSON.stringify({ status: 'cancelled' }),
  })
  if (!patch.ok) return NextResponse.json({ success: false, error: '取消失败' }, { status: 500 })
  return NextResponse.json({ success: true })
}
