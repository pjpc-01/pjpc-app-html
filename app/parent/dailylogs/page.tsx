"use client"

import React, { useEffect, useMemo, useState } from "react"
import { useParentChild } from "@/hooks/useParentChild"
import { ChildSwitcher } from "@/components/parent/ChildSwitcher"
import { useStudentDailyLogs, MEAL_LABELS, MOOD_LABELS } from "@/hooks/useDailyLogs"
import { useLanguage } from "@/contexts/language-context"
import { pbEsc } from "@/lib/pb-filter"

/**
 * 家长端每日日志（2026-12-05 建 / 12-06 加按月筛选与 In/Out）
 *
 * 参考图（BEI BEI）的每条记录是：星期+日期 / In 时间 / Out 时间 / 一张活动照片。
 * 时间不在 daily_logs 里，在 student_attendance（check_in / check_out，UTC，显示 +8）。
 * daily_logs 整张表目前 0 条 —— 老师那边没录过，所以家长看到的是空状态，不是接口坏了。
 */

const WD = ["周日", "周一", "周二", "周三", "周四", "周五", "周六"]

function hhmm(iso?: string) {
  const s = String(iso || "")
  if (!s) return ""
  const d = new Date(s)
  if (isNaN(d.getTime())) return ""
  return new Date(d.getTime() + 8 * 3600 * 1000).toISOString().slice(11, 16)
}

export default function ParentDailyLogsPage() {
  const { kids, kid, select, multi, loading } = useParentChild()
  const { t } = useLanguage()
  const { logs, loading: logBusy } = useStudentDailyLogs(kid?.id, 50)
  const [att, setAtt] = useState<Record<string, { i?: string; o?: string }>>({})
  const [month, setMonth] = useState("")

  useEffect(() => {
    if (!kid?.id) return
    let alive = true
    ;(async () => {
      try {
        const res = await fetch(
          `/api/pocketbase-proxy/api/collections/student_attendance/records?perPage=100&sort=-date&filter=${encodeURIComponent(
            `student_id="${pbEsc(kid.id)}"`
          )}`
        )
        const data = await res.json()
        if (!alive) return
        const m: Record<string, { i?: string; o?: string }> = {}
        for (const r of data?.items || []) {
          m[String(r.date || "").slice(0, 10)] = { i: r.check_in, o: r.check_out }
        }
        setAtt(m)
      } catch { if (alive) setAtt({}) }
    })()
    return () => { alive = false }
  }, [kid?.id])

  const months = useMemo(() => {
    const set = new Set<string>()
    for (const l of logs || []) set.add(String(l.date || "").slice(0, 7))
    for (const d of Object.keys(att)) set.add(d.slice(0, 7))
    return Array.from(set).filter(Boolean).sort().reverse()
  }, [logs, att])

  const shown = useMemo(
    () => (logs || []).filter((l: any) => (month ? String(l.date || "").slice(0, 7) === month : true)),
    [logs, month]
  )

  return (
    <div className="pt-3">
      <div className="text-[17px] font-semibold text-neutral-900">{t("每日日志")}</div>

      {multi && <ChildSwitcher kids={kids} current={kid?.id} onSelect={select} />}

      {months.length > 0 && (
        <div className="-mx-5 mt-2 flex gap-2 overflow-x-auto px-5">
          <button
            type="button"
            onClick={() => setMonth("")}
            className={
              "shrink-0 rounded-full px-3 py-1.5 text-[12px] " +
              (!month ? "bg-neutral-900 text-white" : "bg-white text-neutral-600 ring-1 ring-neutral-200")
            }
          >
            {t("全部")}
          </button>
          {months.map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => setMonth(m)}
              className={
                "shrink-0 rounded-full px-3 py-1.5 text-[12px] " +
                (month === m ? "bg-neutral-900 text-white" : "bg-white text-neutral-600 ring-1 ring-neutral-200")
              }
            >
              {`${m.slice(0, 4)} 年 ${Number(m.slice(5))} 月`}
            </button>
          ))}
        </div>
      )}

      {loading || logBusy ? (
        <div className="mt-4 space-y-3">
          {[1, 2, 3].map((i) => <div key={i} className="h-16 animate-pulse rounded-xl bg-neutral-200/50" />)}
        </div>
      ) : shown.length === 0 ? (
        <div className="py-12 text-center text-[13px] text-neutral-400">{t("老师还没填日志")}</div>
      ) : (
        <div className="mt-2 divide-y divide-neutral-100">
          {shown.map((log: any) => {
            const day = String(log.date || "").slice(0, 10)
            const times = att[day] || {}
            const wd = day ? WD[new Date(day + "T00:00:00Z").getUTCDay()] : ""
            return (
              <div key={log.id} className="flex gap-3 py-3">
                <div className="min-w-0 flex-1">
                  <div className="text-[12.5px] text-neutral-500">
                    {wd} {day.slice(5, 10).replace("-", "/")}
                  </div>
                  <div className="mt-1 flex gap-3 text-[12px] text-neutral-500">
                    <span>{t("到")} {hhmm(times.i) || "—"}</span>
                    <span>{t("走")} {hhmm(times.o) || "—"}</span>
                  </div>
                  {log.homework_done ? <div className="mt-1 text-[13.5px] text-neutral-900">{log.homework_done}</div> : null}
                  {log.behavior_note ? <div className="mt-0.5 text-[12.5px] text-neutral-600">{log.behavior_note}</div> : null}
                  <div className="mt-1 flex flex-wrap gap-3 text-[11.5px] text-neutral-400">
                    {log.meal && <span>{MEAL_LABELS[log.meal] || log.meal}</span>}
                    {log.mood && <span>{MOOD_LABELS[log.mood] || log.mood}</span>}
                    {log.nap && <span>{t("午睡")}</span>}
                  </div>
                </div>
                {(Array.isArray(log.photo) ? log.photo : []).slice(0, 1).map((fname: string) => (
                  /* eslint-disable-next-line @next/next/no-img-element */
                  <img
                    key={fname}
                    src={`/api/pocketbase-proxy/api/files/daily_logs/${log.id}/${fname}`}
                    alt=""
                    className="h-16 w-16 shrink-0 rounded-lg object-cover ring-1 ring-neutral-200"
                  />
                ))}
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
