"use client"

import React, { useEffect, useMemo, useState } from "react"
import { ChevronLeft, ChevronRight } from "lucide-react"
import { useLanguage } from "@/contexts/language-context"

/**
 * 家长端日历（2026-12-05 建 / 12-06 改成月历格子 + 周视图 + 图例）
 *
 * 数据：/api/parent/calendar → public_holidays（public / school）+ activities。
 * 家长 token 直查这两个集合是 403，必须走服务端代取。
 * 图例只画真实有的三类：公共假期、学校假期、活动。系统里没有「停课/封馆」分类，所以不画假的。
 */

type Kind = "public" | "school" | "closure" | "activity"
type Row = { date: string; title: string; kind: Kind }

const DOW = ["一", "二", "三", "四", "五", "六", "日"]

const DOT: Record<Kind, string> = {
  public: "bg-rose-500",
  school: "bg-amber-500",
  closure: "bg-violet-500",
  activity: "bg-sky-500",
}

const TEXT: Record<Kind, string> = {
  public: "text-rose-600",
  school: "text-amber-600",
  closure: "text-violet-600",
  activity: "text-sky-600",
}

function pad(n: number) {
  return String(n).padStart(2, "0")
}

/** 月历格子：周一开头 */
function monthCells(year: number, month: number) {
  const first = new Date(Date.UTC(year, month - 1, 1))
  const startDow = (first.getUTCDay() + 6) % 7 // 周一=0
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate()
  const cells: (string | null)[] = Array(startDow).fill(null)
  for (let d = 1; d <= daysInMonth; d++) cells.push(`${year}-${pad(month)}-${pad(d)}`)
  while (cells.length % 7 !== 0) cells.push(null)
  return cells
}

export default function ParentCalendarPage() {
  const { t } = useLanguage()
  const [rows, setRows] = useState<Row[]>([])
  const [busy, setBusy] = useState(true)
  const [view, setView] = useState<"month" | "week">("month")

  const today = new Date(Date.now() + 8 * 3600 * 1000).toISOString().slice(0, 10)
  const [ym, setYm] = useState(() => today.slice(0, 7))
  const [weekStart, setWeekStart] = useState(() => {
    const d = new Date(today + "T00:00:00Z")
    const back = (d.getUTCDay() + 6) % 7
    d.setUTCDate(d.getUTCDate() - back)
    return d.toISOString().slice(0, 10)
  })

  useEffect(() => {
    let alive = true
    ;(async () => {
      try {
        const res = await fetch("/api/parent/calendar").then((r) => r.json()).catch(() => null)
        if (!alive) return
        const list: Row[] = Array.isArray(res?.rows)
          ? res.rows.map((x: any) => ({
              date: String(x.date || "").slice(0, 10),
              title: String(x.title || ""),
              kind: (["school", "closure", "activity"].includes(x.kind) ? x.kind : "public") as Kind,
            }))
          : []
        setRows(list)
      } finally {
        if (alive) setBusy(false)
      }
    })()
    return () => { alive = false }
  }, [])

  const byDate = useMemo(() => {
    const m: Record<string, Row[]> = {}
    for (const r of rows) (m[r.date] = m[r.date] || []).push(r)
    return m
  }, [rows])

  const year = Number(ym.slice(0, 4))
  const month = Number(ym.slice(5, 7))
  const cells = useMemo(() => monthCells(year, month), [year, month])

  const shiftMonth = (delta: number) => {
    const d = new Date(Date.UTC(year, month - 1 + delta, 1))
    setYm(`${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}`)
  }

  const shiftWeek = (delta: number) => {
    const d = new Date(weekStart + "T00:00:00Z")
    d.setUTCDate(d.getUTCDate() + delta * 7)
    setWeekStart(d.toISOString().slice(0, 10))
  }

  const weekDays = useMemo(() => {
    const out: string[] = []
    const d = new Date(weekStart + "T00:00:00Z")
    for (let i = 0; i < 7; i++) {
      out.push(d.toISOString().slice(0, 10))
      d.setUTCDate(d.getUTCDate() + 1)
    }
    return out
  }, [weekStart])

  // 跨天活动在 rows 里是一天一条（日历要每天一个点），列表里合并回「07–18」一行。
  // 不能只合并相邻行：同一天可能同时有假期和活动，交错排列会把连续日期打断，
  // 所以先按 标题+类型 分组，再把每组里连续的日期并成区间。
  const monthList = useMemo(() => {
    const inMonth = rows
      .filter((r) => r.date.startsWith(ym))
      .sort((a, b) => (a.date < b.date ? -1 : 1))
    const groups = new Map<string, { title: string; kind: Kind; dates: string[] }>()
    for (const r of inMonth) {
      const key = r.kind + "|" + r.title
      const g = groups.get(key) || { title: r.title, kind: r.kind, dates: [] as string[] }
      if (!g.dates.includes(r.date)) g.dates.push(r.date)
      groups.set(key, g)
    }
    const out: { date: string; to?: string; title: string; kind: Kind }[] = []
    for (const g of groups.values()) {
      const dates = [...g.dates].sort()
      let start = dates[0]
      let prev = dates[0]
      for (let k = 1; k <= dates.length; k++) {
        const cur = dates[k]
        let contiguous = false
        if (cur) {
          const nxt = new Date(prev + "T00:00:00Z")
          nxt.setUTCDate(nxt.getUTCDate() + 1)
          contiguous = nxt.toISOString().slice(0, 10) === cur
        }
        if (!cur || !contiguous) {
          out.push({ date: start, to: start === prev ? undefined : prev, title: g.title, kind: g.kind })
          start = cur as string
        }
        prev = cur as string
      }
    }
    return out.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0))
  }, [rows, ym])

  if (busy) {
    return (
      <div className="pt-3">
        <div className="text-[17px] font-semibold text-neutral-900">{t("日历")}</div>
        <div className="mt-4 space-y-2">
          {[1, 2, 3].map((i) => <div key={i} className="h-12 animate-pulse rounded-xl bg-neutral-200/50" />)}
        </div>
      </div>
    )
  }

  return (
    <div className="pt-3">
      <div className="flex items-baseline justify-between">
        <div className="text-[17px] font-semibold text-neutral-900">{t("日历")}</div>
        <div className="flex gap-1 rounded-full bg-white p-0.5 ring-1 ring-neutral-200">
          {([["month", t("月")], ["week", t("周")]] as const).map(([k, label]) => (
            <button
              key={k}
              type="button"
              onClick={() => setView(k)}
              className={
                "rounded-full px-3 py-1 text-[12px] " +
                (view === k ? "bg-neutral-900 text-white" : "text-neutral-500")
              }
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* 图例 */}
      <div className="mt-3 flex flex-wrap gap-3 text-[11px] text-neutral-500">
        {([["public", t("公共假期")], ["school", t("学校假期")], ["closure", t("中心停课")], ["activity", t("活动")]] as const).map(([k, label]) => (
          <span key={k} className="flex items-center gap-1.5">
            <span className={"h-2 w-2 rounded-full " + DOT[k]} />
            {label}
          </span>
        ))}
      </div>

      {view === "month" ? (
        <>
          <div className="mt-4 flex items-center justify-between">
            <button type="button" onClick={() => shiftMonth(-1)} aria-label={t("上个月")} className="p-1">
              <ChevronLeft className="h-4 w-4 text-neutral-400" />
            </button>
            <div className="text-[13px] text-neutral-700">{`${year} 年 ${month} 月`}</div>
            <button type="button" onClick={() => shiftMonth(1)} aria-label={t("下个月")} className="p-1">
              <ChevronRight className="h-4 w-4 text-neutral-400" />
            </button>
          </div>

          <div className="mt-2 grid grid-cols-7 gap-y-1 text-center">
            {DOW.map((d) => (
              <div key={d} className="pb-1 text-[10.5px] text-neutral-400">{d}</div>
            ))}
            {cells.map((day, idx) => {
              if (!day) return <div key={"e" + idx} />
              const items = byDate[day] || []
              const isToday = day === today
              return (
                <div key={day} className="flex flex-col items-center py-1">
                  <div
                    className={
                      "flex h-7 w-7 items-center justify-center rounded-full text-[12px] tabular-nums " +
                      (isToday ? "bg-neutral-900 text-white" : "text-neutral-700")
                    }
                  >
                    {Number(day.slice(8))}
                  </div>
                  <div className="mt-1 flex gap-0.5">
                    {items.slice(0, 3).map((ev, i) => (
                      <span key={i} className={"h-1.5 w-1.5 rounded-full " + DOT[ev.kind]} />
                    ))}
                  </div>
                </div>
              )
            })}
          </div>

          <div className="mt-4 text-[12px] font-medium text-neutral-400">{t("本月")}</div>
          {monthList.length === 0 ? (
            <div className="py-8 text-center text-[13px] text-neutral-400">{t("这个月没有假期或活动")}</div>
          ) : (
            <div className="mt-1 divide-y divide-neutral-100">
              {monthList.map((r, i) => (
                <div key={r.date + i} className="flex items-center gap-3 py-2.5">
                  <div className="w-14 shrink-0 text-[12.5px] tabular-nums text-neutral-500">
                    {r.date.slice(8)}{r.to ? `–${r.to.slice(8)}` : ""}
                  </div>
                  <div className="flex-1 text-[13px] leading-snug text-neutral-900">{r.title}</div>
                  <span className={"h-2 w-2 shrink-0 rounded-full " + DOT[r.kind]} />
                </div>
              ))}
            </div>
          )}
        </>
      ) : (
        <>
          <div className="mt-4 flex items-center justify-between">
            <button type="button" onClick={() => shiftWeek(-1)} aria-label={t("上周")} className="p-1">
              <ChevronLeft className="h-4 w-4 text-neutral-400" />
            </button>
            <div className="text-[13px] text-neutral-700">
              {weekDays[0].slice(5).replace("-", "/")} – {weekDays[6].slice(5).replace("-", "/")}
            </div>
            <button type="button" onClick={() => shiftWeek(1)} aria-label={t("下周")} className="p-1">
              <ChevronRight className="h-4 w-4 text-neutral-400" />
            </button>
          </div>

          <div className="mt-2 divide-y divide-neutral-100">
            {weekDays.map((d, i) => {
              const items = byDate[d] || []
              return (
                <div key={d} className="flex gap-3 py-2.5">
                  <div className="w-14 shrink-0">
                    <div className={"text-[12px] " + (d === today ? "font-semibold text-neutral-900" : "text-neutral-500")}>
                      {DOW[i]}
                    </div>
                    <div className="text-[11.5px] tabular-nums text-neutral-400">{d.slice(5).replace("-", "/")}</div>
                  </div>
                  <div className="min-w-0 flex-1">
                    {items.length === 0 ? (
                      <div className="text-[12.5px] text-neutral-300">—</div>
                    ) : (
                      items.map((ev, k) => (
                        <div key={k} className={"flex items-center gap-2 text-[12.5px] " + TEXT[ev.kind]}>
                          <span className={"h-1.5 w-1.5 shrink-0 rounded-full " + DOT[ev.kind]} />
                          <span className="truncate">{ev.title}</span>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              )
            })}
          </div>
        </>
      )}
    </div>
  )
}
