import { NextRequest, NextResponse } from 'next/server'
import { requireRoles } from '@/lib/api-auth'
import { getAdminToken } from '@/lib/pb-admin-token'
import { pbFetchRaw } from '@/lib/pb-fetch'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

/**
 * 假期 / 学校假期 / 停课（2026-12-06）
 *
 * public_holidays 一直是脚本灌进去的，后台没有维护入口 —— 停课（中心关门的那种）
 * 以前根本没地方记，家长端日历也就画不出来。这里给一个最小 CRUD。
 *
 * type 取值：public（公共假期）/ school（学校假期）/ closure（中心停课）。
 * type 字段本身是纯 text，不用改集合结构。
 */

const TYPES = ['public', 'school', 'closure']

export async function GET(request: NextRequest) {
  const gate = await requireRoles(request, ['admin', 'boss', 'office_admin'])
  if ('error' in gate) return gate.error

  const year = new URL(request.url).searchParams.get('year') || String(new Date().getFullYear())
  const token = await getAdminToken()
  const filter = `date >= "${year}-01-01 00:00:00" && date <= "${year}-12-31 23:59:59"`
  const res = await pbFetchRaw(
    `/api/collections/public_holidays/records?perPage=500&sort=date&filter=${encodeURIComponent(filter)}`,
    { token }
  )
  const items = res.ok ? (await res.json())?.items || [] : []
  return NextResponse.json({
    success: true,
    rows: items.map((r: any) => ({
      id: r.id,
      date: String(r.date || '').slice(0, 10),
      name: r.name_zh || r.name || '',
      nameEn: r.name || '',
      type: TYPES.includes(r.type) ? r.type : 'public',
      region: r.region || '',
      notes: r.notes || '',
    })),
  })
}

export async function POST(request: NextRequest) {
  const gate = await requireRoles(request, ['admin', 'boss', 'office_admin'])
  if ('error' in gate) return gate.error

  let body: any
  try { body = await request.json() } catch { return NextResponse.json({ error: '格式不对' }, { status: 400 }) }

  const date = String(body?.date || '').slice(0, 10)
  const name = String(body?.name || '').trim()
  const type = String(body?.type || 'public')
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return NextResponse.json({ error: '日期不对' }, { status: 400 })
  if (!name) return NextResponse.json({ error: '请填名称' }, { status: 400 })
  if (!TYPES.includes(type)) return NextResponse.json({ error: '类型不对' }, { status: 400 })

  const token = await getAdminToken()
  const res = await pbFetchRaw('/api/collections/public_holidays/records', {
    token,
    method: 'POST',
    body: { date: `${date} 00:00:00.000Z`, name, name_zh: name, type, region: body?.region || 'federal', notes: body?.notes || '' },
  })
  const data = await res.json().catch(() => null)
  if (!res.ok) return NextResponse.json({ error: data?.message || '新增失败' }, { status: 400 })
  return NextResponse.json({ success: true, id: data?.id })
}

export async function DELETE(request: NextRequest) {
  const gate = await requireRoles(request, ['admin', 'boss', 'office_admin'])
  if ('error' in gate) return gate.error
  const id = new URL(request.url).searchParams.get('id') || ''
  if (!id) return NextResponse.json({ error: '缺少 id' }, { status: 400 })
  const token = await getAdminToken()
  const res = await pbFetchRaw(`/api/collections/public_holidays/records/${encodeURIComponent(id)}`, {
    token,
    method: 'DELETE',
  })
  if (!res.ok) return NextResponse.json({ error: '删除失败' }, { status: 400 })
  return NextResponse.json({ success: true })
}
