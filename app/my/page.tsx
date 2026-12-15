"use client"

/**
 * 学生首页（2026-12-05 简化）
 *
 * 以前：两张卡片 + 三个大数字 + 今天课程 + 一排链接，手机上要滑半天。
 * 现在：一行身份、一行三个数字、下面 8 个方块。点进去各是一页。
 */
import { useState } from "react"
import Link from "next/link"
import { useLanguage } from "@/contexts/language-context"
import { useStudentHome } from "@/hooks/useStudentHome"
import { useMemo } from "react"
import { formatGrade } from "@/lib/utils"
import { isCourseOnly } from "@/lib/enrollment"
import { CalendarDays, Target, Megaphone, CalendarCheck, FileText, Award, AlertCircle, Smartphone, ListChecks, GraduationCap, Coffee } from "lucide-react"

const TILES = [
  { href: "/my/attendance", label: "出勤", icon: CalendarCheck },
  { href: "/my/codex", label: "学情", icon: Target },
  { href: "/my/notices", label: "公告", icon: Megaphone },
  { href: "/my/phone", label: "交手机", icon: Smartphone },
  { href: "/my/plan", label: "我的计划", icon: ListChecks },
  { href: "/my/leave", label: "请假", icon: CalendarCheck },
  { href: "/my/grades", label: "成绩", icon: GraduationCap },
  { href: "/my/reports", label: "报告", icon: FileText },
  { href: "/my/activities", label: "活动", icon: CalendarDays },
  { href: "/my/cafe", label: "咖啡馆", icon: Coffee },
  { href: "/my/achievements", label: "成就", icon: Award },
  // 设置只在头像抽屉（跟家长端同一口径），首页不重复摆
]

function initials(name: string) {
  const raw = String(name || "").trim()
  if (!raw) return "·"
  if (/[\u4e00-\u9fa5]/.test(raw)) return raw.replace(/[^\u4e00-\u9fa5]/g, "").slice(-2)
  const p = raw.split(/\s+/)
  return p.length === 1 ? p[0].slice(0, 2).toUpperCase() : (p[0][0] + p[p.length - 1][0]).toUpperCase()
}

export default function MyPage() {
  const { t } = useLanguage()
  const { data, loading, error, reload } = useStudentHome()
  const [bannerClosed, setBannerClosed] = useState(false)
  // 只上拳课（MMA）的同学不用交手机 → 首页不放「交手机」这一格
  const tiles = useMemo(() => TILES.filter((x) => x.href !== "/my/phone" || !isCourseOnly(data?.student)), [data?.student])

  const dismissBanner = async () => {
    setBannerClosed(true)
    try {
      await fetch("/api/achievements", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "mark_seen" }),
      })
    } catch { /* 关掉就算了 */ }
  }

  // 2026-12-07：照家长端 —— 不套 PageLayout（外壳已有顶栏），页面自己排
  // 不能写 mx-auto / max-w-md：外层是 flex-col，auto 左右边距会让这一块缩成内容宽，
  // 方块从 108px 缩到 79px，图标看起来就比家长端小一号（老板看出来的就是这个）。
  const shell = (inner: React.ReactNode) => (
    <div className="w-full pt-3">{inner}</div>
  )

  if (loading) return shell(<div className="py-10 text-center text-[13px] text-neutral-400">{t("加载中...")}</div>)

  if (error || !data) {
    return shell(
      <div className="py-10 text-center">
        <p className="flex items-center justify-center gap-2 text-[13px] text-rose-600">
          <AlertCircle className="h-4 w-4" />{error || t("加载失败")}
        </p>
        <button onClick={reload} className="mt-3 rounded-xl px-3 py-1.5 text-[12.5px] ring-1 ring-neutral-300">
          {t("重新加载")}
        </button>
      </div>
    )
  }

  const s = data.student
  const fresh: any[] = (data as any)?.achievements?.fresh || []

  return shell(
    <>
      {fresh.length > 0 && !bannerClosed && (
        <div className="mb-4 rounded-2xl bg-amber-50 px-4 py-3 ring-1 ring-amber-200">
          <div className="text-[13px] font-medium text-amber-900">{t("你解锁了新成就")}</div>
          <div className="mt-1 text-[12.5px] text-amber-800">
            {fresh.map((a: any) => `${a.icon || ""} ${t(a.name)}`).join("　")}
          </div>
          <div className="mt-2 flex gap-2">
            <Link href="/my/achievements" className="rounded-lg bg-amber-600 px-2.5 py-1 text-[11.5px] font-medium text-white">
              {t("去设称号")}
            </Link>
            <button onClick={dismissBanner} className="rounded-lg bg-white px-2.5 py-1 text-[11.5px] text-amber-800 ring-1 ring-amber-300">
              {t("知道了")}
            </button>
          </div>
        </div>
      )}

      {/* 学生卡（2026-12-15 老板：student card 要放首页） */}
      <div className="rounded-3xl bg-white p-4 ring-1 ring-neutral-200/70">
        <div className="flex items-center gap-3">
          <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-neutral-900 text-[16px] font-semibold text-white">
            {initials(s?.name || "")}
          </div>
          <div className="min-w-0 flex-1">
            <div className="truncate text-[18px] font-semibold leading-tight text-neutral-900">{s?.name || "-"}</div>
            <div className="mt-1 text-[12.5px] text-neutral-500">
              {[formatGrade(s?.grade, s?.is_peralihan), s?.center].filter(Boolean).join(" · ")}
            </div>
          </div>
        </div>
        <div className="mt-3 flex items-center justify-between border-t border-dashed border-neutral-200 pt-2.5">
          <span className="text-[11px] tracking-wide text-neutral-400">{t("学号")}</span>
          <span className="text-[13.5px] font-semibold tabular-nums text-neutral-800">{s?.student_id || "—"}</span>
        </div>
      </div>

      <div className="mt-4 grid grid-cols-3 gap-2">
        {[
          { lab: t("总积分"), val: data.points?.total ?? 0 },
          { lab: t("本月"), val: data.points?.monthly ?? 0 },
          { lab: t("待交作业"), val: data.pending_homework ?? 0 },
        ].map((x) => (
          <div key={x.lab} className="rounded-2xl bg-white py-3 text-center ring-1 ring-neutral-200/70">
            <div className="text-[19px] font-semibold tabular-nums text-neutral-900">{x.val}</div>
            <div className="mt-0.5 text-[11px] text-neutral-500">{x.lab}</div>
          </div>
        ))}
      </div>

      <div className="mt-4 grid grid-cols-3 gap-2.5">
        {tiles.map((x) => {
          const Icon = x.icon
          return (
            <Link
              key={x.href}
              href={x.href}
              className="flex flex-col items-center justify-center gap-2 rounded-2xl bg-white py-4 ring-1 ring-neutral-200/70 active:bg-neutral-50"
            >
              <Icon className="h-6 w-6 text-neutral-700" strokeWidth={1.6} />
              <span className="text-[12.5px] text-neutral-800">{t(x.label)}</span>
            </Link>
          )
        })}
      </div>
    </>
  )
}
