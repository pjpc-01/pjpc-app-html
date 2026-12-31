"use client"

import Link from "next/link"
import { useRouter } from "next/navigation"
import { ArrowLeft, LogOut } from "lucide-react"
import { useAuth } from "@/contexts/pocketbase-auth-context"
import { useLanguage } from "@/contexts/language-context"

/**
 * 精简版外壳：不显示侧边栏 / 底栏，只留一条顶栏（返回精简首页 + 右上角用户 + 完整版切换）。
 * 管理员、老师共用。
 */
export default function SimpleShell({
  fullHref,
  children,
}: {
  fullHref: string
  children: React.ReactNode
}) {
  const { t } = useLanguage()
  const { user, logout } = useAuth()
  const router = useRouter()

  const name = user?.name || user?.email || ""
  const initial = String(name).trim().charAt(0).toUpperCase() || "U"

  const exitSimple = () => {
    try { localStorage.removeItem("pjpc_simple_mode") } catch {}
    router.push(fullHref)
  }

  const handleLogout = async () => {
    try { await logout() } catch {}
    try { localStorage.removeItem("pjpc_simple_mode") } catch {}
    router.push("/login")
  }

  return (
    <div className="min-h-[100dvh] bg-[var(--portal-bg,#fffaf0)]">
      <header className="sticky top-0 z-20 border-b border-neutral-200/70 bg-white/90 backdrop-blur">
        <div className="mx-auto flex h-12 max-w-6xl items-center justify-between gap-2 px-3 sm:px-5">
          <Link href="/simple" className="flex shrink-0 items-center gap-1 text-[13px] font-medium text-neutral-600 active:text-neutral-900">
            <ArrowLeft className="h-4 w-4" />
            {t("精简版")}
          </Link>

          <div className="flex min-w-0 items-center gap-1.5">
            <button
              type="button"
              onClick={exitSimple}
              className="shrink-0 rounded-full border border-neutral-200 bg-white px-2.5 py-1 text-[11.5px] font-medium text-neutral-700 active:bg-neutral-100"
            >
              {t("完整版")}
            </button>
            <span className="max-w-[90px] truncate text-[11.5px] text-neutral-600 sm:max-w-[160px] sm:text-[12px]" title={name}>
              {name}
            </span>
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-neutral-900 text-[11px] font-medium text-white" title={name}>
              {initial}
            </span>
            <button
              type="button"
              onClick={handleLogout}
              title={t("退出登录")}
              className="shrink-0 rounded-full p-1.5 text-neutral-400 active:bg-neutral-100"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-6xl px-3 pb-10 pt-4 sm:px-5">
        {children}
      </main>
    </div>
  )
}
