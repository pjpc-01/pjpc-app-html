"use client"

import { useEffect, useMemo, useState } from "react"
import PageLayout from "@/components/layouts/PageLayout"
import { useLanguage } from "@/contexts/language-context"
import { useAuth } from "@/contexts/pocketbase-auth-context"
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { ChevronRight, ListChecks, Loader2, Trash2 } from "lucide-react"

/**
 * 学习计划（后台 / 老师）
 *
 * 2026-12-21 改版：
 * - 计划模板清单（点进去看 30 天详情）
 * - 派计划只留三个小框：学生 / 计划 / 开始日期
 * - 选了学生显示 namecard（有几个计划）+ 已派计划下拉，点开看进度
 */
type Stu = { id: string; name: string; grade?: string; class_name?: string; center?: string }
type TplItem = { d: number; week: string; task: string; weekEn?: string; taskEn?: string }
type Tpl = {
  key: string
  title: string
  titleEn?: string
  subtitle?: string
  subtitleEn?: string
  count: number
  footer?: string
  footerEn?: string
  items?: TplItem[]
  goals?: string[]
  goalsEn?: string[]
}
type Plan = {
  id: string
  title: string
  titleEn?: string
  student?: string
  studentName?: string
  template?: string
  start_date?: string
  items: TplItem[]
  progress?: Record<string, string>
  total?: number
  done?: number
  note?: string
  noteEn?: string
  assigned_by?: string
  created?: string
}

function weekList(items: TplItem[]) {
  return Array.from(new Set((items || []).map((x) => x.week)))
}

function planPct(p: Plan) {
  const total = p.total ?? (p.items?.length || 0)
  const done = p.done ?? 0
  return total > 0 ? Math.round((done / total) * 100) : 0
}

export default function StudyPlansPage() {
  const { t, language } = useLanguage()
  const isEn = language === "en"
  const { userProfile } = useAuth()
  const canDelete = ["admin", "office_admin"].includes(String(userProfile?.role || ""))

  const [students, setStudents] = useState<Stu[]>([])
  const [templates, setTemplates] = useState<Tpl[]>([])
  const [plans, setPlans] = useState<Plan[]>([])
  const [pickId, setPickId] = useState("")
  const [tplKey, setTplKey] = useState("")
  const [startDate, setStartDate] = useState("")
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState("")
  const [loading, setLoading] = useState(true)
  const [viewPlanId, setViewPlanId] = useState("")
  const [detail, setDetail] = useState<{ kind: "tpl"; tpl: Tpl } | { kind: "plan"; plan: Plan } | null>(null)

  const planCount = useMemo(() => {
    const m: Record<string, number> = {}
    for (const p of plans) if (p.student) m[p.student] = (m[p.student] || 0) + 1
    return m
  }, [plans])

  const pick = students.find((s) => s.id === pickId) || null
  const mine = useMemo(() => plans.filter((p) => p.student === pickId), [plans, pickId])

  async function loadPlans() {
    const d = await fetch("/api/study-plan", { cache: "no-store" }).then((r) => r.json()).catch(() => ({}))
    setPlans(Array.isArray(d?.plans) ? d.plans : [])
  }

  useEffect(() => {
    ;(async () => {
      try {
        const r = await fetch(
          `/api/pocketbase-proxy/api/collections/students/records?perPage=400&sort=name&fields=id,name,grade,class_name,center&filter=${encodeURIComponent('status="active"')}`,
          { cache: "no-store" },
        )
        const d = await r.json().catch(() => ({}))
        setStudents(Array.isArray(d?.items) ? d.items : [])
      } catch { /* ignore */ }
      const t2 = await fetch("/api/study-plan?templates=1&full=1", { cache: "no-store" }).then((r) => r.json()).catch(() => ({}))
      if (Array.isArray(t2?.templates)) {
        setTemplates(t2.templates)
        if (t2.templates[0]) setTplKey(t2.templates[0].key)
      }
      await loadPlans()
      setLoading(false)
    })()
  }, [])

  async function assign() {
    if (!pickId || !tplKey) return
    setBusy(true)
    setMsg("")
    try {
      const r = await fetch("/api/study-plan", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "assign", studentId: pickId, template: tplKey, startDate: startDate || undefined }),
      })
      const d = await r.json().catch(() => ({}))
      if (!d?.success) throw new Error(d?.error || "派发失败")
      setMsg(`${t("已派给")} ${pick?.name || ""}`)
      await loadPlans()
    } catch (e: any) {
      setMsg(String(e?.message || e))
    } finally {
      setBusy(false)
    }
  }

  async function remove(plan: Plan) {
    if (!window.confirm(t("删掉这个计划？打勾记录也一起没了"))) return
    const r = await fetch("/api/study-plan", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "remove", planId: plan.id }),
    }).catch(() => null)
    const d = await r?.json().catch(() => ({}))
    if (!r?.ok || !d?.success) {
      setMsg(String(d?.error || t("取消失败")))
      return
    }
    setDetail(null)
    setViewPlanId("")
    await loadPlans()
  }

  const stuLabel = (s: Stu) => {
    const n = planCount[s.id] || 0
    return `${s.name}${s.grade ? ` · ${s.grade}` : ""}${n ? ` · ${isEn ? `${n} plan${n === 1 ? "" : "s"}` : `${n} 个计划`}` : ""}`
  }

  const detailItems: TplItem[] = detail?.kind === "tpl" ? detail.tpl.items || [] : detail?.kind === "plan" ? detail.plan.items || [] : []
  const detailWeeks = weekList(detailItems)
  const detailTitle = detail
    ? detail.kind === "tpl"
      ? isEn ? detail.tpl.titleEn || detail.tpl.title : detail.tpl.title
      : isEn ? detail.plan.titleEn || detail.plan.title : detail.plan.title
    : ""
  const detailSub = detail
    ? detail.kind === "tpl"
      ? isEn ? detail.tpl.subtitleEn || detail.tpl.subtitle : detail.tpl.subtitle
      : `${detail.plan.studentName || ""}${detail.plan.start_date ? ` · ${t("开始")} ${String(detail.plan.start_date).slice(0, 10)}` : ""}`
    : ""
  const detailGoals: string[] = detail?.kind === "tpl"
    ? (isEn ? detail.tpl.goalsEn || detail.tpl.goals || [] : detail.tpl.goals || [])
    : []
  const detailFooter = detail
    ? detail.kind === "tpl"
      ? isEn ? detail.tpl.footerEn || detail.tpl.footer : detail.tpl.footer
      : isEn ? detail.plan.noteEn || detail.plan.note : detail.plan.note
    : ""

  return (
    <PageLayout
      title={t("学习计划")}
      description={t("看 30 天计划详情，选学生、计划和时间派下去")}
      backUrl="/"
      userRole="admin"
      background="from-slate-50 to-blue-50"
    >
      <div className="space-y-3">
        {/* 计划模板菜单：点进去看 30 天详情 */}
        <div className="rounded-2xl bg-white p-4 ring-1 ring-neutral-200/70">
          <div className="flex items-center gap-2 text-[13px] font-semibold text-neutral-900">
            <ListChecks className="h-4 w-4 text-neutral-400" />{t("计划模板")}
          </div>
          {loading ? (
            <div className="py-6 text-center text-[12px] text-neutral-400"><Loader2 className="mx-auto h-4 w-4 animate-spin" /></div>
          ) : (
            <div className="mt-1 divide-y divide-neutral-100">
              {templates.map((x) => (
                <button
                  key={x.key}
                  type="button"
                  onClick={() => setDetail({ kind: "tpl", tpl: x })}
                  className="flex w-full items-center justify-between gap-3 py-2.5 text-left active:bg-neutral-50"
                >
                  <span className="min-w-0">
                    <span className="block text-[13px] text-neutral-900">{isEn ? x.titleEn || x.title : x.title}</span>
                    <span className="block text-[11px] text-neutral-400">{x.count} {t("天")}</span>
                  </span>
                  <ChevronRight className="h-4 w-4 shrink-0 text-neutral-300" />
                </button>
              ))}
            </div>
          )}
        </div>

        {/* 派计划：只有三个小框 */}
        <div className="rounded-2xl bg-white p-4 ring-1 ring-neutral-200/70">
          <div className="grid gap-2 sm:grid-cols-[minmax(0,1.3fr)_minmax(0,1.3fr)_150px_auto]">
            <select
              value={pickId}
              onChange={(e) => { setPickId(e.target.value); setViewPlanId(""); setMsg("") }}
              className="h-10 min-w-0 rounded-xl bg-neutral-50 px-2.5 text-[12.5px] text-neutral-700 ring-1 ring-neutral-200"
            >
              <option value="">{t("选学生")}</option>
              {students.map((s) => <option key={s.id} value={s.id}>{stuLabel(s)}</option>)}
            </select>
            <select
              value={tplKey}
              onChange={(e) => setTplKey(e.target.value)}
              className="h-10 min-w-0 rounded-xl bg-neutral-50 px-2.5 text-[12.5px] text-neutral-700 ring-1 ring-neutral-200"
            >
              {templates.map((x) => (
                <option key={x.key} value={x.key}>{isEn ? x.titleEn || x.title : x.title}</option>
              ))}
            </select>
            <input
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              className="h-10 rounded-xl bg-neutral-50 px-2.5 text-[12.5px] text-neutral-700 ring-1 ring-neutral-200"
            />
            <button
              type="button"
              onClick={assign}
              disabled={!pickId || !tplKey || busy}
              className="inline-flex h-10 items-center justify-center gap-1.5 rounded-xl bg-neutral-900 px-4 text-[12.5px] text-white disabled:opacity-40"
            >
              {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <ListChecks className="h-3.5 w-3.5" />}
              {t("派计划")}
            </button>
          </div>
          {msg && <div className="mt-2 text-[12px] text-neutral-600">{msg}</div>}
        </div>

        {/* 全部计划：不再只在选了某个学生后才看得到（2026-12-23 老板：teacher-bot 建的计划在后台看不到） */}
        <div className="rounded-2xl bg-white p-4 ring-1 ring-neutral-200/70">
          <div className="flex items-center gap-2 text-[13px] font-semibold text-neutral-900">
            <ListChecks className="h-4 w-4 text-neutral-400" />{t("全部计划")}
            <span className="text-[11.5px] font-normal text-neutral-400">{plans.length}</span>
          </div>
          {loading ? (
            <div className="py-4 text-center text-[12px] text-neutral-400"><Loader2 className="mx-auto h-4 w-4 animate-spin" /></div>
          ) : plans.length === 0 ? (
            <p className="py-4 text-center text-[12px] text-neutral-400">{t("还没有计划")}</p>
          ) : (
            <div className="mt-1 divide-y divide-neutral-100">
              {plans.map((p) => {
                const source = p.assigned_by === "AI 老师"
                  ? t("AI 老师")
                  : String(p.assigned_by || "").includes("@student.")
                    ? t("学生自己")
                    : p.assigned_by === "老板" ? t("老板") : (p.assigned_by || "")
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => setDetail({ kind: "plan", plan: p })}
                    className="flex w-full items-center justify-between gap-3 py-2.5 text-left active:bg-neutral-50"
                  >
                    <span className="min-w-0">
                      <span className="block truncate text-[13px] text-neutral-900">{isEn ? p.titleEn || p.title : p.title}</span>
                      <span className="block truncate text-[11px] text-neutral-400">
                        {p.studentName || p.student || ""}
                        {source ? ` · ${source}` : ""}
                        {p.start_date ? ` · ${String(p.start_date).slice(0, 10)}` : ""}
                      </span>
                    </span>
                    <span className="shrink-0 text-[11.5px] tabular-nums text-neutral-500">{planPct(p)}%</span>
                  </button>
                )
              })}
            </div>
          )}
        </div>

        {/* 选中的学生：namecard（有几个计划）+ 已派计划下拉 */}
        {pick && (
          <div className="rounded-2xl bg-white p-3 ring-1 ring-neutral-200/70">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="truncate text-[13.5px] font-semibold text-neutral-900">{pick.name}</div>
                <div className="text-[11.5px] text-neutral-400">
                  {[pick.grade, pick.center].filter(Boolean).join(" · ")}
                  {pick.grade || pick.center ? " · " : ""}
                  {isEn ? `${mine.length} plan${mine.length === 1 ? "" : "s"}` : `${mine.length} 个计划`}
                </div>
              </div>
              {mine.length > 0 ? (
                <select
                  value={viewPlanId}
                  onChange={(e) => {
                    const id = e.target.value
                    setViewPlanId(id)
                    const p = mine.find((x) => x.id === id)
                    if (p) setDetail({ kind: "plan", plan: p })
                  }}
                  className="h-9 max-w-full rounded-xl bg-neutral-50 px-2.5 text-[12.5px] text-neutral-700 ring-1 ring-neutral-200"
                >
                  <option value="">{t("查看已派计划")}</option>
                  {mine.map((p) => (
                    <option key={p.id} value={p.id}>
                      {isEn ? p.titleEn || p.title : p.title}{p.start_date ? ` · ${String(p.start_date).slice(0, 10)}` : ""} · {planPct(p)}%
                    </option>
                  ))}
                </select>
              ) : (
                <span className="text-[11.5px] text-neutral-400">{t("还没有派计划")}</span>
              )}
            </div>
          </div>
        )}
      </div>

      {/* 30 天计划详情 */}
      <Dialog
        open={!!detail}
        onOpenChange={(o) => { if (!o) { setDetail(null); setViewPlanId("") } }}
      >
        <DialogContent className="max-w-2xl max-h-[88dvh] overflow-y-auto">
          {detail && (
            <>
              <DialogHeader>
                <DialogTitle className="pr-6 text-left text-[16px]">{detailTitle}</DialogTitle>
              </DialogHeader>
              {detailSub && <div className="text-[12px] leading-relaxed text-neutral-500">{detailSub}</div>}
              {detail.kind === "plan" && (
                <div className="mt-1">
                  <div className="flex items-baseline justify-between text-[12px] text-neutral-500">
                    <span>
                      {t("已完成")} <span className="font-semibold text-neutral-900">{detail.plan.done ?? 0} / {detail.plan.total ?? detailItems.length}</span>
                    </span>
                    <span className="text-[15px] font-semibold tabular-nums text-neutral-900">{planPct(detail.plan)}%</span>
                  </div>
                  <div className="mt-2 h-2 overflow-hidden rounded-full bg-neutral-100">
                    <div className="h-full rounded-full bg-neutral-900 transition-all" style={{ width: `${planPct(detail.plan)}%` }} />
                  </div>
                </div>
              )}
              <div className="mt-1 space-y-3">
                {detailWeeks.map((w) => (
                  <div key={w}>
                    <div className="text-[11.5px] font-medium text-neutral-500">
                      {isEn ? detailItems.find((x) => x.week === w)?.weekEn || w : w}
                    </div>
                    <div className="mt-1 divide-y divide-neutral-100 rounded-xl ring-1 ring-neutral-200/70">
                      {detailItems.filter((x) => x.week === w).map((it) => {
                        const done = detail.kind === "plan" && detail.plan.progress?.[String(it.d)]
                        return (
                          <div key={it.d} className="flex items-start gap-2 px-3 py-2">
                            <span className="w-8 shrink-0 text-[11px] leading-5 text-neutral-400">{t("第")} {it.d} {t("天")}</span>
                            <span className={"min-w-0 flex-1 text-[12.5px] leading-snug " + (done ? "text-neutral-400 line-through" : "text-neutral-900")}>
                              {isEn ? it.taskEn || it.task : it.task}
                            </span>
                          </div>
                        )
                      })}
                    </div>
                  </div>
                ))}
              </div>
              {detailGoals.length > 0 && (
                <div className="rounded-xl bg-neutral-50 p-3">
                  <div className="text-[11.5px] font-medium text-neutral-500">{t("月目标")}</div>
                  <ul className="mt-1 list-disc space-y-1 pl-4 text-[12px] leading-snug text-neutral-700">
                    {detailGoals.map((g, i) => <li key={i}>{g}</li>)}
                  </ul>
                </div>
              )}
              {detailFooter && <div className="text-[11px] leading-relaxed text-neutral-400">{detailFooter}</div>}
              {detail.kind === "plan" && canDelete && (
                <div className="flex justify-end pt-1">
                  <button
                    type="button"
                    onClick={() => remove(detail.plan)}
                    className="inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[12px] text-neutral-500 ring-1 ring-neutral-200 active:bg-neutral-50"
                  >
                    <Trash2 className="h-3.5 w-3.5" />{t("删除计划")}
                  </button>
                </div>
              )}
            </>
          )}
        </DialogContent>
      </Dialog>
    </PageLayout>
  )
}
