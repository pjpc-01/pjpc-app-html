import { NextRequest, NextResponse } from 'next/server'
import { requireRoles } from '@/lib/api-auth'
import { getAdminToken } from '@/lib/pb-admin-token'
import { pbFetchRaw } from '@/lib/pb-fetch'
import { getParentScope } from '@/lib/parent-scope'
import { getTemplate, PLAN_TEMPLATES } from '@/lib/plan-templates'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

/**
 * 学生学习计划（打勾计划），2026-12-11
 *
 * 老板发的「30 天烘焙打勾计划」搬进系统：学生自己每天打勾，家长和老师看得到进度。
 *
 * GET  ?studentId=      学生看自己 / 家长看自己孩子 / 老师管理员看任意
 * GET  ?templates=1     模板清单（后台建计划时选）
 * POST {action:'assign', studentId, template, startDate?}   老师/管理员派计划
 * POST {action:'tick', planId, day, on?}                    学生打勾/取消（家长也可以代打）
 * POST {action:'remove', planId}                            管理员删 / 学生或家长取消自己的（孩子）计划
 *
 * 权限一律在这一层判：PB 集合不开任何直读直写（listRule 全 null）。
 */

function todayMY(): string {
  const fmt = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kuala_Lumpur', year: 'numeric', month: '2-digit', day: '2-digit' })
  return fmt.format(new Date())
}

async function myChildIds(gate: any): Promise<string[]> {
  const role = String(gate?.session?.role || '')
  if (role === 'student') {
    const own = String(gate.session.studentId || '')
    return own ? [own] : []
  }
  if (role === 'parent') {
    const email = String(gate.session.email || '')
    if (!email) return []
    const scope = await getParentScope(email)
    return Array.isArray(scope?.childIds) ? scope!.childIds : []
  }
  return []
}

export async function GET(request: NextRequest) {
  const gate = await requireRoles(request, ['parent', 'student', 'admin', 'office_admin', 'teacher'])
  if ('error' in gate) return gate.error

  const { searchParams } = new URL(request.url)
  if (searchParams.get('templates')) {
    // full=1 连每天的任务一起给（老师/管理员要拿模板当底稿改内容时用）
    const full = searchParams.get('full') === '1'
    const templates: any[] = PLAN_TEMPLATES.map((x) => ({
      key: x.key, title: x.title, titleEn: x.titleEn || '',
      subtitle: x.subtitle || '', subtitleEn: x.subtitleEn || '',
      count: x.items.length, footer: x.footer || '', footerEn: x.footerEn || '',
      ...(full ? { items: x.items, goals: x.goals || [], goalsEn: x.goalsEn || [] } : {}),
    }))

    // includePlans=1：把学生端已经存在、但不在内置模板里的个人计划也变成可选模板。
    // 同一份内容被派给多个学生时不重复列；按「标题 + 每天任务」去重。
    if (searchParams.get('includePlans') === '1') {
      try {
        const token = await getAdminToken()
        const r = await pbFetchRaw('/api/collections/study_plans/records?perPage=500&sort=-created&fields=id,title,template,items,note,titleEn', { token })
        const d: any = r.ok ? await r.json() : { items: [] }
        const seen = new Set(templates.map((x) => JSON.stringify({ title: x.title, items: x.items || [] })))
        for (const p of (d.items || [])) {
          const items = Array.isArray(p.items) ? p.items : []
          if (!items.length) continue
          const title = String(p.title || '').trim()
          if (!title) continue
          const sig = JSON.stringify({ title, items: items.map((it: any) => ({ d: it.d, week: it.week, task: it.task })) })
          if (seen.has(sig)) continue
          // 内置模板有完整 items 才比较得出差异；不含 daily items 的模板用空数组，不会撞到自己的 plan
          const startsWithBuiltin = PLAN_TEMPLATES.some((x) => JSON.stringify({
            title: x.title, items: x.items.map((it: any) => ({ d: it.d, week: it.week, task: it.task })),
          }) === sig)
          if (startsWithBuiltin) continue
          seen.add(sig)
          templates.push({
            key: `plan:${p.id}`,
            title,
            titleEn: String(p.titleEn || ''),
            subtitle: '',
            subtitleEn: '',
            count: items.length,
            footer: String(p.note || ''),
            footerEn: '',
            ...(full ? { items, goals: [], goalsEn: [] } : {}),
          })
        }
      } catch { /* 模板列表不受额外计划影响 */ }
    }
    return NextResponse.json({ success: true, templates })
  }

  try {
    const role = String(gate.session.role || '')
    const isStaff = ['admin', 'office_admin', 'teacher'].includes(role)
    const sid = String(searchParams.get('studentId') || '') || String(gate.session.studentId || '')

    if (!isStaff && sid) {
      const mine = await myChildIds(gate)
      if (!mine.includes(sid)) return NextResponse.json({ success: false, error: '只能看自己的计划' }, { status: 403 })
    }
    const token = await getAdminToken()
    // 老师/管理员不传 studentId 就是「所有人的计划」清单（后台列表用）
    const filter = sid ? `&filter=${encodeURIComponent(`student="${sid.replace(/"/g, '')}"`)}` : ''
    const r = await pbFetchRaw(
      `/api/collections/study_plans/records?perPage=200&sort=-created&expand=student${filter}`,
      { token },
    )
    const d: any = r.ok ? await r.json() : { items: [] }
    // 旧记录里的 items 只有中文（计划是照模板派下来的）：按模板补上英文，前端切 English 就能看
    const plans = (d.items || []).map((p: any) => {
      const prog = (p.progress || {}) as Record<string, string>
      let items: any[] = Array.isArray(p.items) ? p.items : []
      let titleEn = ''
      let noteEn = ''
      const tpl = p.template ? getTemplate(String(p.template)) : null
      if (tpl) {
        if (String(p.title || '') === tpl.title) titleEn = tpl.titleEn || ''
        if (p.note && String(p.note) === (tpl.footer || '')) noteEn = tpl.footerEn || ''
        items = items.map((it: any) => {
          if (it && it.taskEn) return it
          const match = tpl.items.find((x) => x.d === Number(it?.d) && x.task === it?.task) || tpl.items.find((x) => x.task === it?.task)
          return match?.taskEn ? { ...it, taskEn: match.taskEn, weekEn: it?.weekEn || match.weekEn || '' } : it
        })
      }
      const total = items.length
      const done = Object.keys(prog).filter((k) => prog[k]).length
      return { ...p, items, titleEn, noteEn, total, done, studentName: p.expand?.student?.name || '' }
    })
    return NextResponse.json({ success: true, plans })
  } catch (e: any) {
    return NextResponse.json({ success: false, error: e?.message || '读取失败' }, { status: 500 })
  }
}

export async function POST(request: NextRequest) {
  const gate = await requireRoles(request, ['parent', 'student', 'admin', 'office_admin', 'teacher'])
  if ('error' in gate) return gate.error

  const body = await request.json().catch(() => ({} as any))
  const action = String(body?.action || '')
  const role = String(gate.session.role || '')
  const isStaff = ['admin', 'office_admin', 'teacher'].includes(role)
  const token = await getAdminToken()

  try {
    if (action === 'assign') {
      // 学生可以自己挑一个计划开始；家长不行（只读）；老师/管理员可以派给任意学生
      const ownId = String(gate.session.studentId || '')
      if (!isStaff && role !== 'student') {
        return NextResponse.json({ success: false, error: '只有学生本人或老师能开计划' }, { status: 403 })
      }
      const studentId = String(body?.studentId || '') || (role === 'student' ? ownId : '')
      if (!isStaff && studentId !== ownId) {
        return NextResponse.json({ success: false, error: '只能开自己的计划' }, { status: 403 })
      }
      const key = String(body?.template || 'bake30')
      let tpl: any = getTemplate(key)

      // 学生端可选清单里的 plan:<id>：把已存在的个人计划当作模板来开一份新的。
      // 只复制内容，不共享进度；新计划仍然归当前学生。
      if (!tpl && key.startsWith('plan:')) {
        const srcId = key.slice(5)
        const srcRes = await pbFetchRaw(`/api/collections/study_plans/records/${encodeURIComponent(srcId)}`, { token })
        const src: any = srcRes.ok ? await srcRes.json() : null
        if (src && Array.isArray(src.items) && src.items.length) {
          tpl = {
            key,
            title: String(src.title || '学习计划'),
            titleEn: String(src.titleEn || ''),
            items: src.items,
            footer: String(src.note || ''),
            footerEn: String(src.footerEn || ''),
          }
        }
      }

      // 自定义计划（2026-12-13）：老师/管理员可以拿模板当底稿改内容再派给某个学生。
      // 只认 items 数组，字段就三个：d（第几天）/ week（阶段名）/ task（做什么）。
      const customItems = Array.isArray(body?.items) && isStaff
        ? (body.items as any[])
            .map((x, i) => ({
              d: Number(x?.d) || i + 1,
              week: String(x?.week || '').slice(0, 60),
              task: String(x?.task || '').trim().slice(0, 300),
            }))
            .filter((x) => x.task)
            .slice(0, 120)
        : []
      const useCustom = customItems.length > 0

      if (!studentId || (!tpl && !useCustom)) {
        return NextResponse.json({ success: false, error: '缺少学生或模板' }, { status: 400 })
      }

      // 同一学生同一模板只留一份，重复点就返回已有的。
      // 自定义计划不套这个规则 —— 同一个学生可以有好几份自订计划。
      if (!useCustom) {
        const dup = await pbFetchRaw(
          `/api/collections/study_plans/records?perPage=1&filter=${encodeURIComponent(`student="${studentId}" && template="${tpl!.key}"`)}`,
          { token },
        )
        const dupD: any = dup.ok ? await dup.json() : { items: [] }
        if (Array.isArray(dupD.items) && dupD.items.length) {
          return NextResponse.json({ success: true, plan: dupD.items[0], existed: true })
        }
      }

      const payload = {
        student: studentId,
        title: String(body?.title || tpl?.title || '学习计划').slice(0, 120),
        template: useCustom ? String(body?.template || tpl?.key || 'custom') : tpl!.key,
        start_date: String(body?.startDate || todayMY()),
        items: useCustom ? customItems : tpl!.items,
        progress: {},
        note: String(body?.note || tpl?.footer || '').slice(0, 500),
        // 内部钥匙（teacher profile 的 MCP）没有邮箱 —— 标记成「AI 老师」，方便事后追是谁派的
        assigned_by: gate.session.internal
          ? 'AI 老师'
          : String(gate.session.email || gate.session.name || ''),
        active: true,
      }
      const r = await pbFetchRaw('/api/collections/study_plans/records', { method: 'POST', token, body: payload })
      const d: any = r.ok ? await r.json() : await r.json().catch(() => ({}))
      if (!r.ok) return NextResponse.json({ success: false, error: d?.message || '派发失败' }, { status: 502 })
      return NextResponse.json({ success: true, plan: d })
    }

    if (action === 'tick') {
      const planId = String(body?.planId || '')
      const day = Number(body?.day || 0)
      const on = body?.on !== false
      if (!planId || !day) return NextResponse.json({ success: false, error: '缺少参数' }, { status: 400 })

      const cur = await pbFetchRaw(`/api/collections/study_plans/records/${encodeURIComponent(planId)}`, { token })
      const rec: any = cur.ok ? await cur.json() : null
      if (!rec) return NextResponse.json({ success: false, error: '找不到这个计划' }, { status: 404 })

      if (!isStaff) {
        const mine = await myChildIds(gate)
        if (!mine.includes(String(rec.student || ''))) {
          return NextResponse.json({ success: false, error: '只能打自己的计划' }, { status: 403 })
        }
      }
      const items = Array.isArray(rec.items) ? rec.items : []
      if (!items.some((x: any) => Number(x.d) === day)) {
        return NextResponse.json({ success: false, error: '计划里没有这一天' }, { status: 400 })
      }

      const prog: Record<string, string> = { ...(rec.progress || {}) }
      if (on) prog[String(day)] = todayMY()
      else delete prog[String(day)]

      const r = await pbFetchRaw(`/api/collections/study_plans/records/${encodeURIComponent(planId)}`, {
        method: 'PATCH', token, body: { progress: prog },
      })
      const d: any = r.ok ? await r.json() : await r.json().catch(() => ({}))
      if (!r.ok) return NextResponse.json({ success: false, error: d?.message || '保存失败' }, { status: 502 })
      return NextResponse.json({ success: true, plan: d })
    }

    if (action === 'remove') {
      const planId = String(body?.planId || '')
      if (!planId) return NextResponse.json({ success: false, error: '缺少参数' }, { status: 400 })
      const canAdmin = ['admin', 'office_admin'].includes(role)
      if (!canAdmin) {
        // 学生 / 家长可以取消自己的（自己孩子的）计划；老师没有这个权限（跟以前一样）
        const cur = await pbFetchRaw(`/api/collections/study_plans/records/${encodeURIComponent(planId)}`, { token })
        const rec: any = cur.ok ? await cur.json() : null
        if (!rec) return NextResponse.json({ success: false, error: '找不到这个计划' }, { status: 404 })
        const mine = await myChildIds(gate)
        if (!mine.includes(String(rec.student || ''))) {
          return NextResponse.json({ success: false, error: '只能取消自己的计划' }, { status: 403 })
        }
      }
      await pbFetchRaw(`/api/collections/study_plans/records/${encodeURIComponent(planId)}`, { method: 'DELETE', token })
      return NextResponse.json({ success: true })
    }

    return NextResponse.json({ success: false, error: '未知操作' }, { status: 400 })
  } catch (e: any) {
    return NextResponse.json({ success: false, error: e?.message || '操作失败' }, { status: 500 })
  }
}
