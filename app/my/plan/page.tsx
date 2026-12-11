"use client"

import { useEffect, useState } from "react"
import { CheckCircle2, Circle, Loader2, Target } from "lucide-react"
import { useLanguage } from "@/contexts/language-context"
import { getTemplate } from "@/lib/plan-templates"

/**
 * 我的计划（学生端，2026-12-11）
 *
 * 老板发的「30 天烘焙打勾计划」：一天一个小任务，学生自己点一下打勾，家长端/老师端立刻看得到进度。
 * 版式照学生端规矩：标题第一行 + 纯列表，不套 Card。
 */
type Item = { d: number; week: string; task: string }
type Plan = {
  id: string
  title: string
  template?: string
  start_date?: string
  items: Item[]
  progress: Record<string, string>
  total: number
  done: number
  note?: string
}

export default function MyPlanPage() {
  const { t } = useLanguage()
  const [plan, setPlan] = useState<Plan | null>(null)
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState<number | null>(null)

  useEffect(() => {
    let alive = true
    ;(async () => {
      try {
        const d = await fetch("/api/study-plan", { cache: "no-store" }).then((r) => r.json())
        if (alive) setPlan(Array.isArray(d?.plans) ? d.plans[0] || null : null)
      } catch {
        if (alive) setPlan(null)
      } finally {
        if (alive) setLoading(false)
      }
    })()
    return () => { alive = false }
  }, [])

  async function tick(day: number) {
    if (!plan || busy) return
    setBusy(day)
    const on = !plan.progress?.[String(day)]
    try {
      const r = await fetch("/api/study-plan", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "tick", planId: plan.id, day, on }),
      })
      if (!r.ok) throw new Error("fail")
      // 本地即时生效，避免整页重拉
      const progress = { ...(plan.progress || {}) }
      if (on) progress[String(day)] = new Date().toISOString().slice(0, 10)
      else delete progress[String(day)]
      const done = Object.keys(progress).length
      setPlan({ ...plan, progress, done })
    } catch { /* 失败就保持原样，用户再点一次 */ } finally {
      setBusy(null)
    }
  }

  const weeks = plan ? Array.from(new Set(plan.items.map((x) => x.week))) : []
  const tpl = plan?.template ? getTemplate(plan.template) : null

  if (loading) {
    return (
      <div className="pb-8">
        <div className="pt-3 text-[17px] font-semibold text-neutral-900">{t("我的计划")}</div>
        <div className="mt-4 space-y-2">{[1, 2, 3, 4].map((i) => <div key={i} className="h-12 animate-pulse rounded-2xl bg-neutral-200/50" />)}</div>
      </div>
    )
  }

  if (!plan) {
    return (
      <div className="pb-8">
        <div className="pt-3 text-[17px] font-semibold text-neutral-900">{t("我的计划")}</div>
        <div className="mt-4 rounded-2xl bg-white p-6 text-center text-[13px] leading-relaxed text-neutral-500 ring-1 ring-neutral-200/70">
          {t("老师还没有给你安排计划。安排好了这里会出现每天的小任务，做完打勾就行。")}
        </div>
      </div>
    )
  }

  const pct = plan.total ? Math.round((plan.done / plan.total) * 100) : 0

  return (
    <div className="pb-8">
      <div className="pt-3 text-[17px] font-semibold text-neutral-900">{plan.title}</div>
      <div className="mt-0.5 text-[12.5px] text-neutral-500">
        {plan.start_date ? `${t("开始")} ${String(plan.start_date).slice(0, 10)}` : t("每天一个小目标")}
      </div>

      {/* 进度 */}
      <div className="mt-3 rounded-2xl bg-white p-4 ring-1 ring-neutral-200/70">
        <div className="flex items-baseline justify-between">
          <span className="text-[13px] text-neutral-500">{t("已完成")}</span>
          <span className="text-[15px] font-semibold tabular-nums text-neutral-900">{plan.done} / {plan.total}</span>
        </div>
        <div className="mt-2 h-2 overflow-hidden rounded-full bg-neutral-100">
          <div className="h-full rounded-full bg-neutral-900 transition-all" style={{ width: `${pct}%` }} />
        </div>
      </div>

      {/* 按周分组 */}
      {weeks.map((w) => (
        <div key={w} className="mt-4">
          <div className="px-1 text-[12px] font-medium text-neutral-500">{w}</div>
          <div className="mt-1.5 divide-y divide-neutral-100 rounded-2xl bg-white ring-1 ring-neutral-200/70">
            {plan.items.filter((x) => x.week === w).map((it) => {
              const dt = plan.progress?.[String(it.d)]
              return (
                <button
                  key={it.d}
                  type="button"
                  onClick={() => tick(it.d)}
                  disabled={busy === it.d}
                  className="flex w-full items-start gap-3 px-4 py-3 text-left active:bg-neutral-50"
                >
                  {dt ? (
                    <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" strokeWidth={2} />
                  ) : busy === it.d ? (
                    <Loader2 className="mt-0.5 h-5 w-5 shrink-0 animate-spin text-neutral-300" />
                  ) : (
                    <Circle className="mt-0.5 h-5 w-5 shrink-0 text-neutral-300" strokeWidth={2} />
                  )}
                  <span className="min-w-0 flex-1">
                    <span className="block text-[13.5px] leading-snug text-neutral-900">{it.task}</span>
                    <span className="mt-0.5 block text-[11px] text-neutral-400">
                      {t("第")} {it.d} {t("天")}{dt ? ` · ${dt} ${t("打勾")}` : ""}
                    </span>
                  </span>
                </button>
              )
            })}
          </div>
        </div>
      ))}

      {/* 目标 */}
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

      {plan.note ? (
        <div className="mt-3 px-1 text-[11px] leading-relaxed text-neutral-400">{plan.note}</div>
      ) : null}
    </div>
  )
}
