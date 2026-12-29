"use client"

import { useEffect, useMemo, useRef, useState } from "react"
import { CheckCircle2, Circle, Loader2, Plus, Target, Sparkles, X } from "lucide-react"
import { useLanguage } from "@/contexts/language-context"

/**
 * 我的计划（学生端，2026-12-11 改版）
 *
 * 老板口径：
 * - 是一份「可以打勾的 to do list」，不是把 PDF 塞进去
 * - 不跟 PDF 的日期走，只按第 N 天；学生自己选哪天开始，就从那天起算
 * - 有多个计划可以让不同的学生挑着做，进度各自存
 */
type Item = { d: number; week: string; task: string; weekEn?: string; taskEn?: string }
type Plan = {
  id: string
  title: string
  titleEn?: string
  template?: string
  start_date?: string
  items: Item[]
  progress: Record<string, string>
  total: number
  done: number
  note?: string
  noteEn?: string
}
type Tpl = { key: string; title: string; titleEn?: string; subtitle?: string; subtitleEn?: string; count: number; goals?: string[]; footer?: string }

function todayMY() {
  const f = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kuala_Lumpur", year: "numeric", month: "2-digit", day: "2-digit" })
  return f.format(new Date())
}

/** 第 N 天的日期 = 开始日 + (N-1) 天 */
function dayDate(start?: string, d?: number) {
  if (!start || !d) return ""
  const base = String(start).slice(0, 10)
  const [y, m, dd] = base.split("-").map(Number)
  if (!y || !m || !dd) return ""
  const t = new Date(Date.UTC(y, m - 1, dd))
  t.setUTCDate(t.getUTCDate() + (d - 1))
  return `${String(t.getUTCMonth() + 1).padStart(2, "0")}-${String(t.getUTCDate()).padStart(2, "0")}`
}

export default function MyPlanPage() {
  const { t, language } = useLanguage()
  const isEn = language === "en"
  const [plans, setPlans] = useState<Plan[]>([])
  const [tpls, setTpls] = useState<Tpl[]>([])
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState<string>("")
  const [cancelBusy, setCancelBusy] = useState<string>("")
  const busyRef = useRef(false)   // 同步锁：连点两下不同天数时会并发 PATCH，后一条会用旧 progress 覆盖前面的勾
  const [openNew, setOpenNew] = useState(false)
  const [startDate, setStartDate] = useState(todayMY())

  async function load() {
    const d = await fetch("/api/study-plan", { cache: "no-store" }).then((r) => r.json()).catch(() => null)
    setPlans(Array.isArray(d?.plans) ? d.plans : [])
    const tp = await fetch("/api/study-plan?templates=1&includePlans=1", { cache: "no-store" }).then((r) => r.json()).catch(() => null)
    setTpls(Array.isArray(tp?.templates) ? tp.templates : [])
    setLoading(false)
  }

  useEffect(() => { load() }, [])

  async function tick(plan: Plan, day: number) {
    if (busyRef.current) return
    busyRef.current = true
    setBusy(`${plan.id}-${day}`)
    const on = !plan.progress?.[String(day)]
    try {
      const r = await fetch("/api/study-plan", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "tick", planId: plan.id, day, on }),
      })
      if (!r.ok) throw new Error("fail")
      const progress = { ...(plan.progress || {}) }
      if (on) progress[String(day)] = todayMY()
      else delete progress[String(day)]
      setPlans((prev) => prev.map((p) => (p.id === plan.id ? { ...p, progress, done: Object.keys(progress).length } : p)))
    } catch { /* 保持原样，再点一次 */ } finally { busyRef.current = false; setBusy("") }
  }

  async function startPlan(key: string) {
    if (busyRef.current) return
    busyRef.current = true
    setBusy(`start-${key}`)
    try {
      const r = await fetch("/api/study-plan", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "assign", template: key, startDate }),
      })
      if (!r.ok) throw new Error("fail")
      setOpenNew(false)
      await load()
    } catch { /* 失败就留着，让他再按一次 */ } finally { busyRef.current = false; setBusy("") }
  }

  async function cancelPlan(plan: Plan) {
    if (cancelBusy) return
    if (!window.confirm(t("取消这个计划？打勾记录也会一起清掉"))) return
    setCancelBusy(plan.id)
    try {
      const r = await fetch("/api/study-plan", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "remove", planId: plan.id }),
      })
      const d = await r.json().catch(() => ({}))
      if (!r.ok || !d?.success) throw new Error(String(d?.error || "取消失败"))
      setPlans((prev) => prev.filter((p) => p.id !== plan.id))
    } catch (e: any) {
      alert(String(e?.message || e))
    } finally {
      setCancelBusy("")
    }
  }

  const startedKeys = useMemo(() => plans.map((p) => p.template || ""), [plans])
  const available = tpls.filter((x) => !startedKeys.includes(x.key))

  if (loading) {
    return (
      <div className="pb-8">
        <div className="pt-3 text-[17px] font-semibold text-neutral-900">{t("我的计划")}</div>
        <div className="mt-4 space-y-2">{[1, 2, 3].map((i) => <div key={i} className="h-14 animate-pulse rounded-2xl bg-neutral-200/50" />)}</div>
      </div>
    )
  }

  return (
    <div className="pb-8">
      <div className="pt-3 text-[17px] font-semibold text-neutral-900">{t("我的计划")}</div>
      <div className="mt-0.5 text-[12.5px] text-neutral-500">{t("每天一个小目标，做完打勾")}</div>

      {/* 还没开始任何计划 → 直接给他挑 */}
      {plans.length === 0 && (
        <div className="mt-4 rounded-2xl bg-white p-4 ring-1 ring-neutral-200/70">
          <div className="text-[13px] font-medium text-neutral-900">{t("选一个计划来做")}</div>
          <div className="mt-1 text-[11.5px] leading-relaxed text-neutral-500">{t("选好后挑一个开始的日期，从那天起算第 1 天")}</div>
          <div className="mt-3 flex items-center gap-2">
            <input
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              className="h-9 rounded-xl border border-neutral-200 px-2 text-[12.5px] text-neutral-700"
            />
            <span className="text-[11px] text-neutral-400">{t("开始日期")}</span>
          </div>
        </div>
      )}

      {/* 计划列表 */}
      {plans.map((plan) => {
        const pct = plan.total ? Math.round((plan.done / plan.total) * 100) : 0
        const weeks = Array.from(new Set(plan.items.map((x) => x.week)))
        return (
          <div key={plan.id} className="mt-4">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0 text-[15px] font-semibold text-neutral-900">{isEn ? (plan.titleEn || plan.title) : plan.title}</div>
              <button
                type="button"
                onClick={() => cancelPlan(plan)}
                disabled={cancelBusy === plan.id}
                className="inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-1 text-[11.5px] text-neutral-400 ring-1 ring-neutral-200 active:bg-neutral-50 disabled:opacity-50"
              >
                <X className="h-3 w-3" strokeWidth={2} />{cancelBusy === plan.id ? "…" : t("取消计划")}
              </button>
            </div>
            <div className="mt-0.5 text-[11.5px] text-neutral-500">
              {plan.start_date ? `${t("开始")} ${String(plan.start_date).slice(0, 10)} · ${t("第")} 1 ${t("天")}` : ""}
            </div>

            <div className="mt-2 rounded-2xl bg-white p-4 ring-1 ring-neutral-200/70">
              <div className="flex items-baseline justify-between">
                <span className="text-[12.5px] text-neutral-500">{t("已完成")}</span>
                <span className="text-[15px] font-semibold tabular-nums text-neutral-900">{plan.done} / {plan.total} · {pct}%</span>
              </div>
              <div className="mt-2 h-2 overflow-hidden rounded-full bg-neutral-100">
                <div className="h-full rounded-full bg-neutral-900 transition-all" style={{ width: `${pct}%` }} />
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
                    const key = `${plan.id}-${it.d}`
                    return (
                      <button
                        key={it.d}
                        type="button"
                        onClick={() => tick(plan, it.d)}
                        disabled={busy === key}
                        className="flex w-full items-start gap-3 px-4 py-3 text-left active:bg-neutral-50"
                      >
                        {done ? (
                          <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" strokeWidth={2} />
                        ) : busy === key ? (
                          <Loader2 className="mt-0.5 h-5 w-5 shrink-0 animate-spin text-neutral-300" />
                        ) : (
                          <Circle className="mt-0.5 h-5 w-5 shrink-0 text-neutral-300" strokeWidth={2} />
                        )}
                        <span className="min-w-0 flex-1">
                          <span className={"block text-[13.5px] leading-snug " + (done ? "text-neutral-400 line-through" : "text-neutral-900")}>
                            {isEn ? (it.taskEn || it.task) : it.task}
                          </span>
                          <span className="mt-0.5 block text-[11px] text-neutral-400">
                            {t("第")} {it.d} {t("天")}{dd ? ` · ${dd}` : ""}
                          </span>
                        </span>
                      </button>
                    )
                  })}
                </div>
              </div>
            ))}

            {plan.note ? <div className="mt-2 px-1 text-[11px] leading-relaxed text-neutral-400">{isEn ? (plan.noteEn || plan.note) : plan.note}</div> : null}
          </div>
        )
      })}

      {/* 再加一个计划（已经有一个才显示；没有计划时上面那块就是选择器） */}
      {plans.length > 0 && available.length > 0 && (
        <div className="mt-5">
          {!openNew ? (
            <button
              type="button"
              onClick={() => setOpenNew(true)}
              className="flex w-full items-center justify-center gap-1.5 rounded-2xl bg-white px-4 py-3 text-[12.5px] text-neutral-600 ring-1 ring-neutral-200/70 active:bg-neutral-50"
            >
              <Plus className="h-4 w-4" strokeWidth={1.8} />{t("再加一个计划")}
            </button>
          ) : (
            <div className="rounded-2xl bg-white p-4 ring-1 ring-neutral-200/70">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-[13px] font-medium text-neutral-900">
                  <Sparkles className="h-4 w-4 text-neutral-400" strokeWidth={1.8} />{t("选一个计划来做")}
                </div>
                <button
                  type="button"
                  onClick={() => setOpenNew(false)}
                  className="rounded-full px-2 py-1 text-[11.5px] text-neutral-400 ring-1 ring-neutral-200 active:bg-neutral-50"
                >
                  {t("取消")}
                </button>
              </div>
              <div className="mt-2 flex items-center gap-2">
                <input
                  type="date"
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                  className="h-9 rounded-xl border border-neutral-200 px-2 text-[12.5px] text-neutral-700"
                />
                <span className="text-[11px] text-neutral-400">{t("开始日期")}</span>
              </div>
              <div className="mt-3 divide-y divide-neutral-100">
                {available.map((x) => (
                  <div key={x.key} className="flex items-center gap-3 py-2.5">
                    <span className="min-w-0 flex-1">
                      <span className="block text-[13px] text-neutral-900">{isEn ? (x.titleEn || x.title) : x.title}</span>
                      <span className="mt-0.5 block text-[11px] text-neutral-400">{x.count} {t("天")}</span>
                    </span>
                    <button
                      type="button"
                      onClick={() => startPlan(x.key)}
                      disabled={busy === `start-${x.key}`}
                      className="shrink-0 rounded-full bg-neutral-900 px-3 py-1.5 text-[12px] text-white active:opacity-80"
                    >
                      {busy === `start-${x.key}` ? "…" : t("开始")}
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* 还没开始的模板（没有任何计划时也走上面那块） */}
      {plans.length === 0 && tpls.length > 0 && (
        <div className="mt-3 divide-y divide-neutral-100 rounded-2xl bg-white ring-1 ring-neutral-200/70">
          {tpls.map((x) => (
            <div key={x.key} className="flex items-center gap-3 px-4 py-3">
              <span className="min-w-0 flex-1">
                <span className="block text-[13px] text-neutral-900">{isEn ? (x.titleEn || x.title) : x.title}</span>
                <span className="mt-0.5 block text-[11px] text-neutral-400">{x.count} {t("天")}</span>
              </span>
              <button
                type="button"
                onClick={() => startPlan(x.key)}
                disabled={busy === `start-${x.key}`}
                className="shrink-0 rounded-full bg-neutral-900 px-3 py-1.5 text-[12px] text-white active:opacity-80"
              >
                {busy === `start-${x.key}` ? "…" : t("开始")}
              </button>
            </div>
          ))}
        </div>
      )}

      {plans.length > 0 && plans.some((p) => p.id) && (
        <div className="mt-4 px-1 text-[11px] leading-relaxed text-neutral-400">
          {t("打勾会自动保存，家长和老师都看得到进度")}
        </div>
      )}
    </div>
  )
}
