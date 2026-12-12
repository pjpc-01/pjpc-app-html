"use client"

import React, { useEffect, useState } from "react"
import TimetableGrid from "@/components/portal/TimetableGrid"
import { useLanguage } from "@/contexts/language-context"
import { gradeLabel } from "@/lib/grades"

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

export default function MyTimetablePage() {
  const { t } = useLanguage()
  const [week, setWeek] = useState<Row[]>([])
  const [today, setToday] = useState<{ date: string; weekday: string; weekday_zh: string; classes: Row[] } | null>(null)
  const [student, setStudent] = useState<{ name: string; grade: string; center?: string } | null>(null)
  const [busy, setBusy] = useState(true)
  const [err, setErr] = useState("")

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

  const todayKey = today?.weekday || ""

  return (
    <div className="flex h-[calc(100dvh-114px)] flex-col pb-2">
      {busy ? (
        <div className="mt-4 space-y-3">
          {[1, 2, 3].map((i) => <div key={i} className="h-20 animate-pulse rounded-2xl bg-neutral-200/50" />)}
        </div>
      ) : err ? (
        <div className="mt-6 rounded-2xl bg-white p-4 text-center text-[13px] text-neutral-500 ring-1 ring-neutral-200/70">{err}</div>
      ) : (
        <>
          <TimetableGrid
            week={week}
            todayKey={todayKey}
            bleed="-mx-4"
            gradeLabel={gradeLabel(student?.grade) || undefined}
            centerCode={student?.center || undefined}
          />
        </>
      )}
    </div>
  )
}
