"use client"

import React, { useCallback, useEffect, useMemo, useState } from "react"
import { CalendarDays, User, Maximize2 } from "lucide-react"
import TimetableFullscreen from "@/components/portal/TimetableFullscreen"
import { useParentChild } from "@/hooks/useParentChild"
import { ChildSwitcher } from "@/components/parent/ChildSwitcher"
import { useLanguage } from "@/contexts/language-context"

/**
 * 家长端「时间表」（2026-12-07）
 *
 * 数据：/api/parent/timetable?studentId=
 * 口径跟学生端 /my/timetable 完全一致（lib/timetable-week），
 * 这里只是换成家长的排版：上面「今天」，下面「整周」表（时间 × 星期，可横向滑）。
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

const DAY_COLS: { key: string; zh: string; short: string }[] = [
  { key: "Monday", zh: "周一", short: "一" },
  { key: "Tuesday", zh: "周二", short: "二" },
  { key: "Wednesday", zh: "周三", short: "三" },
  { key: "Thursday", zh: "周四", short: "四" },
  { key: "Friday", zh: "周五", short: "五" },
  { key: "Saturday", zh: "周六", short: "六" },
  { key: "Sunday", zh: "周日", short: "日" },
]

export default function ParentTimetablePage() {
  const { kids, kid, select, multi, loading: kidsLoading } = useParentChild()
  const { t } = useLanguage()
  const [week, setWeek] = useState<Row[]>([])
  const [today, setToday] = useState<{ date: string; weekday: string; weekday_zh: string; classes: Row[] } | null>(null)
  const [student, setStudent] = useState<{ name: string; grade: string; center: string } | null>(null)
  const [busy, setBusy] = useState(true)
  const [err, setErr] = useState("")
  const [full, setFull] = useState(false)

  const load = useCallback(async (sid?: string) => {
    setBusy(true)
    setErr("")
    try {
      const qs = sid ? `?studentId=${encodeURIComponent(sid)}` : ""
      const res = await fetch(`/api/parent/timetable${qs}`, { cache: "no-store" })
      const d = await res.json()
      if (!d?.success) {
        setErr(String(d?.error || t("加载失败")))
        setWeek([])
        setToday(null)
        return
      }
      setWeek(Array.isArray(d.week) ? d.week : [])
      setToday(d.today || null)
      setStudent(d.student || null)
    } catch {
      setErr(t("加载失败"))
      setWeek([])
    } finally {
      setBusy(false)
    }
  }, [t])

  useEffect(() => {
    if (kid?.id) load(kid.id)
    else if (!kidsLoading) load()
  }, [kid?.id, kidsLoading, load])

  // 去掉跨周重复后，这一周实际有几节课
  const classCount = useMemo(() => {
    const set = new Set(week.map((r) => `${r.day}|${r.start_time}|${r.course}|${r.teacher}`))
    return set.size
  }, [week])

  const todayKey = today?.weekday || ""

  return (
    <div className="pb-8">
      <div className="flex items-start justify-between gap-2 pt-4">
        <div className="min-w-0">
          <div className="text-[17px] font-semibold text-neutral-900">{t("时间表")}</div>
          <div className="mt-0.5 text-[12.5px] text-neutral-500">
            {student?.grade ? `${student.grade}` : t("孩子每周固定课表")}
            {student?.name ? ` · ${student.name}` : ""}
          </div>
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

      {multi && kid && <ChildSwitcher kids={kids} current={kid.id} onSelect={select} />}

      {busy || kidsLoading ? (
        <div className="mt-4 space-y-3">
          {Array.from({ length: 3 }).map((_, i) => (
            <div key={i} className="h-20 animate-pulse rounded-2xl bg-neutral-200/50" />
          ))}
        </div>
      ) : err ? (
        <div className="mt-6 rounded-2xl bg-white p-4 text-center text-[13px] text-red-600 ring-1 ring-neutral-200/70">
          {err}
        </div>
      ) : (
        <>
          {/* 今天 */}
          <div className="mt-4 rounded-2xl bg-white p-4 ring-1 ring-neutral-200/70">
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
                    {c.teacher && (
                      <span className="shrink-0 text-[11.5px] text-neutral-400">{c.teacher}</span>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* 整周：一天一段，手机上看得清，不做成挤成一团的表格 */}
          <div className="mt-3 rounded-2xl bg-white p-4 ring-1 ring-neutral-200/70">
            <div className="flex items-center justify-between pb-1">
              <div className="inline-flex items-center gap-1.5 text-[13.5px] font-medium text-neutral-900">
                <CalendarDays className="h-4 w-4" strokeWidth={1.7} />
                {t("整周课表")}
              </div>
              <span className="text-[11.5px] text-neutral-400">
                {classCount} {t("节")}
              </span>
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
                      <div
                        className={
                          "mb-1 inline-flex items-center gap-1.5 text-[12px] font-medium " +
                          (isToday ? "text-neutral-900" : "text-neutral-400")
                        }
                      >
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
        title={student?.name ? `${student.name} · ${t("时间表")}` : t("时间表")}
        subtitle={student?.grade || ""}
        week={week}
        todayKey={todayKey}
      />
    </div>
  )
}
