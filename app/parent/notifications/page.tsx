"use client"

import React, { useEffect, useState } from "react"
import { ChevronLeft } from "lucide-react"
import { useParentPortal } from "@/hooks/useParentPortal"
import { useLanguage } from "@/contexts/language-context"

/**
 * 家长端通知（2026-12-05 改成一列消息，照 BEI BEI 那个样式）
 *
 * 以前：一张张卡片 + 大标题 + 说明文字，手机上又要滑很久。
 * 现在：一行一条 —— 左边日期，右边标题 + 两行摘要；点开看全文，返回回到列表。
 */

type Ann = {
  id: string
  title?: string
  content?: string
  description?: string
  date?: string
  created?: string
  priority?: string
  centerName?: string
}

export default function ParentNotificationsPage() {
  const { loading } = useParentPortal()
  const { t } = useLanguage()
  const [rows, setRows] = useState<Ann[]>([])
  const [busy, setBusy] = useState(true)
  const [open, setOpen] = useState<Ann | null>(null)

  useEffect(() => {
    let alive = true
    ;(async () => {
      try {
        const res = await fetch(`/api/announcements?perPage=30&sort=-created`)
        const data = await res.json()
        const payload = data?.data || data
        const list: Ann[] =
          (payload && (payload.items || payload.data || payload.records)) || (Array.isArray(payload) ? payload : [])
        if (alive) setRows(list)
      } catch {
        if (alive) setRows([])
      } finally {
        if (alive) setBusy(false)
      }
    })()
    return () => { alive = false }
  }, [])

  const dt = (a: Ann) => String(a.date || a.created || "").slice(0, 10)

  if (open) {
    return (
      <div className="pt-3">
        <button type="button" onClick={() => setOpen(null)} className="mb-3 flex items-center gap-1 text-[13px] text-neutral-500">
          <ChevronLeft className="h-4 w-4" /> {t("返回")}
        </button>
        <div className="text-[17px] font-semibold leading-snug text-neutral-900">{open.title || t("公告")}</div>
        <div className="mt-1 text-[12px] text-neutral-400">
          {dt(open).slice(5).replace("-", "/")}
          {open.centerName ? ` · ${open.centerName}` : ""}
        </div>
        <div className="mt-4 whitespace-pre-wrap text-[14px] leading-relaxed text-neutral-800">
          {open.content || open.description || ""}
        </div>
      </div>
    )
  }

  return (
    <div className="pt-3">
      <div className="text-[17px] font-semibold text-neutral-900">{t("通知")}</div>

      {loading || busy ? (
        <div className="mt-4 space-y-3">
          {[1, 2, 3, 4].map((i) => <div key={i} className="h-14 animate-pulse rounded-xl bg-neutral-200/50" />)}
        </div>
      ) : rows.length === 0 ? (
        <div className="py-12 text-center text-[13px] text-neutral-400">{t("暂无通知消息")}</div>
      ) : (
        <div className="mt-2 divide-y divide-neutral-100">
          {rows.map((a) => (
            <button
              key={a.id}
              type="button"
              onClick={() => setOpen(a)}
              className="flex w-full gap-3 py-3 text-left active:bg-neutral-50"
            >
              <div className="w-11 shrink-0 pt-0.5 text-[12.5px] tabular-nums text-neutral-400">
                {dt(a) ? dt(a).slice(5).replace("-", "/") : "—"}
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <span className="truncate text-[14px] font-medium text-neutral-900">{a.title || t("公告")}</span>
                  {a.priority === "high" && (
                    <span className="shrink-0 rounded-full bg-rose-50 px-2 py-0.5 text-[10.5px] text-rose-600">
                      {t("重要")}
                    </span>
                  )}
                </div>
                <div className="mt-0.5 line-clamp-2 text-[12.5px] leading-snug text-neutral-500">
                  {(a.content || a.description || "").slice(0, 80)}
                </div>
              </div>
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
