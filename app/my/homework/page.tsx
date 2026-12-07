"use client"

import { useLanguage } from "@/contexts/language-context"
import { useStudentHome } from "@/hooks/useStudentHome"
import { AlertCircle, CheckCircle2 } from "lucide-react"

/**
 * 我的作业（2026-12-07 改版：照家长端版式）
 *
 * 家长端约定：标题写第一行（text-[17px] font-semibold）、纯列表 divide-y、
 * 不用 PageLayout、不用 Card —— 外壳已经有顶栏，页面里再套一层卡片就是后台味。
 */
export default function MyHomeworkPage() {
  const { t } = useLanguage()
  const { data, loading, error, reload } = useStudentHome()

  const hw: any[] = data?.homework || []
  const pending = hw.filter((h) => !h.submitted)
  const done = hw.filter((h) => h.submitted)

  return (
    <div className="pt-3">
      <div className="text-[17px] font-semibold text-neutral-900">{t("我的作业")}</div>
      <div className="mt-0.5 text-[12px] text-neutral-400">
        {t("未交")} {pending.length} {t("项")} · {t("已交")} {done.length} {t("项")}
      </div>

      {loading ? (
        <div className="mt-4 space-y-3">
          {[1, 2, 3].map((i) => <div key={i} className="h-14 animate-pulse rounded-xl bg-neutral-200/50" />)}
        </div>
      ) : error ? (
        <div className="pt-8 text-center text-[13px] text-neutral-500">
          <p className="flex items-center justify-center gap-1.5"><AlertCircle className="h-4 w-4" />{error}</p>
          <button type="button" className="mt-3 rounded-full bg-neutral-900 px-4 py-1.5 text-[12.5px] text-white" onClick={reload}>
            {t("重新加载")}
          </button>
        </div>
      ) : hw.length === 0 ? (
        <div className="py-12 text-center text-[13px] text-neutral-400">{t("暂时没有作业")}</div>
      ) : (
        <div className="mt-2 divide-y divide-neutral-100">
          {hw.map((h) => (
            <div key={h.id} className="py-3">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <div className="text-[14px] leading-snug text-neutral-900">{h.title}</div>
                  <div className="mt-0.5 text-[11.5px] text-neutral-400">
                    {t(h.subject || "")}
                    {h.dueDate ? ` · ${t("截止")} ${String(h.dueDate).slice(0, 10)}` : ""}
                  </div>
                  {h.description && (
                    <p className="mt-1 line-clamp-3 whitespace-pre-wrap text-[12px] leading-relaxed text-neutral-500">{h.description}</p>
                  )}
                </div>
                <div className="shrink-0 pt-0.5 text-[12px]">
                  {h.submitted ? (
                    <span className="inline-flex items-center gap-1 text-emerald-600">
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      {h.submissionStatus === "graded" ? `${t("已批")} ${h.score ?? ""}` : t("已交")}
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 text-orange-600">
                      <AlertCircle className="h-3.5 w-3.5" />{t("未交")}
                    </span>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
