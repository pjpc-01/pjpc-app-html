"use client"

import { GraduationCap, Clock } from "lucide-react"
import { useLanguage } from "@/contexts/language-context"
import { subjectOfCourse } from "@/lib/subject-colors"

/**
 * 课表板（家长端 / 学生端 / 后台全屏预览 共用一份）2026-12-12
 *
 * 老板：「那个时间表还是没有按全屏预览的显示叻」
 * → 以前后台预览一套、家长学生端另一套（表格线 + 短星期 + 没颜色），看起来就不是同一个东西。
 *   现在把预览的版式抽成这个组件，三处都用它渲染，谁也不用再抄一遍。
 *
 * fill=true 时表格撑满剩余高度（家长端/学生端要「一屏看完」）；
 * false 时每个格子有最小高度（后台预览、打印）。
 */

export interface BoardDay { key: string; label: string }
export interface BoardSlot { start: string; end: string }
export interface BoardCell { title: string; teacher?: string; colorClass?: string }

interface Props {
  days: BoardDay[]
  slots: BoardSlot[]
  /** key = `${dayKey}|${slotIndex}` */
  cells: Record<string, BoardCell[]>
  centerName?: string
  gradeLabel?: string
  subtitle?: string
  /** 是否显示顶部标题区（中心名 + 每周课程时间表 + 年级 + 统计） */
  showHeader?: boolean
  /** 撑满父容器高度 */
  fill?: boolean
  todayKey?: string
  note?: string
  /** 手机用按天列表（不挤 5 列）；桌面仍用表格 */
  mobileList?: boolean
}

/**
 * 双师（DLP）会被拆成两行存库：同一节、同一门课、两位老师。
 * 显示时必须并成一格，否则家长看到「SC 两次」以为排错了 —— 老板 2026-12-12 就是这么被搞火的。
 * 同一节课（同一天同一时段同一科目）不管几行，都合成一张卡：科目 + DLP，老师用「 + 」连接。
 */
function mergeCells(list: BoardCell[]): BoardCell[] {
  const groups = new Map<string, BoardCell[]>()
  for (const c of list) {
    const key = subjectOfCourse(c.title) || c.title
    const arr = groups.get(key) || []
    arr.push(c)
    groups.set(key, arr)
  }
  const out: BoardCell[] = []
  for (const [key, arr] of groups) {
    const teachers = [...new Set(arr.map((c) => (c.teacher || "").trim()).filter(Boolean))]
    const dup = teachers.length > 1   // 两位老师才算双师；同一人两行只是重复记录
    out.push({
      title: dup ? `${key} + DLP` : key,
      teacher: teachers.join(" + "),
      colorClass: arr[0].colorClass,
    })
  }
  return out
}

export default function TimetableBoard({
  days, slots, cells,
  centerName = "PJPC 安亲班",
  gradeLabel,
  subtitle,
  showHeader = true,
  fill = false,
  todayKey,
  note,
  mobileList = false,
}: Props) {
  const { t } = useLanguage()

  const totalCells = slots.length * days.length
  let filled = 0
  for (let i = 0; i < slots.length; i++) {
    for (const d of days) if ((cells[`${d.key}|${i}`] || []).length > 0) filled++
  }

  const cols = `var(--tt-time-col) repeat(${days.length}, minmax(0, 1fr))`

  return (
    <div className={fill ? "flex h-full min-h-0 flex-col" : ""}>
      {showHeader && (
        <div className="mb-3 flex items-start gap-3">
          <div className="hidden h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-indigo-600 text-white shadow-lg shadow-indigo-200 md:flex print:hidden">
            <GraduationCap className="h-7 w-7" />
          </div>
          <div className="min-w-0">
            <div className="text-[11px] font-medium uppercase tracking-wide text-indigo-600 md:text-sm">{t(centerName)}</div>
            <h1 className="text-[19px] font-bold leading-tight text-gray-900 md:text-3xl">{t("每周课程时间表")}</h1>
            <div className="mt-1 flex flex-wrap items-center gap-2 text-[12px] text-gray-500 md:gap-3 md:text-sm">
              {gradeLabel && (
                <span className="rounded-full bg-indigo-100 px-2.5 py-0.5 font-semibold text-indigo-700">{t(gradeLabel)}</span>
              )}
              {subtitle && <span className="truncate">{subtitle}</span>}
              <span className="text-[11.5px] md:text-sm">
                {slots.length} {t("个时段 ·")} {days.length} {t("天 · 已排")} {filled}/{totalCells} {t("格")}
              </span>
            </div>
          </div>
        </div>
      )}

      {mobileList && (
        <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto pb-4 md:hidden">
          {days.map((d) => {
            const daySlots = slots.map((slot, si) => ({
              slot, si, list: mergeCells(cells[`${d.key}|${si}`] || []),
            })).filter((x) => x.list.length > 0)
            return (
              <section key={d.key} className="rounded-2xl border border-gray-200 bg-white p-3">
                <div className="mb-2 flex items-center justify-between">
                  <h3 className={"text-[13px] font-semibold " + (d.key === todayKey ? "text-indigo-700" : "text-neutral-900")}>{t(d.label)}</h3>
                  {d.key === todayKey && (
                    <span className="rounded-full bg-indigo-50 px-2 py-0.5 text-[10px] font-medium text-indigo-700">{t("今天")}</span>
                  )}
                </div>
                {daySlots.length === 0 ? (
                  <p className="py-2 text-[12px] text-neutral-400">{t("这天没有课")}</p>
                ) : (
                  <div className="space-y-2">
                    {daySlots.map(({ slot, si, list }) => (
                      <div key={si} className="flex items-start gap-2">
                        <div className="w-[38px] shrink-0 pt-1 text-[10px] font-semibold tabular-nums text-neutral-500">
                          {slot.start}
                          <div className="text-[9px] font-normal text-neutral-400">{slot.end}</div>
                        </div>
                        <div className="min-w-0 flex-1 space-y-1">
                          {list.map((c, ci) => (
                            <div key={ci} className={`rounded-xl border px-2.5 py-2 ${c.colorClass || "bg-slate-50 border-slate-200"}`}>
                              <div className="break-words text-[12.5px] font-semibold leading-tight">{subjectOfCourse(c.title) || c.title}</div>
                              {c.teacher && (
                                <div className="mt-0.5 break-words text-[10.5px] leading-tight text-gray-600">{c.teacher}</div>
                              )}
                            </div>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            )
          })}
        </div>
      )}

      <div className={fill ? `${mobileList ? "hidden md:flex" : "flex"} min-h-0 flex-1 flex-col overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-xl shadow-gray-200/50` : `${mobileList ? "hidden md:block" : ""} print-grid overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-xl shadow-gray-200/50`}>
        {/* 表头 */}
        <div
          className="grid shrink-0 border-b border-gray-200 bg-gradient-to-r from-gray-50 to-gray-100/70"
          style={{ gridTemplateColumns: cols }}
        >
          <div className="flex items-center justify-center gap-1 px-1 py-2 text-center text-[10px] font-semibold uppercase tracking-wider text-gray-500 md:px-3 md:py-4 md:text-xs">
            <Clock className="h-3.5 w-3.5" /> {t("时段")}
          </div>
          {days.map((d) => (
            <div key={d.key} className="px-1 py-2 text-center md:px-3 md:py-4">
              <div
                className={
                  "text-[12px] font-bold md:text-base " +
                  (d.key === todayKey ? "text-indigo-700" : "text-gray-800")
                }
              >
                {t(d.label)}
              </div>
            </div>
          ))}
        </div>

        {/* 行 */}
        {slots.map((slot, si) => (
          <div
            key={`${slot.start}-${si}`}
            className={
              "grid border-b border-gray-100 last:border-b-0 " +
              (si % 2 ? "bg-gray-50/40 " : "bg-white ") +
              (fill ? "min-h-0 flex-1" : "")
            }
            style={{ gridTemplateColumns: cols }}
          >
            <div className="flex flex-col items-center justify-center border-r border-gray-100 px-1 py-2 md:px-3 md:py-4">
              <div className="text-[10.5px] font-bold tabular-nums text-gray-700 md:text-sm">{slot.start}</div>
              <div className="mt-0.5 text-[9px] tabular-nums text-gray-400 md:text-[11px]">{slot.end}</div>
            </div>
            {days.map((d) => {
              const list = mergeCells(cells[`${d.key}|${si}`] || [])
              return (
                <div
                  key={`${d.key}-${si}`}
                  className={
                    "min-w-0 border-r border-gray-100 p-1 last:border-r-0 md:p-2 " +
                    (fill ? "flex items-center" : "min-h-[74px]")
                  }
                >
                  {list.length === 0 ? (
                    <div className="h-full w-full" />
                  ) : (
                    <div className="flex w-full flex-col gap-1 md:gap-1.5">
                      {list.map((c, ci) => (
                        <div
                          key={ci}
                          className={`min-w-0 rounded-md border px-1 py-1 md:rounded-lg md:px-2.5 md:py-2 ${c.colorClass || "bg-slate-50 border-slate-200"}`}
                        >
                          <div className="break-words text-[10.5px] font-semibold leading-tight md:text-[13px] md:leading-snug">
                            {subjectOfCourse(c.title) || c.title}
                          </div>
                          {c.teacher && (
                            <div className="mt-0.5 break-words text-[9px] leading-tight text-gray-600 md:text-[11px]">{c.teacher}</div>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        ))}
      </div>

      {note && (
        <div className="mt-2 shrink-0 text-center text-[10.5px] text-gray-400 md:mt-5 md:text-xs">{note}</div>
      )}
    </div>
  )
}
