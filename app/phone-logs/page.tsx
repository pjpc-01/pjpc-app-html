"use client"

import { useCallback, useEffect, useMemo, useState } from "react"
import PageLayout from "@/components/layouts/PageLayout"
import { useLanguage } from "@/contexts/language-context"
import { useAuth } from "@/contexts/pocketbase-auth-context"
import { Button } from "@/components/ui/button"
import { ChevronLeft, ChevronRight, Printer, Smartphone, Check, AlertCircle } from "lucide-react"

/**
 * 手机签到簿（老师/柜台，2026-12-08）
 *
 * 纸本一页：Date | Time | Sign | Time | Sign | Remark
 * → 这里一天一页：交手机时间/签名、领回时间/签名、备注，按时间排。
 * 柜台可以直接给还没交的学生点「交手机」，学生领回时点「领回」；
 * 写错的可以手改（只有 admin / office_admin，改完会记「手改：谁 几点」）。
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
  recorded_by?: string
}
type Stu = { id: string; name: string; grade?: string; center?: string }

const TZ = "Asia/Kuala_Lumpur"
function todayStr() {
  return new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date())
}

export default function PhoneLogsPage() {
  const { t } = useLanguage()
  const { user } = useAuth()
  const [date, setDate] = useState(todayStr())
  const [center, setCenter] = useState("")
  const [rows, setRows] = useState<Row[]>([])
  const [students, setStudents] = useState<Stu[]>([])
  const [loading, setLoading] = useState(true)
  const [busyId, setBusyId] = useState("")
  const [error, setError] = useState("")
  const [q, setQ] = useState("")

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

  function shift(delta: number) {
    const d = new Date(`${date}T00:00:00+08:00`)
    d.setDate(d.getDate() + delta)
    setDate(new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" }).format(d))
  }

  async function mark(stu: Stu, action: "in" | "out") {
    setBusyId(stu.id + action); setError("")
    try {
      const r = await fetch("/api/phone-log", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, studentId: stu.id }),
      })
      const j = await r.json()
      if (!j?.success) { setError(String(j?.error || t("没记上"))); return }
      await load(date, center)
    } catch {
      setError(t("没记上"))
    } finally {
      setBusyId("")
    }
  }

  async function fix(id: string, field: "in_time" | "out_time" | "remark", value: string) {
    setBusyId(id + field); setError("")
    try {
      const r = await fetch("/api/phone-log", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "fix", id, [field]: value }),
      })
      const j = await r.json()
      if (!j?.success) { setError(String(j?.error || t("改不了"))); return }
      await load(date, center)
    } catch {
      setError(t("改不了"))
    } finally {
      setBusyId("")
    }
  }

  const notIn = useMemo(() => {
    const inIds = new Set(rows.map((r) => String(r.studentId)))
    return students
      .filter((s) => !inIds.has(s.id))
      .filter((s) => (q ? String(s.name || "").toLowerCase().includes(q.toLowerCase()) : true))
  }, [rows, students, q])

  const handedIn = rows.filter((r) => r.in_time).length
  const pickedUp = rows.filter((r) => r.out_time).length
  const canFix = ["admin", "office_admin"].includes(String(user?.role || ""))

  return (
    <PageLayout
      title={t("手机签到簿")}
      description={t("学生交手机和领回手机的时间，纸本一页的电子版")}
      actions={
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" onClick={() => window.print()}>
            <Printer className="mr-1.5 h-4 w-4" />{t("打印")}
          </Button>
        </div>
      }
    >
      {error && (
        <div className="mb-3 flex items-center gap-1.5 rounded-lg bg-red-50 px-3 py-2 text-[12.5px] text-red-700">
          <AlertCircle className="h-4 w-4" />{error}
        </div>
      )}

      {/* 日期 + 中心 */}
      <div className="mb-3 flex flex-wrap items-center gap-2">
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
        {["", "PU1", "BATU14"].map((c) => (
          <button
            key={c || "all"}
            type="button"
            onClick={() => setCenter(c)}
            className={"rounded-full px-3 py-1 text-[12px] " + (center === c ? "bg-neutral-900 text-white" : "bg-white text-neutral-600 ring-1 ring-neutral-200")}
          >
            {c || t("所有中心")}
          </button>
        ))}
      </div>

      {/* 统计 */}
      <div className="mb-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
        <div className="rounded-xl bg-white p-3 ring-1 ring-neutral-200/70">
          <div className="text-[20px] font-semibold leading-none tabular-nums text-neutral-900">{handedIn}</div>
          <div className="mt-1 text-[11px] text-neutral-400">{t("已交手机")}</div>
        </div>
        <div className="rounded-xl bg-white p-3 ring-1 ring-neutral-200/70">
          <div className="text-[20px] font-semibold leading-none tabular-nums text-neutral-900">{pickedUp}</div>
          <div className="mt-1 text-[11px] text-neutral-400">{t("已领回")}</div>
        </div>
        <div className="rounded-xl bg-white p-3 ring-1 ring-neutral-200/70">
          <div className="text-[20px] font-semibold leading-none tabular-nums text-amber-600">{notIn.length}</div>
          <div className="mt-1 text-[11px] text-neutral-400">{t("还没交")}</div>
        </div>
        <div className="rounded-xl bg-white p-3 ring-1 ring-neutral-200/70">
          <div className="text-[20px] font-semibold leading-none tabular-nums text-neutral-900">{rows.length}</div>
          <div className="mt-1 text-[11px] text-neutral-400">{t("今天有记录")}</div>
        </div>
      </div>

      {/* 签到簿表格（跟纸本同样的列） */}
      <div className="rounded-xl bg-white ring-1 ring-neutral-200/70">
        <div className="hidden grid-cols-[40px_1fr_90px_1fr_90px_1fr_1.2fr] gap-2 border-b bg-neutral-50 px-3 py-2 text-[11px] font-medium text-neutral-500 sm:grid">
          <div>No</div>
          <div>{t("学生")}</div>
          <div>{t("交手机时间")}</div>
          <div>{t("签名")}</div>
          <div>{t("领回时间")}</div>
          <div>{t("签名")}</div>
          <div>{t("备注")}</div>
        </div>

        {loading ? (
          <div className="space-y-2 p-3">
            {[1, 2, 3].map((i) => <div key={i} className="h-9 animate-pulse rounded bg-neutral-200/50" />)}
          </div>
        ) : rows.length === 0 ? (
          <div className="py-10 text-center text-[12.5px] text-neutral-400">{t("这一天还没有人交手机")}</div>
        ) : (
          rows.map((r, i) => (
            <div
              key={r.id}
              className="grid grid-cols-[30px_1fr] gap-2 border-b px-3 py-2 text-[12.5px] last:border-0 sm:grid-cols-[40px_1fr_90px_1fr_90px_1fr_1.2fr] sm:items-center"
            >
              <div className="text-neutral-400">{i + 1}</div>
              <div className="min-w-0">
                <div className="truncate font-medium text-neutral-900">{r.student_name || "—"}</div>
                <div className="text-[10.5px] text-neutral-400">{r.center || ""}</div>
              </div>
              <div className="tabular-nums text-neutral-800">{r.in_time || "—"}</div>
              <div className="truncate text-[11.5px] text-neutral-500">{r.in_sign || ""}</div>
              <div className="tabular-nums text-neutral-800">{r.out_time || "—"}</div>
              <div className="truncate text-[11.5px] text-neutral-500">{r.out_sign || ""}</div>
              <div className="truncate text-[11.5px] text-neutral-500">{r.remark || ""}</div>

              {/* 手机上的补记/手改 */}
              {canFix && (
                <div className="col-span-2 mt-1 flex flex-wrap items-center gap-1.5 sm:col-span-7">
                  {!r.out_time && (
                    <Button size="sm" variant="outline" disabled={busyId === r.id + "out"} onClick={() => void fix(r.id, "out_time", new Date().toLocaleTimeString("en-GB", { timeZone: TZ, hour: "2-digit", minute: "2-digit" }))}>
                      <Check className="mr-1 h-3.5 w-3.5" />{t("记领回")}
                    </Button>
                  )}
                  <input
                    defaultValue={r.in_time || ""}
                    placeholder="HH:MM"
                    onBlur={(e) => { if (e.target.value !== (r.in_time || "")) void fix(r.id, "in_time", e.target.value.trim()) }}
                    className="w-[76px] rounded border px-1.5 py-0.5 text-[11.5px] tabular-nums"
                  />
                  <input
                    defaultValue={r.out_time || ""}
                    placeholder="HH:MM"
                    onBlur={(e) => { if (e.target.value !== (r.out_time || "")) void fix(r.id, "out_time", e.target.value.trim()) }}
                    className="w-[76px] rounded border px-1.5 py-0.5 text-[11.5px] tabular-nums"
                  />
                  <input
                    defaultValue={r.remark || ""}
                    placeholder={t("备注")}
                    onBlur={(e) => { if (e.target.value !== (r.remark || "")) void fix(r.id, "remark", e.target.value.trim()) }}
                    className="min-w-[120px] flex-1 rounded border px-1.5 py-0.5 text-[11.5px]"
                  />
                  {r.recorded_by ? <span className="text-[10.5px] text-neutral-400">{r.recorded_by}</span> : null}
                </div>
              )}
            </div>
          ))
        )}
      </div>

      {/* 还没交的 */}
      <div className="mt-4 rounded-xl bg-white p-3 ring-1 ring-neutral-200/70">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="text-[13px] font-semibold text-neutral-900">{t("还没交手机")} · {notIn.length}</div>
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder={t("搜学生")}
            className="rounded-lg border px-2 py-1 text-[12px] outline-none"
          />
        </div>
        {notIn.length === 0 ? (
          <div className="py-4 text-center text-[12px] text-neutral-400">{t("全部交齐了")}</div>
        ) : (
          <div className="mt-2 grid gap-1.5 sm:grid-cols-2 lg:grid-cols-3">
            {notIn.map((s) => (
              <div key={s.id} className="flex items-center justify-between gap-2 rounded-lg bg-neutral-50 px-2.5 py-1.5">
                <div className="min-w-0">
                  <div className="truncate text-[12.5px] text-neutral-900">{s.name}</div>
                  <div className="text-[10.5px] text-neutral-400">{s.grade || ""} {s.center || ""}</div>
                </div>
                <button
                  type="button"
                  disabled={busyId === s.id + "in"}
                  onClick={() => void mark(s, "in")}
                  className="shrink-0 rounded-lg bg-neutral-900 px-2.5 py-1 text-[11.5px] text-white active:opacity-90 disabled:bg-neutral-400"
                >
                  <Smartphone className="mr-1 inline h-3 w-3" />{t("交手机")}
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </PageLayout>
  )
}
