"use client"

import React from "react"
import { useLanguage } from "@/contexts/language-context"

/**
 * 整屏课表（家长端 / 学生端共用）2026-12-12
 *
 * 老板口径：「不是要全屏（按钮），我要全屏中显示的时间表而已」
 * → 时间表页上面直接摆一张铺满宽度、一屏看得完的课表：左竖列时段、顶横排星期，
 *   不要卡片留白、不要横向滚动条、不要「点开全屏」这一步。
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
  return String(name || "")
    .replace(/^\s*(Form|Tingkatan)\s*\d+\s*/i, "")
    .replace(/^\s*Standard\s*\d+\s*/i, "")
    .trim()
}

const DAYS: { key: string; zh: string; short: string }[] = [
  { key: "Monday", zh: "周一", short: "一" },
  { key: "Tuesday", zh: "周二", short: "二" },
  { key: "Wednesday", zh: "周三", short: "三" },
  { key: "Thursday", zh: "周四", short: "四" },
  { key: "Friday", zh: "周五", short: "五" },
  { key: "Saturday", zh: "周六", short: "六" },
  { key: "Sunday", zh: "周日", short: "日" },
]

export default function TimetableGrid({
  week,
  todayKey,
  bleed = "-mx-5",
  heightClass = "h-[62dvh]",
}: {
  week: TsRow[]
  todayKey?: string
  /** 负边距拉满：家长端外壳 px-5 传 -mx-5，学生端 px-4 传 -mx-4 */
  bleed?: string
  /** 课表占多高：要「全屏」就传 calc(100dvh - 外壳+标题的高度) */
  heightClass?: string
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

  // 只摆「有课的那几天」，周末空着就不占一列 —— 手机 7 列会挤成碎片
  const days = React.useMemo(() => {
    const used = new Set(rows.map((r) => r.day))
    return DAYS.filter((d) => used.has(d.key))
  }, [rows])

  const slots = React.useMemo(() => {
    const map = new Map<string, { key: string; start: string; end: string }>()
    for (const r of rows) {
      const key = `${r.start_time}|${r.end_time}`
      if (!map.has(key)) map.set(key, { key, start: r.start_time, end: r.end_time })
    }
    return [...map.values()].sort((a, b) => a.start.localeCompare(b.start))
  }, [rows])

  if (!rows.length) {
    return <div className="py-10 text-center text-[12.5px] text-neutral-400">{t("还没有排课")}</div>
  }

  const cell = (dayKey: string, slotKey: string) => {
    const hit = rows.filter(
      (r) => r.day === dayKey && `${r.start_time}|${r.end_time}` === slotKey
    )
    if (!hit.length) return null
    return hit
  }

  return (
    <div className={`${bleed} mt-2 flex ${heightClass} min-h-[220px] flex-col overflow-hidden`}>
      <table className="h-full w-full table-fixed border-collapse">
        <colgroup>
          <col style={{ width: days.length >= 6 ? "20%" : "23%" }} />
          {days.map((d) => (
            <col key={d.key} />
          ))}
        </colgroup>
        <thead>
          <tr>
            <th className="border-b border-neutral-200 py-1.5 text-left text-[10.5px] font-normal text-neutral-400">
              {t("时段")}
            </th>
            {days.map((d) => (
              <th
                key={d.key}
                className={
                  "border-b border-neutral-200 py-1.5 text-center text-[12px] font-medium " +
                  (d.key === todayKey ? "text-neutral-900" : "text-neutral-500")
                }
              >
                {t(d.short)}
                {d.key === todayKey && <span className="ml-0.5 inline-block h-1 w-1 rounded-full bg-neutral-900 align-middle" />}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {slots.map((s) => (
            <tr key={s.key} style={{ height: `${100 / slots.length}%` }}>
              <td className="border-b border-neutral-100 py-3 pr-1 align-middle text-[10.5px] tabular-nums leading-tight text-neutral-500">
                {s.start}
                <br />
                {s.end}
              </td>
              {days.map((d) => {
                const items = cell(d.key, s.key)
                return (
                  <td
                    key={d.key + s.key}
                    className="border-b border-l border-neutral-100 px-1 py-3 align-middle first:border-l-0"
                  >
                    {items ? (
                      <div className="space-y-1">
                        {items.map((c) => (
                          <div key={c.id + c.course}>
                            <div className="text-[12.5px] font-medium leading-tight text-neutral-900">
                              {shortCourse(c.course) || t("课程")}
                            </div>
                            {c.teacher ? (
                              <div className="text-[10.5px] leading-tight text-neutral-500">{c.teacher}</div>
                            ) : null}
                          </div>
                        ))}
                      </div>
                    ) : (
                      <span className="text-[10px] text-neutral-200">—</span>
                    )}
                  </td>
                )
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
