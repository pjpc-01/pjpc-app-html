import { NextRequest, NextResponse } from 'next/server'
import { requireRoles } from '@/lib/api-auth'
import { getAdminToken } from '@/lib/pb-admin-token'
import { paginateAll } from '@/lib/paginate'
import { gradeCanon } from '@/lib/grades'
import { computePromotions, promoStats, type PromoRow } from '@/lib/promotion'
import fs from 'node:fs'
import path from 'node:path'

/**
 * 年末升级 / 到期停学 —— 一个口子管两件事（2026-12-12）
 *
 *   GET  ?year=2027            预览：谁从几年级到几年级（纯计算，不写库）
 *   POST {action:'apply', year}        执行升级（先写备份 JSON，再逐条改）
 *   POST {action:'withdraw-due'}       到期停学：leave_date <= 今天 的在读学生 → withdrawn
 *
 * 规则都在 lib/promotion.ts（老板口径写在文件头）。
 *
 * 保护：
 *   - 只有 admin / office_admin（或服务端内部调用 x-pjpc-internal）能进
 *   - apply 有幂等锁：system_flags.last_promotion_year，重复跑会被拒；?force=1 放行
 *   - 每次 apply 前把「要改的整条记录」写进 backups/year-transition-<year>-<时间>.json
 *   - 停学 = status:withdrawn + points_enabled:false（积分关掉），不删任何数据
 */

const PB = 'http://127.0.0.1:8090'

/**
 * 直连 PB 要 superuser（students 的规则不放给匿名），
 * 别用 x-pjpc-internal —— 那是本系统的内部头，PB 不认。
 */
async function sbFetch(pathname: string, init?: RequestInit) {
  const token = await getAdminToken()
  const headers = {
    Authorization: token,
    'Content-Type': 'application/json',
    ...(init?.headers as Record<string, string> | undefined),
  }
  const r = await fetch(`${PB}${pathname}`, { ...init, headers, cache: 'no-store' })
  const text = await r.text()
  let json: any = null
  try { json = text ? JSON.parse(text) : null } catch { json = null }
  return { ok: r.ok, status: r.status, json, text }
}

async function loadStudents(): Promise<any[]> {
  return paginateAll<any>(async (page, perPage) => {
    const r = await sbFetch(`/api/collections/students/records?page=${page}&perPage=${perPage}`)
    return r.json || { items: [] }
  })
}

async function getFlag(key: string): Promise<string> {
  const r = await sbFetch(`/api/collections/system_flags/records?perPage=1&filter=${encodeURIComponent(`key="${key}"`)}`)
  const item = r.json?.items?.[0]
  return item ? String(item.value || '') : ''
}

async function setFlag(key: string, value: string, existingId?: string) {
  if (existingId) {
    return sbFetch(`/api/collections/system_flags/records/${existingId}`, {
      method: 'PATCH', body: JSON.stringify({ value }),
    })
  }
  const found = await sbFetch(`/api/collections/system_flags/records?perPage=1&filter=${encodeURIComponent(`key="${key}"`)}`)
  const item = found.json?.items?.[0]
  if (item) {
    return sbFetch(`/api/collections/system_flags/records/${item.id}`, { method: 'PATCH', body: JSON.stringify({ value }) })
  }
  return sbFetch('/api/collections/system_flags/records', {
    method: 'POST', body: JSON.stringify({ key, value }),
  })
}

/** 归一 grade 后再算（库里万一还有旧写法也不会算错） */
function normalized(students: any[]) {
  return students.map(s => ({ ...s, grade: gradeCanon(s.grade) || String(s.grade || '') }))
}

export async function GET(request: NextRequest) {
  const gate = await requireRoles(request, ['admin', 'office_admin'])
  if ('error' in gate) return gate.error

  const url = new URL(request.url)
  const now = new Date()
  const year = Number(url.searchParams.get('year') || now.getFullYear() + 1)

  const students = normalized(await loadStudents())
  const rows = computePromotions(students, year)

  const lastYear = await getFlag('last_promotion_year')
  return NextResponse.json({
    success: true,
    year,
    last_promotion_year: lastYear || null,
    already_applied: String(lastYear) === String(year),
    stats: promoStats(rows),
    rows,
  })
}

export async function POST(request: NextRequest) {
  const gate = await requireRoles(request, ['admin', 'office_admin'])
  if ('error' in gate) return gate.error

  let body: any = {}
  try { body = await request.json() } catch { body = {} }
  const action = String(body.action || '')

  // ── 到期停学（每天跑）────────────────────────────────────────────
  if (action === 'withdraw-due') {
    const today = new Date().toISOString().slice(0, 10)
    const students = await loadStudents()
    const due = students.filter(s =>
      (s.status || '') === 'active' &&
      String(s.leave_date || '').slice(0, 10) &&
      String(s.leave_date).slice(0, 10) <= today
    )

    const done: any[] = []
    const failed: any[] = []
    for (const s of due) {
      const r = await sbFetch(`/api/collections/students/records/${s.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status: 'withdrawn', points_enabled: false }),
      })
      if (r.ok) done.push({ id: s.id, name: s.name, leave_date: String(s.leave_date).slice(0, 10) })
      else failed.push({ id: s.id, name: s.name, error: r.text.slice(0, 200) })
    }
    return NextResponse.json({ success: true, today, processed: done.length, done, failed })
  }

  // ── 执行升级 ────────────────────────────────────────────────────
  if (action === 'apply') {
    const url = new URL(request.url)
    const force = url.searchParams.get('force') === '1'
    const year = Number(body.year || new Date().getFullYear() + 1)

    const lastYear = await getFlag('last_promotion_year')
    if (!force && String(lastYear) === String(year)) {
      return NextResponse.json({
        success: false,
        error: `${year} 年的升级已经做过了（last_promotion_year=${lastYear}）。要重做请加 ?force=1`,
      }, { status: 409 })
    }

    const students = normalized(await loadStudents())
    const rows = computePromotions(students, year)
    const todo = rows.filter(r => r.action === 'promote' || r.action === 'stop')

    if (todo.length === 0) {
      return NextResponse.json({ success: true, year, changed: 0, message: '没有需要改的学生', stats: promoStats(rows) })
    }

    // 备份：把要改的整条记录先落盘
    const dir = path.join(process.cwd(), 'backups')
    fs.mkdirSync(dir, { recursive: true })
    const stamp = new Date().toISOString().replace(/[:.]/g, '-')
    const backupFile = path.join(dir, `year-transition-${year}-${stamp}.json`)
    const byId = new Map(students.map(s => [s.id, s]))
    fs.writeFileSync(backupFile, JSON.stringify({
      year, created: new Date().toISOString(), rows: todo.map(r => ({ ...r, record: byId.get(r.id) })),
    }, null, 2), 'utf-8')

    const done: any[] = []
    const failed: any[] = []
    for (const r of todo) {
      const patch: any = r.action === 'stop'
        ? { status: 'withdrawn', points_enabled: false }
        : { grade: r.to }
      const res = await sbFetch(`/api/collections/students/records/${r.id}`, {
        method: 'PATCH', body: JSON.stringify(patch),
      })
      if (res.ok) done.push({ name: r.name, from: r.from, to: r.to, action: r.action })
      else failed.push({ name: r.name, from: r.from, to: r.to, error: res.text.slice(0, 200) })
    }

    if (failed.length === 0) await setFlag('last_promotion_year', String(year))

    return NextResponse.json({
      success: failed.length === 0,
      year,
      changed: done.length,
      failed,
      backup: backupFile,
      stats: promoStats(rows),
      done,
    })
  }

  return NextResponse.json({ success: false, error: 'action 只支持 apply / withdraw-due' }, { status: 400 })
}
