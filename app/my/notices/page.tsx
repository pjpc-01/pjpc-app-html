"use client"

import { useLanguage } from "@/contexts/language-context"
import { useStudentHome } from "@/hooks/useStudentHome"
import { AlertCircle } from "lucide-react"

/** 公告（2026-12-07 改版：照家长端版式 —— 标题第一行 + 纯列表） */
export default function MyNoticesPage() {
  const { t } = useLanguage()
  const { data, loading, error, reload } = useStudentHome()

  const notices: any[] = data?.notices || []

  return (
    <div className="pb-8">
      <div className="pt-3 text-[17px] font-semibold text-neutral-900">{t("公告")}</div>
      <div className="mt-0.5 text-[12.5px] text-neutral-500">{t("中心发布的通知")}</div>

      {loading ? (
        <div className="mt-4 space-y-3">
          {[1, 2, 3].map((i) => <div key={i} className="h-16 animate-pulse rounded-xl bg-neutral-200/50" />)}
        </div>
      ) : error ? (
        <div className="mt-6 rounded-2xl bg-white p-4 text-center text-[13px] text-neutral-500 ring-1 ring-neutral-200/70">
          <p className="flex items-center justify-center gap-1.5"><AlertCircle className="h-4 w-4" />{error}</p>
          <button type="button" className="mt-3 rounded-full bg-neutral-900 px-4 py-1.5 text-[12.5px] text-white" onClick={reload}>
            {t("重新加载")}
          </button>
        </div>
      ) : notices.length === 0 ? (
        <div className="py-12 text-center text-[13px] text-neutral-400">{t("暂时没有公告")}</div>
      ) : (
        <div className="mt-2 divide-y divide-neutral-100">
          {notices.map((n) => (
            <div key={n.id} className="py-3">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0 flex-1 text-[14px] leading-snug text-neutral-900">{n.title}</div>
                <span className="shrink-0 text-[11px] tabular-nums text-neutral-400">{String(n.date || "").slice(0, 10)}</span>
              </div>
              {n.description && (
                <p className="mt-1 whitespace-pre-wrap text-[12.5px] leading-relaxed text-neutral-500">{n.description}</p>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
