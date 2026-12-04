import { pbFetchRaw, pbListAll, PB_URL } from '@/lib/pb-fetch'
import { round2, sumLines, subtotalOf, discountValueOf, isDiscountLine as _isDiscountLine } from '@/lib/finance-calc'
import { NextRequest, NextResponse } from 'next/server'
import { requireRoles } from '@/lib/api-auth'
import { getAdminToken } from '@/lib/pb-admin-token'
import { mapLimit } from '@/lib/concurrency'

export const dynamic = 'force-dynamic'

/**
 * 把「学生费用」里的月折扣重新算进已开的发票。
 *
 * 为什么需要：学生费用页改折扣只写 student_fees，不动已开的发票，
 * 于是发票还是原价、折扣看不到（用户 2026-10-26 反馈「discount 又没算进 invoice」）。
 *
 * 只对**未缴清**的发票动手（paid 的一律跳过），而且只重算折扣行，
 * 其它手工加的/结转的行原样保留，不会把老师改过的东西冲掉。
 *
 * POST body: { period?: "2026-11", studentIds?: string[], dryRun?: boolean }
 */
export async function POST(request: NextRequest) {
  const gate = await requireRoles(request, ['admin', 'office_admin', 'teacher'])
  if ('error' in gate) return gate.error

  try {
    const token = await getAdminToken()
    if (!token) return NextResponse.json({ success: false, error: '无法取得管理员权限' }, { status: 500 })
    const headers = { Authorization: token }

    const body = await request.json().catch(() => ({}))
    const period: string = String(body?.period || '').slice(0, 7)
    const studentIds: string[] = Array.isArray(body?.studentIds) ? body.studentIds : []
    const dryRun = body?.dryRun === true

    // 未删除发票（只处理未缴清的）
    let filter = 'deleted=false'
    if (period) filter += ` && period = "${period}"`
    // 发票 663 行，perPage=500 会少算 —— 真分页
    const invoices = await pbListAll('invoices', `filter=${encodeURIComponent(filter)}`, { token: token })

    // 学生费用（含折扣）
    const assignments = await pbListAll('student_fees', '', { token: token })
    const byStudent = new Map<string, any>()
    for (const a of assignments) {
      if (!a.students) continue
      const prev = byStudent.get(a.students)
      // 一条学生多条时取有折扣的那条（老数据里折扣可能只挂在其中一条）
      if (!prev || (Number(a.discount || 0) > 0 && Number(prev.discount || 0) === 0)) byStudent.set(a.students, a)
    }

    const isDiscountLine = (it: any) => _isDiscountLine(it)
    const isPaid = (i: any) => String(i.status || '') === 'paid'
    // 已经发出去的票（sent / sent_at 有值）不许重算 —— 库里的 finance-guard.pb.js
    // 会直接 403 拦下来（11-27 那次重算把院长手工的 50% 折扣从 340 覆盖回 680）。
    // 这里提前跳过，别让用户点一次「重算折扣」就撞一屏报错。
    const isSent = (i: any) => Boolean(i.sent) || String(i.sent_at || '') !== ''

    // 手工折扣行（院长自己加的，名字不是「学生折扣」）不许被覆盖 ——
    // 11-27 11:27 那次重算就是把院长给 INV-202611-102 的 50% 手工折扣盖回原价。
    const isAutoDiscountLine = (it: any) => isDiscountLine(it) && /^学生折扣/.test(String((it && it.name) || ''))

    const skippedSent: string[] = []
    const skippedManual: string[] = []
    const plan: any[] = []
    for (const inv of invoices) {
      if (isPaid(inv)) continue
      if (isSent(inv)) { skippedSent.push(String(inv.invoiceNumber || inv.id)); continue }
      const invItems: any[] = Array.isArray(inv.items) ? inv.items : []
      if (invItems.some((it: any) => isDiscountLine(it) && !isAutoDiscountLine(it))) {
        skippedManual.push(String(inv.invoiceNumber || inv.id))
        continue
      }
      const sid = inv.studentId
      if (!sid) continue
      if (studentIds.length > 0 && !studentIds.includes(sid)) continue

      const adj = byStudent.get(sid)
      const discount = Number(adj?.discount || 0)
      const discountType = String(adj?.discount_type || 'amount')

      const items: any[] = Array.isArray(inv.items) ? inv.items : []
      const keptItems = items.filter(it => !isDiscountLine(it))
      const base = subtotalOf(keptItems)
      const hadDiscountLine = items.some(isDiscountLine)
      const oldDiscount = hadDiscountLine
        ? Math.abs(items.filter(isDiscountLine).reduce((s, it) => s + (Number(it.amount) || 0), 0))
        : 0

      const newDiscount = discountValueOf(base, discount, discountType)

      // 一致就不用动
      if (Math.abs(newDiscount - oldDiscount) < 0.01) continue

      const newItems = [...keptItems]
      if (newDiscount > 0) {
        newItems.push({
          name: discountType === 'percent' ? `学生折扣 (${discount}%)` : '学生折扣',
          amount: -newDiscount,
        })
      }
      const newTotal = Math.max(0, sumLines(newItems))

      plan.push({
        invoiceId: inv.id,
        invoiceNumber: inv.invoiceNumber,
        studentId: sid,
        studentName: inv.studentName || '',
        period: inv.period || '',
        oldTotal: Number(inv.totalAmount || 0),
        newTotal,
        oldDiscount,
        newDiscount,
        discount,
        discountType,
        items: newItems,
      })
    }

    if (dryRun) {
      return NextResponse.json({
        success: true,
        dryRun: true,
        count: plan.length,
        skippedSentCount: skippedSent.length,
        skippedSent: skippedSent.slice(0, 20),
        skippedManualCount: skippedManual.length,
        skippedManual: skippedManual.slice(0, 20),
        delta: Math.round(plan.reduce((s, p) => s + (p.newTotal - p.oldTotal), 0) * 100) / 100,
        plan: plan.map(p => ({ invoiceNumber: p.invoiceNumber, studentName: p.studentName, period: p.period, oldTotal: p.oldTotal, newTotal: p.newTotal, oldDiscount: p.oldDiscount, newDiscount: p.newDiscount })),
      })
    }

    // 一次可能重算上百张票 —— 以前逐张串行 PATCH，现在 5 并发（写库仍按 PB 的节奏）
    const failed: any[] = []
    const results = await mapLimit(plan, 5, async (p: any) => {
      const r = await pbFetchRaw(`/api/collections/invoices/records/${p.invoiceId}`, { method: 'PATCH', token: token, body: {
          items: p.items,
          totalAmount: p.newTotal,
          amount: p.newTotal,
          // 同 auto-generate：存的是钱，类型就说 amount，别留 percent 让人再乘一次
          discount: p.newDiscount,
          discountType: 'amount',
        } })
      if (!r.ok) failed.push({ invoiceNumber: p.invoiceNumber, status: r.status })
      return r.ok
    })
    const updated = results.filter(Boolean).length

    return NextResponse.json({
      success: true,
      updated,
      skippedSentCount: skippedSent.length,
      skippedSent: skippedSent.slice(0, 20),
      skippedManualCount: skippedManual.length,
      skippedManual: skippedManual.slice(0, 20),
      failed,
      count: plan.length,
      delta: Math.round(plan.reduce((s, p) => s + (p.newTotal - p.oldTotal), 0) * 100) / 100,
    })
  } catch (err: any) {
    console.error('[reapply-discounts] 失败:', err)
    return NextResponse.json({ success: false, error: err?.message || '重算折扣失败' }, { status: 500 })
  }
}
