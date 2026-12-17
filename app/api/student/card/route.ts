import { NextRequest, NextResponse } from 'next/server'
import { requireRoles } from '@/lib/api-auth'
import { pbFetchRaw } from '@/lib/pb-fetch'
import { getAdminToken } from '@/lib/pb-admin-token'
import { computeEarned, getAchievementDefs } from '@/lib/achievements'
import { CARD_THEMES } from '@/lib/card-themes'
import { pbEsc } from '@/lib/pb-filter'
import { todayLocal } from '@/lib/attendance-checkin'

/**
 * 学生卡（2026-12-17）—— 点开放大的卡片详情 + 卡面设计 + 游戏式 profile。
 *
 * GET   学生看自己；员工可 ?studentId= 看指定学生
 *       回 profile（含称号）、design（主题/背景图 URL）、stats、badges、nfc（门禁卡号）
 * PATCH { theme?, removeBg? }                     学生改自己的卡面
 * POST  { bgData: 'data:image/jpeg;base64,...' }  上传自定义背景（前端已压到 1200px）
 */

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const ROLES = ['student', 'teacher', 'admin', 'office_admin']

function fileUrl(sid: string, filename?: string) {
  if (!filename) return ''
  return `/api/pocketbase-proxy/api/files/students/${sid}/${encodeURIComponent(filename)}`
}

/** ISO → 本地 HH:MM（和考勤页、柜台打卡显示同一个口径） */
function hhmm(iso: string) {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
}

async function resolveSid(gate: any, request: NextRequest): Promise<{ sid: string; error?: NextResponse }> {
  const isStudent = gate.session.role === 'student'
  const sid = isStudent
    ? String(gate.session.studentId || '')
    : String(new URL(request.url).searchParams.get('studentId') || '')
  if (!sid) {
    return { sid: '', error: NextResponse.json({ success: false, error: '这个账号还没绑定学生资料' }, { status: 403 }) }
  }
  return { sid }
}

export async function GET(request: NextRequest) {
  const gate = await requireRoles(request, ROLES)
  if ('error' in gate) return gate.error
  const { sid, error } = await resolveSid(gate, request)
  if (error) return error

  try {
    const token = String(await getAdminToken()).replace(/^Bearer\s+/i, '')
    const sRes = await pbFetchRaw(`/api/collections/students/records/${encodeURIComponent(sid)}`, { token })
    if (!sRes.ok) return NextResponse.json({ success: false, error: '找不到学生资料' }, { status: 404 })
    const student: any = await sRes.json()

    const todayStr = todayLocal()
    const [earn, defs, nfcRes, attRes] = await Promise.all([
      computeEarned(token, sid).catch(() => null),
      getAchievementDefs(token).catch(() => []),
      pbFetchRaw(
        `/api/collections/nfc_cards/records?perPage=20&sort=-created&filter=${encodeURIComponent(`studentId="${pbEsc(sid)}"`)}`,
        { token }
      ),
      pbFetchRaw(
        `/api/collections/student_attendance/records?perPage=10&sort=-created&filter=${encodeURIComponent(
          `student_id="${pbEsc(sid)}" && date >= "${todayStr} 00:00:00" && date <= "${todayStr} 23:59:59"`
        )}`,
        { token }
      ).catch(() => null),
    ])
    const earnedSet: Set<string> = (earn as any)?.earned || new Set<string>()
    const badges = (defs || [])
      .filter((d: any) => earnedSet.has(String(d.code)))
      .map((d: any) => ({ code: String(d.code), name: String(d.name || ''), icon: String(d.icon || '') }))

    let nfc: { uid: string; status: string } | null = null
    try {
      const list: any[] = (await nfcRes.json())?.items || []
      const card = list.find((c: any) => String(c.status || 'active') === 'active') || list[0] || null
      if (card && card.card_uid) nfc = { uid: String(card.card_uid), status: String(card.status || '') }
    } catch { /* 没卡不影响卡片 */ }

    // 今天打卡状态（手机打卡按钮显示 打卡 / 签退 / 今天已完成）
    let today: { state: 'none' | 'checked_in' | 'done'; check_in: string; check_out: string } = {
      state: 'none', check_in: '', check_out: '',
    }
    try {
      const rows: any[] = (await (attRes as any)?.json())?.items || []
      const open = rows.find((r: any) => String(r.notes || '').startsWith('[签到]') && !r.check_out)
      const done = rows.some((r: any) => !!r.check_out)
      const ci = rows.find((r: any) => r.check_in)?.check_in
      const co = rows.find((r: any) => r.check_out)?.check_out
      today = {
        state: open ? 'checked_in' : done ? 'done' : 'none',
        check_in: ci ? hhmm(String(ci)) : '',
        check_out: co ? hhmm(String(co)) : '',
      }
    } catch { /* 没考勤记录不影响卡片 */ }

    return NextResponse.json({
      success: true,
      today,
      profile: {
        id: student.id,
        name: String(student.name || ''),
        student_id: String(student.student_id || ''),
        grade: String(student.grade || ''),
        center: String(student.center || ''),
        avatar: fileUrl(sid, student.avatar),
        title: String(student.title || ''),
        title_icon: String(student.title_icon || ''),
        points: Number(student.points || 0),
      },
      design: {
        theme: String(student.card_theme || ''),
        bg: fileUrl(sid, student.card_bg),
      },
      stats: {
        points: Number((earn as any)?.points ?? student.points ?? 0),
        attendance: Number((earn as any)?.attendance ?? 0),
        homework: Number((earn as any)?.homework ?? 0),
        contributed: Number((earn as any)?.contributed ?? 0),
      },
      badges,
      earned_count: earnedSet.size,
      total: (defs || []).length,
      nfc,
    })
  } catch (e) {
    return NextResponse.json({ success: false, error: e instanceof Error ? e.message : '查询失败' }, { status: 500 })
  }
}

export async function PATCH(request: NextRequest) {
  const gate = await requireRoles(request, ROLES)
  if ('error' in gate) return gate.error
  if (gate.session.role !== 'student' && !['admin', 'office_admin'].includes(gate.session.role)) {
    return NextResponse.json({ success: false, error: '只有本人可以改自己的卡片' }, { status: 403 })
  }
  const { sid, error } = await resolveSid(gate, request)
  if (error) return error

  const b: any = await request.json().catch(() => ({}))
  const patch: Record<string, unknown> = {}

  if (b.theme !== undefined) {
    const th = String(b.theme || '')
    if (th && !CARD_THEMES.some((x) => x.id === th)) {
      return NextResponse.json({ success: false, error: '没有这个主题' }, { status: 400 })
    }
    patch.card_theme = th
  }
  if (b.removeBg) patch.card_bg = ''

  if (Object.keys(patch).length === 0) {
    return NextResponse.json({ success: false, error: '没有要改的东西' }, { status: 400 })
  }

  try {
    const token = String(await getAdminToken()).replace(/^Bearer\s+/i, '')
    const r = await pbFetchRaw(`/api/collections/students/records/${encodeURIComponent(sid)}`, {
      method: 'PATCH',
      token,
      body: patch,
    })
    if (!r.ok) return NextResponse.json({ success: false, error: `保存失败（HTTP ${r.status}）` }, { status: 500 })
    const rec: any = await r.json()
    return NextResponse.json({
      success: true,
      design: { theme: String(rec.card_theme || ''), bg: fileUrl(sid, rec.card_bg) },
    })
  } catch (e) {
    return NextResponse.json({ success: false, error: e instanceof Error ? e.message : '保存失败' }, { status: 500 })
  }
}

export async function POST(request: NextRequest) {
  const gate = await requireRoles(request, ROLES)
  if ('error' in gate) return gate.error
  if (gate.session.role !== 'student' && !['admin', 'office_admin'].includes(gate.session.role)) {
    return NextResponse.json({ success: false, error: '只有本人可以改自己的卡片' }, { status: 403 })
  }
  const { sid, error } = await resolveSid(gate, request)
  if (error) return error

  const b: any = await request.json().catch(() => ({}))
  const m = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/.exec(String(b.bgData || ''))
  if (!m) return NextResponse.json({ success: false, error: '图片格式不对' }, { status: 400 })
  const buf = Buffer.from(m[2], 'base64')
  if (buf.length > 1.5 * 1024 * 1024) {
    return NextResponse.json({ success: false, error: '照片太大（压一下再传）' }, { status: 400 })
  }

  try {
    const token = String(await getAdminToken()).replace(/^Bearer\s+/i, '')
    const form = new FormData()
    form.append('card_bg', new Blob([buf], { type: m[1] }), m[1] === 'image/png' ? 'card.png' : 'card.jpg')
    const up = await pbFetchRaw(`/api/collections/students/records/${encodeURIComponent(sid)}`, {
      method: 'PATCH',
      token,
      body: form,
    })
    if (!up.ok) {
      const t = await up.text().catch(() => '')
      return NextResponse.json({ success: false, error: `上传失败（HTTP ${up.status}）${t.slice(0, 120)}` }, { status: 500 })
    }
    const rec: any = await up.json()
    return NextResponse.json({
      success: true,
      design: { theme: String(rec.card_theme || ''), bg: fileUrl(sid, rec.card_bg) },
    })
  } catch (e) {
    return NextResponse.json({ success: false, error: e instanceof Error ? e.message : '上传失败' }, { status: 500 })
  }
}
