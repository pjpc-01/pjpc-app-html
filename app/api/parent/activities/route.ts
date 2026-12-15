import { NextRequest, NextResponse } from 'next/server'
import { requireRoles } from '@/lib/api-auth'
import { getParentScope } from '@/lib/parent-scope'
import { getAdminToken } from '@/lib/pb-admin-token'
import { PB_URL } from '@/lib/pb-fetch'
import { activityDays, MODE_KEYS, optionsFor, registrationOpen } from '@/lib/activity-days'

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

/** 家长交上来的按天档位：日期必须在活动范围内、档位必须是 5 个之一、一天不能漏 */
function normalizeDays(raw: any, allowed: string[], allowedModes: string[] = MODE_KEYS): { ok: true; days: { date: string; mode: string }[] } | { ok: false; error: string } {
  if (!Array.isArray(raw)) return { ok: false, error: '要按天选档' }
  const out: { date: string; mode: string }[] = []
  const seen = new Set<string>()
  for (const x of raw) {
    const date = String(x?.date || '').slice(0, 10)
    const mode = String(x?.mode || '')
    if (!allowed.includes(date)) return { ok: false, error: `日期不在活动范围内：${date}` }
    if (!allowedModes.includes(mode)) return { ok: false, error: `这个活动没有这一档：${mode}` }
    if (seen.has(date)) continue
    seen.add(date)
    out.push({ date, mode })
  }
  const missing = allowed.filter((d) => !seen.has(d))
  if (missing.length) return { ok: false, error: `还有 ${missing.length} 天没选（${missing[0]} 起）` }
  out.sort((a, b) => a.date.localeCompare(b.date))
  return { ok: true, days: out }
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

  const onlyId = String(request.nextUrl.searchParams.get('id') || '').trim()
  const actFilter = onlyId ? `id="${onlyId}"` : `(date >= "${t}" || end_date >= "${t}")`
  const actsRes = await adminPath(
    `/api/collections/activities/records?perPage=100&sort=date&filter=${encodeURIComponent(actFilter)}`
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
    activities: acts.map((a: any) => {
      // 已经过去的日子不该让家长选（以前 12/7 开始的营，13 号还让你给 7 号选档）
      const futureDays = activityDays(a.date, a.end_date).filter((d: string) => d >= t)
      return {
      id: a.id,
      title: a.title || '',
      date: String(a.date || '').slice(0, 10),
      endDate: a.end_date ? String(a.end_date).slice(0, 10) : '',
      time: a.time || '',
      startTime: a.start_time || '',
      endTime: a.end_time || '',
      center: a.center || '',
      category: a.category || '',
      description: a.description || '',
      // 相册（老师一次传一批，家长直接看）
      photos: Array.isArray(a.photos) ? a.photos.filter(Boolean) : (a.photos ? [a.photos] : []),
      posters: Array.isArray(a.image) ? a.image.filter(Boolean) : (a.image ? [a.image] : []),
      poster: Array.isArray(a.image) ? (a.image[0] || '') : (a.image || ''),
      // 要选档的每一天（跨天活动跳过周末，跟假期营名单口径一致）；已过去的日子不列
      dayList: futureDays,
      // 老板建活动时勾的档位/截止日/说明（不勾就默认 5 档全开）
      regEnabled: a.reg_enabled !== false,
      regOptions: optionsFor(a),
      regDeadline: String(a.reg_deadline || '').slice(0, 10),
      regOpen: registrationOpen(a, t) && futureDays.length > 0,
      regInstructions: a.reg_instructions || '',
      regCountsHint: '',
    }}),
    registrations: regs.map((r: any) => ({
      id: r.id,
      activityId: String(r.activity_id || ''),
      studentId: String(r.student_id || ''),
      studentName: r.student_name || '',
      parentName: r.parent_name || '',
      parentPhone: r.parent_phone || '',
      status: r.status || '',
      note: r.note || '',
      consent: !!r.consent,
      days: Array.isArray(r.days) ? r.days : [],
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
  const note = String(body.note || '').slice(0, 500)
  const parentName = String(body.parentName || scope.parentName || '').slice(0, 80)
  const parentPhone = String(body.parentPhone || '').slice(0, 30)
  const consent = body.consent === true
  if (!activityId || !studentId) {
    return NextResponse.json({ success: false, error: '活动和孩子都要选' }, { status: 400 })
  }
  if (!(scope.childIds || []).includes(studentId)) {
    return NextResponse.json({ success: false, error: '这个孩子不在你的名下' }, { status: 403 })
  }
  if (!consent) {
    return NextResponse.json({ success: false, error: '要勾选同意才能报名' }, { status: 400 })
  }

  const actRes = await adminPath(`/api/collections/activities/records/${activityId}`)
  if (!actRes.ok) return NextResponse.json({ success: false, error: '活动不存在' }, { status: 404 })
  const act = await actRes.json()
  // 活动最后一天过了才算过了（跨天营进行中家长仍可报名后面的日子）
  const lastDay = String(act?.end_date || act?.date || '').slice(0, 10)
  if (lastDay < today()) {
    return NextResponse.json({ success: false, error: '活动已经过了' }, { status: 400 })
  }
  if (!registrationOpen(act, today())) {
    return NextResponse.json({ success: false, error: '这个活动的报名已经截止了' }, { status: 400 })
  }
  const allowed = activityDays(act?.date, act?.end_date).filter((d: string) => d >= today())
  const parsed = normalizeDays(body.days, allowed, optionsFor(act))
  if (!parsed.ok) return NextResponse.json({ success: false, error: parsed.error }, { status: 400 })

  // 已经报过（待确认或已确认）就不重复建
  const dupRes = await adminPath(
    `/api/collections/activity_registrations/records?perPage=1&filter=${encodeURIComponent(
      `activity_id="${activityId}" && student_id="${studentId}" && status != "cancelled"`
    )}`
  )
  const dup = dupRes.ok ? (await dupRes.json())?.items?.[0] : null
  if (dup) {
    if (String(dup.status) === 'confirmed') {
      return NextResponse.json({ success: true, id: dup.id, status: dup.status, duplicated: true })
    }
    // 还在待确认：这次提交就是改档位（家长改主意不用找中心）
    const patchRes = await adminPath(`/api/collections/activity_registrations/records/${dup.id}`, {
      method: 'PATCH',
      body: JSON.stringify({
        days: parsed.days,
        consent,
        note,
        parent_name: parentName,
        parent_phone: parentPhone,
      }),
    })
    if (!patchRes.ok) {
      const err = await patchRes.text().catch(() => '')
      return NextResponse.json({ success: false, error: '改不了：' + err.slice(0, 200) }, { status: 500 })
    }
    return NextResponse.json({ success: true, id: dup.id, status: dup.status, updated: true })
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
      parent_name: parentName,
      parent_phone: parentPhone,
      status: 'pending',
      consent,
      days: parsed.days,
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
