"use client"

import React, { useEffect, useState } from "react"
import { useLanguage } from "@/contexts/language-context";

/**
 * 家长端日历（2026-12-05）
 * 数据只有两处：public_holidays（公共假期）+ activities（中心活动）。
 * 先做成「按月一串条目」，不做月历格子 —— 月历要拖拽/多状态，等有完整数据再做。
 */

type Row = { date: string; title: string; kind: "假期" | "活动" }

const KIND_COLOR: Record<string, string> = {
  假期: "text-rose-600",
  活动: "text-sky-600",
}

export default function ParentCalendarPage() {
  const { t } = useLanguage();
  const [rows, setRows] = useState<Row[]>([])
  const [busy, setBusy] = useState(true)

  useEffect(() => {
    let alive = true
    ;(async () => {
      try {
        // 走服务端代取：public_holidays / activities 对家长 token 是 403
        const res = await fetch("/api/parent/calendar").then((r) => r.json()).catch(() => null)
        if (!alive) return
        setRows(Array.isArray(res?.rows) ? res.rows : [])
      } finally {
        if (alive) setBusy(false)
      }
    })()
    return () => { alive = false }
  }, [])

  const today = new Date(Date.now() + 8 * 3600 * 1000).toISOString().slice(0, 10)
  const upcoming = rows.filter((r) => r.date >= today)
  const byMonth = upcoming.reduce<Record<string, Row[]>>((m, r) => {
    const k = r.date.slice(0, 7)
    ;(m[k] = m[k] || []).push(r)
    return m
  }, {})

  return (
    <div className="pt-3">
      <div className="text-[17px] font-semibold text-neutral-900">{t("日历")}</div>
      <div className="mt-0.5 text-[12px] text-neutral-500">{t("假期与活动")}</div>

      {busy ? (
        <div className="mt-4 space-y-2">
          {[1, 2, 3].map((i) => <div key={i} className="h-12 animate-pulse rounded-xl bg-neutral-200/50" />)}
        </div>
      ) : Object.keys(byMonth).length === 0 ? (
        <div className="py-12 text-center text-[13px] text-neutral-400">{t("还没有排期")}</div>
      ) : (
        Object.entries(byMonth).map(([m, items]) => (
          <div key={m} className="mt-5">
            <div className="text-[12px] font-medium text-neutral-400">{m.replace("-", " 年 ") + " 月"}</div>
            <div className="mt-1.5 divide-y divide-neutral-100">
              {items.map((r, i) => (
                <div key={m + i} className="flex items-center gap-3 py-2.5">
                  <div className="w-10 shrink-0 text-[13px] tabular-nums text-neutral-500">{r.date.slice(8)}</div>
                  <div className="flex-1 text-[13.5px] text-neutral-900">{r.title}</div>
                  <div className={"text-[11.5px] " + (KIND_COLOR[r.kind] || "text-neutral-400")}>{r.kind}</div>
                </div>
              ))}
            </div>
          </div>
        ))
      )}
    </div>
  )
}
