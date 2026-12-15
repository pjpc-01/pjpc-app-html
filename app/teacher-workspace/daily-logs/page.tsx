"use client"

import React, { useEffect, useMemo, useState } from "react"
import { toast } from "sonner"
import { Camera } from "lucide-react"
import WorkspaceShell from "@/components/teacher/WorkspaceShell"
import { useLanguage } from "@/contexts/language-context"

/**
 * 老师端「每日日志」（手机）—— 2026-12 新建
 *
 * 以前底栏「日志」指向后台 /daily-logs（582 行桌面表格），老师手机上根本没法写，
 * 所以全库 daily_logs 0 条，家长端那页永远是「老师还没填日志」。
 *
 * 这里只做一件事：今天给谁写日志。年级 chip → 学生列表 → 勾「作业做完」+ 一句表现 + 照片。
 * 数据走已有的 POST/PATCH /api/daily-logs（teacher 已放行），照片走 /api/daily-logs/photo。
 */

type Stu = { id: string; name: string; grade: string }

function todayStr() {
  return new Date(Date.now() + 8 * 3600 * 1000).toISOString().slice(0, 10)
}

export default function TeacherLogsPage() {
  const { t } = useLanguage()
  return (
    <WorkspaceShell title={t("每日日志")} description={t("今天写了什么，家长那边立刻能看到")}>
      {(teacher) => <LogWriter teacherId={teacher.id} />}
    </WorkspaceShell>
  )
}

function LogWriter({ teacherId }: { teacherId: string }) {
  const { t } = useLanguage()
  const [date, setDate] = useState(todayStr())
  const [grades, setGrades] = useState<string[]>([])
  const [grade, setGrade] = useState("")
  const [students, setStudents] = useState<Stu[]>([])
  const [busy, setBusy] = useState(true)
  const [drafts, setDrafts] = useState<Record<string, { done: boolean; note: string; file: File | null }>>({})
  const [saving, setSaving] = useState("")
  const [written, setWritten] = useState<Record<string, string>>({})

  // 我教哪几个年级
  useEffect(() => {
    fetch("/api/teacher/today", { cache: "no-store" })
      .then((r) => r.json())
      .then((d) => {
        const gs: string[] = Array.isArray(d?.my_grades) ? d.my_grades : []
        setGrades(gs)
        if (gs.length) setGrade(gs[0])
      })
      .catch(() => setGrades([]))
  }, [])

  // 该年级的在读学生 + 当天已经写过的日志
  useEffect(() => {
    if (!grade) { setStudents([]); setBusy(false); return }
    let alive = true
    setBusy(true)
    ;(async () => {
      try {
        const sRes = await fetch(
          `/api/pocketbase-proxy/api/collections/students/records?perPage=200&sort=name&filter=${encodeURIComponent(
            `grade="${grade}" && status="active"`
          )}`,
          { cache: "no-store" }
        )
        const sData = await sRes.json()
        const list: Stu[] = (sData?.items || []).map((s: any) => ({ id: s.id, name: s.name || "", grade: s.grade || "" }))
        if (!alive) return
        setStudents(list)

        const lRes = await fetch(`/api/daily-logs?perPage=300&date=${encodeURIComponent(date)}&grade=${encodeURIComponent(grade)}`, {
          cache: "no-store",
        })
        const lData = await lRes.json()
        const done: Record<string, string> = {}
        for (const x of (lData?.items || lData?.data?.items || [])) {
          if (x?.studentId) done[x.studentId] = x.id
        }
        if (alive) { setWritten(done); setDrafts({}) }
      } catch {
        if (alive) { setStudents([]); setWritten({}) }
      } finally {
        if (alive) setBusy(false)
      }
    })()
    return () => { alive = false }
  }, [grade, date])

  const d = (id: string) => drafts[id] || { done: false, note: "", file: null }

  const setDraft = (id: string, patch: Partial<{ done: boolean; note: string; file: File | null }>) =>
    setDrafts((p) => ({ ...p, [id]: { ...d(id), ...patch } }))

  const save = async (s: Stu) => {
    const cur = d(s.id)
    if (!cur.done && !cur.note.trim() && !cur.file) {
      toast.error(t("至少勾一下或写一句"))
      return
    }
    setSaving(s.id)
    try {
      let logId = written[s.id] || ""
      const payload = {
        studentId: s.id,
        teacherId,
        date,
        homework_done: cur.done,
        behavior_note: cur.note.trim(),
      }
      if (logId) {
        const res = await fetch("/api/daily-logs", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ id: logId, ...payload }),
        })
        if (!res.ok) throw new Error(t("保存失败"))
      } else {
        const res = await fetch("/api/daily-logs", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        })
        const data = await res.json()
        if (res.status === 409 && data?.data?.id) {
          logId = data.data.id
        } else if (!res.ok) {
          throw new Error(data?.error || t("保存失败"))
        } else {
          logId = data?.data?.id || ""
        }
      }

      if (cur.file && logId) {
        const fd = new FormData()
        fd.append("id", logId)
        fd.append("files", cur.file)
        await fetch("/api/daily-logs/photo", { method: "POST", body: fd }).catch(() => null)
      }

      setWritten((p) => ({ ...p, [s.id]: logId }))
      toast.success(t("已保存"))
    } catch (e: any) {
      toast.error(String(e?.message || e))
    } finally {
      setSaving("")
    }
  }

  const counts = useMemo(() => {
    const total = students.length
    const done = students.filter((s) => written[s.id]).length
    return { total, done }
  }, [students, written])

  return (
    <div>
      <div className="flex items-center gap-2">
        <input
          type="date"
          value={date}
          onChange={(e) => setDate(e.target.value)}
          className="h-9 rounded-xl bg-white px-3 text-[13px] text-neutral-900 ring-1 ring-neutral-200"
        />
        <span className="text-[11.5px] text-neutral-400">
          {t("已写")} {counts.done} / {counts.total}
        </span>
      </div>

      {grades.length > 1 && (
        <div className="mt-2 flex flex-wrap gap-2">
          {grades.map((g) => (
            <button
              key={g}
              type="button"
              onClick={() => setGrade(g)}
              className={
                "rounded-full px-3 py-1.5 text-[12.5px] " +
                (grade === g ? "bg-neutral-900 text-white" : "bg-white text-neutral-700 ring-1 ring-neutral-200")
              }
            >
              {g}
            </button>
          ))}
        </div>
      )}

      {busy ? (
        <div className="mt-4 space-y-2">
          {[1, 2, 3].map((i) => <div key={i} className="h-16 animate-pulse rounded-2xl bg-neutral-200/50" />)}
        </div>
      ) : students.length === 0 ? (
        <div className="mt-4 rounded-2xl bg-white p-4 text-[12.5px] text-neutral-400 ring-1 ring-neutral-200/70">
          {grade ? t("这个年级没有在读学生") : t("还没有分配年级给你")}
        </div>
      ) : (
        <div className="mt-3 space-y-2">
          {students.map((s) => {
            const cur = d(s.id)
            const has = !!written[s.id]
            return (
              <div key={s.id} className="rounded-2xl bg-white p-3.5 ring-1 ring-neutral-200/70">
                <div className="flex items-center justify-between">
                  <div className="text-[13.5px] font-medium text-neutral-900">{s.name}</div>
                  {has ? <span className="text-[11px] text-emerald-600">{t("已写")}</span> : null}
                </div>
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setDraft(s.id, { done: !cur.done })}
                    className={
                      "rounded-full px-3 py-1.5 text-[12px] " +
                      (cur.done ? "bg-emerald-600 text-white" : "bg-white text-neutral-600 ring-1 ring-neutral-200")
                    }
                  >
                    {t("作业做完")}
                  </button>
                  <label className="flex items-center gap-1 rounded-full bg-white px-3 py-1.5 text-[12px] text-neutral-600 ring-1 ring-neutral-200">
                    <Camera className="h-3.5 w-3.5" />
                    {cur.file ? cur.file.name.slice(0, 12) : t("照片")}
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) => setDraft(s.id, { file: e.target.files?.[0] || null })}
                    />
                  </label>
                </div>
                <textarea
                  value={cur.note}
                  onChange={(e) => setDraft(s.id, { note: e.target.value })}
                  rows={2}
                  placeholder={t("今天表现 / 提醒家长的事")}
                  className="mt-2 w-full resize-none rounded-xl bg-neutral-50 px-3 py-2 text-[12.5px] text-neutral-900 ring-1 ring-neutral-200"
                />
                <button
                  type="button"
                  onClick={() => save(s)}
                  disabled={saving === s.id}
                  className="mt-2 w-full rounded-xl bg-neutral-900 py-2 text-[12.5px] font-medium text-white disabled:opacity-50"
                >
                  {saving === s.id ? t("保存中...") : has ? t("更新") : t("保存")}
                </button>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
