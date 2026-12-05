"use client"

/**
 * 月历网格 —— 全站唯一一份（2026-12-07 收口）
 *
 * 只管「星期表头 + 7 栏格子 + 补位空格 + 今天/选中态」。
 * 每页自己的标题栏、筛选器、右侧明细、图例都留在页面里，不塞进来，
 * 免得为了统一外观把 6 个页面的功能都绑死在这一份组件上。
 *
 * 用法：
 *   const cells = monthCells(year, month)          // lib/calendar-grid
 *   <MonthGrid cells={cells} today={todayKey()} selected={picked} onPick={setPicked}
 *     renderDay={(key, day) => <>…</>} dayClassName={(key) => key === maybeHoliday ? "bg-rose-50" : ""} />
 */

import React from "react"
import { weekdayLabels } from "@/lib/calendar-grid"

export type MonthGridProps = {
  /** lib/calendar-grid 的 monthCells() 结果 */
  cells: (string | null)[]
  /** 今天，用来高亮；用 todayKey() 算 */
  today?: string
  /** 当前选中日期键 */
  selected?: string | null
  /** 点某天（不传则格子不可点） */
  onPick?: (key: string) => void
  /** 格子里的内容 */
  renderDay?: (key: string, dayNumber: number) => React.ReactNode
  /** 额外 class（底色、置灰等），返回的字符串会拼到格子外层 */
  dayClassName?: (key: string) => string
  /** 数字徽标的额外 class */
  dayNumberClassName?: (key: string) => string
  /** 周一开头（默认）还是周日开头 */
  weekStartsOn?: 0 | 1
  /** 格子最小高度，默认 h-[76px] */
  cellClassName?: string
  /** 空位格子样式 */
  emptyClassName?: string
}

export default function MonthGrid({
  cells,
  today,
  selected,
  onPick,
  renderDay,
  dayClassName,
  dayNumberClassName,
  weekStartsOn = 1,
  cellClassName = "min-h-[76px]",
  emptyClassName = "bg-white",
}: MonthGridProps) {
  const labels = weekdayLabels(weekStartsOn)

  return (
    <div>
      <div className="grid grid-cols-7 mb-1">
        {labels.map((d) => (
          <div key={d} className="text-center text-xs font-medium text-gray-500 py-1">
            {d}
          </div>
        ))}
      </div>

      <div className="grid grid-cols-7 gap-px bg-gray-100 rounded-lg overflow-hidden">
        {cells.map((key, i) => {
          if (!key) {
            return <div key={`empty-${i}`} className={emptyClassName} />
          }
          const dayNumber = Number(key.slice(8, 10))
          const isToday = today === key
          const isSelected = selected === key
          const extra = dayClassName ? dayClassName(key) : ""
          const numExtra = dayNumberClassName ? dayNumberClassName(key) : ""
          const cls = [
            "text-left p-1 sm:p-1.5 transition-colors",
            cellClassName,
            isSelected ? "ring-2 ring-inset ring-primary bg-primary/5" : "hover:bg-gray-50",
            extra,
          ].filter(Boolean).join(" ")

          const inner = (
            <>
              <span
                className={`inline-flex h-6 w-6 items-center justify-center rounded-full text-xs font-medium ${
                  isToday ? "bg-primary text-primary-foreground" : numExtra || "text-gray-700"
                }`}
              >
                {dayNumber}
              </span>
              {renderDay ? renderDay(key, dayNumber) : null}
            </>
          )

          if (!onPick) {
            return <div key={key} className={cls}>{inner}</div>
          }
          return (
            <button
              key={key}
              type="button"
              onClick={() => onPick(key)}
              className={`${cls} bg-white focus:outline-none focus:ring-2 focus:ring-inset focus:ring-primary`}
            >
              {inner}
            </button>
          )
        })}
      </div>
    </div>
  )
}
