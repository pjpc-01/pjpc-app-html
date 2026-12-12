"use client"

import Link from "next/link"
import { usePathname, useRouter } from "next/navigation"
import { useEffect, useState } from "react"
import {
  Home, CalendarDays, BookOpen, Trophy, X, LogOut, Bell, ChevronRight, Settings,
  Target, Award, Star, Megaphone, CalendarCheck, FileText, MessageSquarePlus, GraduationCap,
} from "lucide-react"
import { useAuth } from "@/contexts/pocketbase-auth-context"
import { useLanguage } from "@/contexts/language-context"

/**
 * 学生端外壳（2026-12-06）
 *
 * 学生 90% 用手机，以前用的是后台那套侧边栏 + 抽屉，手机上要一直滑。
 * 这里照家长门户的做法：顶栏（LOGO + 铃铛 + 头像）+ 中间可滚 + 底栏 4 项常驻。
 *
 * ⚠️ 外壳必须自己撑满 100dvh 且不能被带 transform 的动画容器包住 ——
 * 家长端为这个 bug（底栏被顶下去 8px，要滑才看得到）修过三次。
 */
const TABS = [
  { href: "/my", label: "首页", icon: Home },
  { href: "/my/timetable", label: "课表", icon: CalendarDays },
  { href: "/my/homework", label: "作业", icon: BookOpen },
  { href: "/my/points", label: "积分", icon: Trophy },
]

const DRAWER_LINKS = [
  { href: "/my/codex", label: "我的学情", icon: Target },
  { href: "/my/achievements", label: "我的成就", icon: Award },
  { href: "/my/contribution", label: "我的贡献", icon: Star },
  { href: "/my/attendance", label: "我的出勤", icon: CalendarCheck },
  { href: "/my/notices", label: "公告", icon: Megaphone },
  { href: "/my/leave", label: "请假", icon: CalendarCheck },
  { href: "/my/grades", label: "我的成绩", icon: GraduationCap },
  { href: "/my/reports", label: "我的报告", icon: FileText },
  { href: "/my/activities", label: "我的活动", icon: CalendarDays },
  { href: "/my/suggestions", label: "我的建议", icon: MessageSquarePlus },
]

function initials(name: string) {
  const raw = String(name || "").trim()
  if (!raw) return "·"
  if (/[\u4e00-\u9fa5]/.test(raw)) return raw.replace(/[^\u4e00-\u9fa5]/g, "").slice(-2)
  const parts = raw.split(/\s+/).filter(Boolean)
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase()
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase()
}

export default function MyLayout({ children }: { children: React.ReactNode }) {
  const { t } = useLanguage()
  const pathname = usePathname()
  const router = useRouter()
  const { userProfile, user, logout } = useAuth()
  const [open, setOpen] = useState(false)
  const [unread, setUnread] = useState(0)

  const name = userProfile?.name || user?.name || ""

  useEffect(() => {
    let alive = true
    fetch("/api/notifications?limit=1", { cache: "no-store" })
      .then((r) => r.json())
      .then((d) => alive && setUnread(Number(d?.unread || 0)))
      .catch(() => {})
    return () => { alive = false }
  }, [pathname])

  const active = (href: string) => (href === "/my" ? pathname === "/my" : pathname === href || pathname.startsWith(href + "/"))

  return (
    <div className="flex h-[100dvh] flex-col overflow-hidden" style={{ background: "hsl(var(--background))" }}>
      <header className="shrink-0" style={{ background: "hsl(var(--background))" }}>
        <div className="relative mx-auto flex h-14 max-w-md items-center justify-between px-5">
          <Link href="/my" className="flex items-center gap-2">
            <img src="/logo-house.png" alt="" className="h-8 w-8 object-contain" />
            <span className="text-[15px] font-semibold tracking-[0.2px] text-neutral-900">{t("PJPC 温馨小屋")}</span>
          </Link>
          <div className="flex items-center gap-2">
            {/* 铃铛指向「通知」（个人通知 + 公告），以前指 /my/notices 只有公告，
                角标数的是通知 → 点进去一条都看不到，永远清不掉 */}
            <Link
              href="/my/notifications"
              aria-label={t("通知")}
              className="relative flex h-9 w-9 items-center justify-center rounded-full bg-white text-neutral-600 ring-1 ring-neutral-200"
            >
              <Bell className="h-[18px] w-[18px]" strokeWidth={1.8} />
              {unread > 0 && (
                <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-rose-500 px-1 text-[9px] font-semibold leading-none text-white">
                  {unread > 99 ? "99+" : unread}
                </span>
              )}
            </Link>
            <button
              type="button"
              onClick={() => setOpen(true)}
              aria-label={t("打开菜单")}
              className="flex h-9 w-9 items-center justify-center rounded-full bg-white text-[12px] font-semibold text-neutral-700 ring-1 ring-neutral-200"
            >
              {initials(name)}
            </button>
          </div>
        </div>
      </header>

      <main className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
        <div className="mx-auto flex min-h-full w-full max-w-md flex-col px-4 pb-6 pt-1">{children}</div>
      </main>

      <nav
        className="shrink-0 border-t border-neutral-200/70"
        style={{ paddingBottom: "env(safe-area-inset-bottom)", background: "hsl(var(--card))" }}
      >
        <div className="mx-auto grid max-w-md grid-cols-4">
          {TABS.map((tab) => {
            const Icon = tab.icon
            const on = active(tab.href)
            return (
              <Link key={tab.href} href={tab.href}>
                <span
                  className={
                    "flex flex-col items-center justify-center gap-1 pb-2 pt-2 text-[11px] " +
                    (on ? "font-semibold" : "text-neutral-400")
                  }
                  style={on ? { color: "hsl(var(--primary))" } : undefined}
                >
                  <Icon className="h-5 w-5" />
                  {tab.label}
                </span>
              </Link>
            )
          })}
        </div>
      </nav>

      {open && (
        <div className="fixed inset-0 z-50">
          <div className="absolute inset-0 bg-black/30" onClick={() => setOpen(false)} />
          <div className="absolute left-0 top-0 h-full w-[78%] max-w-xs bg-white shadow-xl">
            <div className="flex items-center justify-between px-5 pb-4 pt-5">
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-full bg-neutral-100 text-[13px] font-semibold text-neutral-700">
                  {initials(name)}
                </div>
                <div className="min-w-0">
                  <div className="truncate text-[15px] font-medium text-neutral-900">{name || t("学生")}</div>
                  <div className="text-[12px] text-neutral-500">{t("学生")}</div>
                </div>
              </div>
              <button type="button" onClick={() => setOpen(false)} aria-label={t("关闭")}>
                <X className="h-5 w-5 text-neutral-400" />
              </button>
            </div>

            <div className="mt-2 border-t border-neutral-100">
              {DRAWER_LINKS.map((l) => {
                const Icon = l.icon
                return (
                  <Link
                    key={l.href}
                    href={l.href}
                    onClick={() => setOpen(false)}
                    className="flex items-center justify-between px-5 py-3 text-[14px] text-neutral-800 active:bg-neutral-50"
                  >
                    <span className="flex items-center gap-3">
                      <Icon className="h-4 w-4 text-neutral-400" />
                      {l.label}
                    </span>
                    <ChevronRight className="h-4 w-4 text-neutral-300" />
                  </Link>
                )
              })}
            </div>

            <div className="mt-2 border-t border-neutral-100">
              <Link
                href="/my/settings"
                onClick={() => setOpen(false)}
                className="flex items-center justify-between px-5 py-3 text-[14px] text-neutral-800 active:bg-neutral-50"
              >
                <span className="flex items-center gap-3">
                  <Settings className="h-4 w-4 text-neutral-400" />
                  {t("设置")}
                </span>
                <ChevronRight className="h-4 w-4 text-neutral-300" />
              </Link>
              <button
                type="button"
                onClick={async () => { setOpen(false); await logout(); router.replace("/login") }}
                className="flex w-full items-center gap-3 px-5 py-3 text-[14px] text-neutral-500"
              >
                <LogOut className="h-4 w-4" />
                {t("退出登录")}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
