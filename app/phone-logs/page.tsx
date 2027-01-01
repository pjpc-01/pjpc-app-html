"use client"

import { useCallback, useEffect, useMemo, useState } from "react"
import PageLayout from "@/components/layouts/PageLayout"
import { useLanguage } from "@/contexts/language-context"
import { useAuth } from "@/contexts/pocketbase-auth-context"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { AlertCircle, ChevronLeft, ChevronRight, Printer } from "lucide-react"

/**
 * 学生手机使用记录表 / Student Mobile Usage Log（2026-12-08，2026-12-21 改版）
 *
 * 当天页：
 *   ① 学生状态卡（小圆圈）
 *      绿 = 保管中，或 18:00 营业结束后才领回
 *      黄 = 营业时间内领回
 *      红 = 今天还没交
 *   ② 今日记录 log：交手机 → 领回、保管/使用时长、目的、备注；要改按铅笔开弹窗
 * 单个学生：一人一张表，跟纸本一样，可以打印
 */

type Row = {
  id: string
  studentId: string
  student_name?: string
  center?: string
  log_date: string
  in_time?: string
  out_time?: string
  in_sign?: string
  out_sign?: string
  remark?: string
  purpose?: string
  custody_min?: number | null
  usage_min?: number | null
  seq?: number
  recorded_by?: string
}
type Stu = { id: string; name: string; grade?: string; center?: string }

const PURPOSE = [
  { key: "play", zh: "玩", en: "Play" },
  { key: "internet", zh: "上网", en: "Internet" },
  { key: "go_home", zh: "回家", en: "Go Home" },
  { key: "homework", zh: "功课", en: "Homework" },
  { key: "research", zh: "找资料", en: "Research" },
]

const CLOSING_TIME = "18:00"
const TZ = "Asia/Kuala_Lumpur"
function todayStr() {
  return new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date())
}
function dur(min?: number | null) {
  if (min === null || min === undefined) return "—"
  const h = Math.floor(min / 60), m = min % 60
  return h > 0 ? `${h}h ${String(m).padStart(2, "0")}m` : `${m}m`
}

function rowLight(r?: Row): "green" | "yellow" | "red" | "gray" {
  if (!r) return "red"
  if (!r.out_time) return String(r.log_date || "").slice(0, 10) < todayStr() ? "gray" : "green"
  return String(r.out_time) >= CLOSING_TIME ? "green" : "yellow"
}

export default function PhoneLogsPage() {
  const { t, language } = useLanguage()
  const { user } = useAuth()
  const [view, setView] = useState<"day" | "student">("day")
  const [date, setDate] = useState(todayStr())
  const [center, setCenter] = useState("")
  const [rows, setRows] = useState<Row[]>([])
  const [students, setStudents] = useState<Stu[]>([])
  const [studentId, setStudentId] = useState("")
  const [stuRows, setStuRows] = useState<Row[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState("")
  const [q, setQ] = useState("")
  const [showAll, setShowAll] = useState(false)
  const [stuLoading, setStuLoading] = useState(false)
  const [edit, setEdit] = useState<Row | null>(null)
  const [editForm, setEditForm] = useState({ in_time: "", out_time: "", purpose: "", remark: "" })
  const [savingEdit, setSavingEdit] = useState(false)

  const load = useCallback(async (d: string, c: string) => {
    setLoading(true); setError("")
    try {
      const r = await fetch(`/api/phone-log?date=${encodeURIComponent(d)}${c ? `&center=${encodeURIComponent(c)}` : ""}`, { cache: "no-store" })
      const j = await r.json()
      if (!j?.success) { setError(String(j?.error || t("加载失败"))); return }
      setRows(Array.isArray(j.rows) ? j.rows : [])
      setStudents(Array.isArray(j.students) ? j.students : [])
    } catch {
      setError(t("加载失败"))
    } finally {
      setLoading(false)
    }
  }, [t])

  useEffect(() => { void load(date, center) }, [date, center, load])
  useEffect(() => { setShowAll(false) }, [date, center, q])

  // 单个学生：一张表就是他全部记录
  useEffect(() => {
    if (view !== "student" || !studentId) { setStuRows([]); setStuLoading(false); return }
    let alive = true
    setStuLoading(true)
    ;(async () => {
      try {
        const r = await fetch(`/api/phone-log?studentId=${encodeURIComponent(studentId)}`, { cache: "no-store" })
        const j = await r.json()
        if (!alive || !j?.success) return
        setStuRows(Array.isArray(j.rows) ? j.rows : [])
      } catch { /* 上面的当天请求会报错 */ } finally { if (alive) setStuLoading(false) }
    })()
    return () => { alive = false }
  }, [view, studentId, rows])

  function shift(delta: number) {
    const d = new Date(`${date}T00:00:00+08:00`)
    d.setDate(d.getDate() + delta)
    setDate(new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" }).format(d))
  }

  function openEdit(r: Row) {
    setEdit(r)
    setEditForm({
      in_time: r.in_time || "",
      out_time: r.out_time || "",
      purpose: r.purpose || "",
      remark: r.remark || "",
    })
  }

  async function saveEdit() {
    if (!edit) return
    setSavingEdit(true); setError("")
    try {
      const r = await fetch("/api/phone-log", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "fix", id: edit.id, ...editForm }),
      })
      const j = await r.json()
      if (!j?.success) { setError(String(j?.error || t("改不了"))); return }
      setEdit(null)
      await load(date, center)
    } catch {
      setError(t("改不了"))
    } finally {
      setSavingEdit(false)
    }
  }

  // 学生当天最后一条决定他现在在哪一侧
  const perStudent = useMemo(() => {
    const map = new Map<string, Row>()
    for (const r of rows) {
      const k = String(r.studentId)
      const cur = map.get(k)
      if (!cur || String(r.in_time || "").localeCompare(String(cur.in_time || "")) >= 0) map.set(k, r)
    }
    return map
  }, [rows])

  const allBoard = useMemo(
    () => students.map((s) => {
      const r = perStudent.get(s.id)
      return { s, r, light: rowLight(r) }
    }),
    [students, perStudent],
  )
  const board = useMemo(() => {
    const k = q.trim().toLowerCase()
    return k ? allBoard.filter((x) => String(x.s.name || "").toLowerCase().includes(k)) : allBoard
  }, [allBoard, q])
  const count = useMemo(() => {
    const c = { green: 0, yellow: 0, red: 0, gray: 0 }
    for (const x of allBoard) c[x.light]++
    return c
  }, [allBoard])

  const canFix = ["admin", "office_admin"].includes(String(user?.role || ""))
  const purposeLabel = (k?: string) => {
    const p = PURPOSE.find((x) => x.key === String(k || ""))
    return p ? (language === "zh" ? p.zh : p.en) : "—"
  }
  const stuName = students.find((s) => s.id === studentId)?.name || stuRows[0]?.student_name || ""

  function statusText(r?: Row, light?: string) {
    if (!r || light === "red") return t("还没交")
    if (!r.out_time) return String(r.log_date || "").slice(0, 10) < todayStr() ? `${t("未领回")} · ${t("交手机")} ${r.in_time || "—"}` : `${t("保管中")} · ${t("交手机")} ${r.in_time || "—"}`
    if (light === "green") return `${t("18:00 后领回")} · ${r.in_time || "—"} → ${r.out_time}`
    return `${t("营业时间领回")} · ${r.in_time || "—"} → ${r.out_time}`
  }

  // 状态板一行一个人，默认先给 24 个，其余点开
  const LIMIT = 24
  const visibleBoard = showAll ? board : board.slice(0, LIMIT)
  const restCount = board.length - LIMIT
  function shortStatus(r?: Row, light?: string) {
    if (!r || light === "red") return t("还没交")
    if (!r.out_time) return `${String(r.log_date || "").slice(0, 10) < todayStr() ? t("未领回") : t("保管中")} ${r.in_time || "—"}`
    return `${r.in_time || "—"} → ${r.out_time}`
  }

  return (
    <PageLayout
      title={t("学生手机使用记录表")}
      description={t("Student Mobile Usage Log")}
      actions={
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" onClick={() => window.print()}>
            <Printer className="mr-1.5 h-4 w-4" />{t("打印")}
          </Button>
        </div>
      }
    >
      {error && (
        <div className="mb-3 flex items-center gap-1.5 text-[12.5px] text-red-600">
          <AlertCircle className="h-4 w-4" />{error}
        </div>
      )}

      {/* 视图 + 日期 + 中心 */}
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <div className="flex rounded-lg border bg-white p-0.5">
          {([["day", t("当天")], ["student", t("单个学生")]] as const).map(([k, label]) => (
            <button
              key={k}
              type="button"
              onClick={() => setView(k)}
              className={"rounded-md px-2.5 py-1 text-[12px] " + (view === k ? "bg-neutral-900 text-white" : "text-neutral-600")}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-1 rounded-lg border bg-white px-1 py-1">
          <button type="button" onClick={() => shift(-1)} className="rounded p-1 hover:bg-neutral-100"><ChevronLeft className="h-4 w-4" /></button>
          <input
            type="date"
            value={date}
            onChange={(e) => setDate(e.target.value || todayStr())}
            className="border-0 bg-transparent text-[13px] outline-none"
          />
          <button type="button" onClick={() => shift(1)} className="rounded p-1 hover:bg-neutral-100"><ChevronRight className="h-4 w-4" /></button>
        </div>
        <Button variant="outline" size="sm" onClick={() => setDate(todayStr())}>{t("今天")}</Button>

        {view === "day" && ["", "PU1", "BATU14"].map((c) => (
          <button
            key={c || "all"}
            type="button"
            onClick={() => setCenter(c)}
            className={"rounded-full px-3 py-1 text-[12px] " + (center === c ? "bg-neutral-900 text-white" : "bg-white text-neutral-600 ring-1 ring-neutral-200")}
          >
            {c || t("所有中心")}
          </button>
        ))}

        {view === "student" && (
          <select
            value={studentId}
            onChange={(e) => setStudentId(e.target.value)}
            className="rounded-lg border bg-white px-2 py-1.5 text-[12.5px] outline-none"
          >
            <option value="">{t("选学生")}</option>
            {students.map((s) => (
              <option key={s.id} value={s.id}>{s.name} · {s.center || ""}</option>
            ))}
          </select>
        )}
      </div>

      {view === "day" && (
        <div className="rounded-xl bg-white ring-1 ring-neutral-200/70">
          {/* 状态数量 + 搜学生 */}
          <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5 border-b px-3 py-2 text-[11.5px] text-neutral-500">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 tabular-nums">
              <span>{t("保管中 / 18:00 后领回")} {count.green}</span>
              <span className={count.yellow > 0 ? "text-amber-600" : ""}>{t("营业时间领回")} {count.yellow}</span>
              <span>{t("还没交")} {count.red}</span>
              {count.gray > 0 && <span className="text-amber-600">{t("未领回")} {count.gray}</span>}
            </div>
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("搜学生")} className="w-36 rounded-md border px-2 py-1 text-[12px] outline-none" />
          </div>

          {/* 学生状态：一行一个人 */}
          {loading ? (
            <div className="space-y-2 p-3">
              {[1, 2, 3, 4, 5, 6].map((i) => <div key={i} className="h-7 animate-pulse rounded bg-gray-100" />)}
            </div>
          ) : board.length === 0 ? (
            <div className="py-8 text-center text-[12.5px] text-neutral-400">{t("没有学生")}</div>
          ) : (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                {visibleBoard.map(({ s, r, light }) => (
                  <button
                    key={s.id}
                    type="button"
                    title={`${s.name}${s.grade ? " · " + s.grade : ""}${s.center ? " · " + s.center : ""} — ${statusText(r, light)}`}
                    onClick={() => { setView("student"); setStudentId(s.id) }}
                    className="flex items-center justify-between gap-2 border-t px-3 py-1.5 text-left hover:bg-neutral-50 active:bg-neutral-50"
                  >
                    <span className="truncate text-[12.5px] text-neutral-900">
                      {s.name}
                      {s.center ? <span className="ml-1 text-[11px] text-neutral-400">{s.center}</span> : null}
                    </span>
                    <span className={"shrink-0 text-[11px] tabular-nums " + (light === "yellow" || light === "gray" ? "text-amber-600" : "text-neutral-400")}>
                      {shortStatus(r, light)}
                    </span>
                  </button>
                ))}
              </div>
              {restCount > 0 && (
                <button
                  type="button"
                  onClick={() => setShowAll((v) => !v)}
                  className="w-full border-t px-3 py-2 text-[12px] text-neutral-500 hover:bg-neutral-50"
                >
                  {showAll ? t("收起") : `${t("显示更多")} (${restCount})`}
                </button>
              )}
            </>
          )}
        </div>
      )}

      {/* 今日记录 */}
      {view === "day" && (
        <div className="mt-3 rounded-xl bg-white ring-1 ring-neutral-200/70">
          <div className="border-b px-3 py-2 text-[12px] text-neutral-500">
            {t("今日记录")} <span className="tabular-nums">{rows.length}</span>
          </div>
          {loading ? (
            <div className="space-y-2 p-3">
              {[1, 2, 3].map((i) => <div key={i} className="h-9 animate-pulse rounded bg-gray-100" />)}
            </div>
          ) : rows.length === 0 ? (
            <div className="py-8 text-center text-[12.5px] text-neutral-400">{t("这一天还没有人交手机")}</div>
          ) : (
            <div>
              {rows.map((r) => (
                <div
                  key={r.id}
                  onClick={canFix ? () => openEdit(r) : undefined}
                  className={"border-t px-3 py-2 " + (canFix ? "cursor-pointer hover:bg-neutral-50" : "")}
                >
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex min-w-0 items-center gap-1.5">
                      <span className="truncate text-[12.5px] font-medium text-neutral-900">{r.student_name || "—"}</span>
                      <span className="shrink-0 text-[10.5px] text-neutral-400">{r.center || ""}{r.seq && r.seq > 1 ? ` · #${r.seq}` : ""}</span>
                    </div>
                    <div className="shrink-0 text-[12.5px] tabular-nums text-neutral-900">
                      {r.in_time || "—"} <span className="text-neutral-300">→</span> {r.out_time || "—"}
                    </div>
                  </div>
                  <div className="mt-0.5 text-[10.5px] text-neutral-400">
                    {t("保管")} {dur(r.custody_min)} · {t("使用")} {r.out_time ? dur(r.usage_min) : "—"} · {purposeLabel(r.purpose)}
                    {r.remark ? ` · ${r.remark}` : ""}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* 单个学生：一人一张表，跟纸本一样 */}
      {view === "student" && (
        <div className="rounded-xl bg-white p-3 ring-1 ring-neutral-200/70">
          <div className="text-[12.5px] text-neutral-700">
            {t("学生姓名")}{t("：")}<span className="font-medium">{stuName || "—"}</span>
          </div>

          {!studentId ? (
            <div className="py-8 text-center text-[12.5px] text-neutral-400">{t("选一个学生看他的记录")}</div>
          ) : stuLoading ? (
            <div className="mt-2 space-y-2">
              {[1, 2, 3, 4].map((i) => <div key={i} className="h-6 animate-pulse rounded bg-gray-100" />)}
            </div>
          ) : stuRows.length === 0 ? (
            <div className="py-8 text-center text-[12.5px] text-neutral-400">{t("这个学生还没有记录")}</div>
          ) : (
            <div className="mt-2 overflow-x-auto">
              <table className="min-w-[760px] w-full border-collapse text-[12px]">
                <thead>
                  <tr className="bg-neutral-50 text-[10.5px] text-neutral-500">
                    <th className="border px-1.5 py-1 text-left">No</th>
                    <th className="border px-1.5 py-1 text-left">{t("日期")}</th>
                    <th className="border px-1.5 py-1 text-left">{t("交手机")}</th>
                    <th className="border px-1.5 py-1 text-left">{t("领回")}</th>
                    <th className="border px-1.5 py-1 text-left">{t("保管时长")}</th>
                    <th className="border px-1.5 py-1 text-left">{t("使用时长")}</th>
                    <th className="border px-1.5 py-1 text-left">{t("使用目的")}</th>
                    <th className="border px-1.5 py-1 text-left">{t("备注")}</th>
                  </tr>
                </thead>
                <tbody>
                  {stuRows.map((r, i) => (
                    <tr key={r.id}>
                      <td className="border px-1.5 py-1 text-neutral-400">{r.seq || i + 1}</td>
                      <td className="border px-1.5 py-1 tabular-nums">{String(r.log_date || "").slice(0, 10)}</td>
                      <td className="border px-1.5 py-1 tabular-nums">{r.in_time || ""}</td>
                      <td className="border px-1.5 py-1 tabular-nums">{r.out_time || (String(r.log_date || "").slice(0, 10) < todayStr() ? t("未领回") : "")}</td>
                      <td className="border px-1.5 py-1 tabular-nums text-neutral-600">{dur(r.custody_min)}</td>
                      <td className="border px-1.5 py-1 tabular-nums text-neutral-600">{r.out_time ? dur(r.usage_min) : "—"}</td>
                      <td className="border px-1.5 py-1">{purposeLabel(r.purpose)}</td>
                      <td className="border px-1.5 py-1 text-neutral-600">{r.remark || ""}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* 改记录弹窗（admin / office_admin） */}
      <Dialog open={!!edit} onOpenChange={(o) => { if (!o) setEdit(null) }}>
        <DialogContent className="max-w-sm">
          {edit && (
            <>
              <DialogHeader>
                <DialogTitle className="text-left text-[15px]">{edit.student_name || "—"}</DialogTitle>
              </DialogHeader>
              <div className="space-y-2">
                <label className="block text-[11.5px] text-neutral-500">
                  {t("交手机")}
                  <input value={editForm.in_time} onChange={(e) => setEditForm((f) => ({ ...f, in_time: e.target.value }))} placeholder="HH:MM" className="mt-1 w-full rounded-xl border px-2.5 py-2 text-[13px] tabular-nums outline-none" />
                </label>
                <label className="block text-[11.5px] text-neutral-500">
                  {t("领回")}
                  <input value={editForm.out_time} onChange={(e) => setEditForm((f) => ({ ...f, out_time: e.target.value }))} placeholder="HH:MM" className="mt-1 w-full rounded-xl border px-2.5 py-2 text-[13px] tabular-nums outline-none" />
                </label>
                <label className="block text-[11.5px] text-neutral-500">
                  {t("使用目的")}
                  <select value={editForm.purpose} onChange={(e) => setEditForm((f) => ({ ...f, purpose: e.target.value }))} className="mt-1 w-full rounded-xl border px-2.5 py-2 text-[13px] outline-none">
                    <option value="">—</option>
                    {PURPOSE.map((p) => <option key={p.key} value={p.key}>{language === "zh" ? p.zh : p.en}</option>)}
                  </select>
                </label>
                <label className="block text-[11.5px] text-neutral-500">
                  {t("备注")}
                  <input value={editForm.remark} onChange={(e) => setEditForm((f) => ({ ...f, remark: e.target.value }))} className="mt-1 w-full rounded-xl border px-2.5 py-2 text-[13px] outline-none" />
                </label>
                <div className="flex justify-end gap-2 pt-1">
                  <Button variant="outline" size="sm" onClick={() => setEdit(null)}>{t("取消")}</Button>
                  <Button size="sm" disabled={savingEdit} onClick={() => void saveEdit()}>{savingEdit ? t("保存中…") : t("保存")}</Button>
                </div>
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>
    </PageLayout>
  )
}
