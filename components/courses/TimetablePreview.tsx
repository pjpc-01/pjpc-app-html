"use client"

import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { X, Printer, GraduationCap, Clock } from 'lucide-react'
import { useLanguage } from "@/contexts/language-context";

export interface PreviewCell {
  title: string
  subject?: string
  teacher?: string
  colorClass?: string
}

export interface PreviewSlot {
  start: string
  end: string
}

interface Props {
  open: boolean
  onClose: () => void
  gradeLabel: string
  days: { key: string; label: string }[]
  slots: PreviewSlot[]
  /** key = `${dayKey}|${slotIndex}` */
  cells: Record<string, PreviewCell[]>
  centerName?: string
}

/**
 * 时间表全屏预览 —— 只读、无任何编辑控件，适合给家长/学生展示或投屏。
 * 配色柔和、字号放大，Esc 或右上角关闭，支持打印。
 */
export default function TimetablePreview({
  open, onClose, gradeLabel, days, slots, cells, centerName = 'PJPC 安亲班',
}: Props) {
  const { t } = useLanguage();
  // ⚠️ 必须走 portal：后台外壳的 ThemeRouteTransition 带 transform，
  // 会把 fixed 的包含块变成那个容器 → 预览层被挤在内容区里（手机上只剩 334px 宽）
  const [mounted, setMounted] = useState(false)
  useEffect(() => { setMounted(true) }, [])
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      window.removeEventListener('keydown', onKey)
      document.body.style.overflow = prev
    }
  }, [open, onClose])

  if (!open || !mounted) return null

  const totalCells = slots.length * days.length
  let filled = 0
  for (let i = 0; i < slots.length; i++) {
    for (const d of days) {
      if ((cells[`${d.key}|${i}`] || []).length > 0) filled++
    }
  }

  return createPortal(
    <div className="fixed inset-0 z-[999] overflow-auto overscroll-contain bg-gradient-to-br from-slate-50 via-white to-indigo-50 print:static print:bg-white">
      <style>{`
        :root { --tt-time-col: 52px; }
        @media (min-width: 768px) { :root { --tt-time-col: 110px; } }
        @media print {
          @page { size: landscape; margin: 10mm; }
          body { background: #fff !important; }
          .no-print { display: none !important; }
          .print-grid { box-shadow: none !important; border: 1px solid #e5e7eb !important; }
        }
      `}</style>

      <div className="mx-auto w-full max-w-[1500px] px-3 py-4 md:px-6 md:py-8 print:px-0 print:py-0">
        {/* 顶部 — 标题 + 操作 */}
        <div className="mb-3 flex items-start justify-between gap-2 md:mb-6 md:gap-4">
          <div className="flex min-w-0 items-center gap-3 md:gap-4">
            <div className="hidden h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-indigo-600 text-white shadow-lg shadow-indigo-200 md:flex print:shadow-none">
              <GraduationCap className="h-7 w-7" />
            </div>
            <div>
              <div className="text-sm font-medium text-indigo-600 tracking-wide uppercase">
                {centerName}
              </div>
              <h1 className="text-[19px] font-bold leading-tight text-gray-900 md:text-3xl">
                {t("每周课程时间表")}
              </h1>
              <div className="flex flex-wrap items-center gap-3 mt-1.5 text-sm text-gray-500">
                <span className="px-2.5 py-0.5 rounded-full bg-indigo-100 text-indigo-700 font-semibold">
                  {gradeLabel}
                </span>
                <span>{slots.length} {t("个时段 ·")} {days.length} {t("天 · 已排")} {filled}/{totalCells} {t("格")}</span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0 no-print">
            <button
              onClick={() => window.print()}
              className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-gray-200 bg-white px-2.5 text-[12.5px] font-medium text-gray-700 shadow-sm transition-colors hover:bg-gray-50 md:h-10 md:gap-2 md:px-4 md:text-sm"
            >
              <Printer className="h-4 w-4" /> {t("打印")}
            </button>
            <button
              onClick={onClose}
              className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-gray-900 px-2.5 text-[12.5px] font-medium text-white shadow-sm transition-colors hover:bg-gray-800 md:h-10 md:gap-2 md:px-4 md:text-sm"
            >
              <X className="h-4 w-4" /> {t("关闭")}
            </button>
          </div>
        </div>

        {/* 手机提示：整周已经按屏宽排满，看不清就双指放大 */}
        <div className="mb-2 text-[11px] text-gray-400 md:hidden no-print">
          {t("看不清可以双指放大")}
        </div>

        {/* 网格：按屏宽排满，不横滑；放大交给双指（viewport 已允许缩放） */}
        <div className="overflow-x-auto print:overflow-visible">
        <div className="print-grid min-w-0 overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-xl shadow-gray-200/50">
          {/* 表头 */}
          <div
            className="grid bg-gradient-to-r from-gray-50 to-gray-100/70 border-b border-gray-200"
            style={{ gridTemplateColumns: `var(--tt-time-col) repeat(${days.length}, minmax(0, 1fr))` }}
          >
            <div className="flex items-center justify-center gap-1 px-1 py-2 text-center text-[10px] font-semibold uppercase tracking-wider text-gray-500 md:px-3 md:py-4 md:text-xs">
              <Clock className="h-3.5 w-3.5" /> {t("时段")}
            </div>
            {days.map(d => (
              <div key={d.key} className="px-3 py-4 text-center">
                <div className="text-base font-bold text-gray-800">{d.label}</div>
              </div>
            ))}
          </div>

          {/* 行 */}
          {slots.map((slot, si) => (
            <div
              key={`${slot.start}-${si}`}
              className={`grid border-b border-gray-100 last:border-b-0 ${si % 2 ? 'bg-gray-50/40' : 'bg-white'}`}
              style={{ gridTemplateColumns: `var(--tt-time-col) repeat(${days.length}, minmax(0, 1fr))` }}
            >
              <div className="flex flex-col items-center justify-center border-r border-gray-100 px-1 py-2 md:px-3 md:py-4">
                <div className="text-[10.5px] font-bold tabular-nums text-gray-700 md:text-sm">{slot.start}</div>
                <div className="mt-0.5 text-[9px] tabular-nums text-gray-400 md:text-[11px]">{slot.end}</div>
              </div>
              {days.map(d => {
                const list = cells[`${d.key}|${si}`] || []
                return (
                  <div key={`${d.key}-${si}`} className="p-2 min-h-[74px] border-r border-gray-100 last:border-r-0">
                    {list.length === 0 ? (
                      <div className="h-full" />
                    ) : (
                      <div className="flex flex-col gap-1.5">
                        {list.map((c, ci) => (
                          <div
                            key={ci}
                            className={`rounded-md border px-1 py-1 md:rounded-lg md:px-2.5 md:py-2 ${c.colorClass || 'bg-slate-50 border-slate-200'}`}
                          >
                            <div className="text-[10.5px] font-semibold leading-tight text-gray-800 md:text-[13px] md:leading-snug">
                              {c.title}
                            </div>
                            {c.teacher && (
                              <div className="mt-0.5 hidden truncate text-[9px] text-gray-600 md:block md:text-[11px]">
                                {c.teacher}
                              </div>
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
        </div>

        <div className="mt-5 text-center text-xs text-gray-400 print:mt-3">
          {t("课程如有调整以中心最新通知为准 ·")} {centerName}
        </div>
      </div>
    </div>,
    document.body
  )
}
