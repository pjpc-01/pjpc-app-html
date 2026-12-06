"use client"

import Link from "next/link"
import React from "react"
import { CreditCard, CalendarDays, ClipboardList, FileText, Bell, Hand, CalendarClock, CalendarCheck } from "lucide-react"
import { useParentChild } from "@/hooks/useParentChild"
import { ChildSwitcher } from "@/components/parent/ChildSwitcher"
import { useLanguage } from "@/contexts/language-context"
import { formatGrade } from "@/lib/utils"

/**
 * 家长首页（2026-12-05）
 * 您好 + 当前孩子 + 切换条（多孩子才出现）+ 7 个方块。
 * 库里 65 个家长有 2 个以上孩子，切换条选的孩子在所有页面通用（存 localStorage）。
 */

const TILES = [
  { href: "/parent/payments", label: "缴费", icon: CreditCard },
  { href: "/parent/attendance", label: "出勤", icon: CalendarDays },
  { href: "/parent/grades", label: "成绩", icon: ClipboardList },
  { href: "/parent/dailylogs", label: "每日日志", icon: FileText },
  { href: "/parent/calendar", label: "日历", icon: CalendarClock },
  { href: "/parent/activities", label: "活动报名", icon: CalendarCheck },
  { href: "__sheet__", label: "通知", icon: Bell },
  { href: "/parent/leave", label: "请假", icon: Hand },
]

export default function ParentHomePage() {
  const { kids, kid, select, multi, loading, error } = useParentChild()
  const { t } = useLanguage()

  return (
    <div className="pb-6">
      {loading ? (
        <div className="space-y-3 pt-4">
          <div className="h-4 w-24 animate-pulse rounded bg-neutral-200/70" />
          <div className="h-7 w-40 animate-pulse rounded bg-neutral-200/70" />
          <div className="mt-6 grid grid-cols-3 gap-3">
            {Array.from({ length: 6 }).map((_, i) => (
              <div key={i} className="h-[86px] animate-pulse rounded-2xl bg-neutral-200/50" />
            ))}
          </div>
        </div>
      ) : error ? (
        <div className="pt-6 text-[14px] text-neutral-600">{error}</div>
      ) : (
        <>
          <div className="pt-4">
            <div className="text-[14px] text-neutral-500">{t("您好")}</div>
            <div className="mt-0.5 text-[22px] font-semibold tracking-tight text-neutral-900">
              {kid?.name || t("家长")}
            </div>
            <div className="mt-1 text-[12.5px] text-neutral-500">
              {[formatGrade(kid?.grade || ""), kid?.school, kid?.status === "active" ? "在读" : ""]
                .filter(Boolean)
                .join(" · ")}
            </div>
          </div>

          {multi && <ChildSwitcher kids={kids} current={kid?.id} onSelect={select} />}

          <div className="mt-6 grid grid-cols-3 gap-3">
            {TILES.map((x) => {
              const Icon = x.icon
              const cls = "flex flex-col items-center justify-center gap-2 rounded-2xl bg-white py-4 ring-1 ring-neutral-200/70 active:bg-neutral-50"
              const inner = (
                <>
                  <Icon className="h-6 w-6 text-neutral-700" strokeWidth={1.6} />
                  <span className="text-[12.5px] text-neutral-800">{t(x.label)}</span>
                </>
              )
              // 「通知」跟右上角铃铛是同一个弹窗，不再另开页面
              if (x.href === "__sheet__") {
                return (
                  <button
                    key={x.label}
                    type="button"
                    onClick={() => window.dispatchEvent(new Event("pjpc:open-sheet"))}
                    className={cls}
                  >
                    {inner}
                  </button>
                )
              }
              return (
                <Link key={x.href} href={x.href} className={cls}>
                  {inner}
                </Link>
              )
            })}
          </div>
        </>
      )}
    </div>
  )
}
