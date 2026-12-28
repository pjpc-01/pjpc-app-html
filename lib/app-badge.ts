"use client"

import { isNativeApp, nativePlugin } from "@/lib/native-app"

/**
 * 桌面图标未读数。
 * - Android APK：走原生 PjpcNotify.setBadge（launcher 支持才会显示数字）
 * - 浏览器 / iOS 主屏幕 PWA：Badging API（需通知权限）
 * 不支持的环境静默忽略。
 */
export async function setAppBadgeCount(count: number) {
  const n = Math.max(0, Math.floor(Number(count) || 0))
  try {
    if (isNativeApp()) {
      const Notify = nativePlugin("PjpcNotify")
      await Notify?.setBadge?.({ count: n })
      return
    }
    const nav = navigator as any
    if (n > 0 && typeof nav.setAppBadge === "function") {
      await nav.setAppBadge(n)
    } else if (n === 0 && typeof nav.clearAppBadge === "function") {
      await nav.clearAppBadge()
    }
  } catch {
    /* unsupported / permission denied */
  }
}
