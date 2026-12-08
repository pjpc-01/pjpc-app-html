import { NextRequest, NextResponse } from 'next/server'
import { requireRoles } from '@/lib/api-auth'
import { getAdminToken } from '@/lib/pb-admin-token'
import { PB_URL } from '@/lib/pb-fetch'
import { notify, userIdOfEmail } from '@/lib/notify'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

/**
 * 活动报名名单（后台用，2026-12-06）
 *
 * GET   ?activityId=xxx   → 这个活动的报名名单 + 各状态人数
 * PATCH { id, status }    → confirmed（确认＝出回执）/ cancelled（中心代取消）
 *
 * 确认后给家长发一条通知（走 lib/notify，家长账号按 users.email 找）。
 */

async function adminPath(path: string, init?: RequestInit) {
  const token = await getAdminToken()
  return fetch(`${PB_URL}${path}`, {
    ...init,
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', ...(init?.headers || {}) },
    cache: 'no-store',
  })
}

export async function GET(request: NextRequest) {
  const gate = await requireRoles(request, ['admin', 'boss', 'office_admin', 'teacher'])
  if ('error' in gate) return gate.error

  const activityId = String(request.nextUrl.searchParams.get('activityId') || '')
  if (!activityId) return NextResponse.json({ success: false, error: '缺 activityId' }, { status: 400 })

  const res = await adminPath(
    `/api/collections/activity_registrations/records?perPage=300&sort=created&filter=${encodeURIComponent(
      `activity_id="${activityId}"`
    )}`
  )
  const items = res.ok ? (await res.json())?.items || [] : []

  const rows = items.map((r: any) => ({
    id: r.id,
    studentId: String(r.student_id || ''),
    studentName: r.student_name || '',
    parentName: r.parent_name || '',
    parentEmail: r.parent_email || '',
    status: r.status || '',
    note: r.note || '',
    consent: !!r.consent,
    parentPhone: r.parent_phone || '',
    days: Array.isArray(r.days) ? r.days : [],
    created: r.created || '',
    reviewedBy: r.reviewed_by || '',
  }))

  return NextResponse.json({
    success: true,
    rows,
    counts: {
      pending: rows.filter((r: any) => r.status === 'pending').length,
      confirmed: rows.filter((r: any) => r.status === 'confirmed').length,
      cancelled: rows.filter((r: any) => r.status === 'cancelled').length,
    },
  })
}

export async function PATCH(request: NextRequest) {
  const gate = await requireRoles(request, ['admin', 'boss', 'office_admin', 'teacher'])
  if ('error' in gate) return gate.error
  const actor = String((gate.session as any)?.name || (gate.session as any)?.email || '老师')

  const body = await request.json().catch(() => ({} as any))
  const id = String(body.id || '')
  const status = String(body.status || '')
  if (!id || !['confirmed', 'cancelled'].includes(status)) {
    return NextResponse.json({ success: false, error: '参数不对' }, { status: 400 })
  }

  const nowIso = new Date().toISOString()
  const res = await adminPath(`/api/collections/activity_registrations/records/${id}`, {
    method: 'PATCH',
    body: JSON.stringify({
      status,
      reviewed_by: actor,
      reviewed_at: status === 'confirmed' ? nowIso : null,
    }),
  })
  if (!res.ok) return NextResponse.json({ success: false, error: '改不了这条报名' }, { status: 500 })
  const rec = await res.json()

  // 只在「确认」这一步通知家长，取消不发（家长自己会看到）
  if (status === 'confirmed' && rec.parent_email) {
    try {
      const uid = await userIdOfEmail(await getAdminToken(), String(rec.parent_email))
      if (uid) {
        const actRes = await adminPath(`/api/collections/activities/records/${rec.activity_id}`)
        const act = actRes.ok ? await actRes.json() : null
        const actName = String(act?.title || '活动')
        const actDate = String(act?.date || '').slice(0, 10)
        const token = await getAdminToken()
        await notify(token, {
          userId: uid,
          title: '活动报名已确认',
          body: `${actName}${actDate ? '（' + actDate + '）' : ''} · ${rec.student_name || ''}`,
          kind: 'activity',
          link: '/parent/activities',
          actor,
        })
      }
    } catch {
      /* 通知失败不影响报名确认 */
    }
  }

  return NextResponse.json({ success: true, id: rec.id, status: rec.status })
}
