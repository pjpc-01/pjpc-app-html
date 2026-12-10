"use client"

import { useSyncExternalStore } from "react"

/**
 * 桌面 / 手机判定（2026-12-10）
 *
 * 老师端要「手机用手机外壳，电脑照旧用后台侧栏」，所以外壳不能只靠路径判断，
 * 还得看屏幕宽度。用 useSyncExternalStore 直接订阅 matchMedia：
 * 服务端渲染按手机（false），水合后立刻按真实宽度切换。
 *
 * 断点跟 Tailwind lg 一致（1024px）。
 */
const QUERY = "(min-width: 1024px)"

function subscribe(cb: () => void) {
  if (typeof window === "undefined") return () => {}
  const mq = window.matchMedia(QUERY)
  mq.addEventListener("change", cb)
  return () => mq.removeEventListener("change", cb)
}

export function useIsDesktop(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => (typeof window !== "undefined" ? window.matchMedia(QUERY).matches : false),
    () => false,
  )
}
