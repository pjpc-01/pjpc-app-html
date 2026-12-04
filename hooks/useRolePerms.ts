'use client'

/**
 * 客户端读权限开关的唯一入口。
 *
 * 数据来自数据库 `role_permissions`（每个角色一条，permissions 是 { key: boolean }），
 * 与接口层 `lib/role-perms.ts` 查的是同一张表 —— 所以「开关关了，页面看不见」和
 * 「接口真的 403」是同一个事实，不会一边开一边关。
 *
 * 以前客户端有三套口径：
 *   1. `AppShell` 自己 fetch 一次，用来滤菜单；
 *   2. `lib/permissions.ts` 里一张写死的角色矩阵，用来决定按钮显隐；
 *   3. 页面级守门再写一遍。
 * 三套会漂移（权限页关了，按钮还在）。现在统一到这里。
 *
 * admin 永远放行（与接口层一致，不查表）。
 */

import { useEffect, useState } from 'react'
import {
  ACTION_TO_PAGE, type UserRole, permKeyForAction, permKeyForPath,
} from '@/lib/perm-keys'

type PermMap = Record<string, boolean>

const TTL = 30_000
const cache = new Map<string, { at: number; map: PermMap }>()

async function loadPerms(role: string): Promise<PermMap> {
  const hit = cache.get(role)
  if (hit && Date.now() - hit.at < TTL) return hit.map
  try {
    // 问服务端「我自己的开关」，不直接读库：
    // 代理对 role_permissions 只放行部分角色，会计/学生读了会 403 → 菜单永远「加载中…」
    const r = await fetch('/api/my-perms', { cache: 'no-store' })
    if (!r.ok) return hit?.map || {}
    const d = await r.json()
    const map: PermMap = d?.permissions || {}
    cache.set(role, { at: Date.now(), map })
    return map
  } catch {
    return hit?.map || {}
  }
}

/** 权限页改完立刻生效（不用等 30 秒缓存） */
export function clearClientPermCache() {
  cache.clear()
}

export interface RolePerms {
  role: string
  perms: PermMap
  /** 表还没拉回来（菜单要等它，否则会闪一下全显示） */
  loading: boolean
  isAdmin: boolean
  /** 直接问某个 key（页面级） */
  allow: (key: string | undefined) => boolean
  /** 按路径问 */
  canPath: (pathname: string) => boolean
  /** 按按钮级动作问（动作会映射到所在页面的开关） */
  canAction: (action: string) => boolean
}

export function useRolePerms(role: string | undefined | null): RolePerms {
  const r = String(role || '')
  const isAdmin = r === 'admin'
  const [perms, setPerms] = useState<PermMap>(() => cache.get(r)?.map || {})
  const [loading, setLoading] = useState<boolean>(!isAdmin && !cache.has(r))

  useEffect(() => {
    if (!r || isAdmin) { setLoading(false); return }
    const hit = cache.get(r)
    if (hit && Date.now() - hit.at < TTL) { setPerms(hit.map); setLoading(false); return }
    let alive = true
    setLoading(true)
    loadPerms(r).then(map => {
      if (!alive) return
      setPerms(map)
      setLoading(false)
    })
    return () => { alive = false }
  }, [r, isAdmin])

  const allow = (key: string | undefined) => {
    if (isAdmin) return true
    if (!key) return false
    return perms[key] === true
  }

  return {
    role: r,
    perms,
    loading,
    isAdmin,
    allow,
    canPath: (pathname: string) => allow(permKeyForPath(pathname)),
    canAction: (action: string) => allow(ACTION_TO_PAGE[action] || permKeyForAction(action)),
  }
}

export type { UserRole }
