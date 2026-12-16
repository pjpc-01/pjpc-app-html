import { NextRequest, NextResponse } from 'next/server'
import { pbFetch, pbList, pbListAll } from '@/lib/pb-fetch'
import { requireRoles } from '@/lib/api-auth'
import { pbEsc } from '@/lib/pb-filter'
import { cafeOptions } from '@/lib/cafe-options'
import { CAFE_FROZEN } from '@/lib/cafe-config'

/**
 * 学生咖啡馆订单（2026-12-15 建；同日晚加：按天重编号 / 并发不撞号 / 限速 / 删除）
 *  - POST 免登录：扫码点餐页直接下单（价格一律由服务端按菜单算，不信前端传的金额）
 *  - GET / PATCH / DELETE：登录后厨房屏用（学生 / 老师 / 管理员）
 *
 * 号码规则：每天从 #001 重新数（`day` = 吉隆坡日期）。
 * 并发：`cafe_orders` 上有唯一索引 (day, seq)，插入撞号就拿新号重试，不会两张桌同一个号。
 */
const STAFF = ['admin', 'office_admin', 'teacher', 'student']
const STATUSES = ['new', 'making', 'ready', 'done']
const PAY_METHODS = ['cash', 'tng', 'bank']

function klDay(d = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kuala_Lumpur', year: 'numeric', month: '2-digit', day: '2-digit',
  }).format(d)
}

// 公开接口限速：同一个「IP + 桌号」2 秒内不能连下两单；同一个 IP 1 小时最多 120 单。
// 全校可能共用一个公网 IP，所以按桌号分开算，别把邻桌正常下单也挡了。
const HITS = new Map<string, number>()
const BUCKET = new Map<string, number[]>()
function rateLimited(ip: string, table: string): boolean {
  const now = Date.now()
  const key = `${ip}|${table}`
  if (now - (HITS.get(key) || 0) < 2000) return true
  const arr = (BUCKET.get(ip) || []).filter((t) => now - t < 3600_000)
  if (arr.length >= 120) return true
  arr.push(now)
  HITS.set(key, now)
  BUCKET.set(ip, arr)
  return false
}

export async function GET(request: NextRequest) {
  const gate = await requireRoles(request, STAFF)
  if ('error' in gate) return gate.error
  try {
    const rows = await pbListAll<any>('cafe_orders', 'sort=-day,-seq', { pageSize: 200 })
    return NextResponse.json({ success: true, orders: rows.slice(0, 120) })
  } catch (e: any) {
    return NextResponse.json({ success: false, error: String(e?.message || e), orders: [] })
  }
}

export async function POST(request: NextRequest) {
  if (CAFE_FROZEN) return NextResponse.json({ success: false, error: '咖啡馆今天已经结束了' }, { status: 403 })
  const ip = request.headers.get('cf-connecting-ip') || (request.headers.get('x-forwarded-for') || '').split(',')[0].trim() || 'unknown'
  const b = await request.json().catch(() => ({}))
  const rawItems: any[] = Array.isArray(b.items) ? b.items : []
  if (!rawItems.length) return NextResponse.json({ success: false, error: '还没有选东西' }, { status: 400 })
  const table = String(b.table || '').trim().slice(0, 20)
  if (!table) return NextResponse.json({ success: false, error: '缺桌号' }, { status: 400 })
  if (rateLimited(ip, table)) {
    return NextResponse.json({ success: false, error: '下单太快了，等一下再试' }, { status: 429 })
  }

  try {
    const menu = await pbList<any>('cafe_menu', 'perPage=200')
    const byId = new Map<string, any>(menu.map((m) => [String(m.id), m]))
    const lines: { id: string; name: string; price: number; qty: number; option?: string }[] = []
    for (const it of rawItems.slice(0, 30)) {
      const m = byId.get(String(it?.id || ''))
      const qty = Math.floor(Number(it?.qty || 0))
      if (!m || !m.available) continue
      if (!Number.isFinite(qty) || qty <= 0 || qty > 30) continue
      // 有选项的菜（desc = "Cold / Warm / Hot"）必须带一个合法选项，名字里带上 (Cold) 方便厨房看
      const opts = cafeOptions(m.desc)
      const opt = String(it?.option || '').trim()
      if (opts.length && !opts.includes(opt)) continue
      lines.push({
        id: m.id,
        name: opt ? `${m.name} (${opt})` : m.name,
        price: Number(m.price || 0),
        qty,
        ...(opt ? { option: opt } : {}),
      })
    }
    if (!lines.length) return NextResponse.json({ success: false, error: '选的物品已经不卖了' }, { status: 400 })
    const total = lines.reduce((a, l) => a + l.price * l.qty, 0)

    const day = klDay()
    let rec: any = null
    let codeUsed = ''
    // 号码 = 桌号 + 当桌当天序号（桌 8 的第一单 #801、第二单 #802）
    // 撞号就重取号重试（唯一索引 day+table+seq）
    for (let attempt = 0; attempt < 6 && !rec; attempt++) {
      const last = await pbList<any>(
        'cafe_orders',
        `filter=${encodeURIComponent(`day="${day}" && table="${pbEsc(table)}"`)}&perPage=1&sort=-seq&fields=seq`,
      )
      const seq = Number(last[0]?.seq || 0) + 1
      const code = `${table}${String(seq).padStart(2, '0')}`
      try {
        rec = await pbFetch('/api/collections/cafe_orders/records', {
          method: 'POST',
          body: {
            seq,
            code,
            day,
            table,
            customer: String(b.customer || '').trim().slice(0, 30),
            items: lines,
            total,
            note: String(b.note || '').trim().slice(0, 120),
            status: 'new',
          },
        })
        codeUsed = code
      } catch (e: any) {
        // 只对唯一索引冲突重试；其它错误直接往外抛
        if (!/unique|UNIQUE|constraint/i.test(String(e?.message || e))) throw e
      }
    }
    if (!rec) return NextResponse.json({ success: false, error: '下单的人太多了，再按一次' }, { status: 409 })
    return NextResponse.json({ success: true, order: rec, code: `#${codeUsed}` })
  } catch (e: any) {
    return NextResponse.json({ success: false, error: String(e?.message || e) }, { status: 500 })
  }
}

export async function PATCH(request: NextRequest) {
  if (CAFE_FROZEN) return NextResponse.json({ success: false, error: '咖啡馆今天已经结束了，数据已定格' }, { status: 403 })
  const gate = await requireRoles(request, STAFF)
  if ('error' in gate) return gate.error
  const b = await request.json().catch(() => ({}))
  const id = String(b.id || '')
  if (!id) return NextResponse.json({ success: false, error: '参数不对' }, { status: 400 })
  const data: Record<string, any> = {}
  if (b.status !== undefined) {
    const status = String(b.status || '')
    if (!STATUSES.includes(status)) return NextResponse.json({ success: false, error: '参数不对' }, { status: 400 })
    data.status = status
  }
  // 收款（2026-12-16 老板要的）：记下已付 + 付款方式（现金 / TNG / 银行转账）
  if (b.paid !== undefined) {
    if (b.paid) {
      const m = String(b.payment_method || '').trim()
      if (!PAY_METHODS.includes(m)) return NextResponse.json({ success: false, error: '要选付款方式' }, { status: 400 })
      data.paid = true
      data.payment_method = m
      data.paid_at = new Date().toISOString().replace('T', ' ').replace('Z', '') + 'Z'
    } else {
      data.paid = false
      data.payment_method = ''
      data.paid_at = ''
    }
  }
  if (Object.keys(data).length === 0) return NextResponse.json({ success: false, error: '参数不对' }, { status: 400 })
  try {
    const rec = await pbFetch(`/api/collections/cafe_orders/records/${id}`, { method: 'PATCH', body: data })
    return NextResponse.json({ success: true, order: rec })
  } catch (e: any) {
    return NextResponse.json({ success: false, error: String(e?.message || e) }, { status: 400 })
  }
}

export async function DELETE(request: NextRequest) {
  if (CAFE_FROZEN) return NextResponse.json({ success: false, error: '咖啡馆今天已经结束了，数据已定格' }, { status: 403 })
  const gate = await requireRoles(request, STAFF)
  if ('error' in gate) return gate.error
  const id = String(new URL(request.url).searchParams.get('id') || '')
  if (!id) return NextResponse.json({ success: false, error: '缺 id' }, { status: 400 })
  try {
    await pbFetch(`/api/collections/cafe_orders/records/${id}`, { method: 'DELETE' })
    return NextResponse.json({ success: true })
  } catch (e: any) {
    return NextResponse.json({ success: false, error: String(e?.message || e) }, { status: 400 })
  }
}
