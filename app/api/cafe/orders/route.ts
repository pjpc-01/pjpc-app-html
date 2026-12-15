import { NextRequest, NextResponse } from 'next/server'
import { pbFetch, pbList, pbListAll } from '@/lib/pb-fetch'
import { requireRoles } from '@/lib/api-auth'

/**
 * 学生咖啡馆订单（2026-12-15 建）
 *  - POST 免登录：扫码点餐页直接下单（价格一律由服务端按菜单算，不信前端传的金额）
 *  - GET / PATCH：登录后厨房屏用（学生 / 老师 / 管理员）
 */
const STAFF = ['admin', 'office_admin', 'teacher', 'student']
const STATUSES = ['new', 'making', 'ready', 'done']

export async function GET(request: NextRequest) {
  const gate = await requireRoles(request, STAFF)
  if ('error' in gate) return gate.error
  try {
    const rows = await pbListAll<any>('cafe_orders', 'sort=-seq', { pageSize: 200 })
    return NextResponse.json({ success: true, orders: rows.slice(0, 120) })
  } catch (e: any) {
    return NextResponse.json({ success: false, error: String(e?.message || e), orders: [] })
  }
}

export async function POST(request: NextRequest) {
  const b = await request.json().catch(() => ({}))
  const rawItems: any[] = Array.isArray(b.items) ? b.items : []
  if (!rawItems.length) return NextResponse.json({ success: false, error: '还没有选东西' }, { status: 400 })

  try {
    const menu = await pbList<any>('cafe_menu', 'perPage=200')
    const byId = new Map<string, any>(menu.map((m) => [String(m.id), m]))
    const lines: { id: string; name: string; price: number; qty: number }[] = []
    for (const it of rawItems.slice(0, 30)) {
      const m = byId.get(String(it?.id || ''))
      const qty = Math.floor(Number(it?.qty || 0))
      if (!m || !m.available) continue
      if (!Number.isFinite(qty) || qty <= 0 || qty > 30) continue
      lines.push({ id: m.id, name: m.name, price: Number(m.price || 0), qty })
    }
    if (!lines.length) return NextResponse.json({ success: false, error: '选的物品已经不卖了' }, { status: 400 })
    const total = lines.reduce((a, l) => a + l.price * l.qty, 0)

    const last = await pbList<any>('cafe_orders', 'perPage=1&sort=-seq&fields=seq')
    const seq = Number(last[0]?.seq || 0) + 1

    const rec = await pbFetch('/api/collections/cafe_orders/records', {
      method: 'POST',
      body: {
        seq,
        table: String(b.table || '').trim().slice(0, 20),
        customer: String(b.customer || '').trim().slice(0, 30),
        items: lines,
        total,
        note: String(b.note || '').trim().slice(0, 120),
        status: 'new',
      },
    })
    return NextResponse.json({ success: true, order: rec, code: `#${String(seq).padStart(3, '0')}` })
  } catch (e: any) {
    return NextResponse.json({ success: false, error: String(e?.message || e) }, { status: 500 })
  }
}

export async function PATCH(request: NextRequest) {
  const gate = await requireRoles(request, STAFF)
  if ('error' in gate) return gate.error
  const b = await request.json().catch(() => ({}))
  const id = String(b.id || '')
  const status = String(b.status || '')
  if (!id || !STATUSES.includes(status)) return NextResponse.json({ success: false, error: '参数不对' }, { status: 400 })
  try {
    const rec = await pbFetch(`/api/collections/cafe_orders/records/${id}`, { method: 'PATCH', body: { status } })
    return NextResponse.json({ success: true, order: rec })
  } catch (e: any) {
    return NextResponse.json({ success: false, error: String(e?.message || e) }, { status: 400 })
  }
}
