"use client"

import React, { useEffect, useState } from "react"
import { useParentChild } from "@/hooks/useParentChild"
import { ChildSwitcher } from "@/components/parent/ChildSwitcher"
import { useLanguage } from "@/contexts/language-context"
import { pbEsc } from "@/lib/pb-filter"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"

/**
 * 家长端出勤（2026-12-05 改成一列记录）
 * 数据：student_attendance —— 字段 student_id / date / status / check_in / check_out。
 * 时间在库里是 UTC，这里 +8 小时显示。
 */

type Row = { id: string; date: string; status?: string; check_in?: string; check_out?: string }

function hhmm(iso?: string) {
  const s = String(iso || "")
  if (!s) return ""
  const d = new Date(s)
  if (isNaN(d.getTime())) return ""
  return new Date(d.getTime() + 8 * 3600 * 1000).toISOString().slice(11, 16)
}

const WD = ["日", "一", "二", "三", "四", "五", "六"]

/** 2026-12-07 → 一（按 +08 算，跟家长手机上的日期一致） */
function weekdayZh(ymd: string) {
  const d = new Date(String(ymd).slice(0, 10) + "T00:00:00+08:00")
  return isNaN(d.getTime()) ? "" : WD[d.getDay()]
}

const LABEL: Record<string, string> = {
  present: "出席",
  late: "迟到",
  absent: "缺席",
  leave: "请假",
  excused: "请假",
}

export default function ParentAttendancePage() {
  const { kids, kid, select, multi, loading } = useParentChild()
  const { t } = useLanguage()
  const [rows, setRows] = useState<Row[]>([])
  const [busy, setBusy] = useState(true)
  /** 月份筛选："" = 全部。以前没有筛选，记录一多整页往下拉不完 */
  const [month, setMonth] = useState("")

  const ids = kid ? [kid.id] : []
  const key = ids.join(",")

  useEffect(() => {
    if (!ids.length) { setBusy(false); return }
    let alive = true
    ;(async () => {
      try {
        const filter = ids.map((id) => `student_id="${pbEsc(id)}"`).join("||")
        const res = await fetch(
          `/api/pocketbase-proxy/api/collections/student_attendance/records?perPage=100&sort=-date&filter=${encodeURIComponent(filter)}`
        )
        const data = await res.json()
        if (alive) setRows(data?.items || [])
      } finally {
        if (alive) setBusy(false)
      }
    })()
    return () => { alive = false }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])

  const months = rows.reduce<Record<string, Row[]>>((m, r) => {
    const k = String(r.date || "").slice(0, 7)
    ;(m[k] = m[k] || []).push(r)
    return m
  }, {})
  const monthKeys = Object.keys(months).filter(Boolean).sort().reverse()
  const shownMonths = month ? monthKeys.filter((k) => k === month) : monthKeys

  /** 汇总：家长要的是「这个月来了几天」，不是自己数 30 行 */
  const summary = shownMonths.reduce(
    (acc, m) => {
      for (const r of months[m]) {
        const s = String(r.status || "present")
        if (s === "absent") acc.absent += 1
        else if (s === "late") { acc.late += 1; acc.present += 1 }
        else if (s === "leave" || s === "excused") acc.leave += 1
        else acc.present += 1
      }
      return acc
    },
    { present: 0, late: 0, absent: 0, leave: 0 }
  )

  return (
    <div className="pt-3">
      <div className="text-[17px] font-semibold text-neutral-900">{t("出勤")}</div>
      {multi && <ChildSwitcher kids={kids} current={kid?.id} onSelect={select} />}

      {monthKeys.length > 0 && (
        <div className="mt-2">
          <Select value={month || "all"} onValueChange={(v) => setMonth(v === "all" ? "" : v)}>
            <SelectTrigger className="h-9 w-auto min-w-[8.5rem] text-[13px]">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">{t("全部")}</SelectItem>
              {monthKeys.map((m) => (
                <SelectItem key={m} value={m}>{`${m.slice(0, 4)} 年 ${Number(m.slice(5))} 月`}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      )}

      {!busy && rows.length > 0 && (
        <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 rounded-2xl bg-white px-4 py-3 text-[12.5px] ring-1 ring-neutral-200/70">
          <span className="text-neutral-700">{t("出席")} <b className="tabular-nums">{summary.present}</b> {t("天")}</span>
          <span className="text-amber-700">{t("迟到")} <b className="tabular-nums">{summary.late}</b></span>
          <span className="text-rose-600">{t("缺席")} <b className="tabular-nums">{summary.absent}</b></span>
          <span className="text-neutral-500">{t("请假")} <b className="tabular-nums">{summary.leave}</b></span>
        </div>
      )}

      {loading || busy ? (
        <div className="mt-4 space-y-3">
          {[1, 2, 3, 4].map((i) => <div key={i} className="h-12 animate-pulse rounded-xl bg-neutral-200/50" />)}
        </div>
      ) : rows.length === 0 ? (
        <div className="py-12 text-center text-[13px] text-neutral-400">{t("还没有出勤记录")}</div>
      ) : (
        shownMonths.map((m) => [m, months[m]] as [string, Row[]]).map(([m, list]) => (
          <div key={m} className="mt-5">
            <div className="text-[12px] font-medium text-neutral-400">{`${m.slice(0, 4)} 年 ${Number(m.slice(5))} 月`}</div>
            <div className="mt-1 divide-y divide-neutral-100">
              {list.map((r) => (
                <div key={r.id} className="flex items-center py-2.5 text-[13px]">
                  <span className="w-[52px] shrink-0 tabular-nums text-neutral-400">
                    {String(r.date).slice(8, 10)}
                    <span className="ml-1 text-[10.5px]">{weekdayZh(String(r.date))}</span>
                  </span>
                  <span className="flex-1 text-neutral-900">
                    {hhmm(r.check_in) ? `${t("到")} ${hhmm(r.check_in)}` : t("无签到")}
                    {hhmm(r.check_out) ? ` · ${t("走")} ${hhmm(r.check_out)}` : ""}
                  </span>
                  <span
                    className={
                      "shrink-0 text-[11.5px] " +
                      (r.status === "absent" ? "text-rose-600" : r.status === "late" ? "text-amber-600" : "text-neutral-400")
                    }
                  >
                    {LABEL[String(r.status || "")] || r.status || ""}
                  </span>
                </div>
              ))}
            </div>
          </div>
        ))
      )}
    </div>
  )
}
