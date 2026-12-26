"use client"

import Link from "next/link"
import React, { useEffect, useState } from "react"
import { CreditCard, CalendarDays, ClipboardList, FileText, Hand, CalendarClock, CalendarCheck, Table2, ListChecks, Smartphone, ChevronRight } from "lucide-react"
import { useParentChild } from "@/hooks/useParentChild"
import { ChildSwitcher } from "@/components/parent/ChildSwitcher"
import { useLanguage } from "@/contexts/language-context"
import { formatGrade } from "@/lib/utils"

/**
 * 家长首页（2026-12-05 建 / 2026-12 加「今天」卡片）
 *
 * 老板口径：打开 App 第一眼要知道今天有没有课、几点、有没有停课、下一张账单几时到期，
 * 不要点五次才拼出来。所以顶部一块「今天」，下面才是九宫格入口。
 * 数据：GET /api/parent/today?studentId=（课表复用 lib/timetable-week，账单复用发票+收款余额）。
 */

const TILES = [
  { href: "/parent/payments", label: "缴费", icon: CreditCard },
  { href: "/parent/attendance", label: "出勤", icon: CalendarDays },
  { href: "/parent/grades", label: "成绩", icon: ClipboardList },
  { href: "/parent/reports", label: "报告", icon: FileText },
  { href: "/parent/dailylogs", label: "每日日志", icon: FileText },
  { href: "/parent/timetable", label: "时间表", icon: Table2 },
  { href: "/parent/calendar", label: "日历", icon: CalendarClock },
  { href: "/parent/activities", label: "活动报名", icon: CalendarCheck },
  { href: "/parent/plan", label: "学习计划", icon: ListChecks },
  { href: "/parent/leave", label: "请假", icon: Hand },
]

type TodayData = {
  success?: boolean
  today?: { date: string; weekday_zh: string }
  classes?: { subject?: string; course_name?: string; start_time?: string; end_time?: string; room?: string; teacher_name?: string }[]
  closure?: { name: string; typeLabel: string } | null
  attendance?: { status: string; in: string; out: string } | null
  nextDue?: { invoiceNumber: string; period: string; due: number; dueDate: string; overdue: boolean } | null
}

const money = (n: number) => `RM ${Number(n || 0).toLocaleString("en-MY", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`

export default function ParentHomePage() {
  const { kids, kid, select, multi, loading, error } = useParentChild()
  const { t } = useLanguage()
  const [today, setToday] = useState<TodayData | null>(null)
  const [tBusy, setTBusy] = useState(false)

  const sid = kid?.id || ""

  useEffect(() => {
    if (!sid) return
    let alive = true
    setTBusy(true)
    fetch(`/api/parent/today?studentId=${encodeURIComponent(sid)}`, { cache: "no-store" })
      .then((r) => r.json())
      .then((d) => { if (alive) setToday(d?.success ? d : null) })
      .catch(() => { if (alive) setToday(null) })
      .finally(() => { if (alive) setTBusy(false) })
    return () => { alive = false }
  }, [sid])

  const classes = today?.classes || []
  const closure = today?.closure || null
  const att = today?.attendance || null
  const due = today?.nextDue || null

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

          {/* 今天 */}
          <div className="mt-4 rounded-2xl bg-white p-4 ring-1 ring-neutral-200/70">
            <div className="flex items-baseline justify-between">
              <div className="text-[13px] font-medium text-neutral-900">{t("今天")}</div>
              <div className="text-[11.5px] text-neutral-400">
                {today?.today?.weekday_zh || ""} {today?.today?.date ? today.today.date.slice(5) : ""}
              </div>
            </div>

            {tBusy && !today ? (
              <div className="mt-3 space-y-2">
                <div className="h-4 w-2/3 animate-pulse rounded bg-neutral-200/60" />
                <div className="h-4 w-1/2 animate-pulse rounded bg-neutral-200/60" />
              </div>
            ) : (
              <>
                {closure ? (
                  <div className="mt-2 rounded-xl bg-amber-50 px-3 py-2 text-[12.5px] text-amber-800">
                    {t("今天")}{closure.typeLabel}{t("：")}{closure.name}
                  </div>
                ) : null}

                {closure ? null : classes.length === 0 ? (
                  <div className="mt-2 text-[12.5px] text-neutral-400">{t("今天没有课")}</div>
                ) : (
                  <div className="mt-1.5 divide-y divide-neutral-100">
                    {classes.map((c, i) => (
                      <div key={i} className="flex items-center gap-3 py-1.5">
                        <span className="w-[86px] shrink-0 text-[12px] tabular-nums text-neutral-500">
                          {String(c.start_time || "").slice(0, 5)}–{String(c.end_time || "").slice(0, 5)}
                        </span>
                        <span className="min-w-0 flex-1 truncate text-[13px] text-neutral-900">
                          {String(c.subject || c.course_name || "").replace(/^(Form|Standard)\s*\d+\s*/i, "")}
                          {c.room ? <span className="ml-1.5 text-[11.5px] text-neutral-400">{c.room}</span> : null}
                        </span>
                      </div>
                    ))}
                  </div>
                )}

                <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11.5px] text-neutral-500">
                  {att ? (
                    <span>
                      {t("今天签到")}{t("：")}{att.in ? `${t("到")} ${att.in}` : t("还未到")}
                      {att.out ? ` · ${t("走")} ${att.out}` : ""}
                    </span>
                  ) : (
                    <span>{t("今天还没有签到记录")}</span>
                  )}
                  {due ? (
                    <Link href="/parent/payments" className={due.overdue ? "font-medium text-rose-600" : "text-neutral-700"}>
                      {due.overdue ? t("已逾期") : t("下期")}　{money(due.due)}　{due.dueDate}
                    </Link>
                  ) : (
                    <span className="text-emerald-600">{t("账单已付清")}</span>
                  )}
                </div>
              </>
            )}
          </div>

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
              return (
                <Link key={x.href} href={x.href} className={cls}>
                  {inner}
                </Link>
              )
            })}
          </div>

          <Link href="/install" className="mt-5 flex items-center justify-between rounded-xl px-1 py-2 text-[12.5px] text-neutral-500">
            <span className="flex items-center gap-2">
              <Smartphone className="h-4 w-4" strokeWidth={1.7} />
              {t("手机 App 下载")}
            </span>
            <ChevronRight className="h-4 w-4 text-neutral-300" />
          </Link>
        </>
      )}
    </div>
  )
}
