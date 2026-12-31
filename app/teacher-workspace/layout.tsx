"use client"

import Link from "next/link"
import { usePathname, useRouter } from "next/navigation"
import { useEffect, useState } from "react"
import {
  Home, Users, FileEdit, Trophy, X, LogOut, Bell, ChevronRight, Settings, LayoutGrid,
  CalendarCheck, Megaphone, MessageSquare, Wallet, BookOpen, Coffee, UserCheck,
} from "lucide-react"
import { useAuth } from "@/contexts/pocketbase-auth-context"
import { useLanguage } from "@/contexts/language-context"
import { useCurrentTeacher } from "@/hooks/useCurrentTeacher"
import { useIsDesktop } from "@/hooks/useIsDesktop"
import SimpleShell from "@/components/layouts/SimpleShell"

/**
 * 老师端手机外壳（2026-12-08）
 *
 * 跟家长端 / 学生端同一套写法：h-[100dvh] flex、header shrink-0、main min-h-0 flex-1 overflow-y-auto、
 * 底栏 shrink-0 —— 不用 position:fixed，避免被带 transform 的祖先撑错（幻灯片那次踩过）。
 * 底栏四项：工作台 / 学生 / 日志 / 积分。
 */

const TABS = [
  { href: "/teacher-workspace", label: "工作台", icon: Home },
  { href: "/teacher-workspace/students", label: "学生", icon: Users },
  { href: "/teacher-workspace/daily-logs", label: "日志", icon: FileEdit },
  { href: "/points", label: "积分", icon: Trophy },
]

const DRAWER = [
  { href: "/teacher-workspace/roll-call", label: "点名", icon: UserCheck },
  { href: "/teacher-workspace/cafe", label: "咖啡馆", icon: Coffee },
  { href: "/teacher-workspace/attendance", label: "我的出勤", icon: CalendarCheck },
  { href: "/teacher-workspace/leave", label: "请假", icon: BookOpen },
  { href: "/activities", label: "活动照片", icon: Megaphone },
  { href: "/parent-messages", label: "家长消息", icon: MessageSquare },
  { href: "/teacher-workspace/claim", label: "报销单", icon: Wallet },
  { href: "/my/settings", label: "设置", icon: Settings },
]

export default function TeacherWorkspaceLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname()
  const router = useRouter()
  const { t } = useLanguage()
  const { user, logout } = useAuth()
  const { teacher } = useCurrentTeacher()
  const [drawerOpen, setDrawerOpen] = useState(false)
  const [pending, setPending] = useState(0)
  const [simpleMode, setSimpleMode] = useState(false)
  // 电脑（≥1024px）不再套手机外壳：交回后台布局，侧栏照旧
  const isDesktop = useIsDesktop()

  useEffect(() => {
    const read = () => {
      try { setSimpleMode(localStorage.getItem("pjpc_simple_mode") === "1") } catch { setSimpleMode(false) }
    }
    read()
    window.addEventListener("storage", read)
    return () => window.removeEventListener("storage", read)
  }, [pathname])

  useEffect(() => {
    fetch("/api/teacher/today", { cache: "no-store" })
      .then((r) => r.json())
      .then((d) => { if (d?.success) setPending(Number(d.pending_grading || 0)) })
      .catch(() => {})
  }, [pathname])

  async function handleLogout() {
    try { await logout() } catch { /* 没登录也要能回首页 */ }
    router.push("/")
  }

  const name = teacher?.name || user?.name || ""
  const initial = String(name).trim().charAt(0) || "T"

  // 电脑：交回后台布局（侧栏 + AppShell 的 padding），内容限宽免得拉太宽
  if (isDesktop) return <div className="mx-auto w-full max-w-6xl">{children}</div>
  if (simpleMode) return <SimpleShell fullHref="/teacher-workspace">{children}</SimpleShell>

  return (
    <div className="flex h-[100dvh] flex-col overflow-hidden bg-[var(--portal-bg,#fffaf0)]">
      {/* 顶栏 */}
      <header className="z-20 flex shrink-0 items-center justify-between gap-3 border-b border-neutral-200/70 bg-white/85 px-4 py-2.5 backdrop-blur">
        <div className="flex min-w-0 items-center gap-2">
          <span className="text-[15px] font-semibold text-neutral-900">PJPC</span>
          <span className="truncate text-[12px] text-neutral-400">{t("温馨小屋")}</span>
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          <Link href="/simple" onClick={() => { try { localStorage.setItem("pjpc_simple_mode", "1") } catch {} }} className="rounded-full border border-neutral-200 px-2.5 py-1 text-[11px] text-neutral-600 active:bg-neutral-100">
            {t("精简版")}
          </Link>
          <Link href="/parent-messages" className="relative rounded-full p-2 text-neutral-500 active:bg-neutral-100">
            <Bell className="h-[18px] w-[18px]" strokeWidth={1.8} />
            {pending > 0 && (
              <span className="absolute right-1 top-1 min-w-[15px] rounded-full bg-red-500 px-1 text-center text-[9px] leading-[15px] text-white">
                {pending > 99 ? "99+" : pending}
              </span>
            )}
          </Link>
          <button
            type="button"
            onClick={() => setDrawerOpen(true)}
            className="flex h-8 w-8 items-center justify-center rounded-full bg-neutral-900 text-[12.5px] font-medium text-white"
          >
            {initial}
          </button>
        </div>
      </header>

      {/* 内容 */}
      <main className="min-h-0 flex-1 overflow-y-auto px-4 pb-6">{children}</main>

      {/* 底栏 */}
      <nav className="grid shrink-0 grid-cols-4 border-t border-neutral-200/70 bg-white/90 pb-[env(safe-area-inset-bottom)] backdrop-blur">
        {TABS.map((x) => {
          const active = pathname === x.href || (x.href !== "/teacher-workspace" && pathname.startsWith(x.href))
          const Icon = x.icon
          return (
            <Link
              key={x.href}
              href={x.href}
              className={"flex flex-col items-center gap-0.5 py-2 text-[10.5px] " + (active ? "text-neutral-900" : "text-neutral-400")}
            >
              <Icon className="h-[19px] w-[19px]" strokeWidth={active ? 2.2 : 1.7} />
              {t(x.label)}
            </Link>
          )
        })}
      </nav>

      {/* 侧栏 */}
      {drawerOpen && (
        <div className="fixed inset-0 z-50 flex justify-end bg-black/30" onClick={() => setDrawerOpen(false)}>
          <div className="h-full w-[78%] max-w-[320px] overflow-y-auto bg-white p-4" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-start justify-between">
              <div className="min-w-0">
                <div className="truncate text-[14.5px] font-semibold text-neutral-900">{name || t("老师")}</div>
                <div className="mt-0.5 text-[11.5px] text-neutral-400">{(teacher as any)?.center || user?.email || ""}</div>
              </div>
              <button type="button" onClick={() => setDrawerOpen(false)} className="rounded-full p-1 text-neutral-400">
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-3 divide-y divide-neutral-100">
              {DRAWER.map((x) => {
                const Icon = x.icon
                return (
                  <Link key={x.href} href={x.href} onClick={() => setDrawerOpen(false)} className="flex items-center justify-between py-3">
                    <span className="flex items-center gap-2 text-[13px] text-neutral-800">
                      <Icon className="h-4 w-4 text-neutral-400" strokeWidth={1.8} />
                      {t(x.label)}
                    </span>
                    <ChevronRight className="h-4 w-4 text-neutral-300" />
                  </Link>
                )
              })}
            </div>

            <button type="button" onClick={handleLogout} className="mt-4 flex w-full items-center justify-center gap-1.5 rounded-xl bg-neutral-100 py-2.5 text-[13px] text-neutral-700 active:bg-neutral-200">
              <LogOut className="h-4 w-4" />
              {t("退出登录")}
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
