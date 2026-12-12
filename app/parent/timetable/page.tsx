"use client"

import React, { useCallback, useEffect, useState } from "react"
import TimetableGrid from "@/components/portal/TimetableGrid"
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

export default function ParentTimetablePage() {
  const { kids, kid, select, multi, loading: kidsLoading } = useParentChild()
  const { t } = useLanguage()
  const [week, setWeek] = useState<Row[]>([])
  const [today, setToday] = useState<{ date: string; weekday: string; weekday_zh: string; classes: Row[] } | null>(null)
  const [student, setStudent] = useState<{ name: string; grade: string; center: string } | null>(null)
  const [busy, setBusy] = useState(true)
  const [err, setErr] = useState("")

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
  const todayKey = today?.weekday || ""

  return (
    <div className="flex min-h-full flex-col pb-2">
      <div className="pt-4 text-[17px] font-semibold text-neutral-900">{t("时间表")}</div>
      <div className="mt-0.5 text-[12.5px] text-neutral-500">
        {student?.grade ? `${student.grade}` : t("孩子每周固定课表")}
        {student?.name ? ` · ${student.name}` : ""}
      </div>

      {multi && kid && <ChildSwitcher kids={kids} current={kid.id} onSelect={select} />}

      {busy || kidsLoading ? (
        <div className="mt-4 space-y-3">
          {[1, 2, 3].map((i) => <div key={i} className="h-20 animate-pulse rounded-2xl bg-neutral-200/50" />)}
        </div>
      ) : err ? (
        <div className="mt-6 rounded-2xl bg-white p-4 text-center text-[13px] text-red-600 ring-1 ring-neutral-200/70">{err}</div>
      ) : (
        <>
          <div className="mt-3 flex items-center justify-between text-[11.5px] text-neutral-500">
            <span>
              {t("今天")}
              {today?.weekday_zh ? ` · ${t(today.weekday_zh)}` : ""}
              {today?.classes?.length ? ` · ${today.classes.length}${t("节")}` : ` · ${t("今天没有课")}`}
            </span>
            <span className="tabular-nums text-neutral-400">{today?.date || ""}</span>
          </div>
          <TimetableGrid week={week} todayKey={todayKey} />
        </>
      )}
    </div>
  )
}
