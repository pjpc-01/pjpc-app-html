"use client"

import { useEffect } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import {
  BookOpen,
  CalendarCheck,
  ClipboardCheck,
  Coffee,
  DollarSign,
  FileEdit,
  LayoutGrid,
  MessageSquare,
  Star,
  UserCheck,
  Users,
  Wallet,
} from "lucide-react"
import { useAuth } from "@/contexts/pocketbase-auth-context"
import { useLanguage } from "@/contexts/language-context"

const ADMIN_TILES = [
  { href: "/attendance", label: "考勤", icon: ClipboardCheck },
  { href: "/teacher-attendance-reports", label: "老师请假", icon: CalendarCheck },
  { href: "/student-management", label: "学生管理", icon: Users },
  { href: "/student-leave", label: "学生请假", icon: FileEdit },
  { href: "/points", label: "积分", icon: Star },
  { href: "/finance/parent-payments", label: "收费", icon: Wallet },
  { href: "/finance/overview", label: "财务", icon: DollarSign },
  { href: "/parent-messages", label: "消息", icon: MessageSquare },
]

const TEACHER_TILES = [
  { href: "/teacher-workspace/roll-call", label: "点名", icon: UserCheck },
  { href: "/teacher-workspace/students", label: "我的学生", icon: Users },
  { href: "/teacher-workspace/courses", label: "我的课程", icon: BookOpen },
  { href: "/teacher-workspace/attendance", label: "我的出勤", icon: CalendarCheck },
  { href: "/teacher-workspace/leave", label: "请假", icon: CalendarCheck },
  { href: "/teacher-workspace/claim", label: "报销单", icon: Wallet },
  { href: "/teacher-workspace/cafe", label: "咖啡馆", icon: Coffee },
  { href: "/teacher-workspace/daily-logs", label: "每日日志", icon: FileEdit },
]

export default function SimplePortalPage() {
  const { t } = useLanguage()
  const { user, userProfile, loading } = useAuth()
  const router = useRouter()
  const role = userProfile?.role || ""
  const isTeacher = role === "teacher"
  const isAdmin = role === "admin" || role === "office_admin"

  useEffect(() => {
    if (loading || !userProfile) return
    if (role === "parent") router.replace("/parent/dashboard")
    else if (role === "student") router.replace("/my")
    else if (!isTeacher && !isAdmin) router.replace("/")
  }, [loading, userProfile, role, isTeacher, isAdmin, router])

  useEffect(() => {
    try { localStorage.setItem("pjpc_simple_mode", "1") } catch {}
  }, [])

  if (loading || !userProfile) {
    return (
      <div className="flex min-h-[100dvh] items-center justify-center bg-[var(--portal-bg,#fffaf0)] text-sm text-neutral-400">
        {t("加载中…")}
      </div>
    )
  }

  if (!isTeacher && !isAdmin) return null

  const tiles = isTeacher ? TEACHER_TILES : ADMIN_TILES
  const fullHref = isTeacher ? "/teacher-workspace" : "/"
  const roleLabel = isTeacher ? t("老师") : t("管理员")

  return (
    <div className="min-h-[100dvh] bg-[var(--portal-bg,#fffaf0)]">
      <header className="sticky top-0 z-20 border-b border-neutral-200/70 bg-white/90 backdrop-blur">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-3 px-4 py-3">
          <div className="flex min-w-0 items-center gap-2.5">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-neutral-900 text-white">
              <LayoutGrid className="h-4 w-4" />
            </span>
            <p className="min-w-0 truncate text-[15px] font-semibold text-neutral-900">
              {t("精简版")} · {roleLabel}
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <Link
              href={fullHref}
              onClick={() => { try { localStorage.removeItem("pjpc_simple_mode") } catch {} }}
              className="rounded-full border border-neutral-200 bg-white px-3 py-1.5 text-[12px] font-medium text-neutral-700 active:bg-neutral-100"
            >
              {t("完整版")}
            </Link>
            <span className="hidden max-w-[120px] truncate text-[12px] text-neutral-600 sm:block" title={userProfile?.name || user?.name || ""}>
              {userProfile?.name || user?.name || ""}
            </span>
            <span className="flex h-8 w-8 items-center justify-center rounded-full bg-neutral-900 text-[12px] font-medium text-white">
              {String(userProfile?.name || user?.name || "U").trim().charAt(0).toUpperCase()}
            </span>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-4 pb-10 pt-5">
        <h2 className="text-[13px] font-medium text-neutral-500">{t("常用功能")}</h2>
        <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
          {tiles.map((x) => {
            const Icon = x.icon
            return (
              <Link
                key={x.href}
                href={x.href}
                className="flex min-h-[88px] items-center gap-3 rounded-2xl border border-neutral-200/80 bg-white p-4 transition-shadow hover:shadow-sm active:bg-neutral-50"
              >
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-neutral-100 text-neutral-700">
                  <Icon className="h-5 w-5" strokeWidth={1.8} />
                </span>
                <span className="min-w-0 text-[13.5px] font-medium leading-tight text-neutral-900">{t(x.label)}</span>
              </Link>
            )
          })}
        </div>
      </main>
    </div>
  )
}
