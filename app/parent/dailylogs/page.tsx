"use client"

import React from "react"
import { useParentPortal } from "@/hooks/useParentPortal"
import { useStudentDailyLogs, MEAL_LABELS, MOOD_LABELS } from "@/hooks/useDailyLogs"
import { useLanguage } from "@/contexts/language-context"

/**
 * 家长端每日日志（2026-12-05）
 * 以前必须带 ?child= 才显示，从首页点进来永远是「请从家长首页选择孩子」——
 * 现在直接取第一个孩子，多孩子时在上面给个切换。
 */

export default function ParentDailyLogsPage() {
  const { children, loading } = useParentPortal()
  const { t } = useLanguage()
  const [pick, setPick] = React.useState<string>("")
  const kid = children.find((c) => c.id === pick) || children[0]
  const { logs, loading: logBusy } = useStudentDailyLogs(kid?.id, 30)

  return (
    <div className="pt-3">
      <div className="text-[17px] font-semibold text-neutral-900">{t("每日日志")}</div>

      {children.length > 1 && (
        <div className="mt-2 flex gap-2 overflow-x-auto">
          {children.map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => setPick(c.id)}
              className={
                "shrink-0 rounded-full px-3 py-1 text-[12px] " +
                (kid?.id === c.id ? "bg-neutral-900 text-white" : "bg-white text-neutral-600 ring-1 ring-neutral-200")
              }
            >
              {c.name}
            </button>
          ))}
        </div>
      )}

      {loading || logBusy ? (
        <div className="mt-4 space-y-3">
          {[1, 2, 3].map((i) => <div key={i} className="h-16 animate-pulse rounded-xl bg-neutral-200/50" />)}
        </div>
      ) : (logs || []).length === 0 ? (
        <div className="py-12 text-center text-[13px] text-neutral-400">{t("老师还没填日志")}</div>
      ) : (
        <div className="mt-2 divide-y divide-neutral-100">
          {logs.map((log: any) => (
            <div key={log.id} className="py-3">
              <div className="text-[12px] tabular-nums text-neutral-400">
                {String(log.date || "").slice(5, 10).replace("-", "/")}
              </div>
              {log.activities && <div className="mt-1 text-[13.5px] text-neutral-900">{log.activities}</div>}
              {log.notes && <div className="mt-0.5 text-[12.5px] text-neutral-600">{log.notes}</div>}
              <div className="mt-1 flex gap-3 text-[11.5px] text-neutral-400">
                {log.meal && <span>{MEAL_LABELS[log.meal] || log.meal}</span>}
                {log.mood && <span>{MOOD_LABELS[log.mood] || log.mood}</span>}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
