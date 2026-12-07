import { NextRequest, NextResponse } from 'next/server'
import { pbFetchRaw, PB_URL } from '@/lib/pb-fetch'
import { requireRoles } from '@/lib/api-auth'
import { getAdminToken } from '@/lib/pb-admin-token'

/**
 * 家长登录账号的建 / 重设密码。
 *
 * 背景：家长端（/parent/*）要登录才能看孩子的缴费、成绩、出勤。
 * 但「家长管理」页以前只有家长的**资料**，没有任何地方能看出这个家长到底有没有账号、
 * 账号是什么、密码是什么 —— 院长发不出账号，家长就永远进不来。
 * 而且 117 个账号里有 75 个是用「手机号@parent.pjpc」建的，页面上根本看不出来。
 *
 * 规则：
 *  - 账号邮箱优先用 parents.email（真邮箱）；没有就用「手机号@parent.pjpc」，与现有那批保持一致
 *  - 已存在的账号 → 只重设密码，不重建、不改邮箱
 *  - 密码随机生成，只在这一个响应里返回一次，库里只留哈希
 *  - 只有 admin / office_admin 能调
 */

function genPassword(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789'
  let out = ''
  const bytes = new Uint8Array(10)
  crypto.getRandomValues(bytes)
  for (const b of bytes) out += chars[b % chars.length]
  return out
}

function normalizePhone(phone: string): string {
  return String(phone || '').replace(/\D/g, '')
}

function accountEmailFor(parent: any): string {
  const email = String(parent?.email || '').trim()
  if (email && email.includes('@')) return email.toLowerCase()
  const digits = normalizePhone(parent?.phone || '')
  return digits ? `${digits}@parent.pjpc` : ''
}

async function pb(path: string, token: string, init?: RequestInit) {
  // init 必须传下去：只传 token 时 POST/PATCH 会被当成 GET（建家长账号/重设密码会静默失效）
  const res = await pbFetchRaw(path, {
    token,
    method: init?.method,
    body: init?.body,
    // 调用方传的是 JSON.stringify 过的字符串，pbFetchRaw 对字符串不会自己补 Content-Type，
    // 不补 PB 会回 400 Unsupported Content-Type
    headers: { 'Content-Type': 'application/json', ...((init?.headers as Record<string, string>) || {}) },
  })
  const text = await res.text()
  let json: any = null
  try { json = text ? JSON.parse(text) : null } catch { /* ignore */ }
  return { ok: res.ok, status: res.status, json }
}

export async function POST(request: NextRequest) {
  const gate = await requireRoles(request, ['admin', 'office_admin'])
  if ('error' in gate) return gate.error

  let body: any = {}
  try { body = await request.json() } catch { /* ignore */ }

  const parentId = String(body?.parentId || '')
  const action = String(body?.action || 'create')
  if (!parentId) return NextResponse.json({ success: false, error: '缺少家长 ID' }, { status: 400 })

  try {
    const token = await getAdminToken()
    const parentRes = await pb(`/api/collections/parents/records/${parentId}`, token)
    if (!parentRes.ok) return NextResponse.json({ success: false, error: '找不到这位家长' }, { status: 404 })
    const parent = parentRes.json

    const email = accountEmailFor(parent)
    if (!email) {
      return NextResponse.json({ success: false, error: '这位家长没有电话或邮箱，无法生成账号' }, { status: 400 })
    }

    const existingRes = await pb(
      `/api/collections/users/records?perPage=1&filter=${encodeURIComponent(`email="${email}"`)}`,
      token
    )
    const existing = existingRes.json?.items?.[0]

    const password = genPassword()

    if (existing) {
      if (action === 'create') {
        return NextResponse.json({
          success: true,
          existed: true,
          email,
          userId: existing.id,
          message: '这个家长已经有账号了，如需新密码请点「重设密码」',
        })
      }
      const up = await pb(`/api/collections/users/records/${existing.id}`, token, {
        method: 'PATCH',
        body: JSON.stringify({ password, passwordConfirm: password, verified: true }),
      })
      if (!up.ok) return NextResponse.json({ success: false, error: '重设密码失败' }, { status: 500 })
      return NextResponse.json({ success: true, existed: true, reset: true, email, password, userId: existing.id })
    }

    if (action === 'reset') {
      return NextResponse.json({ success: false, error: '这个家长还没有账号，先建一个' }, { status: 400 })
    }

    if (!normalizePhone(parent.phone || '')) {
      return NextResponse.json({ success: false, error: '家长没填电话，无法生成账号' }, { status: 400 })
    }

    const created = await pb('/api/collections/users/records', token, {
      method: 'POST',
      body: JSON.stringify({
        email,
        password,
        passwordConfirm: password,
        name: parent.name || '',
        role: 'parent',
        verified: true,
      }),
    })
    if (!created.ok) {
      const msg = created.json?.data?.email?.message || created.json?.message || '建账号失败'
      return NextResponse.json({ success: false, error: msg }, { status: created.status || 500 })
    }

    return NextResponse.json({ success: true, existed: false, email, password, userId: created.json?.id })
  } catch (e: any) {
    return NextResponse.json({ success: false, error: String(e?.message || e) }, { status: 500 })
  }
}
