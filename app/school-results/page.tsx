"use client"

import { useEffect, useMemo, useState } from "react"
import PageLayout from "@/components/layouts/PageLayout"
import { useLanguage } from "@/contexts/language-context"
import { pbDateKey } from "@/lib/utils"
import { AlertCircle, FileText, Loader2, Save, Search, Trash2, Users } from "lucide-react"

/**
 * 学校期末成绩单（后台，2026-12-11）
 *
 * 学校的成绩单只能在学校那套 Google Apps Script 上按「班级 + IC 后 4 位 + 名字 4 个字母」查。
 * 老板定调：家长不用自己查 —— 老师/管理员在这里查一次、存档，家长和学生端直接点开看。
 *
 * 页面就是一条线：选学生（自动带 IC4/名字/年级）→ 选班级 → 查询 → 存档；
 * 存档成功后顺手把班级写回学生档案，下次不用再选。
 */
type Stu = { id: string; name: string; grade?: string; class_name?: string; center?: string }
type TForm = { kod: string; label: string; kelas: string[] }
type Slip = { tajuk: string; ada: boolean; berkenaan?: boolean; kunci: string }
type Saved = { id: string; exam_title: string; created: string; file?: string[]; form?: string; kelas?: string }

export default function SchoolResultsPage() {
  const { t } = useLanguage()
  const [students, setStudents] = useState<Stu[]>([])
  const [q, setQ] = useState("")
  const [pick, setPick] = useState<Stu | null>(null)
  const [forms, setForms] = useState<TForm[]>([])
  const [formIdx, setFormIdx] = useState("")
  const [kelas, setKelas] = useState("")
  const [ic4, setIc4] = useState("")
  const [nama, setNama] = useState("")
  const [token, setToken] = useState("")
  const [slips, setSlips] = useState<Slip[]>([])
  const [saved, setSaved] = useState<Saved[]>([])
  const [msg, setMsg] = useState("")
  const [err, setErr] = useState("")
  const [busy, setBusy] = useState(false)
  const [savingKey, setSavingKey] = useState("")

  const kelasList = useMemo(() => forms[Number(formIdx)]?.kelas || [], [forms, formIdx])
  const list = useMemo(() => {
    const k = q.trim().toLowerCase()
    const base = k ? students.filter((s) => `${s.name} ${s.grade || ""} ${s.class_name || ""}`.toLowerCase().includes(k)) : students
    return base.slice(0, 40)
  }, [students, q])

  useEffect(() => {
    ;(async () => {
      try {
        const r = await fetch(
          `/api/pocketbase-proxy/api/collections/students/records?perPage=300&sort=name&fields=id,name,grade,class_name,center&filter=${encodeURIComponent('center="PU1" && status="active"')}`,
          { cache: "no-store" },
        )
        const d = await r.json().catch(() => ({}))
        setStudents(Array.isArray(d?.items) ? d.items : [])
      } catch { /* 列表拉不到就手输 */ }
      try {
        const c = await fetch("/api/school-result?action=classes", { cache: "no-store" }).then((x) => x.json())
        if (c?.success) setForms(c.tingkatan || [])
      } catch { /* ignore */ }
    })()
  }, [])

  async function choose(s: Stu) {
    setPick(s)
    setSlips([])
    setToken("")
    setMsg("")
    setErr("")
    try {
      const p = await fetch(`/api/school-result?action=prefill&studentId=${encodeURIComponent(s.id)}`, { cache: "no-store" }).then((r) => r.json())
      const pf = p?.prefill
      if (pf) {
        setIc4(pf.ic4 || "")
        setNama(pf.nama || "")
        const idx = forms.findIndex((f) => String(f.kod) === String(pf.form || ""))
        setFormIdx(idx >= 0 ? String(idx) : "")
        setKelas(pf.kelas || "")
      }
      const sv = await fetch(`/api/school-result?action=saved&studentId=${encodeURIComponent(s.id)}`, { cache: "no-store" }).then((r) => r.json())
      setSaved(Array.isArray(sv?.items) ? sv.items : [])
    } catch { /* ignore */ }
  }

  async function check() {
    setBusy(true)
    setMsg("")
    setErr("")
    setSlips([])
    setToken("")
    try {
      const qs = new URLSearchParams({ action: "check", kelas, ic4, nama })
      const d = await fetch(`/api/school-result?${qs}`, { cache: "no-store" }).then((r) => r.json())
      if (!d?.success) { setErr(String(d?.error || "对不上")); return }
      setToken(d.token || "")
      setSlips(Array.isArray(d.slip) ? d.slip : [])
      if (!d.slip?.length) setMsg(t("对上了，但学校还没上载成绩单"))
    } catch {
      setErr(t("查询失败，等一下再试"))
    } finally {
      setBusy(false)
    }
  }

  async function save(s: Slip) {
    if (!pick) return
    setSavingKey(s.kunci)
    setMsg("")
    setErr("")
    try {
      const qs = new URLSearchParams({
        action: "save",
        studentId: pick.id,
        studentName: pick.name || "",
        token,
        kunci: s.kunci,
        title: s.tajuk || "成绩单",
        form: forms[Number(formIdx)]?.label || "",
        kelas,
      })
      const d = await fetch(`/api/school-result?${qs}`, { method: "GET", cache: "no-store" }).then((r) => r.json())
      if (!d?.success) { setErr(String(d?.error || t("存档失败"))); return }
      setMsg(`${t("已存档")}：${s.tajuk}`)
      const sv = await fetch(`/api/school-result?action=saved&studentId=${encodeURIComponent(pick.id)}`, { cache: "no-store" }).then((r) => r.json())
      setSaved(Array.isArray(sv?.items) ? sv.items : [])
      // 班级写回档案后，本地也更新一下
      if (kelas && !String(pick.class_name || "").trim()) {
        const next = { ...pick, class_name: kelas }
        setPick(next)
        setStudents((prev) => prev.map((x) => (x.id === next.id ? next : x)))
      }
    } catch {
      setErr(t("存档失败"))
    } finally {
      setSavingKey("")
    }
  }

  async function del(id: string) {
    if (!window.confirm(t("删除这份成绩单？")) ) return
    await fetch(`/api/school-result?action=delete&id=${encodeURIComponent(id)}`, { cache: "no-store" }).catch(() => {})
    if (pick) {
      const sv = await fetch(`/api/school-result?action=saved&studentId=${encodeURIComponent(pick.id)}`, { cache: "no-store" }).then((r) => r.json())
      setSaved(Array.isArray(sv?.items) ? sv.items : [])
    }
  }

  return (
    <PageLayout title={t("学校成绩单")} description={t("按班级 + IC 后 4 位 + 名字查学校成绩单，查好存档，家长端直接看")} backUrl="/" userRole="admin" background="from-slate-50 to-blue-50">
      <div className="grid gap-4 lg:grid-cols-[320px_1fr]">
        {/* 学生 */}
        <div className="rounded-2xl bg-white p-3 ring-1 ring-neutral-200/70">
          <div className="flex items-center gap-2 text-[13px] font-semibold text-neutral-900">
            <Users className="h-4 w-4 text-neutral-400" />{t("选学生")}<span className="text-neutral-400">· {t("PU1 在读")} {students.length}</span>
          </div>
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder={t("搜名字 / 班级")}
            className="mt-2 w-full rounded-xl bg-neutral-50 px-3 py-2 text-[13px] ring-1 ring-neutral-200"
          />
          <div className="mt-2 max-h-[380px] overflow-y-auto divide-y divide-neutral-100">
            {list.map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={() => choose(s)}
                className={"flex w-full items-center justify-between gap-2 py-2 text-left " + (pick?.id === s.id ? "font-semibold text-neutral-900" : "text-neutral-700")}
              >
                <span className="min-w-0 truncate text-[12.5px]">{s.name}</span>
                <span className="shrink-0 text-[10.5px] text-neutral-400">{s.class_name || s.grade || ""}</span>
              </button>
            ))}
            {list.length === 0 && <div className="py-6 text-center text-[12px] text-neutral-400">{t("没有符合的学生")}</div>}
          </div>
        </div>

        {/* 查询 */}
        <div className="space-y-3">
          <div className="rounded-2xl bg-white p-4 ring-1 ring-neutral-200/70">
            <div className="text-[13px] font-semibold text-neutral-900">{pick ? pick.name : t("先选左边一个学生")}</div>
            {pick && (
              <div className="mt-0.5 text-[11.5px] text-neutral-400">
                {[pick.grade, pick.class_name].filter(Boolean).join(" · ") || t("档案里没有班级，选一次会自动写回去")}
              </div>
            )}

            <div className="mt-3 grid gap-2 sm:grid-cols-4">
              <select value={formIdx} onChange={(e) => { setFormIdx(e.target.value); setKelas(""); setSlips([]); setToken("") }} className="rounded-xl bg-neutral-50 px-2.5 py-2 text-[12.5px] ring-1 ring-neutral-200">
                <option value="">{t("年级")}</option>
                {forms.map((f, i) => <option key={f.kod} value={String(i)}>{f.label}</option>)}
              </select>
              <select value={kelas} onChange={(e) => { setKelas(e.target.value); setSlips([]); setToken("") }} disabled={!kelasList.length} className="rounded-xl bg-neutral-50 px-2.5 py-2 text-[12.5px] ring-1 ring-neutral-200 disabled:opacity-50">
                <option value="">{t("班级")}</option>
                {kelasList.map((k) => <option key={k} value={k}>{k}</option>)}
              </select>
              <input value={ic4} onChange={(e) => setIc4(e.target.value.replace(/\D/g, "").slice(0, 4))} inputMode="numeric" maxLength={4} placeholder={t("IC 后 4 位")} className="rounded-xl bg-neutral-50 px-2.5 py-2 text-[12.5px] ring-1 ring-neutral-200" />
              <input value={nama} onChange={(e) => setNama(e.target.value.replace(/[^A-Za-z]/g, "").toUpperCase().slice(0, 30))} maxLength={30} placeholder={t("名字连续 4 个字母")} className="rounded-xl bg-neutral-50 px-2.5 py-2 text-[12.5px] uppercase ring-1 ring-neutral-200" />
            </div>

            <button
              type="button"
              onClick={check}
              disabled={!pick || !kelas || ic4.length !== 4 || nama.length < 4 || busy}
              className="mt-2 inline-flex items-center gap-1.5 rounded-xl bg-neutral-900 px-3 py-2 text-[12.5px] text-white disabled:opacity-40"
            >
              {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Search className="h-3.5 w-3.5" />}
              {busy ? t("查询中...") : t("查询")}
            </button>

            {err && <div className="mt-2 flex items-start gap-1.5 text-[12px] text-red-600"><AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />{err}</div>}
            {msg && <div className="mt-2 text-[12px] text-emerald-700">{msg}</div>}

            {slips.length > 0 && (
              <div className="mt-3 divide-y divide-neutral-100 border-t border-neutral-100 pt-1">
                {slips.map((s) => (
                  <div key={s.kunci} className="flex items-center justify-between gap-2 py-2">
                    <div className="min-w-0">
                      <div className="truncate text-[12.5px] text-neutral-900">{s.tajuk}</div>
                      <div className="text-[10.5px] text-neutral-400">{s.ada ? t("可以存档") : s.berkenaan ? t("学校还没上载") : t("不适用")}</div>
                    </div>
                    {s.ada ? (
                      <button type="button" onClick={() => save(s)} disabled={savingKey === s.kunci} className="inline-flex shrink-0 items-center gap-1 rounded-full bg-neutral-900 px-2.5 py-1 text-[11.5px] text-white disabled:opacity-50">
                        {savingKey === s.kunci ? <Loader2 className="h-3 w-3 animate-spin" /> : <Save className="h-3 w-3" />}{t("存档")}
                      </button>
                    ) : (
                      <span className="shrink-0 rounded-full bg-neutral-100 px-2.5 py-1 text-[11.5px] text-neutral-400">{t("暂无")}</span>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="rounded-2xl bg-white p-4 ring-1 ring-neutral-200/70">
            <div className="text-[13px] font-semibold text-neutral-900">{t("已存档的成绩单")}{t("（")}{saved.length}{t("）")}</div>
            {saved.length === 0 ? (
              <div className="py-6 text-center text-[12px] text-neutral-400">{t("这个学生还没有存档的成绩单")}</div>
            ) : (
              <div className="mt-1 divide-y divide-neutral-100">
                {saved.map((s) => {
                  const f = Array.isArray(s.file) ? (s.file[0] || "") : String(s.file || "")
                  return (
                    <div key={s.id} className="flex items-center justify-between gap-2 py-2.5">
                      <a href={`/api/school-result?action=file&id=${encodeURIComponent(s.id)}&f=${encodeURIComponent(f)}`} target="_blank" rel="noopener noreferrer" className="min-w-0 flex-1">
                        <div className="truncate text-[12.5px] text-neutral-900">{s.exam_title}</div>
                        <div className="text-[10.5px] text-neutral-400">{[s.form, s.kelas].filter(Boolean).join(" · ")}{s.created ? ` · ${pbDateKey(s.created)}` : ""}</div>
                      </a>
                      <a href={`/api/school-result?action=file&id=${encodeURIComponent(s.id)}&f=${encodeURIComponent(f)}`} target="_blank" rel="noopener noreferrer" className="inline-flex shrink-0 items-center gap-1 rounded-full bg-neutral-100 px-2.5 py-1 text-[11.5px] text-neutral-700">
                        <FileText className="h-3 w-3" />{t("打开")}
                      </a>
                      <button type="button" onClick={() => del(s.id)} className="shrink-0 rounded-full p-1.5 text-neutral-400 hover:text-red-600">
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  )
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </PageLayout>
  )
}
