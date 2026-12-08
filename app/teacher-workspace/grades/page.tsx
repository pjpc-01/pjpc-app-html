"use client"

import { useCallback, useEffect, useMemo, useState } from "react"
import { AlertCircle, ChevronLeft, ChevronRight, Check } from "lucide-react"
import { useLanguage } from "@/contexts/language-context"

/**
 * 老师端「月测成绩录入」（手机，2026-12-08）
 *
 * 为什么另开一页：`/grades` 是桌面表格（582 行、横向滚），老师在手机上打不了分。
 * 这里照家长端写法：选年级 → 选月份 → 选科目 → 一个学生一个输入框，离手即存。
 * 数据完全走既有的 `/api/monthly-tests`（GET 拉学生+科目+已填成绩，POST 批量 upsert），
 * 不另写接口，成绩单/报告页看到的还是同一张表。
 */

type Row = { id: string; name: string; grade?: string; center?: string }
type Score = { studentId: string; subject: string; score: number }

export default function TeacherGradesPage() {
  const { t } = useLanguage()
  const now = new Date()
  const [grades, setGrades] = useState<string[]>([])
  const [grade, setGrade] = useState("")
  const [year, setYear] = useState(now.getFullYear())
  const [month, setMonth] = useState(now.getMonth() + 1)
  const [students, setStudents] = useState<Row[]>([])
  const [subjects, setSubjects] = useState<string[]>([])
  const [subject, setSubject] = useState("")
  const [scores, setScores] = useState<Record<string, string>>({})
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState<string>("")
  const [saved, setSaved] = useState<string>("")
  const [error, setError] = useState("")

  // 1) 我教的年级
  useEffect(() => {
    fetch("/api/teacher/today", { cache: "no-store" })
      .then((r) => r.json())
      .then((d) => {
        const gs: string[] = Array.isArray(d?.my_grades) ? d.my_grades.filter(Boolean) : []
        setGrades(gs)
        if (gs.length && !grade) setGrade(gs[0])
      })
      .catch(() => {})
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // 2) 该年级该月的学生 + 科目 + 已填成绩
  const load = useCallback(async (g: string, y: number, m: number) => {
    if (!g) { setLoading(false); return }
    setLoading(true); setError("")
    try {
      const r = await fetch(`/api/monthly-tests?grade=${encodeURIComponent(g)}&year=${y}&month=${m}`, { cache: "no-store" })
      const d = await r.json()
      if (!d?.success) { setError(String(d?.error || t("加载失败"))); return }
      const subs: string[] = Array.isArray(d.subjects) ? d.subjects : []
      setSubjects(subs)
      setSubject((s) => (s && subs.includes(s) ? s : (subs[0] || "")))
      setStudents(Array.isArray(d.students) ? d.students : [])
      const map: Record<string, any> = {}
      for (const x of (d.scores || [])) map[`${x.studentId}|${x.subject}`] = x.score
      setScores(map)
    } catch {
      setError(t("加载失败"))
    } finally {
      setLoading(false)
    }
  }, [t])

  useEffect(() => { void load(grade, year, month) }, [grade, year, month, load])

  const filledCount = useMemo(() => {
    if (!subject) return 0
    return students.filter((s) => {
      const v = scores[`${s.id}|${subject}`]
      return v !== undefined && v !== null && v !== ""
    }).length
  }, [students, subject, scores])

  async function saveOne(st: Row, raw: string) {
    if (!subject) return
    const key = `${st.id}|${subject}`
    setSaving(key)
    setSaved("")
    try {
      const r = await fetch("/api/monthly-tests", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          year, month,
          rows: [{ studentId: st.id, student_name: st.name, subject, score: raw === "" ? null : raw, center: st.center || "" }],
        }),
      })
      const d = await r.json()
      if (!d?.success) { setError(String(d?.error || t("保存失败"))); return }
      setScores((m) => ({ ...m, [key]: raw }))
      setSaved(key)
      setTimeout(() => setSaved((s) => (s === key ? "" : s)), 1500)
    } catch {
      setError(t("保存失败"))
    } finally {
      setSaving("")
    }
  }

  function shiftMonth(delta: number) {
    const d = new Date(year, month - 1 + delta, 1)
    setYear(d.getFullYear()); setMonth(d.getMonth() + 1)
  }

  return (
    <div className="pt-3 pb-4">
      <div className="text-[17px] font-semibold text-neutral-900">{t("月测成绩")}</div>
      <div className="mt-0.5 text-[12px] text-neutral-400">{t("安亲班每月测验，填完自动存")}</div>

      {/* 年级 */}
      {grades.length > 1 && (
        <div className="mt-3 flex gap-1.5 overflow-x-auto pb-1">
          {grades.map((g) => (
            <button
              key={g}
              type="button"
              onClick={() => setGrade(g)}
              className={"shrink-0 rounded-full px-3 py-1 text-[12px] " + (g === grade ? "bg-neutral-900 text-white" : "bg-white text-neutral-600 ring-1 ring-neutral-200")}
            >
              {g}
            </button>
          ))}
        </div>
      )}

      {/* 月份 */}
      <div className="mt-2 flex items-center justify-between rounded-2xl bg-white px-2 py-1.5 ring-1 ring-neutral-200/70">
        <button type="button" onClick={() => shiftMonth(-1)} className="rounded-full p-1.5 active:bg-neutral-100">
          <ChevronLeft className="h-4 w-4 text-neutral-500" />
        </button>
        <div className="text-[13px] font-medium tabular-nums text-neutral-800">{year} / {String(month).padStart(2, "0")}</div>
        <button type="button" onClick={() => shiftMonth(1)} className="rounded-full p-1.5 active:bg-neutral-100">
          <ChevronRight className="h-4 w-4 text-neutral-500" />
        </button>
      </div>

      {/* 科目 */}
      {subjects.length > 0 && (
        <div className="mt-3 flex gap-1.5 overflow-x-auto pb-1">
          {subjects.map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => setSubject(s)}
              className={"shrink-0 rounded-full px-3 py-1 text-[12px] " + (s === subject ? "bg-neutral-900 text-white" : "bg-white text-neutral-600 ring-1 ring-neutral-200")}
            >
              {s}
            </button>
          ))}
        </div>
      )}

      {error && (
        <div className="mt-3 flex items-center gap-1.5 rounded-xl bg-red-50 px-3 py-2 text-[12px] text-red-700">
          <AlertCircle className="h-4 w-4" />{error}
        </div>
      )}

      {loading ? (
        <div className="mt-3 space-y-2">
          {[1, 2, 3, 4].map((i) => <div key={i} className="h-12 animate-pulse rounded-2xl bg-neutral-200/40" />)}
        </div>
      ) : !grade ? (
        <div className="py-10 text-center text-[12.5px] text-neutral-400">{t("你还没有被安排年级")}</div>
      ) : students.length === 0 ? (
        <div className="py-10 text-center text-[12.5px] text-neutral-400">{t("这个年级没有学生")}</div>
      ) : (
        <>
          <div className="mt-3 flex items-center justify-between text-[11.5px] text-neutral-400">
            <span>{t("已填")} {filledCount} / {students.length}</span>
            <span>{t("满分 100")}</span>
          </div>
          <div className="mt-1 divide-y divide-neutral-100">
            {students.map((st) => {
              const key = `${st.id}|${subject}`
              const val = scores[key] === undefined || scores[key] === null ? "" : String(scores[key])
              return (
                <div key={st.id} className="flex items-center gap-3 py-2">
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-[13px] text-neutral-900">{st.name}</div>
                    <div className="text-[11px] text-neutral-400">{st.center || ""}</div>
                  </div>
                  <div className="flex shrink-0 items-center gap-1.5">
                    {saving === key && <span className="text-[10.5px] text-neutral-400">{t("存中")}</span>}
                    {saved === key && <Check className="h-3.5 w-3.5 text-emerald-600" />}
                    <input
                      inputMode="decimal"
                      defaultValue={val}
                      key={key + val}
                      onBlur={(e) => { if (e.target.value.trim() !== val) void saveOne(st, e.target.value.trim()) }}
                      placeholder="-"
                      className="w-16 rounded-xl border border-neutral-200 bg-white py-1.5 text-center text-[13px] tabular-nums outline-none focus:border-neutral-900"
                    />
                  </div>
                </div>
              )
            })}
          </div>
        </>
      )}
    </div>
  )
}
