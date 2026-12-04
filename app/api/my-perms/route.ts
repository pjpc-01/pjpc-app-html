import { NextRequest, NextResponse } from 'next/server'
import { requireRoles } from '@/lib/api-auth'
import { getAdminToken } from '@/lib/pb-admin-token'
import { pbFetchRaw } from '@/lib/pb-fetch'

/**
 * 「我自己的权限开关」—— 客户端唯一该问的接口。
 *
 * 为什么需要它：侧栏原来直接拿用户 token 走 /api/pocketbase-proxy 去读 role_permissions，
 * 而那个代理对 role_permissions 只放行部分角色 —— 会计进来读不到，菜单永远停在「加载中…」，
 * 一个菜单都不显示（2026-12-04 实测复现）。权限表属于系统内部数据，不该要求调用方能读库，
 * 只该回答「你自己有哪些开关」。
 *
 * 口径与 lib/role-perms.ts（接口守门）完全一致：同一张 role_permissions 表，admin 全放行。
 */
export const dynamic = 'force-dynamic'

const ALL_ROLES = ['admin', 'teacher', 'accountant', 'parent', 'student', 'office_admin', 'boss', 'supervisor']

export async function GET(request: NextRequest) {
  const gate = await requireRoles(request, ALL_ROLES)
  if ('error' in gate) return gate.error

  const role = String(gate.session.role || '')
  if (!role) return NextResponse.json({ success: true, role, permissions: {} })
  if (role === 'admin') return NextResponse.json({ success: true, role, permissions: {}, isAdmin: true })

  try {
    const token = await getAdminToken()
    const res = await pbFetchRaw(
      `/api/collections/role_permissions/records?perPage=1&filter=${encodeURIComponent(`(role='${role.replace(/'/g, "\\'")}')`)}`,
      { token }
    )
    const data = await res.json().catch(() => null)
    const permissions = data?.items?.[0]?.permissions || {}
    return NextResponse.json({ success: true, role, permissions })
  } catch {
    // 读不到就返回空 —— 客户端会当成「没有任何开关」，宁可少显示也不越权
    return NextResponse.json({ success: true, role, permissions: {} })
  }
}
