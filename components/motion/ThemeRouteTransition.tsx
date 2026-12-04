"use client"

import { usePathname } from "next/navigation"
import { useTheme } from "@/contexts/theme-context"

/**
 * 页面切换动效（2026-12-04）
 *
 * 老板的要求：「切面时不要那种一闪一闪的屏幕，我要字有 effect」——
 * 所以这里全是**内容层**的短位移/淡入（180–260ms），不做整屏扫光、不做闪白。
 *
 * 每套主题一个手感，都在 globals.css 的 `.route-enter-<theme>` 里：
 *   phantom（幽灵玻璃）—— 玻璃抬起来：淡入 + 上移 6px + 轻微缩放进位
 *   paper（纸墨）      —— 纸落桌：淡入 + 从左侧滑入 8px，收得比玻璃快
 *   glitch（故障霓虹） —— 两帧硬切 + 极轻的横向错位（steps，不做闪白）
 *   scramble（乱码终端）—— 逐行「打字式」落下，steps 分段
 *
 * 规矩：只动 transform / opacity；`prefers-reduced-motion` 直接没有任何动画；
 * 侧栏不动（只换内容区），避免整页抖动。
 */
export default function ThemeRouteTransition({ children }: { children: React.ReactNode }) {
  const pathname = usePathname()
  const { theme } = useTheme()

  // key 换掉 = 重新挂载 = 动画从头播；用 pathname 做 key，路由一变就重播
  return (
    <div key={pathname} className={`route-enter route-enter-${theme}`}>
      {children}
    </div>
  )
}
