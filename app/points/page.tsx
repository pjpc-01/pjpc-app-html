"use client"
import { localDateKey } from '@/lib/date-utils'

import { useState, useEffect, useCallback, useRef } from "react"
import { useSearchParams, useRouter } from "next/navigation"
import PageLayout from "@/components/layouts/PageLayout"
import { Card, CardContent } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import {
  Loader2, Plus, Minus, Check,
  ChevronLeft, ChevronRight, Search, X,
} from "lucide-react"
import { useAuth } from "@/contexts/pocketbase-auth-context"
import { useCurrentTeacher } from "@/hooks/useCurrentTeacher"
import PointsNfcScanner from "@/components/attendance/PointsNfcScanner"
import { gradeLabel } from "@/lib/grades"
import { useLanguage } from "@/contexts/language-context"
import { fetchAllPaged } from "@/lib/paged-client"

// 年级显示统一走 @/lib/grades
const toGradeDisplay = (grade: string): string => gradeLabel(grade)


interface PointLog {
  id: string; amount: number; reason: string; points_before: number
  points_after: number; teacher_name: string; created: string
}

interface Transaction {
  id: string; amount: number; reason: string
  teacher_name: string; student_name: string; student_id: string; student_grade?: string; created: string
}

const TX_PAGE_SIZE = 30

export default function PointsPage() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const studentIdParam = searchParams.get("studentId")
  const studentNameParam = searchParams.get("name")

  const { user } = useAuth()
  const { teacher } = useCurrentTeacher()
  const isAuthenticated = !!user
  const { t } = useLanguage()

  // ─── 积分操作 ──────────────────────────────────────
  const [currentStudent, setCurrentStudent] = useState<{
    id: string; name: string; points: number; grade: string; center: string
  } | null>(null)
  const [amount, setAmount] = useState("1")
  const [reason, setReason] = useState("")
  const [mode, setMode] = useState<"add" | "subtract">("add")
  const [submitting, setSubmitting] = useState(false)
  const [result, setResult] = useState<{ ok: boolean; msg: string } | null>(null)
  const [logs, setLogs] = useState<PointLog[]>([])
  const [logsLoading, setLogsLoading] = useState(false)


  // ─── 搜索 ──────────────────────────────────────────
  const [search, setSearch] = useState("")
  const [searchResults, setSearchResults] = useState<any[]>([])
  const [searching, setSearching] = useState(false)
  const [showResults, setShowResults] = useState(false)
  // ─── 交易记录 ──────────────────────────────────────
  const [txLogs, setTxLogs] = useState<Transaction[]>([])
  const [txLoading, setTxLoading] = useState(true)
  const [txPage, setTxPage] = useState(1)
  const [txTotalPages, setTxTotalPages] = useState(1)
  const [txTotal, setTxTotal] = useState(0)
  const [txCenter, setTxCenter] = useState<"all" | "PU1" | "BATU14">("all")
  // 空 = 看全站；有值 = 只看该学生的全部记录
  const [txStudentId, setTxStudentId] = useState("")
  const [txStudentName, setTxStudentName] = useState("")
  const txCardRef = useRef<HTMLDivElement>(null)
  const [batchMode, setBatchMode] = useState(false)
  const [batchStudents, setBatchStudents] = useState<any[]>([])
  const [batchAmount, setBatchAmount] = useState("1")
  const [batchOp, setBatchOp] = useState<"add" | "subtract" | "set">("add")
  const [batchBusy, setBatchBusy] = useState(false)
  const [batchMsg, setBatchMsg] = useState("")
  const [batchReason, setBatchReason] = useState("")

  const loadStudent = useCallback(async (studentId: string, name?: string) => {
    setResult(null)
    try {
      const res = await fetch(`/api/points/adjust?student_id=${studentId}`)
      const data = await res.json()
      if (data.id) {
        setCurrentStudent({ id: data.id, name: data.name || name || "未知", points: data.points || 0, grade: data.grade || "", center: data.center || "" })
        fetchLogs(studentId)
      }
    } catch (err) { console.error(err) }
  }, [])

  const fetchLogs = async (studentId: string) => {
    setLogsLoading(true)
    try {
      const res = await fetch(`/api/points/log?student_id=${studentId}&limit=20`)
      const data = await res.json()
      setLogs(data.logs || [])
    } catch { /* ignore */ }
    finally { setLogsLoading(false) }
  }

  const fetchTransactions = useCallback(async (p: number) => {
    setTxLoading(true)
    try {
      const sid = txStudentId ? `&student_id=${txStudentId}` : ""
      const center = txStudentId ? "all" : txCenter
      const res = await fetch(`/api/points/log?limit=${TX_PAGE_SIZE}&page=${p}&center=${center}${sid}`)
      const data = await res.json()
      setTxLogs(data.logs || [])
      setTxTotalPages(data.totalPages || 1)
      setTxTotal(data.total || 0)
    } catch (err) { console.error(err) }
    finally { setTxLoading(false) }
  }, [txCenter, txStudentId])

  // 查看某个学生的全部积分记录 / 返回全站
  const showAllForStudent = (id: string, name: string) => {
    setTxStudentId(id); setTxStudentName(name); setTxPage(1)
    setTimeout(() => txCardRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }), 120)
  }
  const backToAllTx = () => { setTxStudentId(""); setTxStudentName(""); setTxPage(1) }

  useEffect(() => {
    if (studentIdParam) loadStudent(studentIdParam, studentNameParam || undefined)
  }, [studentIdParam, studentNameParam, loadStudent])

  useEffect(() => {
    const handler = (e: CustomEvent) => {
      const { studentId, studentName } = e.detail
      if (studentId) {
        loadStudent(studentId, studentName)
        router.replace(`/points?studentId=${studentId}&name=${encodeURIComponent(studentName || "")}`, { scroll: false })
      }
    }
    window.addEventListener("pjpc:student-scanned", handler as EventListener)
    return () => window.removeEventListener("pjpc:student-scanned", handler as EventListener)
  }, [loadStudent, router])

  useEffect(() => { fetchTransactions(txPage) }, [txPage, fetchTransactions])


  // Debounced search
  useEffect(() => {
    if (!search || search.length < 2) { setSearchResults([]); setShowResults(false); return }
    const timer = setTimeout(async () => {
      setSearching(true)
      try {
        const res = await fetch(`/api/students/search?q=${encodeURIComponent(search)}`)
        const data = await res.json()
        setSearchResults(data.students || [])
        setShowResults(true)
      } catch { /* ignore */ }
      finally { setSearching(false) }
    }, 300)
    return () => clearTimeout(timer)
  }, [search])

  const handleConfirm = async () => {
    if (!currentStudent || Number(amount) <= 0 || !isAuthenticated) return
    setSubmitting(true)
    const delta = mode === "add" ? Number(amount) : -Number(amount)
    try {
      const res = await fetch("/api/points/adjust", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ student_id: currentStudent.id, amount: delta, reason: reason || undefined, teacher_id: teacher?.id || undefined }),
      })
      const data = await res.json()
      if (data.success) {
        setResult({ ok: true, msg: `${delta > 0 ? "+" : ""}${delta} ${t("分")} (${data.points_before} → ${data.points_after})` })
        setCurrentStudent(prev => prev ? { ...prev, points: data.points_after } : null)
        fetchLogs(currentStudent.id)
        fetchTransactions(1)
      } else {
        setResult({ ok: false, msg: data.error || t("操作失败") })
      }
    } catch (err: any) { setResult({ ok: false, msg: err.message }) }
    finally { setSubmitting(false) }
  }

  const fmtTime = (iso: string) => {
    try {
      const d = new Date(iso)
      return d.toLocaleString("zh-CN", { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" })
    } catch { return iso?.slice(0, 16) || "" }
  }

  const todayTotal = txLogs
    .filter(l => l.created?.startsWith(localDateKey()))
    .reduce((s, l) => s + l.amount, 0)

  return (
    <PageLayout
      title={t("积分操作")}
      description={teacher ? `${teacher.teacher_name || teacher.name} ${t("老师")}` : undefined}
      backUrl="/"
      userRole="admin"
    >
      <div className="space-y-3">
        {/* 搜索 + 批量 + 排行榜 */}
        <div className="flex flex-wrap items-center gap-2">
          {isAuthenticated && (
            <div className="relative w-full sm:flex-1 min-w-0 order-first sm:order-none">
              <div className="flex items-center gap-1.5 rounded-lg border bg-white px-3 py-1.5">
                <Search className="h-4 w-4 shrink-0 text-gray-400" />
                <Input
                  placeholder={t("搜索学生姓名或学号...")}
                  value={search}
                  onChange={e => setSearch(e.target.value)}
                  className="h-7 border-0 p-0 text-sm focus-visible:ring-0 focus-visible:ring-offset-0"
                />
                {searching && <Loader2 className="h-4 w-4 shrink-0 animate-spin text-gray-400" />}
              </div>
              {showResults && searchResults.length > 0 && (
                <div className="absolute left-0 right-0 top-full z-20 mt-1 max-h-60 overflow-y-auto rounded-lg border bg-white shadow-lg">
                  {searchResults.map((s: any) => (
                    <button
                      key={s.id}
                      onClick={() => {
                        if (batchMode) {
                          setBatchStudents(prev => prev.some(x => x.id === s.id)
                            ? prev.filter(x => x.id !== s.id)
                            : [...prev, s])
                        } else {
                          loadStudent(s.id, s.name)
                          setSearch('')
                          setShowResults(false)
                        }
                      }}
                      className="flex w-full items-center gap-2 border-b border-gray-50 px-3 py-2 text-left last:border-0 hover:bg-gray-50"
                    >
                      {batchMode && (
                        <div className={`flex h-4 w-4 shrink-0 items-center justify-center rounded border ${batchStudents.some(x => x.id === s.id) ? "border-gray-900 bg-gray-900" : "border-gray-300"}`}>
                          {batchStudents.some(x => x.id === s.id) && <Check className="h-3 w-3 text-white" />}
                        </div>
                      )}
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-sm text-gray-900">{s.name}</div>
                        <div className="truncate text-xs text-gray-400">{s.student_id} · {toGradeDisplay(s.grade)} · {s.center}</div>
                      </div>
                      <span className="shrink-0 text-xs tabular-nums text-gray-500">{s.points || 0}</span>
                    </button>
                  ))}
                </div>
              )}
              {showResults && search.length >= 2 && searchResults.length === 0 && !searching && (
                <div className="absolute left-0 right-0 top-full z-20 mt-1 rounded-lg border bg-white p-3 text-center text-xs text-gray-400 shadow-lg">
                  {t("未找到匹配的学生")}
                </div>
              )}
            </div>
          )}
          <div className="flex w-full items-center gap-2 sm:w-auto">
            <Button variant="outline" size="sm" onClick={() => router.push("/points/leaderboard")} className="h-9 flex-1 text-xs sm:flex-none">
              {t("排行榜")}
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => setBatchMode(!batchMode)}
              className={`h-9 flex-1 text-xs sm:flex-none ${batchMode ? "border-gray-900 bg-gray-900 text-white hover:bg-gray-800 hover:text-white" : ""}`}
            >
              {t("批量改积分")}{batchStudents.length > 0 && ` (${batchStudents.length})`}
            </Button>
          </div>
        </div>

        {/* 批量模式 */}
        {batchMode && (
          <Card>
            <CardContent className="space-y-3 p-4">
              <div className="flex items-center justify-between">
                <span className="text-sm text-gray-900">{t("批量修改积分")}</span>
                <button className="text-xs text-gray-500 hover:text-gray-900" onClick={() => setBatchMode(false)}>
                  <X className="mr-1 inline h-3 w-3" />{t("关闭")}
                </button>
              </div>

              {/* 已选学生 */}
              {batchStudents.length > 0 ? (
                <div className="flex flex-wrap gap-1">
                  {batchStudents.map(s => (
                    <button key={s.id} className="inline-flex items-center gap-1 rounded border px-2 py-0.5 text-xs text-gray-700 hover:bg-gray-50"
                      onClick={() => setBatchStudents(prev => prev.filter(x => x.id !== s.id))}>
                      {s.name} <X className="h-2.5 w-2.5 text-gray-400" />
                    </button>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-gray-400">{t("搜索学生勾选，或使用快捷按钮：")}</p>
              )}

              {/* 按中心快捷选择 */}
              <div className="flex flex-wrap items-center gap-2">
                {[{ code: "PU1", label: t("中学（PU1）") }, { code: "BATU14", label: t("小学（BATU14）") }].map(ctr => (
                  <Button key={ctr.code} size="sm" variant="outline" className="h-7 text-xs"
                    onClick={async () => {
                      const filter = encodeURIComponent(`status='active' && center='${ctr.code}' && points_enabled!=false`)
                      setBatchStudents(await fetchAllPaged('students', `filter=${filter}&fields=id,name,points`))
                    }}>
                    {ctr.label}
                  </Button>
                ))}
                {batchStudents.length > 0 && (
                  <Button size="sm" variant="ghost" className="h-7 text-xs"
                    onClick={() => setBatchStudents([])}>{t("清空")}</Button>
                )}
              </div>

              {/* 操作 */}
              {batchStudents.length > 0 && (
                <div className="flex flex-wrap items-center gap-2">
                  <select value={batchOp} onChange={e => setBatchOp(e.target.value as any)}
                    className="h-8 rounded border bg-white px-2 py-1 text-xs">
                    <option value="add">{t("增加")}</option>
                    <option value="subtract">{t("减少")}</option>
                    <option value="set">{t("设置为")}</option>
                  </select>
                  <Input type="number" step="1" min={0} value={batchAmount} onChange={e => setBatchAmount(e.target.value)}
                    className="h-8 w-20 text-sm" placeholder={t("数量")} />
                  <Input
                    value={batchReason}
                    onChange={e => setBatchReason(e.target.value)}
                    className="h-8 w-[120px] text-xs"
                    placeholder={t("原因")}
                  />
                  <Button size="sm" disabled={batchBusy || batchAmount === ""}
                    onClick={async () => {
                      setBatchBusy(true)
                      setBatchMsg("")
                      const val = Number(batchAmount)
                      try {
                        const promises: Promise<any>[] = []
                        for (const s of batchStudents) {
                          const delta = batchOp === "set" ? val - (s.points || 0) : batchOp === "add" ? val : -val
                          if (delta === 0) continue
                          const p = fetch("/api/points/adjust", {
                            method: "POST",
                            headers: { "Content-Type": "application/json" },
                            body: JSON.stringify({ student_id: s.id, amount: delta, reason: batchReason || `批量${batchOp === "add" ? "加分" : batchOp === "subtract" ? "减分" : "设置"}`, teacher_id: teacher?.id || undefined }),
                          })
                          promises.push(p)
                        }
                        await Promise.all(promises)
                        setBatchMsg(`${t("已为")} ${batchStudents.length} ${t("名学生")}${batchOp === "add" ? t("增加") : batchOp === "subtract" ? t("减少") : t("设置")} ${val} ${t("分")}`)
                        setBatchStudents([])
                        setBatchAmount("1")
                        fetchTransactions(1)
                      } catch (e: any) {
                        setBatchMsg(`${t("操作失败")}: ${e.message}`)
                      }
                      setBatchBusy(false)
                    }}
                    className="h-8 text-xs"
                  >
                    {batchBusy && <Loader2 className="mr-1 h-3 w-3 animate-spin" />}
                    {t("确认修改")}
                  </Button>
                  {batchMsg && <span className="text-xs text-gray-600">{batchMsg}</span>}
                </div>
              )}
            </CardContent>
          </Card>
        )}

        {/* 刷学生卡 / 加减分 */}
        <Card>
          <CardContent className="p-4">
            {!isAuthenticated ? (
              <div className="flex items-center justify-between gap-2">
                <p className="text-sm text-gray-500">{t("请先登入")}</p>
                <Button onClick={() => router.push("/login")} size="sm" className="h-8 text-xs">
                  {t("前往登入")}
                </Button>
              </div>
            ) : !currentStudent ? (
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-sm text-gray-500">{t("等待刷学生卡")}</p>
                <PointsNfcScanner />
              </div>
            ) : (
              <>
                <div className="flex min-w-0 items-baseline gap-2">
                  <span className="truncate text-base font-medium text-gray-900">{currentStudent.name}</span>
                  <span className="truncate text-xs text-gray-400">{toGradeDisplay(currentStudent.grade)} · {currentStudent.center}</span>
                  <span className="ml-auto shrink-0 text-sm tabular-nums text-gray-900">{currentStudent.points} {t("分")}</span>
                </div>

                <div className="mt-3 max-w-lg space-y-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <div className="flex w-fit items-center gap-0.5 rounded-lg bg-gray-100 p-0.5">
                      <button onClick={() => setMode("add")}
                        className={`rounded px-2.5 py-1 text-xs font-medium ${mode === "add" ? "bg-white text-gray-900 shadow-sm" : "text-gray-500"}`}>{t("加分")}</button>
                      <button onClick={() => setMode("subtract")}
                        className={`rounded px-2.5 py-1 text-xs font-medium ${mode === "subtract" ? "bg-white text-gray-900 shadow-sm" : "text-gray-500"}`}>{t("减分")}</button>
                    </div>
                    <div className="flex items-center gap-1">
                      <Button variant="outline" size="sm" className="h-8 w-8 p-0" onClick={() => setAmount(String(Math.max(1, Number(amount) - 1)))}><Minus className="h-3 w-3" /></Button>
                      <Input type="text" inputMode="numeric" value={amount} onChange={e => setAmount(e.target.value.replace(/\D/g, ""))} className="h-8 w-14 text-center text-base font-medium tabular-nums" />
                      <Button variant="outline" size="sm" className="h-8 w-8 p-0" onClick={() => setAmount(String(Number(amount) + 1))}><Plus className="h-3 w-3" /></Button>
                    </div>
                    <div className="flex flex-wrap gap-1">
                      {[1, 2, 3, 5, 10, 50, 100].map(n => (
                        <button key={n} onClick={() => setAmount(String(n))}
                          className={`rounded border px-2 py-0.5 text-xs tabular-nums ${Number(amount) === n ? "border-gray-900 bg-gray-900 text-white" : "bg-white text-gray-500 hover:bg-gray-50"}`}>{n}</button>
                      ))}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <Input placeholder={t("原因")} value={reason} onChange={e => setReason(e.target.value)} className="h-8 flex-1 text-xs" />
                    <Button onClick={handleConfirm} disabled={submitting || Number(amount) <= 0} size="sm" className="h-8 shrink-0 text-xs">
                      {submitting && <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" />}
                      {mode === "add" ? `+${amount} ${t("分")}` : `-${amount} ${t("分")}`}
                    </Button>
                  </div>
                  {result && (
                    <p className={`text-xs ${result.ok ? "text-gray-600" : "text-red-600"}`}>{result.msg}</p>
                  )}
                </div>
              </>
            )}
          </CardContent>
        </Card>

        {/* 该学生最近记录 */}
        {currentStudent && logs.length > 0 && (
          <Card>
            <div className="flex items-center justify-between px-4 pt-3">
              <span className="text-xs text-gray-500">{currentStudent.name} · {t("最近记录")}</span>
              <button
                onClick={() => showAllForStudent(currentStudent.id, currentStudent.name)}
                className="text-xs text-gray-500 hover:text-gray-900"
              >
                {t("查看全部")}
              </button>
            </div>
            <CardContent className="p-0">
              <div className="mt-1 max-h-[168px] divide-y divide-gray-50 overflow-y-auto">
                {logs.map(log => (
                  <div key={log.id} className="flex items-center gap-2 px-4 py-1.5 text-xs">
                    <span className="w-10 text-right font-medium tabular-nums text-gray-700">
                      {log.amount > 0 ? "+" : ""}{log.amount}
                    </span>
                    <span className="min-w-0 flex-1 truncate text-gray-600">{log.reason || "—"}</span>
                    <span className="hidden max-w-[96px] truncate text-gray-400 sm:inline">{log.teacher_name}</span>
                    <span className="w-14 shrink-0 text-right tabular-nums text-gray-400">{fmtTime(log.created).split(" ")[0]}</span>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>
        )}

        {/* ===== 交易记录 ===== */}
        <div ref={txCardRef}>
        <Card>
          <div className="p-4 pb-2">
            <div className="flex items-center justify-between gap-2">
              <span className="truncate text-sm text-gray-900">
                {txStudentId ? `${txStudentName} · ${t("全部记录")}` : t("全部交易记录")}
              </span>
              <span className="flex shrink-0 items-center gap-3 text-xs tabular-nums text-gray-400">
                {txStudentId && (
                  <button onClick={backToAllTx} className="text-gray-500 hover:text-gray-900">
                    {t("返回全部")}
                  </button>
                )}
                <span>{t("今日")} {todayTotal > 0 ? "+" : ""}{todayTotal}</span>
                <span>{txTotal} {t("条")}</span>
              </span>
            </div>
            {!txStudentId && (
              <div className="mt-2 flex w-fit items-center gap-0.5 rounded-lg bg-gray-100 p-0.5">
                {([
                  { key: "all", label: t("全部") },
                  { key: "PU1", label: t("中学 PU1") },
                  { key: "BATU14", label: t("小学 BATU14") },
                ] as const).map(c => (
                  <button
                    key={c.key}
                    onClick={() => { setTxCenter(c.key); setTxPage(1) }}
                    className={`rounded-md px-3 py-1 text-xs transition-colors ${
                      txCenter === c.key ? "bg-white text-gray-900 shadow-sm" : "text-gray-500 hover:text-gray-700"
                    }`}
                  >{c.label}</button>
                ))}
              </div>
            )}
          </div>
          <CardContent className="p-0">
            {txLoading ? (
              <div className="space-y-2 p-4 pt-2">
                {[0, 1, 2, 3, 4, 5].map(i => <div key={i} className="h-7 rounded bg-gray-100" />)}
              </div>
            ) : txLogs.length === 0 ? (
              <p className="py-8 text-center text-xs text-gray-400">{t("暂无记录")}</p>
            ) : (
              <>
                <div className="max-h-[420px] overflow-y-auto border-t">
                  {/* 桌面表格 */}
                  <div className="hidden md:block">
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="sticky top-0 z-10 border-b bg-gray-50">
                          {[t("时间"), t("学生"), t("变动"), t("原因"), t("教师")].map(h => (
                            <th key={h} className="px-3 py-1.5 text-left text-[11px] font-medium text-gray-400">{h}</th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {txLogs.map(log => (
                          <tr key={log.id}
                            className="cursor-pointer border-b border-gray-50 hover:bg-gray-50 last:border-0"
                            onClick={() => loadStudent(log.student_id, log.student_name)}
                          >
                            <td className="whitespace-nowrap px-3 py-1.5 text-xs tabular-nums text-gray-400">{fmtTime(log.created)}</td>
                            <td className="max-w-[220px] px-3 py-1.5 text-xs text-gray-900 truncate" title={log.student_name}>{log.student_name}</td>
                            <td className="whitespace-nowrap px-3 py-1.5 text-xs font-medium tabular-nums text-gray-700">{log.amount > 0 ? "+" : ""}{log.amount}</td>
                            <td className="max-w-[240px] px-3 py-1.5 text-xs text-gray-500 truncate" title={log.reason || ""}>{log.reason || "—"}</td>
                            <td className="whitespace-nowrap px-3 py-1.5 text-xs text-gray-400">{log.teacher_name}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  {/* 手机：一条一行 */}
                  <div className="divide-y divide-gray-50 md:hidden">
                    {txLogs.map(log => (
                      <div key={log.id}
                        className="flex cursor-pointer items-center gap-2 px-4 py-2"
                        onClick={() => loadStudent(log.student_id, log.student_name)}
                      >
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm text-gray-900">{log.student_name}</p>
                          <p className="truncate text-xs tabular-nums text-gray-400">{fmtTime(log.created)} · {log.reason || "—"} · {log.teacher_name}</p>
                        </div>
                        <span className="shrink-0 text-sm font-medium tabular-nums text-gray-700">{log.amount > 0 ? "+" : ""}{log.amount}</span>
                      </div>
                    ))}
                  </div>
                </div>
                {txTotalPages > 1 && (
                  <div className="flex items-center justify-center gap-2 border-t py-2">
                    <Button variant="ghost" size="sm" onClick={() => setTxPage(Math.max(1, txPage - 1))} disabled={txPage <= 1} className="h-7 w-7 p-0">
                      <ChevronLeft className="h-3.5 w-3.5" />
                    </Button>
                    <span className="text-xs tabular-nums text-gray-400">{txPage} / {txTotalPages}</span>
                    <Button variant="ghost" size="sm" onClick={() => setTxPage(Math.min(txTotalPages, txPage + 1))} disabled={txPage >= txTotalPages} className="h-7 w-7 p-0">
                      <ChevronRight className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                )}
              </>
            )}
          </CardContent>
        </Card>
        </div>
      </div>
    </PageLayout>
  )
}
