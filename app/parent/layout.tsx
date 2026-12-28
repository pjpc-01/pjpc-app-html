"use client"

import Link from "next/link"
import { usePathname, useRouter } from "next/navigation"
import { useEffect, useRef, useState } from "react"
import { Home, User, X, LogOut, Bell, MessageSquare, ChevronRight, Settings, HelpCircle } from "lucide-react"
import NotificationsPanel from "@/components/parent/NotificationsPanel"
import { useParentChild } from "@/hooks/useParentChild"
import { useAuth } from "@/contexts/pocketbase-auth-context"
import { setAppBadgeCount } from "@/lib/app-badge"
import { useLanguage } from "@/contexts/language-context";

/**
 * 家长端外壳（2026-12-05 简化）
 *
 * 以前的毛病：5 个 tab（首页/孩子/成绩/缴费/通知）+ 首页里又塞一堆按钮和 tab，同一件事三个入口。
 * 现在：底栏 4 个（首页 / 缴费 / 消息 / 我的），其余全收进「我的」抽屉；消息带未读角标。
 * 手机优先，桌面居中。
 */

// 底栏只放「首页 / 缴费 / 我的」。
// 消息不进底栏（老板 2026-12-07）：铃铛放账户右边，点开是弹窗。
const TABS = [
  { href: "/parent/dashboard", label: "首页", icon: Home },
  { href: "/parent/messages", label: "消息", icon: MessageSquare },
]

// 抽屉只留首页没有的：学生资料。
// 出勤/成绩/日志/活动/请假/缴费/通知 首页都有，再列一遍就是同一个东西两个入口。
const DRAWER_LINKS = [
  { href: "/parent/profile", label: "学生资料", icon: User },
]

const DRAWER_FOOTER = [
  { href: "/parent/settings", label: "设置", icon: Settings },
  { href: "/parent/help", label: "帮助", icon: HelpCircle },
]

function initials(name: string) {
  const raw = String(name || "").trim()
  if (!raw) return "·"
  // 中文名取最后两个字（名），英文名取首尾首字母
  if (/[\u4e00-\u9fa5]/.test(raw)) {
    const han = raw.replace(/[^\u4e00-\u9fa5]/g, "")
    return han.slice(-2)
  }
  const parts = raw.split(/\s+/).filter(Boolean)
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase()
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase()
}

export default function ParentLayout({ children }: { children: React.ReactNode }) {
  const { t } = useLanguage();
  const pathname = usePathname()
  const router = useRouter()
  const { kid } = useParentChild()
  const { logout } = useAuth()
  const [open, setOpen] = useState(false)
  const [sheet, setSheet] = useState(false)
  const bellRef = useRef<HTMLButtonElement | null>(null)
  const [unread, setUnread] = useState(0)
  const [chatUnread, setChatUnread] = useState(0)

  // 底栏「消息」的未读角标。家长端以前完全没有未读提示，消息到了也不知道
  useEffect(() => {
    let alive = true
    const load = async () => {
      try {
        const [rn, rm] = await Promise.all([
          fetch("/api/notifications?limit=1", { cache: "no-store" }).catch(() => null),
          fetch("/api/parent/messages", { cache: "no-store" }).catch(() => null),
        ])
        const dn = rn ? await rn.json().catch(() => null) : null
        const dm = rm ? await rm.json().catch(() => null) : null
        const chatUnread = Array.isArray(dm?.sessions)
          ? dm.sessions.reduce((sum: number, x: any) => sum + Number(x?.unread || 0), 0)
          : 0
        if (alive) {
          setUnread(Number(dn?.unread || 0))
          setChatUnread(chatUnread)
        }
      } catch { /* 静默 */ }
    }
    load()
    const onRead = () => load()
    window.addEventListener("pjpc:notif-read", onRead)
    const onOpenSheet = () => setSheet(true)
    window.addEventListener("pjpc:open-sheet", onOpenSheet)
    const timer = setInterval(load, 60000)
    return () => {
      alive = false
      clearInterval(timer)
      window.removeEventListener("pjpc:notif-read", onRead)
      window.removeEventListener("pjpc:open-sheet", onOpenSheet)
    }
  }, [pathname])

  useEffect(() => {
    void setAppBadgeCount(unread + chatUnread)
  }, [unread, chatUnread])

  useEffect(() => () => { void setAppBadgeCount(0) }, [])

  const active = (href: string) => pathname === href || pathname.startsWith(href + "/")

  return (
    // 主题：家长门户原来写死 #faf9f6 / neutral-*，换主题一点变化都没有（等于假开关）。
    // 外壳这几处改成读 CSS 变量，换主题至少底色、底栏选中色会跟着走。
    <div className="flex h-[100dvh] flex-col overflow-hidden" style={{ background: "hsl(var(--background))" }}>
      {/* 顶栏：只有头像，点开抽屉 */}
      <header className="shrink-0" style={{ background: "hsl(var(--background))" }}>
        <div className="relative mx-auto flex h-14 max-w-md items-center justify-between px-5">
          <Link href="/parent/dashboard" className="flex items-center gap-2">
            <img src="/logo-house.png" alt="" className="h-8 w-8 object-contain" />
            <span className="text-[15px] font-semibold tracking-[0.2px] text-neutral-900">{t("PJPC 温馨小屋")}</span>
          </Link>
          <div className="flex items-center gap-2">
            <button
              type="button"
              ref={bellRef}
              onClick={() => setSheet((v) => !v)}
              aria-label={t("通知")}
              className="relative flex h-9 w-9 items-center justify-center rounded-full bg-white text-neutral-600 ring-1 ring-neutral-200"
            >
              <Bell className="h-[18px] w-[18px]" strokeWidth={1.8} />
              {unread > 0 && (
                <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-rose-500 px-1 text-[9px] font-semibold leading-none text-white">
                  {unread > 99 ? "99+" : unread}
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={() => setOpen(true)}
              aria-label={t("打开菜单")}
              className="flex h-9 w-9 items-center justify-center rounded-full bg-white text-[12px] font-semibold text-neutral-700 ring-1 ring-neutral-200"
            >
              {initials(kid?.name || "")}
            </button>
          </div>
        </div>
      </header>

      <main className="min-h-0 flex-1 overflow-y-auto overscroll-contain"><div className="mx-auto flex min-h-full w-full max-w-md flex-col px-5 pb-6 pt-1">{children}</div></main>

      {/* 底部 3 项 */}
      <nav
        className="shrink-0 border-t border-neutral-200/70"
        style={{ paddingBottom: "env(safe-area-inset-bottom)", background: "hsl(var(--card))" }}
      >
        <div className="mx-auto grid max-w-md grid-cols-2">
          {TABS.map((tab) => {
            const Icon = tab.icon
            const on = active(tab.href)
            const isDrawerTab = tab.href === "/parent/profile"
            const inner = (
              <span
                className={
                  "flex flex-col items-center justify-center gap-1 pb-2 pt-2 text-[11px] " +
                  (on ? "font-semibold" : "text-neutral-400")
                }
                style={on ? { color: "hsl(var(--primary))" } : undefined}
              >
                <span className="relative">
                  <Icon className="h-5 w-5" />
                  {tab.href === "/parent/messages" && chatUnread > 0 && (
                    <span className="absolute -right-2 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-rose-500 px-1 text-[9px] font-semibold leading-none text-white">
                      {chatUnread > 99 ? "99+" : chatUnread}
                    </span>
                  )}

                </span>
                {tab.label}
              </span>
            )
            return isDrawerTab ? (
              <button key={tab.href} type="button" onClick={() => setOpen(true)}>
                {inner}
              </button>
            ) : (
              <Link key={tab.href} href={tab.href}>
                {inner}
              </Link>
            )
          })}
        </div>
      </nav>

      <NotificationsPanel open={sheet} onClose={() => setSheet(false)} anchorRef={bellRef} />

      {/* 抽屉 */}
      {open && (
        <div className="fixed inset-0 z-50">
          <div className="absolute inset-0 bg-black/30" onClick={() => setOpen(false)} />
          <div className="absolute left-0 top-0 h-full w-[78%] max-w-xs bg-white shadow-xl">
            <div className="flex items-center justify-between px-5 pb-4 pt-5">
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-full bg-neutral-100 text-[13px] font-semibold text-neutral-700">
                  {initials(kid?.name || "")}
                </div>
                <div>
                  <div className="text-[15px] font-medium text-neutral-900">{kid?.name || "家长"}</div>
                  <div className="text-[12px] text-neutral-500">{kid?.grade || ""}</div>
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
                    className="flex items-center justify-between px-5 py-3.5 text-[14px] text-neutral-800 active:bg-neutral-50"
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
              {DRAWER_FOOTER.map((l) => {
                const Icon = l.icon
                return (
                  <Link
                    key={l.href}
                    href={l.href}
                    onClick={() => setOpen(false)}
                    className="flex items-center justify-between px-5 py-3.5 text-[14px] text-neutral-800 active:bg-neutral-50"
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
              <button
                type="button"
                onClick={async () => { setOpen(false); await logout(); router.replace("/login") }}
                className="flex w-full items-center gap-3 px-5 py-3.5 text-[14px] text-neutral-500"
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
