"use client"

/**
 * 家长端「当前孩子」选择器（2026-12-05）
 *
 * 数据：库里 204 个家长，其中 65 个有 2 个以上孩子，最多的一个有 10 个。
 * 所以每个页面都要按「当前选中的孩子」显示，选择存在 localStorage，切页不丢。
 * 只有一个孩子时不显示切换条。
 */
import { useEffect, useState } from "react"
import { useParentPortal } from "@/hooks/useParentPortal"

const KEY = "pjpc_parent_child"
// 切换时通知同页其它组件（顶栏头像、抽屉头）一起更新 —— 否则切完孩子，头像还是上一个
const EVT = "pjpc-parent-child"

export function useParentChild() {
  const { children: kids, loading, error } = useParentPortal()
  const [pick, setPick] = useState("")

  useEffect(() => {
    try {
      const saved = localStorage.getItem(KEY)
      if (saved) setPick(saved)
    } catch { /* 隐私模式拿不到就算了 */ }
  }, [])

  useEffect(() => {
    const onSwitch = (e: Event) => setPick(String((e as CustomEvent).detail || ""))
    window.addEventListener(EVT, onSwitch)
    return () => window.removeEventListener(EVT, onSwitch)
  }, [])

  const select = (id: string) => {
    setPick(id)
    try { localStorage.setItem(KEY, id) } catch { /* ignore */ }
    try { window.dispatchEvent(new CustomEvent(EVT, { detail: id })) } catch { /* ignore */ }
  }

  const kid = kids.find((k) => k.id === pick) || kids[0]
  return { kids, kid, select, multi: kids.length > 1, loading, error }
}
