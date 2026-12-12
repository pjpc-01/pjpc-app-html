"use client"

import React, { useEffect, useMemo, useState } from "react"
import { CalendarDays, User, Maximize2 } from "lucide-react"
import TimetableFullscreen from "@/components/portal/TimetableFullscreen"
import { useLanguage } from "@/contexts/language-context"

/**
 * 学生端「课表」（2026-12-07 改版）
 *
 * 两件事一起做：
 * 1) 版式照家长端：标题写第一行、圆角白块，不用 PageLayout / Card；
 * 2) 口径并到 `lib/timetable-week`（新 `/api/student/timetable`），不再自己算一遍 ——
 *    以前是把整个学年的排课全摊出来（手机横滑一张 820px 的表），家长端只取当月，两边对不上。
 */

type Row = {
  id: string
  date: string
  day: string
  day_zh: string
  start_time: string
  end_time: string
  course: string
  teacher: string
  room: string
}

const DAY_COLS: { key: string; zh: string }[] = [
  { key: "Monday", zh: "周一" },
  { key: "Tuesday", zh: "周二" },
  { key: "Wednesday", zh: "周三" },
  { key: "Thursday", zh: "周四" },
  { key: "Friday", zh: "周五" },
  { key: "Saturday", zh: "周六" },
  { key: "Sunday", zh: "周日" },
]

export default function MyTimetablePage() {
  const { t } = useLanguage()
  const [week, setWeek] = useState<Row[]>([])
  const [today, setToday] = useState<{ date: string; weekday: string; weekday_zh: string; classes: Row[] } | null>(null)
  const [student, setStudent] = useState<{ name: string; grade: string } | null>(null)
  const [busy, setBusy] = useState(true)
  const [err, setErr] = useState("")
  const [full, setFull] = useState(false)

  useEffect(() => {
    let alive = true
    setBusy(true)
    fetch("/api/student/timetable", { cache: "no-store" })
      .then((r) => r.json())
      .then((d) => {
        if (!alive) return
        if (!d?.success) { setErr(String(d?.error || t("加载失败"))); return }
        setWeek(Array.isArray(d.week) ? d.week : [])
        setToday(d.today || null)
        setStudent(d.student || null)
      })
      .catch(() => alive && setErr(t("加载失败")))
      .finally(() => alive && setBusy(false))
    return () => { alive = false }
  }, [t])

  const classCount = useMemo(() => {
    const set = new Set(week.map((r) => `${r.day}|${r.start_time}|${r.course}|${r.teacher}`))
    return set.size
  }, [week])

  const todayKey = today?.weekday || ""

  return (
    <div className="pb-8">
      <div className="flex items-start justify-between gap-2 pt-3">
        <div className="min-w-0">
          <div className="text-[17px] font-semibold text-neutral-900">{t("课表")}</div>
          <div className="mt-0.5 text-[12.5px] text-neutral-500">{student?.grade || t("每周固定课表")}</div>
        </div>
        <button
          type="button"
          onClick={() => setFull(true)}
          className="inline-flex shrink-0 items-center gap-1 rounded-full bg-neutral-900 px-3 py-1.5 text-[12px] text-white"
        >
          <Maximize2 className="h-3.5 w-3.5" strokeWidth={2} />
          {t("全屏")}
        </button>
      </div>

      {busy ? (
        <div className="mt-4 space-y-3">
          {[1, 2, 3].map((i) => <div key={i} className="h-20 animate-pulse rounded-2xl bg-neutral-200/50" />)}
        </div>
      ) : err ? (
        <div className="mt-6 rounded-2xl bg-white p-4 text-center text-[13px] text-neutral-500 ring-1 ring-neutral-200/70">{err}</div>
      ) : (
        <>
          <div className="mt-3 rounded-2xl bg-white p-4 ring-1 ring-neutral-200/70">
            <div className="flex items-center justify-between">
              <div className="text-[13.5px] font-medium text-neutral-900">
                {t("今天")}
                {today?.weekday_zh ? <span className="ml-1.5 text-[12px] font-normal text-neutral-400">{today.weekday_zh}</span> : null}
              </div>
              <span className="text-[11.5px] text-neutral-400">{today?.date || ""}</span>
            </div>

            {!today?.classes?.length ? (
              <div className="mt-2 text-[12.5px] text-neutral-400">{t("今天没有课")}</div>
            ) : (
              <div className="mt-2 divide-y divide-neutral-100">
                {today.classes.map((c) => (
                  <div key={c.id + c.start_time} className="flex items-center gap-3 py-2">
                    <span className="w-[86px] shrink-0 text-[12px] tabular-nums text-neutral-500">
                      {c.start_time}–{c.end_time}
                    </span>
                    <span className="flex-1 truncate text-[13px] text-neutral-900">{c.course || t("课程")}</span>
                    {c.teacher && <span className="shrink-0 text-[11.5px] text-neutral-400">{c.teacher}</span>}
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="mt-3 rounded-2xl bg-white p-4 ring-1 ring-neutral-200/70">
            <div className="flex items-center justify-between pb-1">
              <div className="inline-flex items-center gap-1.5 text-[13.5px] font-medium text-neutral-900">
                <CalendarDays className="h-4 w-4" strokeWidth={1.7} />
                {t("整周课表")}
              </div>
              <span className="text-[11.5px] text-neutral-400">{classCount} {t("节")}</span>
            </div>

            {classCount === 0 ? (
              <div className="py-6 text-center text-[12.5px] text-neutral-400">{t("还没有排课")}</div>
            ) : (
              <div className="mt-1 space-y-3">
                {DAY_COLS.map((d) => {
                  const items = week
                    .filter((r) => r.day === d.key)
                    .sort((a, b) => a.start_time.localeCompare(b.start_time))
                  const uniq: Row[] = []
                  const seen = new Set<string>()
                  for (const r of items) {
                    const k = `${r.start_time}|${r.course}|${r.teacher}`
                    if (seen.has(k)) continue
                    seen.add(k)
                    uniq.push(r)
                  }
                  if (!uniq.length) return null
                  const isToday = d.key === todayKey
                  return (
                    <div key={d.key}>
                      <div className={"mb-1 inline-flex items-center gap-1.5 text-[12px] font-medium " + (isToday ? "text-neutral-900" : "text-neutral-400")}>
                        {t(d.zh)}
                        {isToday && <span className="h-1.5 w-1.5 rounded-full bg-neutral-900" />}
                      </div>
                      <div className="divide-y divide-neutral-100">
                        {uniq.map((c) => (
                          <div key={c.id + c.start_time + c.course} className="flex items-start gap-3 py-2">
                            <span className="w-[78px] shrink-0 text-[11.5px] tabular-nums text-neutral-500">
                              {c.start_time}
                              <span className="text-neutral-300">–{c.end_time}</span>
                            </span>
                            <span className="min-w-0 flex-1">
                              <span className="block truncate text-[13px] text-neutral-900">{c.course || t("课程")}</span>
                              {c.teacher && (
                                <span className="mt-0.5 inline-flex items-center gap-0.5 truncate text-[11px] text-neutral-400">
                                  <User className="h-2.5 w-2.5" strokeWidth={2} />
                                  {c.teacher}
                                </span>
                              )}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )
                })}
              </div>
            )}
          </div>
        </>
      )}

      <TimetableFullscreen
        open={full}
        onClose={() => setFull(false)}
        title={student?.name ? `${student.name} · ${t("课表")}` : t("课表")}
        subtitle={student?.grade || ""}
        week={week}
        todayKey={todayKey}
      />
    </div>
  )
}
