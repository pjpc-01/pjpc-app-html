"use client"

import { useEffect, useMemo, useState } from "react"
import PageLayout from "@/components/layouts/PageLayout"
import { useLanguage } from "@/contexts/language-context"
import { pbDateKey } from "@/lib/utils"
import { ListChecks, Loader2, Trash2, UserPlus } from "lucide-react"

/**
 * 学习计划（后台，2026-12-11）
 *
 * 老板发的「30 天烘焙打勾计划」：在这里选学生、选模板、派下去；学生在学生端点一下打勾，
 * 家长端、这里都看得到进度。以后加模板只改 lib/plan-templates.ts。
 */
type Stu = { id: string; name: string; grade?: string; class_name?: string }
type Tpl = { key: string; title: string; titleEn?: string; count: number }
type Plan = { id: string; title: string; titleEn?: string; studentName?: string; total: number; done: number; created: string; start_date?: string }

export default function StudyPlansPage() {
  const { t, language } = useLanguage()
  const isEn = language === "en"
  const [students, setStudents] = useState<Stu[]>([])
  const [templates, setTemplates] = useState<Tpl[]>([])
  const [plans, setPlans] = useState<Plan[]>([])
  const [q, setQ] = useState("")
  const [pick, setPick] = useState<Stu | null>(null)
  const [tplKey, setTplKey] = useState("")
  const [startDate, setStartDate] = useState("")
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState("")
  const [loading, setLoading] = useState(true)

  const list = useMemo(() => {
    const k = q.trim().toLowerCase()
    const base = k ? students.filter((s) => `${s.name} ${s.grade || ""} ${s.class_name || ""}`.toLowerCase().includes(k)) : students
    return base.slice(0, 30)
  }, [students, q])

  async function loadPlans() {
    const d = await fetch("/api/study-plan", { cache: "no-store" }).then((r) => r.json()).catch(() => ({}))
    setPlans(Array.isArray(d?.plans) ? d.plans : [])
  }

  useEffect(() => {
    ;(async () => {
      try {
        const r = await fetch(
          `/api/pocketbase-proxy/api/collections/students/records?perPage=400&sort=name&fields=id,name,grade,class_name&filter=${encodeURIComponent('status="active"')}`,
          { cache: "no-store" },
        )
        const d = await r.json().catch(() => ({}))
        setStudents(Array.isArray(d?.items) ? d.items : [])
      } catch { /* ignore */ }
      const t2 = await fetch("/api/study-plan?templates=1", { cache: "no-store" }).then((r) => r.json()).catch(() => ({}))
      if (Array.isArray(t2?.templates)) {
        setTemplates(t2.templates)
        if (t2.templates[0]) setTplKey(t2.templates[0].key)
      }
      await loadPlans()
      setLoading(false)
    })()
  }, [])

  async function assign() {
    if (!pick || !tplKey) return
    setBusy(true)
    setMsg("")
    try {
      const r = await fetch("/api/study-plan", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "assign", studentId: pick.id, template: tplKey, startDate: startDate || undefined }),
      })
      const d = await r.json().catch(() => ({}))
      if (!d?.success) throw new Error(d?.error || "派发失败")
      setMsg(`${t("已派给")} ${pick.name}`)
      await loadPlans()
    } catch (e: any) {
      setMsg(String(e?.message || e))
    } finally {
      setBusy(false)
    }
  }

  async function remove(id: string) {
    if (!window.confirm(t("删掉这个计划？打勾记录也一起没了"))) return
    await fetch("/api/study-plan", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "remove", planId: id }),
    }).catch(() => {})
    await loadPlans()
  }

  return (
    <PageLayout title={t("学习计划")} description={t("把 30 天打勾计划派给学生，学生自己打勾，家长和老师看进度")} backUrl="/" userRole="admin" background="from-slate-50 to-blue-50">
      <div className="grid gap-4 lg:grid-cols-[320px_1fr]">
        <div className="rounded-2xl bg-white p-3 ring-1 ring-neutral-200/70">
          <div className="flex items-center gap-2 text-[13px] font-semibold text-neutral-900">
            <UserPlus className="h-4 w-4 text-neutral-400" />{t("选学生")}
          </div>
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder={t("搜名字 / 班级")}
            className="mt-2 w-full rounded-xl bg-neutral-50 px-3 py-2 text-[13px] ring-1 ring-neutral-200"
          />
          <div className="mt-2 max-h-[360px] divide-y divide-neutral-100 overflow-y-auto">
            {list.map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={() => setPick(s)}
                className={"flex w-full items-center justify-between gap-2 py-2 text-left " + (pick?.id === s.id ? "font-semibold text-neutral-900" : "text-neutral-700")}
              >
                <span className="min-w-0 truncate text-[12.5px]">{s.name}</span>
                <span className="shrink-0 text-[10.5px] text-neutral-400">{s.class_name || s.grade || ""}</span>
              </button>
            ))}
            {list.length === 0 && <div className="py-6 text-center text-[12px] text-neutral-400">{t("没有符合的学生")}</div>}
          </div>
        </div>

        <div className="space-y-3">
          <div className="rounded-2xl bg-white p-4 ring-1 ring-neutral-200/70">
            <div className="text-[13px] font-semibold text-neutral-900">{pick ? pick.name : t("先选左边一个学生")}</div>
            <div className="mt-3 grid gap-2 sm:grid-cols-3">
              <select value={tplKey} onChange={(e) => setTplKey(e.target.value)} className="rounded-xl bg-neutral-50 px-2.5 py-2 text-[12.5px] ring-1 ring-neutral-200">
                {templates.map((x) => <option key={x.key} value={x.key}>{isEn ? (x.titleEn || x.title) : x.title}{t("（")}{x.count} {t("天")}{t("）")}</option>)}
              </select>
              <input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} className="rounded-xl bg-neutral-50 px-2.5 py-2 text-[12.5px] ring-1 ring-neutral-200" />
              <button
                type="button"
                onClick={assign}
                disabled={!pick || !tplKey || busy}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-neutral-900 px-3 py-2 text-[12.5px] text-white disabled:opacity-40"
              >
                {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <ListChecks className="h-3.5 w-3.5" />}{t("派计划")}
              </button>
            </div>
            {msg && <div className="mt-2 text-[12px] text-neutral-600">{msg}</div>}
          </div>

          <div className="rounded-2xl bg-white p-4 ring-1 ring-neutral-200/70">
            <div className="text-[13px] font-semibold text-neutral-900">{t("已派的计划")}{t("（")}{plans.length}{t("）")}</div>
            {loading ? (
              <div className="py-6 text-center text-[12px] text-neutral-400"><Loader2 className="mx-auto h-4 w-4 animate-spin" /></div>
            ) : plans.length === 0 ? (
              <div className="py-6 text-center text-[12px] text-neutral-400">{t("还没有派过计划")}</div>
            ) : (
              <div className="mt-1 divide-y divide-neutral-100">
                {plans.map((p) => (
                  <div key={p.id} className="flex items-center justify-between gap-3 py-2.5">
                    <div className="min-w-0">
                      <div className="truncate text-[12.5px] text-neutral-900">{p.studentName || "—"} · {isEn ? (p.titleEn || p.title) : p.title}</div>
                      <div className="text-[10.5px] text-neutral-400">
                        {p.start_date ? `${t("开始")} ${String(p.start_date).slice(0, 10)} · ` : ""}{p.created ? pbDateKey(p.created) : ""}
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      <span className="text-[12px] tabular-nums text-neutral-600">{p.done}/{p.total}</span>
                      <div className="h-1.5 w-16 overflow-hidden rounded-full bg-neutral-100">
                        <div className="h-full rounded-full bg-neutral-900" style={{ width: `${p.total ? Math.round((p.done / p.total) * 100) : 0}%` }} />
                      </div>
                      <button type="button" onClick={() => remove(p.id)} className="rounded-full p-1.5 text-neutral-400 hover:text-red-600">
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </PageLayout>
  )
}
