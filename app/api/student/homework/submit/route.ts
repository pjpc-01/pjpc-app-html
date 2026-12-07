import { NextRequest, NextResponse } from 'next/server'
import { requireRoles } from '@/lib/api-auth'
import { getAdminToken } from '@/lib/pb-admin-token'
import { pbFetchRaw, PB_URL } from '@/lib/pb-fetch'
import { gradeCanon } from '@/lib/grades'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 60

/**
 * POST /api/student/homework/submit  (multipart)
 *
 * 学生交作业（2026-12-07）。之前 /my/homework 只读，家长端/老师端在 homework_submissions 已经用了很久，
 * 只缺学生自己交的入口。
 *
 * 规则：
 *  - 只能交「自己年级、还在 active」的作业（跟 /api/student/home 列出来的口径一致）
 *  - 一次最多 3 个附件（PB 字段 maxSelect=3、单文件 10MB）
 *  - 已交但还没批 → 允许重交覆盖；已批（graded）→ 不许改，要改找老师
 */
export async function POST(request: NextRequest) {
  const gate = await requireRoles(request, ['student'])
  if ('error' in gate) return gate.error

  const sid = String((gate.session as any).studentId || '')
  if (!sid) return NextResponse.json({ success: false, error: '这个账号还没绑定学生资料' }, { status: 403 })

  try {
    const form = await request.formData()
    const homeworkId = String(form.get('homeworkId') || '').trim()
    const content = String(form.get('content') || '').trim()
    if (!homeworkId) return NextResponse.json({ success: false, error: '缺少作业 id' }, { status: 400 })

    const files = form.getAll('attachments').filter((f): f is File => typeof f === 'object' && f !== null)
    if (files.length > 3) return NextResponse.json({ success: false, error: '一次最多 3 张/个附件' }, { status: 400 })
    for (const f of files) {
      if (f.size > 10 * 1024 * 1024) return NextResponse.json({ success: false, error: '单个附件不能超过 10MB' }, { status: 400 })
    }
    if (!content && files.length === 0) {
      return NextResponse.json({ success: false, error: '写点内容或传张照片吧' }, { status: 400 })
    }

    const token = String(await getAdminToken()).replace(/^Bearer\s+/i, '')
    const auth = { Authorization: 'Bearer ' + token }

    const getOne = async (coll: string, id: string) => {
      const res = await pbFetchRaw(`/api/collections/${coll}/records/${encodeURIComponent(id)}`, { token })
      return res.ok ? res.json() : null
    }

    const [stu, hw] = await Promise.all([getOne('students', sid), getOne('homework', homeworkId)])
    if (!stu) return NextResponse.json({ success: false, error: '找不到你的学生资料' }, { status: 404 })
    if (!hw) return NextResponse.json({ success: false, error: '找不到这份作业' }, { status: 404 })
    if (String(hw.status || 'active') !== 'active') {
      return NextResponse.json({ success: false, error: '这份作业已经关了' }, { status: 400 })
    }
    const canon = gradeCanon(stu.grade)
    if (!canon || gradeCanon(hw.grade) !== canon) {
      return NextResponse.json({ success: false, error: '这份作业不是你们年级的' }, { status: 403 })
    }

    // 已经交过？
    const exRes = await fetch(
      `${PB_URL}/api/collections/homework_submissions/records?perPage=1&filter=${encodeURIComponent(
        `homeworkId="${homeworkId}" && studentId="${sid}"`
      )}`,
      { headers: auth, cache: 'no-store' }
    )
    const ex = exRes.ok ? await exRes.json() : { items: [] }
    const existing = ex?.items?.[0]

    if (existing && String(existing.status) === 'graded') {
      return NextResponse.json({ success: false, error: '老师已经批了，要改请找老师' }, { status: 400 })
    }

    const fd = new FormData()
    fd.set('homeworkId', homeworkId)
    fd.set('studentId', sid)
    fd.set('content', content)
    fd.set('status', 'submitted')
    fd.set('submittedDate', new Date().toISOString())
    for (const f of files) fd.append('attachments', f, f.name)

    const url = existing
      ? `${PB_URL}/api/collections/homework_submissions/records/${encodeURIComponent(String(existing.id))}`
      : `${PB_URL}/api/collections/homework_submissions/records`
    const res = await fetch(url, { method: existing ? 'PATCH' : 'POST', headers: auth, body: fd, cache: 'no-store' })
    const data: any = await res.json().catch(() => ({}))
    if (!res.ok) {
      return NextResponse.json({ success: false, error: data?.message || '交作业失败' }, { status: 400 })
    }

    return NextResponse.json({ success: true, id: data.id, replaced: !!existing })
  } catch (e: any) {
    console.error('[student homework submit]', e)
    return NextResponse.json({ success: false, error: String(e?.message || e) }, { status: 500 })
  }
}
