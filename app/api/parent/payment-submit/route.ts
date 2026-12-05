import { NextRequest, NextResponse } from 'next/server'
import { requireRoles } from '@/lib/api-auth'
import { getParentScope } from '@/lib/parent-scope'
import { getAdminToken } from '@/lib/pb-admin-token'
import { PB_URL, pbFetchRaw } from '@/lib/pb-fetch'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 60

/**
 * 家长缴费凭证提交（2026-12-06）
 *
 * 为什么不做线上付款：马来西亚这边主流是银行转账 / Touch 'n Go / DuitNow QR，
 * 都没有能回调的正式接口（Stripe 要商户号 + 手续费）。所以流程是：
 *   家长转账 → 上传凭证截图 → 中心在「财务 · 家长缴费」核对 → 通过后系统才开正式 payments
 * 通过那一步才写 payments（hooks 会自己给 voucher_no、同步发票状态、开收据）。
 *
 * 规则：
 *  - 只能给自己孩子提交；invoiceId 不属于自己孩子 → 403
 *  - 状态：pending → approved / rejected，只有财务能改
 *  - 集合 parent_payments 所有 API 规则都是 null，只能走服务端（admin token）
 */

const ALLOWED_METHOD = ['Bank Transfer', 'Touch n Go', 'DuitNow QR', 'Cash', 'Other']

function normDate(v: string) {
  const s = String(v || '').slice(0, 10)
  return /^\d{4}-\d{2}-\d{2}$/.test(s) ? `${s} 00:00:00.000Z` : ''
}

export async function GET(request: NextRequest) {
  const gate = await requireRoles(request, ['parent'])
  if ('error' in gate) return gate.error
  const email = String((gate.session as any).email || '')
  const scope = await getParentScope(email)
  if (!scope) return NextResponse.json({ success: false, error: '找不到家长资料' }, { status: 403 })

  const token = await getAdminToken()
  const filter = `parent_email="${email}" && status!="rejected"` +
    (scope.childIds.length ? ` && (${scope.childIds.map((id) => `student_id="${id}"`).join('||')})` : ' && id=""')
  const res = await pbFetchRaw(
    `/api/collections/parent_payments/records?perPage=100&sort=-created&filter=${encodeURIComponent(filter)}`,
    { token }
  )
  const items = res.ok ? (await res.json())?.items || [] : []
  return NextResponse.json({
    success: true,
    rows: items.map((r: any) => ({
      id: r.id,
      invoiceId: r.invoice_id || '',
      invoiceNo: r.invoice_no || '',
      amount: Number(r.amount || 0),
      paidDate: r.paid_date || '',
      method: r.method || '',
      reference: r.reference || '',
      status: r.status || '',
      reviewNote: r.review_note || '',
      created: r.created || '',
      proof: r.proof ? `/api/parent-payments/proof?id=${r.id}` : '',
    })),
  })
}

export async function POST(request: NextRequest) {
  const gate = await requireRoles(request, ['parent'])
  if ('error' in gate) return gate.error
  const email = String((gate.session as any).email || '')
  const scope = await getParentScope(email)
  if (!scope) return NextResponse.json({ success: false, error: '找不到家长资料' }, { status: 403 })

  let form: FormData
  try {
    form = await request.formData()
  } catch {
    return NextResponse.json({ success: false, error: '表单格式不对' }, { status: 400 })
  }

  const invoiceId = String(form.get('invoiceId') || '').trim()
  const amount = Number(form.get('amount') || 0)
  const paidDate = String(form.get('paidDate') || '').trim()
  const method = String(form.get('method') || '').trim() || 'Bank Transfer'
  const reference = String(form.get('reference') || '').trim().slice(0, 120)
  const note = String(form.get('note') || '').trim().slice(0, 400)
  const file = form.get('proof')

  if (!invoiceId) return NextResponse.json({ success: false, error: '请选择账单' }, { status: 400 })
  if (!(amount > 0)) return NextResponse.json({ success: false, error: '金额要大于 0' }, { status: 400 })
  if (!ALLOWED_METHOD.includes(method)) return NextResponse.json({ success: false, error: '付款方式不对' }, { status: 400 })
  if (!(file instanceof File) || file.size === 0) {
    return NextResponse.json({ success: false, error: '请上传转账截图' }, { status: 400 })
  }
  if (file.size > 10 * 1024 * 1024) {
    return NextResponse.json({ success: false, error: '图片超过 10MB' }, { status: 400 })
  }
  if (!/^image\//.test(file.type || '')) {
    return NextResponse.json({ success: false, error: '只收图片（截图/照片）' }, { status: 400 })
  }

  const token = await getAdminToken()

  // 账单必须是自己孩子的
  const invRes = await pbFetchRaw(`/api/collections/invoices/records/${encodeURIComponent(invoiceId)}`, { token })
  if (!invRes.ok) return NextResponse.json({ success: false, error: '找不到这张账单' }, { status: 404 })
  const invoice: any = await invRes.json()
  if (!scope.childIds.includes(String(invoice.studentId || ''))) {
    return NextResponse.json({ success: false, error: '不是你的孩子' }, { status: 403 })
  }

  // 学生姓名（列表抬头用）
  let studentName = ''
  try {
    const sRes = await pbFetchRaw(`/api/collections/students/records/${invoice.studentId}`, { token })
    if (sRes.ok) studentName = (await sRes.json())?.name || ''
  } catch { /* 名字拿不到不影响提交 */ }

  const fd = new FormData()
  fd.set('parent_email', email)
  fd.set('parent_name', scope.parentName || '')
  fd.set('student_id', String(invoice.studentId || ''))
  fd.set('student_name', studentName)
  fd.set('invoice_id', invoiceId)
  fd.set('invoice_no', String(invoice.invoiceNumber || ''))
  fd.set('amount', String(amount))
  if (normDate(paidDate)) fd.set('paid_date', normDate(paidDate))
  fd.set('method', method)
  fd.set('reference', reference)
  fd.set('note', note)
  fd.set('status', 'pending')
  fd.set('proof', file, file.name || 'proof.jpg')

  // 走原生 fetch：pbFetchRaw 会把非字符串 body 当 JSON 序列化，FormData 会被弄坏
  const res = await fetch(`${PB_URL}/api/collections/parent_payments/records`, {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + token.replace(/^Bearer\s+/i, '') },
    body: fd,
    cache: 'no-store',
  })
  const data = await res.json().catch(() => null)
  if (!res.ok) {
    return NextResponse.json({ success: false, error: data?.message || '提交失败' }, { status: 400 })
  }
  return NextResponse.json({ success: true, id: data?.id })
}
