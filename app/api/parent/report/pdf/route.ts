import { NextRequest, NextResponse } from 'next/server'
import { requireRoles } from '@/lib/api-auth'
import { getAdminToken } from '@/lib/pb-admin-token'
import { pbFetchRaw } from '@/lib/pb-fetch'
import { getParentScope } from '@/lib/parent-scope'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 120

/**
 * GET /api/parent/report/pdf?id=<student_reports.id>
 *
 * 家长端下载学生报告 PDF。**不另写模板** —— 直接调 /api/report/render（与后台「打印报告」同一份），
 * 这里只负责家长身份、孩子归属校验，再把 PDF 原样转发。
 */
export async function GET(request: NextRequest) {
  const gate = await requireRoles(request, ['parent'])
  if ('error' in gate) return gate.error

  const email = String((gate.session as any).email || '')
  const id = String(new URL(request.url).searchParams.get('id') || '').trim()
  if (!email) return NextResponse.json({ success: false, error: '账号没有邮箱' }, { status: 400 })
  if (!id) return NextResponse.json({ success: false, error: '缺少报告 id' }, { status: 400 })

  const scope = await getParentScope(email)
  if (!scope || !scope.childIds.length) {
    return NextResponse.json({ success: false, error: '这个账号还没绑定孩子' }, { status: 403 })
  }

  try {
    const token = await getAdminToken()
    const rec = await pbFetchRaw(`/api/collections/student_reports/records/${encodeURIComponent(id)}`, { token })
    if (!rec.ok) return NextResponse.json({ success: false, error: '找不到这份报告' }, { status: 404 })
    const row: any = await rec.json()
    if (!scope.childIds.includes(String(row.studentId || ''))) {
      return NextResponse.json({ success: false, error: '不是你的孩子' }, { status: 403 })
    }

    // 走同一份模板：内部调自己的 render 路由（x-pjpc-internal 放行）
    const key = process.env.PROXY_INTERNAL_KEY || ''
    if (!key) return NextResponse.json({ success: false, error: '服务端缺少内部令牌' }, { status: 500 })
    const origin = new URL(request.url).origin
    const res = await fetch(`${origin}/api/report/render?reportId=${encodeURIComponent(id)}`, {
      headers: { 'x-pjpc-internal': key },
      cache: 'no-store',
    })
    if (!res.ok) {
      const txt = await res.text().catch(() => '')
      return NextResponse.json({ success: false, error: `报告生成失败（${res.status}）${txt.slice(0, 120)}` }, { status: 502 })
    }
    const buf = Buffer.from(await res.arrayBuffer())
    return new NextResponse(buf, {
      status: 200,
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': `attachment; filename="Report_${encodeURIComponent(String(row.term || 'report'))}_${row.year || ''}.pdf"`,
        'Cache-Control': 'no-store',
      },
    })
  } catch (e: any) {
    return NextResponse.json({ success: false, error: String(e?.message || e) }, { status: 500 })
  }
}
