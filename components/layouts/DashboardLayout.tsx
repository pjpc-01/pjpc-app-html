"use client"

import React, { Suspense } from "react"
import { Toaster } from "sonner"
import AppShell from "./AppShell"
import { usePathname } from "next/navigation"
import { useAuth } from "@/contexts/pocketbase-auth-context"
import { useLanguage } from "@/contexts/language-context"

interface DashboardLayoutProps {
  children: React.ReactNode
}

function LoadingShell() {
  const { t } = useLanguage()
  return (
    <div className="flex h-screen items-center justify-center bg-background">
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

export default function DashboardLayout({ children }: DashboardLayoutProps) {
  // 使用真实 auth context 替代硬编码 dev admin
  // parent 角色登录时自动切换到家长门户侧边栏
  const { userProfile, user, loading } = useAuth()
  // 家长门户自带顶部栏 + 底部 Tab，不需要管理后台侧边栏
  const pathname = usePathname()
  // ⚠️ 不能写 startsWith("/parent")：管理端的 /parent-management（家长管理）
  // 也以 /parent 开头，会被当成家长门户 → 整页没有侧边栏和导航。
  // 只认家长门户自己的路由：/parent 与 /parent/xxx
  const p = pathname || ""
  const isParentPortal = p === "/parent" || p.startsWith("/parent/")

  // 开发环境 fallback — auth 未就绪或未登录时显示 admin 侧边栏
  const role = userProfile?.role || ""
  const name = userProfile?.name || user?.name || ""

  return (
    <>
      <Suspense fallback={<LoadingShell />}>
        {isParentPortal ? (
          children
        ) : (
          <AppShellWrapper role={role} name={name}>
            {children}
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
