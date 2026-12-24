import { NextRequest, NextResponse } from 'next/server'
import { requireRoles } from '@/lib/api-auth'
import { getAdminToken } from '@/lib/pb-admin-token'
import { pbFetchRaw } from '@/lib/pb-fetch'
import { pbEsc } from '@/lib/pb-filter'
import { parseBankStatementRecord } from '@/lib/bank-statement-parse'

/**
 * 银行月结单（bank statement）存档（2026-12-17 老板：经营支出页要能放 bank statement）
 *   GET    ?month=2026-11（可选） 列表
 *   POST   multipart: file + month + title? + note?   上传（PDF / JPG / PNG / WebP，≤ 15MB）
 *   DELETE ?id=
 * 文件链接走 Next 代理 /api/pocketbase-proxy/api/files/bank_statements/{id}/{name}。
 */
export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 180

const ROLES = ['admin', 'office_admin']
const MAX_MB = 15
const ALLOWED = ['application/pdf', 'image/jpeg', 'image/png', 'image/webp']

function fileUrl(id: string, name?: string) {
  if (!name) return ''
  return `/api/pocketbase-proxy/api/files/bank_statements/${id}/${encodeURIComponent(name)}`
}

export async function GET(request: NextRequest) {
  const gate = await requireRoles(request, ROLES)
  if ('error' in gate) return gate.error
  const month = String(new URL(request.url).searchParams.get('month') || '').trim()
  try {
    const token = await getAdminToken()
    const filter = month ? `&& month="${pbEsc(month)}"` : ''
    const res = await pbFetchRaw(
      `/api/collections/bank_statements/records?perPage=200&sort=-month,-created${filter ? `&filter=${encodeURIComponent(filter)}` : ''}`,
      { token }
    )
    const data: any = await res.json().catch(() => ({}))
    const items = (data.items || []).map((r: any) => ({
      id: r.id,
      month: String(r.month || ''),
      title: String(r.title || ''),
      note: String(r.note || ''),
      uploaded_by: String(r.uploaded_by || ''),
      created: r.created || '',
      file_name: String(r.file || ''),
      url: fileUrl(r.id, r.file),
      transactions: Array.isArray(r.transactions) ? r.transactions : [],
      parse_error: String(r.parse_error || ''),
    }))
    return NextResponse.json({ success: true, items })
  } catch (e) {
    return NextResponse.json({ success: false, error: e instanceof Error ? e.message : '查询失败', items: [] }, { status: 500 })
  }
}

export async function POST(request: NextRequest) {
  const gate = await requireRoles(request, ROLES)
  if ('error' in gate) return gate.error
  try {
    const form = await request.formData().catch(() => null)
    if (!form) return NextResponse.json({ success: false, error: '请求格式不对' }, { status: 400 })

    const month = String(form.get('month') || '').trim()
    if (!/^\d{4}-\d{2}$/.test(month)) return NextResponse.json({ success: false, error: '要选月份（YYYY-MM）' }, { status: 400 })

    const file = form.get('file')
    if (!(file instanceof File)) return NextResponse.json({ success: false, error: '要选一个文件' }, { status: 400 })
    if (file.size > MAX_MB * 1024 * 1024) {
      return NextResponse.json({ success: false, error: `文件太大（最大 ${MAX_MB}MB）` }, { status: 400 })
    }
    const type = String(file.type || '')
    if (!ALLOWED.includes(type)) {
      return NextResponse.json({ success: false, error: '只收 PDF / JPG / PNG / WebP' }, { status: 400 })
    }

    const token = await getAdminToken()
    const out = new FormData()
    out.append('month', month)
    out.append('title', String(form.get('title') || '').slice(0, 120))
    out.append('note', String(form.get('note') || '').slice(0, 500))
    const who = (gate.session as any)?.name || (gate.session as any)?.email || gate.session.role || ''
    out.append('uploaded_by', String(who).slice(0, 120))
    const ext = type === 'application/pdf' ? 'pdf' : type === 'image/png' ? 'png' : type === 'image/webp' ? 'webp' : 'jpg'
    out.append('file', new Blob([await file.arrayBuffer()], { type }), `statement.${ext}`)

    const res = await pbFetchRaw('/api/collections/bank_statements/records', { method: 'POST', token, body: out, timeoutMs: 60000 })
    if (!res.ok) {
      const t = await res.text().catch(() => '')
      return NextResponse.json({ success: false, error: `上传失败（HTTP ${res.status}）${t.slice(0, 160)}` }, { status: 500 })
    }
    const rec: any = await res.json()
    // 上传完马上读交易行（失败不影响上传，parse_error 留给前端显示/重读）
    let parsed: { transactions: any[]; parse_error: string } = { transactions: [], parse_error: '' }
    try {
      parsed = await parseBankStatementRecord(rec.id)
    } catch (e) {
      parsed = { transactions: [], parse_error: e instanceof Error ? e.message : '读取失败，可点重新读取' }
    }
    return NextResponse.json({
      success: true,
      item: {
        id: rec.id,
        month: String(rec.month || ''),
        title: String(rec.title || ''),
        note: String(rec.note || ''),
        uploaded_by: String(rec.uploaded_by || ''),
        created: rec.created || '',
        file_name: String(rec.file || ''),
        url: fileUrl(rec.id, rec.file),
        transactions: parsed.transactions,
        parse_error: parsed.parse_error,
      },
    })
  } catch (e) {
    return NextResponse.json({ success: false, error: e instanceof Error ? e.message : '上传失败' }, { status: 500 })
  }
}

export async function DELETE(request: NextRequest) {
  const gate = await requireRoles(request, ROLES)
  if ('error' in gate) return gate.error
  const id = String(new URL(request.url).searchParams.get('id') || '').trim()
  if (!id) return NextResponse.json({ success: false, error: '缺少 id' }, { status: 400 })
  try {
    const token = await getAdminToken()
    const res = await pbFetchRaw(`/api/collections/bank_statements/records/${encodeURIComponent(id)}`, { method: 'DELETE', token })
    if (!res.ok && res.status !== 204) {
      return NextResponse.json({ success: false, error: `删除失败（HTTP ${res.status}）` }, { status: 500 })
    }
    return NextResponse.json({ success: true })
  } catch (e) {
    return NextResponse.json({ success: false, error: e instanceof Error ? e.message : '删除失败' }, { status: 500 })
  }
}
