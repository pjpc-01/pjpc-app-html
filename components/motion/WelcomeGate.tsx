'use client'

/**
 * 欢迎动效挂载点。
 *
 * 放在 layout 里而不是 app/page.tsx：登录后可能落到 /、/parent/dashboard、
 * /teacher-workspace 任意一处，挂在 layout 才能保证「登录后第一次进系统」
 * 一定看得到，而且不用在那四个页面各写一遍。
 *
 * 2026-12-11 老板要求：开 App 就要看到这个特效，不只登录那次；网页版也要。
 *   → 两条触发线，谁先满足谁播（同一个动效，不重复播）：
 *     1) 登录成功（lib/welcome-flag.ts 的一次性标记，原有逻辑）
 *     2) 开 App / 网页第一次打开（本文件 shouldShowLaunchIntro）
 *        - App（Capacitor 原生壳）：每次「启动 App」播一次；模块级变量管，页面内跳转不重播
 *        - 网页：每个浏览器会话第一次打开播一次（sessionStorage），关掉浏览器再开才再播
 *
 * ⚠️ 关键：不能在挂载时判断一次就完事（登录那条）。
 *    layout 在登录页时就已经挂载了，登录是 SPA 跳转（layout 不重新挂载），
 *    所以必须盯 `pathname`：离开 /login 的那一刻再读标记。
 *
 * 只消费一次标记，刷新/再导航都不会重播。
 */

import { useEffect, useState } from 'react'
import { usePathname } from 'next/navigation'
import { AnimatePresence } from 'framer-motion'
import WelcomeIntro from './WelcomeIntro'
import { consumeWelcome } from '@/lib/welcome-flag'
import { useCompanyProfile } from '@/lib/company-profile'
import { useAuth } from '@/contexts/pocketbase-auth-context'

/** App 每次启动播一次：模块变量只在这个 WebView 的这次运行里有效 */
let nativeIntroShown = false
const WEB_KEY = 'pjpc_launch_intro'

function isNativeApp(): boolean {
  if (typeof window === 'undefined') return false
  const c = (window as any).Capacitor
  const p = typeof c?.getPlatform === 'function' ? c.getPlatform() : ''
  return !!(p === 'android' || p === 'ios' || c?.isNativePlatform?.())
}

/** App = 每次启动一次；网页 = 每个会话一次 */
function shouldShowLaunchIntro(): boolean {
  if (typeof window === 'undefined') return false
  if (isNativeApp()) {
    if (nativeIntroShown) return false
    nativeIntroShown = true
    return true
  }
  try {
    if (sessionStorage.getItem(WEB_KEY)) return false
    sessionStorage.setItem(WEB_KEY, '1')
    return true
  } catch {
    return false
  }
}

export default function WelcomeGate() {
  const [show, setShow] = useState(false)
  const pathname = usePathname()
  const { profile } = useCompanyProfile()
  const { user, userProfile } = useAuth()

  // 开 App / 网页首次打开
  useEffect(() => {
    if (consumeWelcome()) {
      setShow(true)
      return
    }
    if (shouldShowLaunchIntro()) setShow(true)
  }, [])

  // 登录成功（SPA 跳转，layout 不重挂载）
  useEffect(() => {
    if (!pathname || pathname === '/login') return
    if (consumeWelcome()) setShow(true)
  }, [pathname])

  const orgName = profile?.name || '安亲班'
  const userName =
    (userProfile as any)?.name || (user as any)?.name || (user as any)?.username || ''

  return (
    <AnimatePresence>
      {show && <WelcomeIntro orgName={orgName} userName={userName} onDone={() => setShow(false)} />}
    </AnimatePresence>
  )
}
