"use client"

import React from "react"
import { X, CalendarDays, User } from "lucide-react"
import { useLanguage } from "@/contexts/language-context"

/**
 * 课表全屏预览（2026-12-12）
 *
 * 老板要「时间表上面显示全屏预览」：页内只放一个「全屏」按钮，点开铺满整屏，
 * 换页/背景都盖住，方便家长把手机递给孩子或转横屏看整周课表。
 *
 * 为什么不用 requestFullscreen()：iOS Safari 不支持元素全屏（只支持 video），
 * 家长一半是 iPhone，点了没反应。所以用一个 fixed 覆盖层，行为一致。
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

const DAYS: { key: string; zh: string }[] = [
  { key: "Monday", zh: "周一" },
  { key: "Tuesday", zh: "周二" },
  { key: "Wednesday", zh: "周三" },
  { key: "Thursday", zh: "周四" },
  { key: "Friday", zh: "周五" },
  { key: "Saturday", zh: "周六" },
  { key: "Sunday", zh: "周日" },
]

export default function TimetableFullscreen({
  open,
  onClose,
  title,
  subtitle,
  week,
  todayKey,
}: {
  open: boolean
  onClose: () => void
  title: string
  subtitle?: string
  week: TsRow[]
  todayKey?: string
}) {
  const { t } = useLanguage()
  if (!open) return null

  const days = DAYS.map((d) => {
    const items = week
      .filter((r) => r.day === d.key)
      .sort((a, b) => a.start_time.localeCompare(b.start_time))
    const uniq: TsRow[] = []
    const seen = new Set<string>()
    for (const r of items) {
      const k = `${r.start_time}|${r.course}|${r.teacher || ""}`
      if (seen.has(k)) continue
      seen.add(k)
      uniq.push(r)
    }
    return { ...d, items: uniq }
  }).filter((d) => d.items.length > 0)

  return (
    <div className="fixed inset-0 z-[70] flex flex-col bg-white">
      <div className="flex shrink-0 items-center justify-between border-b border-neutral-100 px-4 py-3">
        <div className="min-w-0">
          <div className="truncate text-[16px] font-semibold text-neutral-900">{title}</div>
          {subtitle ? <div className="truncate text-[12px] text-neutral-400">{subtitle}</div> : null}
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label={t("关闭")}
          className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-neutral-100 text-neutral-600"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto px-4 py-3">
        {days.length === 0 ? (
          <div className="py-16 text-center text-[13px] text-neutral-400">{t("还没有排课")}</div>
        ) : (
          <div className="space-y-4">
            {days.map((d) => (
              <div key={d.key}>
                <div
                  className={
                    "mb-1 inline-flex items-center gap-1.5 text-[13px] font-medium " +
                    (d.key === todayKey ? "text-neutral-900" : "text-neutral-400")
                  }
                >
                  <CalendarDays className="h-3.5 w-3.5" strokeWidth={1.8} />
                  {t(d.zh)}
                  {d.key === todayKey && <span className="h-1.5 w-1.5 rounded-full bg-neutral-900" />}
                </div>
                <div className="divide-y divide-neutral-100">
                  {d.items.map((c) => (
                    <div key={c.id + c.start_time + c.course} className="flex items-start gap-3 py-3">
                      <span className="w-[104px] shrink-0 text-[13px] tabular-nums text-neutral-600">
                        {c.start_time}
                        <span className="text-neutral-300">–{c.end_time}</span>
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block text-[15px] font-medium text-neutral-900">{c.course || t("课程")}</span>
                        <span className="mt-0.5 flex flex-wrap items-center gap-x-2 text-[12px] text-neutral-400">
                          {c.teacher ? (
                            <span className="inline-flex items-center gap-0.5">
                              <User className="h-3 w-3" strokeWidth={2} />
                              {c.teacher}
                            </span>
                          ) : null}
                          {c.room ? <span>{c.room}</span> : null}
                        </span>
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
