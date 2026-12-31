"use client"

import React, { Suspense, useEffect, useRef, useState } from "react"
import { Toaster } from "sonner"
import AppShell from "./AppShell"
import { usePathname, useRouter } from "next/navigation"
import { useAuth } from "@/contexts/pocketbase-auth-context"
import { useLanguage } from "@/contexts/language-context"
import ThemeRouteTransition from '@/components/motion/ThemeRouteTransition'
import { useIsDesktop } from '@/hooks/useIsDesktop'

interface DashboardLayoutProps {
  children: React.ReactNode
}

/**
 * 免登录页面白名单 —— 这些页面故意不需要账号：
 *  /login          登录页本身
 *  /install        PWA / App 安装说明（发给家长的链接）
 *  /student-kiosk  学生自助刷卡机
 *  /tv-board       电视看板（挂在墙上，无人操作）
 *  /claim-form     老师报销表单（外面填完提交）
 * 其余页面（含家长门户）都必须先有登录态，否则弹回 /login。
 *
 * 说明：登录态存在浏览器 localStorage（没有 cookie），所以这里不做 middleware，
 * 在布局层统一拦一次 —— 页面级堆 67 份守卫是维护灾难。
 * 这一层只负责「没登录就回登录页」的体验；真正的权限边界仍在 API 的 requireRoles()。
 */
// 免登录页：只有登录页、安装引导、学生打卡机、电视看板。
// /claim-form 以前也在这里，导致「老师报销单」整页没有侧边栏和导航（2026-12-06 老板反馈）。
// 那页本来就要登录才能取数据，所以从这个名单里拿掉。
const PUBLIC_PATHS = ["/login", "/install", "/student-kiosk", "/tv-board", "/cafe"]

function LoadingShell() {
  const { t } = useLanguage()
  return (
    <div data-loading-screen className="flex h-screen items-center justify-center bg-background">
      <div className="flex flex-col items-center gap-3">
        <div className="h-8 w-8 animate-spin rounded-full border-4 border-primary border-t-transparent" />
        <p className="text-sm text-muted-foreground">{t('teacher.loading')}</p>
      </div>
    </div>
  )
}

function AppShellWrapper({ children, role, name }: { children: React.ReactNode; role: string; name: string }) {
  return (
    <AppShell
      userRole={role}
      userName={name}
    >
      {children}
    </AppShell>
  )
}

/** 本地是否有登录态（同步、不触发请求）—— 过期 token 由 lib/auth-fetch 的 401 兜底处理 */
function hasStoredSession(): boolean {
  if (typeof window === "undefined") return true
  try {
    const raw = window.localStorage.getItem("pocketbase_auth")
    if (!raw) return false
    const parsed = JSON.parse(raw)
    return Boolean(parsed?.token || parsed?.model?.token)
  } catch {
    return false
  }
}

export default function DashboardLayout({ children }: DashboardLayoutProps) {
  // 使用真实 auth context 替代硬编码 dev admin
  // parent 角色登录时自动切换到家长门户侧边栏
  const { userProfile, user } = useAuth()
  // 家长门户自带顶部栏 + 底部 Tab，不需要管理后台侧边栏
  const pathname = usePathname()
  const router = useRouter()
  // ⚠️ 不能写 startsWith("/parent")：管理端的 /parent-management（家长管理）
  // 也以 /parent 开头，会被当成家长门户 → 整页没有侧边栏和导航。
  // 只认家长门户自己的路由：/parent 与 /parent/xxx
  const p = pathname || ""
  const isParentPortal = p === "/parent" || p.startsWith("/parent/")
  // 学生端同样有自己的手机外壳（底栏 4 项），不要再包后台侧边栏与带 transform 的转场动画
  const isStudentPortal = p === "/my" || p.startsWith("/my/")
  // 幻灯片（全屏覆盖层）不能包 ThemeRouteTransition：那层 transform 会给 position:fixed
  // 造新包含块，覆盖层于是按整页高度（实测 2870px）而不是 1080 视口计算，
  // 海报被推到屏幕外，看起来就是「一片灰」。
  // 老师端也有自己的手机外壳（2026-12-08）：底栏四项 + 顶栏，不能再套后台侧边栏
  const isTeacherPortal = p === "/teacher-workspace" || p.startsWith("/teacher-workspace/")
  // 管理员/老师精简版：自带顶栏，不套后台侧边栏
  const isSimplePortal = p === "/simple" || p.startsWith("/simple/")
  // 老师端：手机用老师自己的外壳（顶栏+底栏），电脑照旧套后台侧栏（2026-12-10 老板要求）
  const isDesktop = useIsDesktop()
  const isFullscreenRoute = p === "/dashboard/slideshow"
  // 咖啡馆点单页：本来就是给扫码的人用的（免登录，没有侧栏）；
  // 但后台账号自己点开时要能看到侧栏，不然从菜单过去像掉出后台（2026-12-15 老板说三个页面都没侧栏）
  const [hasSession, setHasSession] = useState(false)
  useEffect(() => { setHasSession(hasStoredSession()) }, [])
  const isPublicPath = PUBLIC_PATHS.some((x) => p === x || p.startsWith(x + "/"))
  const isPublic = isPublicPath && !(p === "/cafe" && hasSession)

  // 未登录 → 回登录页（免登录页除外）。不加这段，67 个页面不登录也能看遍后台骨架。
  const [sessionReady, setSessionReady] = useState(false)
  const redirected = useRef(false)
  useEffect(() => {
    if (isPublic) {
      setSessionReady(true)
      return
    }
    if (hasStoredSession()) {
      setSessionReady(true)
      return
    }
    if (!redirected.current) {
      redirected.current = true
      const next = p && p !== "/" ? `?next=${encodeURIComponent(p)}` : ""
      router.replace(`/login${next}`)
    }
  }, [isPublic, p, router])

  // 开发环境 fallback — auth 未就绪或未登录时显示 admin 侧边栏
  const role = userProfile?.role || ""
  const name = userProfile?.name || user?.name || ""

  return (
    <>
      <Suspense fallback={<LoadingShell />}>
        {isPublic ? (
          children
        ) : !sessionReady ? (
          <LoadingShell />
        ) : isParentPortal || isStudentPortal || isSimplePortal || (isTeacherPortal && !isDesktop) ? (
          // 家长门户不要包 ThemeRouteTransition：
          // 那层动画带 transform（translateY + scale），会给 fixed/100dvh 造出新的包含块，
          // 底栏因此被顶下去 6-8px，要滑一下才看得到（2026-12-07 老板为这事骂过三次）。
          children
        ) : (
          <AppShellWrapper role={role} name={name}>
            {isFullscreenRoute ? children : <ThemeRouteTransition>{children}</ThemeRouteTransition>}
          </AppShellWrapper>
        )}
      </Suspense>
      <Toaster
        position="top-right"
        richColors
        closeButton
        toastOptions={{
          duration: 3000,
        }}
      />
    </>
  )
}
