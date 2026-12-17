import { NextRequest, NextResponse } from 'next/server'
import { requireRoles } from '@/lib/api-auth'
import { getAdminToken } from '@/lib/pb-admin-token'
import { pbFetchRaw } from '@/lib/pb-fetch'
import { performCheckin } from '@/lib/attendance-checkin'
import { pbEsc } from '@/lib/pb-filter'

/**
 * 学生卡「手机打卡」（2026-12-17 老板）
 *
 * 开了自己的学生卡点一下就用卡片管理里那张 NFC 卡（nfc_cards）打卡 / 签退，
 * 不需要另外碰任何贴纸。考勤 + 积分走和柜台刷卡同一份逻辑（lib/attendance-checkin.ts）。
 * 只认登录学生本人 + 自己名下的有效卡，卡号不由前端传。
 */
export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function POST(request: NextRequest) {
  const gate = await requireRoles(request, ['student'])
  if ('error' in gate) return gate.error
  const sid = String(gate.session.studentId || '')
  if (!sid) return NextResponse.json({ success: false, error: '这个账号还没绑定学生资料' }, { status: 403 })

  try {
    const token = await getAdminToken()
    const stuRes = await pbFetchRaw(`/api/collections/students/records/${encodeURIComponent(sid)}`, { token })
    if (!stuRes.ok) return NextResponse.json({ success: false, error: '找不到学生资料' }, { status: 404 })
    const stu: any = await stuRes.json()

    const cardRes = await pbFetchRaw(
      `/api/collections/nfc_cards/records?perPage=5&sort=-created&filter=${encodeURIComponent(
        `studentId="${pbEsc(sid)}" && status="active"`
      )}`,
      { token }
    )
    const card: any = ((await cardRes.json())?.items || [])[0]
    if (!card?.card_uid) {
      return NextResponse.json({ success: false, error: '还没有发卡，找老师登记' }, { status: 403 })
    }

    const out = await performCheckin({
      token,
      personId: sid,
      personName: String(stu.name || ''),
      personType: 'student',
      center: String(stu.center || ''),
      method: 'nfc_app',
      notes: `手机打卡（卡号 ${card.card_uid}）`,
    })
    return NextResponse.json({ ...out.body, card_uid: String(card.card_uid) }, { status: out.status })
  } catch (e: any) {
    return NextResponse.json({ success: false, error: String(e?.message || '打卡失败') }, { status: 500 })
  }
}
