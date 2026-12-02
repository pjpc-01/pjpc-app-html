"use client"

import { useState, useEffect, useCallback } from "react"
import { useAuth } from "@/contexts/pocketbase-auth-context"

export interface PortalChild {
  id: string
  name: string
  grade: string
  school?: string
  center?: string
  centerId?: string
  status: string
  studentId?: string
  parentRelationship?: string
}

export interface PortalData {
  parentId: string
  parentName: string
  children: PortalChild[]
  loading: boolean
  error: string | null
}

export function useParentPortal(): PortalData {
  const { user, userProfile } = useAuth()
  const [parentId, setParentId] = useState<string>("")
  const [parentName, setParentName] = useState<string>("")
  const [children, setChildren] = useState<PortalChild[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const fetchChildren = useCallback(async () => {
    if (!user?.id) {
      // 没登录就别显示「暂无孩子信息」——那会让家长以为孩子没登记，其实是掉登录了
      setError('登录已过期，请重新登录')
      setChildren([])
      setLoading(false)
      return
    }

    setLoading(true)
    setError(null)

    try {
      // 统一走服务端解析（邮箱查不到会用手机号兜底）：
      // 以前这里自己拼 parents?filter=email=…，而 117 个家长账号里 75 个是
      // 「手机号@parent.pjpc」、parents.email 为空 → 拿不到孩子 → 全站空白。
      const meRes = await fetch('/api/parent/me')
      const me = await meRes.json().catch(() => null)
      if (meRes.ok && me?.success) {
        setParentId(me.parentId || '')
        setParentName(me.parentName || userProfile?.name || '')
        setChildren(Array.isArray(me.children) ? me.children : [])
        setLoading(false)
        return
      }
      if (meRes.status === 401) {
        // 登录过期：以前这里会继续往下走，最后显示「暂无孩子信息，请联系管理员关联」，
        // 家长以为孩子没登记，其实是掉登录了
        setError('登录已过期，请重新登录')
        setChildren([])
        setLoading(false)
        return
      }
      if (meRes.status === 403 || meRes.status === 400) {
        // 服务端已经说清楚「没绑定家长资料 / 没关联孩子」，照原话说给用户看
        setError(me?.error || '这个账号还没绑定家长资料，请联系中心')
        setChildren([])
        setLoading(false)
        return
      }

      // 兜底：接口异常时退回原来的浏览器端查法
      const parentFilter = user.email ? `email="${user.email}"` : `name="${userProfile?.name || ''}"`
      const parentRes = await fetch(
        `/api/pocketbase-proxy/api/collections/parents/records?filter=${encodeURIComponent(parentFilter)}&perPage=1`
      )
      const parentData = await parentRes.json()
      const parentRecords = parentData?.items || []

      if (parentRecords.length === 0) {
        setLoading(false)
        return
      }

      const parent = parentRecords[0]
      setParentId(parent.id)
      setParentName(parent.name || userProfile?.name || "")

      // 2. Find student_parents links for this parent
      const linksRes = await fetch(
        `/api/pocketbase-proxy/api/collections/student_parents/records?filter=parentId%3D%27${parent.id}%27&expand=studentId&perPage=20`
      )
      const linksData = await linksRes.json()
      const links = linksData?.items || []

      // 3. Extract children data
      const childList: PortalChild[] = links
        .filter((link: any) => link.expand?.studentId)
        .map((link: any) => {
          const student = link.expand!.studentId
          return {
            id: student.id,
            name: student.name || "",
            grade: student.grade || student.standard || "",
            school: student.school || "",
            center: student.center || "",
            centerId: student.centerId || "",
            status: student.status || "active",
            parentRelationship: link.relationship || parent.relationship || "",
          }
        })

      setChildren(childList)
    } catch (e: any) {
      console.error("useParentPortal error:", e)
      setError(e.message || "获取数据失败")
    } finally {
      setLoading(false)
    }
  }, [user?.id, userProfile?.name])

  useEffect(() => {
    fetchChildren()
  }, [fetchChildren])

  return { parentId, parentName, children, loading, error }
}
