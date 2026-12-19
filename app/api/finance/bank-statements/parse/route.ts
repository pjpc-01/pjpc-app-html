import { NextRequest, NextResponse } from 'next/server'
import { requireRoles } from '@/lib/api-auth'
import { parseBankStatementRecord } from '@/lib/bank-statement-parse'

/**
 * 重新读取一份银行月结单的交易行（2026-12-19）
 *   POST { id: "bank_statements 记录 id" }
 * 上传时会自动读一次；读失败/读漏时前端用这个按钮重跑。
 */
export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 180

const ROLES = ['admin', 'office_admin']

export async function POST(request: NextRequest) {
  const gate = await requireRoles(request, ROLES)
  if ('error' in gate) return gate.error
  try {
    const body = await request.json().catch(() => null)
    const id = String(body?.id || '').trim()
    if (!id) return NextResponse.json({ success: false, error: '缺少 id' }, { status: 400 })
    const parsed = await parseBankStatementRecord(id)
    return NextResponse.json({
      success: true,
      transactions: parsed.transactions,
      parse_error: parsed.parse_error,
    })
  } catch (e) {
    return NextResponse.json(
      { success: false, error: e instanceof Error ? e.message : '读取失败', transactions: [] },
      { status: 500 }
    )
  }
}
