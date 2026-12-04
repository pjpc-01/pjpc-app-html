import { getAdminTokenOrNull } from '@/lib/pb-admin-token'
import { pbListAll } from '@/lib/pb-fetch'

/**
 * 家长账号 → 家长资料 → 孩子 → 发票 的唯一解析口。
 *
 * 背景（2026-12-02 查出的真问题）：
 *   117 个家长账号里，只有 42 个的登录邮箱能直接在 parents.email 里找到。
 *   剩下 75 个账号建的是「手机号 @parent.pjpc」（例：60169801250@parent.pjpc），
 *   而 parents.email 是空的 —— 按邮箱查永远查不到 → getParentScope 返回 null
 *   → 代理层直接 403「这个账号还没绑定家长资料」，家长打开页面什么都看不到。
 *
 * 所以解析顺序改成两步：
 *   1. parents.email = 登录邮箱（原逻辑）
 *   2. 查不到就用登录邮箱的手机号部分去匹配 parents.phone（去空格/横线，含 60/0 前后缀变体）
 */

const PB_URL = process.env.POCKETBASE_URL || 'http://127.0.0.1:8090'

/** parents 集合的记录（只列用得到的字段，其余走索引签名） */
export type ParentRecord = {
  id?: string
  name?: string
  email?: string
  phone?: string
  [key: string]: unknown
}

export type ParentScope = {
  parentId: string
  parentName: string
  parentRecord: ParentRecord
  childIds: string[]
  invoiceIds: string[]
} | null

function digitsOnly(s: string): string {
  return String(s || '').replace(/\D/g, '')
}

/** 手机号可能写成 60123456789 / 0123456789 / 123456789，全部列出来试一遍 */
function phoneVariants(digits: string): string[] {
  const out = new Set<string>()
  const d = digitsOnly(digits)
  if (!d) return []
  out.add(d)
  if (d.startsWith('60')) {
    out.add('0' + d.slice(2))
    out.add(d.slice(2))
    out.add('6' + d)
  } else if (d.startsWith('0')) {
    out.add('60' + d.slice(1))
    out.add(d.slice(1))
  } else {
    out.add('60' + d)
    out.add('0' + d)
  }
  return [...out].filter((v) => v.length >= 8)
}

async function pbGet(path: string, token: string): Promise<any> {
  const res = await fetch(`${PB_URL}${path}`, { headers: { Authorization: `Bearer ${token}` } })
  if (!res.ok) return null
  return res.json().catch(() => null)
}

/** 按登录邮箱找家长资料：先 email，再手机号 */
export async function findParentByAccountEmail(email: string): Promise<any | null> {
  const clean = String(email || '').replace(/"/g, '').trim()
  if (!clean) return null
  const token = await getAdminTokenOrNull()
  if (!token) return null

  const byEmail = await pbGet(
    `/api/collections/parents/records?perPage=1&filter=${encodeURIComponent(`email="${clean}"`)}`,
    token
  )
  const hit = byEmail?.items?.[0]
  if (hit) return hit

  const local = clean.split('@')[0] || ''
  for (const phone of phoneVariants(local)) {
    const byPhone = await pbGet(
      `/api/collections/parents/records?perPage=1&filter=${encodeURIComponent(`phone="${phone}"`)}`,
      token
    )
    const p = byPhone?.items?.[0]
    if (p) return p
  }
  return null
}

/** 家长能看到哪些孩子、哪些发票（代理层和家长页共用同一份口径） */
export async function getParentScope(email: string): Promise<ParentScope> {
  const token = await getAdminTokenOrNull()
  if (!token) return null
  const parent = await findParentByAccountEmail(email)
  if (!parent) return null

  const links = await pbGet(
    `/api/collections/student_parents/records?perPage=200&filter=${encodeURIComponent(`parentId="${parent.id}"`)}`,
    token
  )
  const childIds = (links?.items || []).map((l: { studentId?: string }) => String(l.studentId || '')).filter(Boolean)
  if (childIds.length === 0) {
    return { parentId: parent.id, parentName: parent.name || '', parentRecord: parent, childIds: [], invoiceIds: [] }
  }

  const invFilter = `(${childIds.map((id: string) => `studentId="${id}"`).join('||')}) && status!="cancelled" && deleted!=true`
  // 发票 663 行，perPage=500 会让家长少看票 —— 真分页
  const invoices = await pbListAll<{ id?: string }>('invoices', `fields=id&filter=${encodeURIComponent(invFilter)}`, { token })
  const invoiceIds = invoices.map((i: { id?: string }) => String(i.id || '')).filter(Boolean)

  return {
    parentId: parent.id,
    parentName: parent.name || '',
    parentRecord: parent,
    childIds,
    invoiceIds,
  }
}
