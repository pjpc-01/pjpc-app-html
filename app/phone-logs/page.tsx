"use client"

import { useCallback, useEffect, useMemo, useState } from "react"
import PageLayout from "@/components/layouts/PageLayout"
import { useLanguage } from "@/contexts/language-context"
import { useAuth } from "@/contexts/pocketbase-auth-context"
import { Button } from "@/components/ui/button"
import { ChevronLeft, ChevronRight, Printer, Smartphone, Check, AlertCircle } from "lucide-react"

/**
 * 学生手机使用记录表 / Student Mobile Usage Log（2026-12-08，按老板的纸本重做）
 *
 * 纸本栏位（一栏都不能少，老师要对着纸核）：
 *   No | 日期 Date | 领取时间 Taken At | 归还时间 Returned At | 使用时长 Duration | 使用目的 Purpose | 备注 Remarks
 * Purpose 五个：玩 Play / 上网 Internet / 回家 Go Home / 功课 Homework / 找资料 Research
 *
 * 两个视图：
 *   ① 当天：一天有谁交手机，没交的可以直接点「交手机」
 *   ② 单个学生：像他那张纸一样，一人一张表（No 1…N），可以打印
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

const TZ = "Asia/Kuala_Lumpur"
function todayStr() {
  return new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date())
}
function nowHM() {
  return new Intl.DateTimeFormat("en-GB", { timeZone: TZ, hour: "2-digit", minute: "2-digit", hour12: false }).format(new Date())
}
function dur(min?: number | null) {
  if (min === null || min === undefined) return "—"
  const h = Math.floor(min / 60), m = min % 60
  return h > 0 ? `${h}h ${String(m).padStart(2, "0")}m` : `${m}m`
}

export default function PhoneLogsPage() {
  const { t } = useLanguage()
  const { user } = useAuth()
  const [view, setView] = useState<"day" | "student">("day")
  const [date, setDate] = useState(todayStr())
  const [center, setCenter] = useState("")
  const [rows, setRows] = useState<Row[]>([])
  const [students, setStudents] = useState<Stu[]>([])
  const [studentId, setStudentId] = useState("")
  const [stuRows, setStuRows] = useState<Row[]>([])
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

  // 单个学生：一张表就是他全部记录（不看日期，跟纸本一人一张一样）
  useEffect(() => {
    if (view !== "student" || !studentId) { setStuRows([]); return }
    let alive = true
    ;(async () => {
      try {
        const r = await fetch(`/api/phone-log?studentId=${encodeURIComponent(studentId)}`, { cache: "no-store" })
        const j = await r.json()
        if (!alive || !j?.success) return
        setStuRows(Array.isArray(j.rows) ? j.rows : [])
      } catch { /* 上面的当天请求会报错 */ }
    })()
    return () => { alive = false }
  }, [view, studentId, rows])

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

  async function fix(id: string, field: "in_time" | "out_time" | "remark" | "purpose", value: string) {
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

  // 学生当天最后一条决定他现在在哪一侧：没领回 = 手机在柜台；已领回 = 手上拿着用
  const perStudent = useMemo(() => {
    const map = new Map<string, Row>()
    for (const r of rows) {
      const k = String(r.studentId)
      const cur = map.get(k)
      if (!cur || String(r.in_time || "").localeCompare(String(cur.in_time || "")) >= 0) map.set(k, r)
    }
    return map
  }, [rows])
  const custodyIds = new Set([...perStudent.entries()].filter(([, r]) => !r.out_time).map(([k]) => k))
  const usingIds = new Set([...perStudent.entries()].filter(([, r]) => !!r.out_time).map(([k]) => k))

  const notIn = useMemo(() => {
    return students
      .filter((s) => !custodyIds.has(s.id))
      .filter((s) => (q ? String(s.name || "").toLowerCase().includes(q.toLowerCase()) : true))
  }, [students, q, custodyIds])

  const inCustody = custodyIds.size
  const pickedUp = usingIds.size
  const noRecord = Math.max(students.length - inCustody - pickedUp, 0)
  const canFix = ["admin", "office_admin"].includes(String(user?.role || ""))
  const purposeLabel = (k?: string) => {
    const p = PURPOSE.find((x) => x.key === String(k || ""))
    return p ? `${p.zh} / ${p.en}` : "—"
  }
  const stuName = students.find((s) => s.id === studentId)?.name || stuRows[0]?.student_name || ""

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
        <div className="mb-3 flex items-center gap-1.5 rounded-lg bg-red-50 px-3 py-2 text-[12.5px] text-red-700">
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
        <>
          {/* 统计 */}
          <div className="mb-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
            <div className="rounded-xl bg-white p-3 ring-1 ring-neutral-200/70">
              <div className="text-[20px] font-semibold leading-none tabular-nums text-neutral-900">{inCustody}</div>
              <div className="mt-1 text-[11px] text-neutral-400">{t("手机在柜台")}</div>
            </div>
            <div className="rounded-xl bg-white p-3 ring-1 ring-neutral-200/70">
              <div className="text-[20px] font-semibold leading-none tabular-nums text-neutral-900">{pickedUp}</div>
              <div className="mt-1 text-[11px] text-neutral-400">{t("已领回（在用）")}</div>
            </div>
            <div className="rounded-xl bg-white p-3 ring-1 ring-neutral-200/70">
              <div className="text-[20px] font-semibold leading-none tabular-nums text-amber-600">{noRecord}</div>
              <div className="mt-1 text-[11px] text-neutral-400">{t("今天还没交")}</div>
            </div>
            <div className="rounded-xl bg-white p-3 ring-1 ring-neutral-200/70">
              <div className="text-[20px] font-semibold leading-none tabular-nums text-neutral-900">{rows.length}</div>
              <div className="mt-1 text-[11px] text-neutral-400">{t("今天记录（轮）")}</div>
            </div>
          </div>

          {/* 手机：一行一张卡；电脑：纸本表格（2026-12-08 改，手机上不再横向挤七栏） */}
          <div className="rounded-xl bg-white ring-1 ring-neutral-200/70">
            <div className="hidden grid-cols-[36px_1fr_70px_70px_76px_76px_130px_1fr] gap-2 border-b bg-neutral-50 px-3 py-2 text-[11px] font-medium text-neutral-500 md:grid">
              <div>No</div>
              <div>{t("学生")}</div>
              <div>{t("交手机")}</div>
              <div>{t("领回")}</div>
              <div>{t("保管时长")}</div>
              <div>{t("使用时长")}</div>
              <div>{t("使用目的")}</div>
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
                <div key={r.id} className="border-b px-3 py-2.5 last:border-0">
                  {/* 手机版 */}
                  <div className="md:hidden">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="truncate text-[13.5px] font-medium text-neutral-900">{r.student_name || "—"}</div>
                        <div className="mt-0.5 text-[11px] text-neutral-400">
                          {t("保管")} {dur(r.custody_min)} · {t("使用")} {r.out_time ? dur(r.usage_min) : "—"} · {purposeLabel(r.purpose)}
                        </div>
                        {r.remark ? <div className="mt-0.5 text-[11px] text-neutral-500">{r.remark}</div> : null}
                      </div>
                      <div className="shrink-0 text-right text-[12.5px] tabular-nums text-neutral-800">
                        <div>{r.in_time || "—"}</div>
                        <div className="text-neutral-400">→ {r.out_time || "—"}</div>
                      </div>
                    </div>
                    {canFix && (
                      <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                        {!r.out_time && (
                          <Button size="sm" variant="outline" disabled={busyId === r.id + "out_time"} onClick={() => void fix(r.id, "out_time", nowHM())}>
                            <Check className="mr-1 h-3.5 w-3.5" />{t("记领回")}
                          </Button>
                        )}
                        <input defaultValue={r.in_time || ""} placeholder="HH:MM" onBlur={(e) => { if (e.target.value !== (r.in_time || "")) void fix(r.id, "in_time", e.target.value.trim()) }} className="w-[70px] rounded border px-1.5 py-0.5 text-[11.5px] tabular-nums" />
                        <input defaultValue={r.out_time || ""} placeholder="HH:MM" onBlur={(e) => { if (e.target.value !== (r.out_time || "")) void fix(r.id, "out_time", e.target.value.trim()) }} className="w-[70px] rounded border px-1.5 py-0.5 text-[11.5px] tabular-nums" />
                        <select
                          defaultValue={r.purpose || ""}
                          onChange={(e) => void fix(r.id, "purpose", e.target.value)}
                          className="rounded border px-1 py-0.5 text-[11px]"
                        >
                          <option value="">{t("使用目的")}</option>
                          {PURPOSE.map((p) => <option key={p.key} value={p.key}>{p.zh} / {p.en}</option>)}
                        </select>
                      </div>
                    )}
                  </div>

                  {/* 电脑版：跟纸本同列 */}
                  <div className="hidden md:block">
                    <div className="grid grid-cols-[36px_1fr_70px_70px_76px_76px_130px_1fr] items-center gap-2 text-[12.5px]">
                      <div className="text-neutral-400">{r.seq || i + 1}</div>
                      <div className="min-w-0">
                        <div className="truncate font-medium text-neutral-900">{r.student_name || "—"}</div>
                        <div className="text-[10.5px] text-neutral-400">{String(r.log_date || "").slice(0, 10)} · {r.center || ""}</div>
                      </div>
                      <div className="tabular-nums text-neutral-800">{r.in_time || "—"}</div>
                      <div className="tabular-nums text-neutral-800">{r.out_time || "—"}</div>
                      <div className="tabular-nums text-neutral-600">{dur(r.custody_min)}</div>
                      <div className="tabular-nums text-neutral-600">{r.out_time ? dur(r.usage_min) : "—"}</div>
                      <div className="text-[11.5px] text-neutral-700">{purposeLabel(r.purpose)}</div>
                      <div className="truncate text-[11.5px] text-neutral-500">{r.remark || ""}</div>
                    </div>
                    {canFix && (
                      <div className="mt-1 flex flex-wrap items-center gap-1.5">
                        {!r.out_time && (
                          <Button size="sm" variant="outline" disabled={busyId === r.id + "out_time"} onClick={() => void fix(r.id, "out_time", nowHM())}>
                            <Check className="mr-1 h-3.5 w-3.5" />{t("记领回")}
                          </Button>
                        )}
                        <input defaultValue={r.in_time || ""} placeholder="HH:MM" onBlur={(e) => { if (e.target.value !== (r.in_time || "")) void fix(r.id, "in_time", e.target.value.trim()) }} className="w-[70px] rounded border px-1.5 py-0.5 text-[11.5px] tabular-nums" />
                        <input defaultValue={r.out_time || ""} placeholder="HH:MM" onBlur={(e) => { if (e.target.value !== (r.out_time || "")) void fix(r.id, "out_time", e.target.value.trim()) }} className="w-[70px] rounded border px-1.5 py-0.5 text-[11.5px] tabular-nums" />
                        <select
                          defaultValue={r.purpose || ""}
                          onChange={(e) => void fix(r.id, "purpose", e.target.value)}
                          className="rounded border px-1 py-0.5 text-[11px]"
                        >
                          <option value="">{t("使用目的")}</option>
                          {PURPOSE.map((p) => <option key={p.key} value={p.key}>{p.zh} / {p.en}</option>)}
                        </select>
                        <input defaultValue={r.remark || ""} placeholder={t("备注")} onBlur={(e) => { if (e.target.value !== (r.remark || "")) void fix(r.id, "remark", e.target.value.trim()) }} className="min-w-[110px] flex-1 rounded border px-1.5 py-0.5 text-[11.5px]" />
                        {r.recorded_by ? <span className="text-[10.5px] text-neutral-400">{r.recorded_by}</span> : null}
                      </div>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>

          {/* 还没交的 */}
          <div className="mt-4 rounded-xl bg-white p-3 ring-1 ring-neutral-200/70">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-[13px] font-semibold text-neutral-900">{t("手机不在柜台")} · {notIn.length}</div>
              <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("搜学生")} className="rounded-lg border px-2 py-1 text-[12px] outline-none" />
            </div>
            {notIn.length === 0 ? (
              <div className="py-4 text-center text-[12px] text-neutral-400">{t("全部交齐了")}</div>
            ) : (
              <div className="mt-2 grid grid-cols-1 gap-1.5 sm:grid-cols-2 lg:grid-cols-3">
                {notIn.map((s) => (
                  <div key={s.id} className="flex min-w-0 items-center justify-between gap-2 rounded-lg bg-neutral-50 px-2.5 py-1.5">
                    <div className="min-w-0">
                      <div className="truncate text-[12.5px] text-neutral-900">{s.name}</div>
                      <div className="truncate text-[10.5px] text-neutral-400">{s.grade || ""} {s.center || ""}</div>
                    </div>
                    <button
                      type="button"
                      disabled={busyId === s.id + "in"}
                      onClick={() => void mark(s, "in")}
                      className="shrink-0 rounded-lg bg-neutral-900 px-2.5 py-1 text-[11.5px] text-white active:opacity-90 disabled:bg-neutral-400"
                    >
                      <Smartphone className="mr-1 inline h-3 w-3" />{usingIds.has(s.id) ? t("手机交回") : t("交手机")}
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </>
      )}

      {/* 单个学生：一人一张表，跟纸本一样 */}
      {view === "student" && (
        <div className="rounded-xl bg-white p-4 ring-1 ring-neutral-200/70">
          <div className="flex flex-wrap items-end justify-between gap-2 border-b pb-2">
            <div>
              <div className="text-[14px] font-semibold text-neutral-900">{t("学生手机使用记录表")}</div>
              <div className="text-[11px] text-neutral-400">Student Mobile Usage Log</div>
            </div>
            <div className="text-[12px] text-neutral-700">
              {t("学生姓名")}{t("：")}<span className="font-medium">{stuName || "—"}</span>
            </div>
          </div>

          {!studentId ? (
            <div className="py-10 text-center text-[12.5px] text-neutral-400">{t("选一个学生看他的记录")}</div>
          ) : stuRows.length === 0 ? (
            <div className="py-10 text-center text-[12.5px] text-neutral-400">{t("这个学生还没有记录")}</div>
          ) : (
            <div className="mt-2 overflow-x-auto">
              <table className="min-w-[780px] w-full border-collapse text-[12px]">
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
                      <td className="border px-1.5 py-1 tabular-nums">{r.out_time || ""}</td>
                      <td className="border px-1.5 py-1 tabular-nums text-neutral-600">{dur(r.custody_min)}</td>
                      <td className="border px-1.5 py-1 tabular-nums text-neutral-600">{r.out_time ? dur(r.usage_min) : "—"}</td>
                      <td className="border px-1.5 py-1">{purposeLabel(r.purpose)}</td>
                      <td className="border px-1.5 py-1 text-neutral-600">{r.remark || ""}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <div className="mt-1 text-[10.5px] text-neutral-400">
                {t("先切到有记录的日期，再点「今天」回到今天")}
              </div>
            </div>
          )}
        </div>
      )}
    </PageLayout>
  )
}
