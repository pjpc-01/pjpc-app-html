import { NextRequest, NextResponse } from 'next/server'
import { requireRoles } from '@/lib/api-auth'
import { paginateAll } from '@/lib/paginate'


/** 编号归一化：拆成 前缀|类型|号码，空格/大小写/'PUB17'/'PU B17' 都算同一个 */
function normSid(v: any): string {
  const s = String(v || '').trim().toUpperCase()
  const m = s.match(/^([A-Z]{2,3})?\s*([BGT])\s*(\d+)$/)
  if (m) return `${m[1] || ''}|${m[2]}|${Number(m[3])}`
  return s.replace(/[^A-Z0-9]/g, '')
}

/** 同一个中心里编号不许重复（新增/改编号都查；assistant 或人手打错的都在这里拦） */
async function findSidClash(center: string, sid: string, excludeId?: string): Promise<any | null> {
  const url = `http://127.0.0.1:3001/api/pocketbase-proxy/api/collections/students/records?perPage=500&fields=id,student_id,name,center&filter=${encodeURIComponent(`center="${String(center || '').replace(/"/g, '')}"`)}`
  const r = await fetch(url, { headers: { 'x-pjpc-internal': process.env.PROXY_INTERNAL_KEY || '' }, cache: 'no-store' })
  if (!r.ok) return null
  const d: any = await r.json().catch(() => ({ items: [] }))
  const target = normSid(sid)
  return (d.items || []).find((s: any) => normSid(s.student_id) === target && s.id !== excludeId) || null
}

export async function GET(request: NextRequest) {
  const gate = await requireRoles(request, ['admin', 'teacher', 'office_admin'])
  if ('error' in gate) return gate.error

  try {
    const url = new URL(request.url)
    // 客户端传的 page/perPage 不算数（这里要的是全量，分页交给下面）
    const searchParams = url.searchParams
      .toString()
      .split('&')
      .filter(Boolean)
      .filter(kv => !/^(page|perPage)=/i.test(kv))
      .join('&')

    // 2026-12-11：默认只给「在读」。停学(withdrawn)/转校/毕业 的学生以前全被当成选项塞进
    // 请假、日志、成就、贡献积分等下拉里（42 个 withdrawn 全在）。要历史名单（学生管理页）
    // 传 ?includeInactive=1；调用方自己带了 status 条件就按它自己的来。
    const includeInactive = url.searchParams.get('includeInactive') === '1'
    const callerHasStatus = /(^|&)status\s*(=|!=)/i.test(searchParams)
    const statusClause = includeInactive || callerHasStatus ? `(status!='deleted')` : `(status='active')`
    let base = `/api/pocketbase-proxy/api/collections/students/records?expand=centerId&filter=${encodeURIComponent(statusClause)}`
    if (searchParams) base += `&${searchParams}`

    // 真分页（以前 perPage=500：学生到 500 人以后这里静默少人）
    const items = await paginateAll<any>(async (page, perPage) => {
      const response = await fetch(`http://127.0.0.1:3001${base}&page=${page}&perPage=${perPage}`, {
        headers: { 'x-pjpc-internal': process.env.PROXY_INTERNAL_KEY || '' },
      })
      if (!response.ok) throw new Error(`Proxy error ${response.status}`)
      return await response.json()
    })

    return NextResponse.json({ success: true, students: items })
  } catch (error: any) {
    console.error('Students API Error:', error)
    return NextResponse.json({ success: false, error: error.message }, { status: 500 })
  }
}

export async function POST(request: NextRequest) {
  const gate = await requireRoles(request, ['admin', 'teacher', 'office_admin'])
  if ('error' in gate) return gate.error

  try {
    const body = await request.json()

    const sid = normSid(body?.student_id)
    if (!sid) return NextResponse.json({ success: false, error: '编号不能空' }, { status: 400 })
    const clash = await findSidClash(body?.center, body?.student_id)
    if (clash) {
      return NextResponse.json({
        success: false,
        error: `编号 ${body?.student_id} 已经被 ${clash.name || '其他学生'} 用了，换一个`,
      }, { status: 409 })
    }

    const response = await fetch(`http://127.0.0.1:3001/api/pocketbase-proxy/api/collections/students/records`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-pjpc-internal': process.env.PROXY_INTERNAL_KEY || '' },
      body: JSON.stringify(body)
    })
    
    if (!response.ok) {
      return NextResponse.json({ success: false, error: 'Proxy create error' }, { status: response.status })
    }
    
    const data = await response.json()
    return NextResponse.json({ success: true, student: data })
  } catch (error: any) {
    return NextResponse.json({ success: false, error: error.message }, { status: 500 })
  }
}

export async function PUT(request: NextRequest) {
  const gate = await requireRoles(request, ['admin', 'teacher', 'office_admin'])
  if ('error' in gate) return gate.error

  try {
    const body = await request.json()
    const { id, ...studentData } = body
    
    if (!id) {
      return NextResponse.json({ success: false, error: 'Student ID is required for update' }, { status: 400 })
    }
    
    if (studentData?.student_id !== undefined) {
      const clash = await findSidClash(studentData?.center, studentData?.student_id, id)
      if (clash) {
        return NextResponse.json({
          success: false,
          error: `编号 ${studentData?.student_id} 已经被 ${clash.name || '其他学生'} 用了，换一个`,
        }, { status: 409 })
      }
    }

    const proxyUrl = `http://127.0.0.1:3001/api/pocketbase-proxy/api/collections/students/records/${id}`
    
    const response = await fetch(proxyUrl, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', 'x-pjpc-internal': process.env.PROXY_INTERNAL_KEY || '' },
      body: JSON.stringify(studentData)
    })
    
    const respText = await response.text()
    
    if (!response.ok) {
      return NextResponse.json({ success: false, error: `PB: ${respText}` }, { status: response.status })
    }
    
    return NextResponse.json({ success: true, student: JSON.parse(respText) })
  } catch (error: any) {
    console.error('PUT /api/students ERROR:', error)
    return NextResponse.json({ success: false, error: error.message }, { status: 500 })
  }
}
