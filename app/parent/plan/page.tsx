"use client"

import { useEffect, useState } from "react"
import { CheckCircle2, Circle, Target } from "lucide-react"
import { useLanguage } from "@/contexts/language-context"
import { useParentChild } from "@/hooks/useParentChild"
import { getTemplate } from "@/lib/plan-templates"

/**
 * 孩子的学习计划（家长端，2026-12-11）
 *
 * 老板要的：学生自己打勾，家长端看得到同样的进度（只读，不给家长代打勾，
 * 免得家长帮孩子点完 —— 要改让老师改）。
 */
type Item = { d: number; week: string; task: string }
type Plan = { id: string; title: string; template?: string; start_date?: string; items: Item[]; progress: Record<string, string>; total: number; done: number; note?: string }

export default function ParentPlanPage() {
  const { t } = useLanguage()
  const { kids, kid: current, loading: kidsLoading } = useParentChild()
  const [pickId, setPickId] = useState("")
  const [plan, setPlan] = useState<Plan | null>(null)
  const [loading, setLoading] = useState(true)

  const studentId = pickId || current?.id || ""

  useEffect(() => {
    if (!studentId) { setPlan(null); setLoading(false); return }
    let alive = true
    setLoading(true)
    ;(async () => {
      try {
        const d = await fetch(`/api/study-plan?studentId=${encodeURIComponent(studentId)}`, { cache: "no-store" }).then((r) => r.json())
        if (alive) setPlan(Array.isArray(d?.plans) ? d.plans[0] || null : null)
      } catch {
        if (alive) setPlan(null)
      } finally {
        if (alive) setLoading(false)
      }
    })()
    return () => { alive = false }
  }, [studentId])

  const weeks = plan ? Array.from(new Set(plan.items.map((x) => x.week))) : []
  const tpl = plan?.template ? getTemplate(plan.template) : null
  const pct = plan && plan.total ? Math.round((plan.done / plan.total) * 100) : 0

  return (
    <div className="pb-8">
      <div className="pt-3 text-[17px] font-semibold text-neutral-900">{t("学习计划")}</div>
      <div className="mt-0.5 text-[12.5px] text-neutral-500">{t("孩子每天打勾的进度，跟学生端一样")}</div>

      {kids.length > 1 && (
        <div className="mt-3 flex flex-wrap gap-2">
          {kids.map((c: any) => (
            <button
              key={c.id}
              type="button"
              onClick={() => setPickId(c.id)}
              className={"rounded-full px-3 py-1.5 text-[12.5px] " + (studentId === c.id ? "bg-neutral-900 text-white" : "bg-white text-neutral-700 ring-1 ring-neutral-200")}
            >
              {c.name}
            </button>
          ))}
        </div>
      )}

      {kidsLoading || loading ? (
        <div className="mt-4 space-y-2">{[1, 2, 3].map((i) => <div key={i} className="h-12 animate-pulse rounded-2xl bg-neutral-200/50" />)}</div>
      ) : !plan ? (
        <div className="mt-4 rounded-2xl bg-white p-6 text-center text-[13px] leading-relaxed text-neutral-500 ring-1 ring-neutral-200/70">
          {t("还没有安排计划")}
        </div>
      ) : (
        <>
          <div className="mt-3 rounded-2xl bg-white p-4 ring-1 ring-neutral-200/70">
            <div className="text-[13.5px] font-medium text-neutral-900">{plan.title}</div>
            <div className="mt-0.5 text-[11.5px] text-neutral-400">
              {plan.start_date ? `${t("开始")} ${String(plan.start_date).slice(0, 10)}` : ""}
            </div>
            <div className="mt-2 flex items-baseline justify-between">
              <span className="text-[12.5px] text-neutral-500">{t("已完成")}</span>
              <span className="text-[15px] font-semibold tabular-nums text-neutral-900">{plan.done} / {plan.total}</span>
            </div>
            <div className="mt-2 h-2 overflow-hidden rounded-full bg-neutral-100">
              <div className="h-full rounded-full bg-neutral-900" style={{ width: `${pct}%` }} />
            </div>
          </div>

          {weeks.map((w) => (
            <div key={w} className="mt-4">
              <div className="px-1 text-[12px] font-medium text-neutral-500">{w}</div>
              <div className="mt-1.5 divide-y divide-neutral-100 rounded-2xl bg-white ring-1 ring-neutral-200/70">
                {plan.items.filter((x) => x.week === w).map((it) => {
                  const dt = plan.progress?.[String(it.d)]
                  return (
                    <div key={it.d} className="flex items-start gap-3 px-4 py-3">
                      {dt ? <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" strokeWidth={2} /> : <Circle className="mt-0.5 h-5 w-5 shrink-0 text-neutral-300" strokeWidth={2} />}
                      <span className="min-w-0 flex-1">
                        <span className="block text-[13.5px] leading-snug text-neutral-900">{it.task}</span>
                        <span className="mt-0.5 block text-[11px] text-neutral-400">{t("第")} {it.d} {t("天")}{dt ? ` · ${dt} ${t("打勾")}` : ""}</span>
                      </span>
                    </div>
                  )
                })}
              </div>
            </div>
          ))}

          {tpl?.goals?.length ? (
            <div className="mt-4 rounded-2xl bg-white p-4 ring-1 ring-neutral-200/70">
              <div className="flex items-center gap-1.5 text-[13px] font-medium text-neutral-900">
                <Target className="h-4 w-4 text-neutral-400" strokeWidth={1.8} />{t("一个月最终目标")}
              </div>
              <ul className="mt-2 space-y-1.5">
                {tpl.goals.map((g) => (
                  <li key={g} className="flex items-start gap-2 text-[12.5px] leading-relaxed text-neutral-700">
                    <span className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-neutral-400" />{g}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}

          {plan.note ? <div className="mt-3 px-1 text-[11px] leading-relaxed text-neutral-400">{plan.note}</div> : null}
        </>
      )}
    </div>
  )
}
