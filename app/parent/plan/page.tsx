"use client"

import { useEffect, useState } from "react"
import { CheckCircle2, Circle } from "lucide-react"
import { useLanguage } from "@/contexts/language-context"
import { useParentChild } from "@/hooks/useParentChild"

/**
 * 孩子的学习计划（家长端，2026-12-11 改版）
 *
 * 学生自己挑计划、自己选开始日期、自己打勾；家长端只读同一份进度，不能代打勾。
 * 不跟 PDF 的日期走：第 N 天的日期 = 开始日 + (N-1) 天。
 */
type Item = { d: number; week: string; task: string; weekEn?: string; taskEn?: string }
type Plan = { id: string; title: string; titleEn?: string; template?: string; start_date?: string; items: Item[]; progress: Record<string, string>; total: number; done: number; note?: string; noteEn?: string }

function dayDate(start?: string, d?: number) {
  if (!start || !d) return ""
  const base = String(start).slice(0, 10)
  const [y, m, dd] = base.split("-").map(Number)
  if (!y || !m || !dd) return ""
  const t = new Date(Date.UTC(y, m - 1, dd))
  t.setUTCDate(t.getUTCDate() + (d - 1))
  return `${String(t.getUTCMonth() + 1).padStart(2, "0")}-${String(t.getUTCDate()).padStart(2, "0")}`
}

export default function ParentPlanPage() {
  const { t, language } = useLanguage()
  const isEn = language === "en"
  const { kids, kid: current, loading: kidsLoading } = useParentChild()
  const [pickId, setPickId] = useState("")
  const [plans, setPlans] = useState<Plan[]>([])
  const [loading, setLoading] = useState(true)

  const studentId = pickId || current?.id || ""

  useEffect(() => {
    if (!studentId) { setPlans([]); setLoading(false); return }
    let alive = true
    setLoading(true)
    ;(async () => {
      try {
        const d = await fetch(`/api/study-plan?studentId=${encodeURIComponent(studentId)}`, { cache: "no-store" }).then((r) => r.json())
        if (alive) setPlans(Array.isArray(d?.plans) ? d.plans : [])
      } catch {
        if (alive) setPlans([])
      } finally {
        if (alive) setLoading(false)
      }
    })()
    return () => { alive = false }
  }, [studentId])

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
        <div className="mt-4 space-y-2">{[1, 2, 3].map((i) => <div key={i} className="h-14 animate-pulse rounded-2xl bg-neutral-200/50" />)}</div>
      ) : plans.length === 0 ? (
        <div className="mt-4 rounded-2xl bg-white p-6 text-center text-[13px] leading-relaxed text-neutral-500 ring-1 ring-neutral-200/70">
          {t("孩子还没有开始学习计划，可以在学生端自己挑一个来开始")}
        </div>
      ) : (
        plans.map((plan) => {
          const pct = plan.total ? Math.round((plan.done / plan.total) * 100) : 0
          const weeks = Array.from(new Set(plan.items.map((x) => x.week)))
          return (
            <div key={plan.id} className="mt-4">
              <div className="text-[15px] font-semibold text-neutral-900">{isEn ? (plan.titleEn || plan.title) : plan.title}</div>
              <div className="mt-0.5 text-[11.5px] text-neutral-500">
                {plan.start_date ? `${t("开始")} ${String(plan.start_date).slice(0, 10)}` : ""}
              </div>

              <div className="mt-2 rounded-2xl bg-white p-4 ring-1 ring-neutral-200/70">
                <div className="flex items-baseline justify-between">
                  <span className="text-[12.5px] text-neutral-500">{t("已完成")}</span>
                  <span className="text-[15px] font-semibold tabular-nums text-neutral-900">{plan.done} / {plan.total} · {pct}%</span>
                </div>
                <div className="mt-2 h-2 overflow-hidden rounded-full bg-neutral-100">
                  <div className="h-full rounded-full bg-neutral-900" style={{ width: `${pct}%` }} />
                </div>
              </div>

              {weeks.map((w) => (
                <div key={w} className="mt-3">
                  <div className="px-1 text-[11.5px] font-medium text-neutral-500">
                    {isEn ? (plan.items.find((x) => x.week === w)?.weekEn || w) : w}
                  </div>
                  <div className="mt-1.5 divide-y divide-neutral-100 rounded-2xl bg-white ring-1 ring-neutral-200/70">
                    {plan.items.filter((x) => x.week === w).map((it) => {
                      const done = plan.progress?.[String(it.d)]
                      const dd = dayDate(plan.start_date, it.d)
                      return (
                        <div key={it.d} className="flex items-start gap-3 px-4 py-3">
                          {done ? <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" strokeWidth={2} /> : <Circle className="mt-0.5 h-5 w-5 shrink-0 text-neutral-300" strokeWidth={2} />}
                          <span className="min-w-0 flex-1">
                            <span className={"block text-[13.5px] leading-snug " + (done ? "text-neutral-400 line-through" : "text-neutral-900")}>
                              {isEn ? (it.taskEn || it.task) : it.task}
                            </span>
                            <span className="mt-0.5 block text-[11px] text-neutral-400">{t("第")} {it.d} {t("天")}{dd ? ` · ${dd}` : ""}</span>
                          </span>
                        </div>
                      )
                    })}
                  </div>
                </div>
              ))}

              {plan.note ? <div className="mt-2 px-1 text-[11px] leading-relaxed text-neutral-400">{isEn ? (plan.noteEn || plan.note) : plan.note}</div> : null}
            </div>
          )
        })
      )}
    </div>
  )
}
