"use client"

import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { X, Printer } from 'lucide-react'
import TimetableBoard from '@/components/timetable/TimetableBoard'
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
 *
 * 版式本体在 components/timetable/TimetableBoard.tsx，
 * 家长端 /parent/timetable、学生端 /my/timetable 也用同一个组件渲染
 * （2026-12-12 老板：「那个时间表还是没有按全屏预览的显示」）。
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

  return createPortal(
    <div className="fixed inset-0 z-[999] overflow-auto overscroll-contain bg-gradient-to-br from-slate-50 via-white to-indigo-50 print:static print:bg-white">
      <style>{`
        :root { --tt-time-col: 44px; }
        @media (min-width: 768px) { :root { --tt-time-col: 110px; } }
        @media print {
          @page { size: landscape; margin: 10mm; }
          body { background: #fff !important; }
          .no-print { display: none !important; }
          .print-grid { box-shadow: none !important; border: 1px solid #e5e7eb !important; }
        }
      `}</style>

      <div className="mx-auto w-full max-w-[1500px] px-3 py-4 md:px-6 md:py-8 print:px-0 print:py-0">
        {/* 按钮单独一行：跟课表并排会把表挤窄（390px 屏上只剩 212px，课名全被截断） */}
        <div className="mb-2 flex items-center justify-end gap-2 no-print md:mb-4">
          <div className="flex shrink-0 items-center gap-2 no-print">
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

        <TimetableBoard
          days={days}
          slots={slots}
          cells={cells}
          gradeLabel={gradeLabel}
          centerName={centerName}
          note={`${t("课程如有调整以中心最新通知为准 ·")} ${centerName}`}
          showHeader
        />
      </div>
    </div>,
    document.body
  )
}
