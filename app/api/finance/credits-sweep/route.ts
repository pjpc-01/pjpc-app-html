import { NextRequest, NextResponse } from 'next/server'
import { requireRoles } from '@/lib/api-auth'
import { sweepUnusedCredits } from '@/lib/credits'

/**
 * POST /api/finance/credits-sweep
 *
 * 补抵扫一遍：把「票已经开出去、抵扣才记进来」的额度抵到学生最早那张未付票上。
 *
 * 为什么要这个入口：开票那一刻会自动抵，但抵扣常常是开票之后才记账
 * （家长按原价付款 → 事后才核出多收）。没有这个扫的动作，额度就一直挂在
 * 「待抵扣」里等下一张票，2026-12 积了 5 笔 RM628。
 *
 * 只碰 status="issued" 的票（一分钱都没收过），已付款 / 部分付款一律不动。
 */
export async function POST(request: NextRequest) {
  const gate = await requireRoles(request, ['admin', 'office_admin'])
  if ('error' in gate) return gate.error

  try {
    const result = await sweepUnusedCredits()
    return NextResponse.json({ success: true, ...result })
  } catch (error: any) {
    return NextResponse.json({ success: false, error: error?.message || '补抵失败' }, { status: 500 })
  }
}

export async function GET(request: NextRequest) {
  return POST(request)
}
