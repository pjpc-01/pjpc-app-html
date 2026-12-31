"use client"

import React from "react"
import TimetableBoard from "@/components/timetable/TimetableBoard"
import { getSubjectColor, subjectOfCourse } from "@/lib/subject-colors"
import { useLanguage } from "@/contexts/language-context"

/**
 * 家长端 / 学生端 整屏课表（2026-12-12 第二版）
 *
 * 老板：「那个时间表还是没有按全屏预览的显示叻」
 * → 以前这里是自己画的表格（无颜色、短星期「一」，跟后台全屏预览长得不一样）。
 *   现在整块交给 components/timetable/TimetableBoard.tsx，跟后台预览同一份版式：
 *   顶部中心名 + 每周课程时间表 + 年级 chip + 时段/天/已排统计，科目按颜色分块。
 */

export type TsRow = {
  id: string
  day: string
  start_time: string
  end_time: string
  course: string
  teacher?: string
  room?: string
}

/** 课名里的「Form 2 / Standard 3」前缀在课表格里是废话（整张表就是同一年级），去掉省宽度 */
function shortCourse(name?: string) {
  return subjectOfCourse(name || "")
}

/** 中心代码 → 显示名（家长端/学生端表头用） */
const CENTER_LABEL: Record<string, string> = {
  PU1: "PJPC 温馨小屋",
  BATU14: "PJPC BATU 14",
}

const DAYS: { key: string; label: string }[] = [
  { key: "Monday", label: "周一" },
  { key: "Tuesday", label: "周二" },
  { key: "Wednesday", label: "周三" },
  { key: "Thursday", label: "周四" },
  { key: "Friday", label: "周五" },
  { key: "Saturday", label: "周六" },
  { key: "Sunday", label: "周日" },
]

export default function TimetableGrid({
  week,
  todayKey,
  gradeLabel,
  subtitle,
  centerCode,
  centerName,
  bleed = "-mx-5",
  fill = true,
}: {
  week: TsRow[]
  todayKey?: string
  gradeLabel?: string
  subtitle?: string
  /** 学生所属中心代码（PU1 / BATU14），表头显示成中文名 */
  centerCode?: string
  centerName?: string
  /** 负边距拉满：家长端外壳 px-5 传 -mx-5，学生端 px-4 传 -mx-4 */
  bleed?: string
  fill?: boolean
}) {
  const { t } = useLanguage()

  // 去掉重复（同天同时段同课同老师会出现「每周模板行 + 真实日期行」两份）
  const rows = React.useMemo(() => {
    const seen = new Set<string>()
    const out: TsRow[] = []
    for (const r of week) {
      const k = `${r.day}|${r.start_time}|${r.end_time}|${r.course}|${r.teacher || ""}`
      if (seen.has(k)) continue
      seen.add(k)
      out.push(r)
    }
    return out
  }, [week])

  // 周一至周五固定显示（没课也保留列，星期五不会消失）；周末有课才加
  const days = React.useMemo(() => {
    const used = new Set(rows.map((r) => r.day))
    const weekdays = new Set(["Monday", "Tuesday", "Wednesday", "Thursday", "Friday"])
    return DAYS.filter((d) => weekdays.has(d.key) || used.has(d.key))
  }, [rows])

  const slots = React.useMemo(() => {
    const map = new Map<string, { key: string; start: string; end: string }>()
    for (const r of rows) {
      const key = `${r.start_time}|${r.end_time}`
      if (!map.has(key)) map.set(key, { key, start: r.start_time, end: r.end_time })
    }
    return [...map.values()].sort((a, b) => a.start.localeCompare(b.start))
  }, [rows])

  const cells = React.useMemo(() => {
    const map: Record<string, { title: string; teacher?: string; colorClass?: string }[]> = {}
    for (const r of rows) {
      const si = slots.findIndex((s) => s.start === r.start_time && s.end === r.end_time)
      if (si < 0) continue
      const k = `${r.day}|${si}`
      ;(map[k] = map[k] || []).push({
        title: shortCourse(r.course) || t("课程"),
        teacher: r.teacher || "",
        colorClass: getSubjectColor(subjectOfCourse(r.course)),
      })
    }
    return map
  }, [rows, slots, t])

  if (!rows.length) {
    return (
      <div className={`${bleed} mt-4 flex flex-1 items-center justify-center`}>
        <div className="text-center text-[12.5px] text-neutral-400">{t("还没有排课")}</div>
      </div>
    )
  }

  return (
    <div className={`${bleed} mt-2 flex min-h-0 flex-1 flex-col overflow-hidden px-4 pt-1 md:px-0`}>
      <style>{`
        :root { --tt-time-col: 42px; }
        @media (min-width: 768px) { :root { --tt-time-col: 110px; } }
      `}</style>
      <TimetableBoard
        days={days}
        slots={slots.map((s) => ({ start: s.start, end: s.end }))}
        cells={cells}
        gradeLabel={gradeLabel}
        subtitle={subtitle}
        centerName={centerName || CENTER_LABEL[centerCode || ""] || "PJPC 安亲班"}
        todayKey={todayKey}
        fill={fill}
        mobileList
      />
    </div>
  )
}
