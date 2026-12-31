"use client"
import { gradeLabel } from '@/lib/grades'

import { useState, useEffect, useCallback } from "react"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import {
  SmartphoneNfc, Clock, RefreshCw, Search,
  ChevronLeft, ChevronRight, Download,
} from "lucide-react"
import { useLanguage } from "@/contexts/language-context"
import MonthGrid from "@/components/calendar/MonthGrid"
import { monthCells, weekdayOf } from "@/lib/calendar-grid"
import NfcTapReader from "./NfcTapReader"
import { toLocalMonthKey } from "@/lib/utils"
import { useTeachers } from "@/hooks/useTeachers"

// ─── Types ─────────────────────────────────────────────

interface ScanRecord {
  id: string; person_id: string; person_name: string; person_type: "student" | "teacher"
  center: string; action: string; action_key: string; timestamp: string; date: string; method: string; notes: string
}

interface ReportItem {
  person_id: string; person_name: string; person_type: string; center: string
  check_in: string | null; check_in_time: string | null; check_out: string | null; check_out_time: string | null
  total_scans: number; is_late: boolean; is_early: boolean; status: string
}

interface AbsentStudent {
  person_id: string; person_name: string; person_type: string; center: string; grade: string
}

interface ReportStats {
  total: number; checkedIn: number; checkedOut: number; notCheckedIn: number
  late: number; early: number; absent: number
}

// ─── Main ──────────────────────────────────────────────

export default function UnifiedAttendanceHub() {
  const { t } = useLanguage()
  const [records, setRecords] = useState<ScanRecord[]>([])
  const [loading, setLoading] = useState(true)
  const [showNfc, setShowNfc] = useState(false)
  const [dateFilter, setDateFilter] = useState(() => {
    const d = new Date()
    return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`
  })
  const [typeFilter, setTypeFilter] = useState("all")
  const [report, setReport] = useState<ReportItem[]>([])
  const [reportStats, setReportStats] = useState<ReportStats>({ total: 0, checkedIn: 0, checkedOut: 0, notCheckedIn: 0, late: 0, early: 0, absent: 0 })
  const [reportLoading, setReportLoading] = useState(true)
  const [reportTab, setReportTab] = useState<"today" | "calendar" | "filter">("today")
  const [absentStudents, setAbsentStudents] = useState<AbsentStudent[]>([])
  // 从「今日考勤」点人名 → 跳到该人的月出勤
  const [jumpPerson, setJumpPerson] = useState<{ id: string; name: string; type: string } | null>(null)
  // 全部在职老师（用于个人考勤点选名单，不依赖今天有没有刷卡）
  const { teachers } = useTeachers()
  // 筛选报表状态
  const [filterRows, setFilterRows] = useState<ScanRecord[]>([])
  const [filterLoading, setFilterLoading] = useState(false)
  const [filterStart, setFilterStart] = useState(() => {
    const d = new Date(); d.setDate(d.getDate() - 6)
    return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`
  })
  const [filterEnd, setFilterEnd] = useState(() => `${new Date().getFullYear()}-${String(new Date().getMonth()+1).padStart(2,'0')}-${String(new Date().getDate()).padStart(2,'0')}`)
  const [filterType, setFilterType] = useState("all")

  const fetchFilterReport = useCallback(async () => {
    if (!filterStart || !filterEnd) return
    setFilterLoading(true)
    try {
      const params = new URLSearchParams({ startDate: filterStart, endDate: filterEnd, type: filterType, pageSize: "1000" })
      const res = await fetch(`/api/attendance/logs?${params}`)
      const data = await res.json()
      if (data.success) setFilterRows(data.records || [])
    } catch (err) { console.error(err) }
    finally { setFilterLoading(false) }
  }, [filterStart, filterEnd, filterType])

  // 导出筛选报表 CSV
  const exportFilterCSV = useCallback(() => {
    if (filterRows.length === 0) return
    const header = "姓名,身份,中心,动作,时间,日期,方式"
    const lines = filterRows.map(r => [
      r.person_name, r.person_type === "teacher" ? "教师" : "学生", r.center,
      r.action, new Date(r.timestamp).toLocaleString("zh-CN", { hour12: false }) || r.timestamp,
      r.date, r.method || "nfc"
    ].join(","))
    const blob = new Blob(["\ufeff" + [header, ...lines].join("\n")], { type: "text/csv;charset=utf-8" })
    const link = document.createElement("a")
    const url = URL.createObjectURL(blob)
    link.href = url
    link.download = `考勤记录_${filterStart}_至_${filterEnd}.csv`
    document.body.appendChild(link); link.click(); document.body.removeChild(link)
    URL.revokeObjectURL(url)
  }, [filterRows, filterStart, filterEnd])

  const fetchRecords = useCallback(async () => {
    try {
      const params = new URLSearchParams({ type: typeFilter, pageSize: "50" })
      if (dateFilter) params.set("date", dateFilter)
      const res = await fetch(`/api/attendance/logs?${params}`)
      const data = await res.json()
      if (data.success) setRecords(data.records || [])
    } catch (err) { console.error(err) }
    finally { setLoading(false) }
  }, [dateFilter, typeFilter])

  const fetchReport = useCallback(async () => {
    setReportLoading(true)
    try {
      const params = new URLSearchParams({ date: dateFilter, type: typeFilter })
      const res = await fetch(`/api/attendance/report?${params}`)
      const data = await res.json()
      if (data.success) { setReport(data.report || []); setReportStats(data.stats || { total: 0, checkedIn: 0, checkedOut: 0, notCheckedIn: 0, late: 0, early: 0, absent: 0 }); setAbsentStudents(data.absent_students || []) }
    } catch (err) { console.error(err) }
    finally { setReportLoading(false) }
  }, [dateFilter, typeFilter])

  useEffect(() => { fetchRecords(); fetchReport() }, [fetchRecords, fetchReport])

  // 只在真的有事发生时刷新（原来每 10 秒盲刷，一天白烧 1.7 万次请求）
  //   ① 本机刷卡：GlobalCardScanner 派事件
  //   ② 同一台机器别的标签页刷卡：storage 事件
  //   ③ 切回这个页面 / 窗口重新获得焦点：补一次（换设备刷卡也能看到最新）
  useEffect(() => {
    const refresh = () => { fetchRecords(); fetchReport() }
    const onVisible = () => { if (document.visibilityState === "visible") refresh() }

    window.addEventListener("pjpc:attendance-updated", refresh)
    window.addEventListener("focus", refresh)
    document.addEventListener("visibilitychange", onVisible)
    const onStorage = (e: StorageEvent) => { if (e.key === "pjpc:attendance-updated") refresh() }
    window.addEventListener("storage", onStorage)

    return () => {
      window.removeEventListener("pjpc:attendance-updated", refresh)
      window.removeEventListener("focus", refresh)
      document.removeEventListener("visibilitychange", onVisible)
      window.removeEventListener("storage", onStorage)
    }
  }, [fetchRecords, fetchReport])

  const fmtTimeSec = (iso: string) => {
    if (!iso) return "—"
    try { return new Date(iso).toLocaleTimeString("zh-CN", { hour: "2-digit", minute: "2-digit", second: "2-digit" }) }
    catch { return iso.slice(11, 19) }
  }

  const calcDuration = (ci: string | null, co: string | null) => {
    if (!ci || !co) return "—"
    const diff = new Date(co).getTime() - new Date(ci).getTime()
    const h = Math.floor(diff / 3600000), m = Math.floor((diff % 3600000) / 60000)
    return h > 0 ? `${h}h ${m}m` : `${m}m`
  }

  const checkIns = records.filter(r => r.action_key === "check_in").length
  const checkOuts = records.filter(r => r.action_key === "check_out").length
  const uniquePeople = new Set(records.map(r => r.person_id)).size

  return (
    <div className="space-y-4">
      {/* 今日汇总 + 手机 NFC */}
      <div className="flex items-center gap-3 flex-wrap">
        <div className="flex items-center gap-4 text-xs text-gray-500">
          <span>{t("打卡人数")} <span className="ml-0.5 text-sm font-semibold text-gray-900 tabular-nums">{uniquePeople}</span></span>
          <span>{t("签到")} <span className="ml-0.5 text-sm font-semibold text-gray-900 tabular-nums">{checkIns}</span></span>
          <span>{t("签退")} <span className="ml-0.5 text-sm font-semibold text-gray-900 tabular-nums">{checkOuts}</span></span>
        </div>
        <span className="text-[11px] text-gray-400">{t("USB 读卡器已启动 · 任何页面刷卡自动打卡")}</span>
        <Button size="sm" variant="outline" onClick={() => setShowNfc(v => !v)} className="ml-auto h-7 text-xs">
          <SmartphoneNfc className="h-3.5 w-3.5 mr-1" />{showNfc ? t("关闭") : t("手机 NFC 打卡")}
        </Button>
      </div>
      {showNfc && <NfcTapReader />}

      {/* 实时打卡 */}
      <Card>
        <CardHeader className="pb-2 flex flex-row items-center justify-between">
          <CardTitle className="text-sm font-medium text-slate-700">
            {t("实时打卡")}
            <span className="ml-1.5 text-xs font-normal text-slate-400 tabular-nums">{records.length}</span>
          </CardTitle>
          <div className="flex items-center gap-1">
            <div className="flex items-center gap-1 rounded-lg bg-gray-100 p-0.5">
              {([["all", t("card.all")], ["student", t("common.student")], ["teacher", t("teacher.teacher")]] as const).map(([v, label]) => (
                <button key={v} type="button" onClick={() => setTypeFilter(v)} className={`rounded-md px-2 py-1 text-[11px] font-medium ${typeFilter === v ? "bg-white shadow-sm text-gray-900" : "text-gray-500"}`}>{label}</button>
              ))}
            </div>
            <Button variant="ghost" size="sm" onClick={() => { fetchRecords(); fetchReport() }} className="h-7 w-7 p-0"><RefreshCw className="h-3.5 w-3.5" /></Button>
          </div>
        </CardHeader>
        <CardContent className="p-0">
          {loading ? (
            <div className="overflow-hidden">
              {[0, 1, 2, 3].map(i => (
                <div key={i} className="flex items-center gap-3 px-4 py-2.5 border-b border-gray-50 last:border-0">
                  <div className="h-3.5 w-28 bg-gray-100 rounded" />
                  <div className="h-3 w-10 bg-gray-100 rounded" />
                  <div className="ml-auto h-3 w-16 bg-gray-100 rounded" />
                </div>
              ))}
            </div>
          ) : records.length === 0 ? (
            <div className="px-4 py-8 text-center text-xs text-gray-400">{t("刷卡后自动出现")}</div>
          ) : (
            <div className="max-h-[320px] overflow-y-auto">
              {records.map(rec => (
                <div key={rec.id} className="flex items-center gap-3 px-4 py-2 border-b border-gray-50 last:border-0">
                  <span className="font-medium text-sm truncate">{rec.person_name}</span>
                  <span className="text-[11px] text-gray-400 shrink-0">{rec.person_type === "teacher" ? t("教师") : t("学生")}</span>
                  <span className="ml-auto text-[11px] text-gray-500 shrink-0">{rec.action}</span>
                  <span className="text-xs text-gray-400 w-16 text-right tabular-nums shrink-0">{fmtTimeSec(rec.timestamp)}</span>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {/* ===== 考勤报告 (tabs: 今日 | 日历) ===== */}
        <Card>
          <CardHeader className="pb-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex max-w-full items-center gap-1 overflow-x-auto rounded-lg bg-gray-100 p-0.5">
                <button
                  onClick={() => setReportTab("today")}
                  className={`shrink-0 whitespace-nowrap rounded-md px-3 py-1.5 text-xs font-medium ${
                    reportTab === "today" ? "bg-white shadow-sm text-gray-900" : "text-gray-500"
                  }`}
                >{t('attendance.todays_attendance')}</button>
                <button
                  onClick={() => setReportTab("calendar")}
                  className={`shrink-0 whitespace-nowrap rounded-md px-3 py-1.5 text-xs font-medium ${
                    reportTab === "calendar" ? "bg-white shadow-sm text-gray-900" : "text-gray-500"
                  }`}
                >{t("考勤日历")}</button>
                <button
                  onClick={() => setReportTab("filter")}
                  className={`shrink-0 whitespace-nowrap rounded-md px-3 py-1.5 text-xs font-medium ${
                    reportTab === "filter" ? "bg-white shadow-sm text-gray-900" : "text-gray-500"
                  }`}
                >{t("筛选报表")}</button>
              </div>
              {reportTab === "today" && (
                <input
                  type="date" value={dateFilter}
                  onChange={(e) => setDateFilter(e.target.value)}
                  className="text-xs border rounded px-2 py-1 h-7 bg-white"
                />
              )}
            </div>
          </CardHeader>
          <CardContent className="p-0">
            {reportTab === "today" ? (
              <TodayReport report={report} reportStats={reportStats} reportLoading={reportLoading} calcDuration={calcDuration} absentStudents={absentStudents} onSelectPerson={(p) => { setJumpPerson(p); setReportTab("calendar") }} />
            ) : reportTab === "calendar" ? (
              <CalendarReport
                people={(() => {
                  // 可点选名单 = 全部在职老师 + 今日在场的 + 缺勤的（按 类型-id 去重）
                  const m = new Map<string, { id: string; name: string; type: string }>()
                  // ① 全部在职老师：不再依赖「今天有没有刷卡」
                  ;(teachers as any[]).forEach((tc) => {
                    if (!tc?.id) return
                    const nm = String(tc.teacher_name || tc.name || '').trim()
                    if (!nm) return
                    m.set(`teacher-${tc.id}`, { id: tc.id, name: nm, type: 'teacher' })
                  })
                  // ② 今日在场的 + 缺勤的
                  ;([...report, ...absentStudents] as any[]).forEach((p) => {
                    if (!p?.person_id || !p?.person_name) return
                    m.set(`${p.person_type}-${p.person_id}`, {
                      id: p.person_id,
                      name: p.person_name,
                      type: p.person_type,
                    })
                  })
                  return Array.from(m.values()).sort((a, b) => a.name.localeCompare(b.name, "zh"))
                })()}
                jumpTo={jumpPerson}
              />
            ) : (
              <FilterReport
                start={filterStart} end={filterEnd} type={filterType}
                onStart={setFilterStart} onEnd={setFilterEnd} onType={setFilterType}
                rows={filterRows} loading={filterLoading} onQuery={fetchFilterReport} onExport={exportFilterCSV}
                fmtTimeSec={fmtTimeSec}
              />
            )}
          </CardContent>
        </Card>
    </div>
  )
}

// ─── 今日考勤 ──────────────────────────────────────────

function TodayReport({ report, reportStats, reportLoading, calcDuration, absentStudents, onSelectPerson }: {
  report: ReportItem[]; reportStats: ReportStats; reportLoading: boolean
  calcDuration: (ci: string | null, co: string | null) => string
  absentStudents: AbsentStudent[]
  onSelectPerson?: (p: { id: string; name: string; type: string }) => void
}) {
  const { t } = useLanguage()
  const [centerFilter, setCenterFilter] = useState<"all" | "PU1" | "BATU14" | "teacher">("all")
  const [statusFilter, setStatusFilter] = useState<"all" | "checked_in" | "not_checked_in">("all")
  // Merge: present students first, then absent students at bottom
  const allRows: { person_id?: string; person_name: string; person_type: string; center: string; grade?: string; check_in_time: string | null; check_out_time: string | null; is_late: boolean; is_early: boolean; status: string; _isAbsent: boolean }[] = [
    ...report.map(r => ({ ...r, _isAbsent: false })),
    ...absentStudents.map(a => ({ person_id: a.person_id, person_name: a.person_name, person_type: a.person_type, center: a.center, grade: a.grade, check_in_time: null, check_out_time: null, is_late: false, is_early: false, status: "absent", _isAbsent: true })),
  ]

  const filteredRows = allRows.filter(r => {
    // 中心 / 教师 filter：教师分支只看教师；PU1/BATU14 分支只看该中心的学生（不含教师）
    if (centerFilter === "teacher") {
      if (r.person_type !== "teacher") return false
    } else if (centerFilter === "PU1") {
      if (r.person_type !== "student" || r.center !== "PU1") return false
    } else if (centerFilter === "BATU14") {
      if (r.person_type !== "student" || r.center !== "BATU14") return false
    }
    // 签到状态 filter
    if (statusFilter === "checked_in" && (r._isAbsent || !r.check_in_time)) return false
    if (statusFilter === "not_checked_in" && !r._isAbsent && r.check_in_time) return false
    return true
  })

  const totalPeople = filteredRows.length
  const checkedIn = filteredRows.filter(r => !r._isAbsent && r.check_in_time).length
  const lateCount = filteredRows.filter(r => !r._isAbsent && r.is_late).length
  const absentCount = filteredRows.filter(r => r._isAbsent).length

  const seg = (active: boolean) => `px-3 py-1 rounded-md text-xs font-medium transition-colors ${
    active ? "bg-white shadow text-gray-900" : "text-gray-500 hover:text-gray-700"
  }`

  return (
    <>
      <div className="border-b px-4 py-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-2">
            <span className="text-[11px] text-gray-400">{t("中心")}</span>
            <div className="flex items-center gap-1 rounded-lg bg-gray-100 p-0.5">
              <button onClick={() => setCenterFilter("all")} className={seg(centerFilter === "all")}>{t("全部")}</button>
              <button onClick={() => setCenterFilter("PU1")} className={seg(centerFilter === "PU1")}>PU1</button>
              <button onClick={() => setCenterFilter("BATU14")} className={seg(centerFilter === "BATU14")}>BATU14</button>
              <button onClick={() => setCenterFilter("teacher")} className={seg(centerFilter === "teacher")}>{t("教师")}</button>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <span className="text-[11px] text-gray-400">{t("状态")}</span>
            <div className="flex items-center gap-1 rounded-lg bg-gray-100 p-0.5">
              <button onClick={() => setStatusFilter("all")} className={seg(statusFilter === "all")}>{t("全部")}</button>
              <button onClick={() => setStatusFilter("checked_in")} className={seg(statusFilter === "checked_in")}>{t("已签到")}</button>
              <button onClick={() => setStatusFilter("not_checked_in")} className={seg(statusFilter === "not_checked_in")}>{t("未签到")}</button>
            </div>
          </div>
        </div>
        <div className="mt-2 grid grid-cols-4 divide-x divide-gray-100 rounded-lg border border-gray-200 bg-white py-2 text-center">
          {[
            { label: t("总人数"), value: totalPeople, warn: false },
            { label: t("已签到"), value: checkedIn, warn: false },
            { label: t("迟到"), value: lateCount, warn: lateCount > 0 },
            { label: t("缺勤"), value: absentCount, warn: false },
          ].map((s, i) => (
            <div key={i} className="px-1">
              <p className="text-[10px] text-gray-400">{s.label}</p>
              <p className={`mt-0.5 text-sm font-semibold tabular-nums ${s.warn ? "text-amber-600" : "text-gray-900"}`}>{s.value}</p>
            </div>
          ))}
        </div>
      </div>

      {reportLoading ? (
        <div>
          {[0, 1, 2, 3, 4].map(i => (
            <div key={i} className="flex items-center gap-4 px-4 py-2.5 border-b border-gray-50 last:border-0">
              <div className="h-3.5 w-28 bg-gray-100 rounded" />
              <div className="h-3 w-10 bg-gray-100 rounded" />
              <div className="h-3 w-12 bg-gray-100 rounded" />
              <div className="h-3 w-12 bg-gray-100 rounded" />
              <div className="ml-auto h-3 w-14 bg-gray-100 rounded" />
            </div>
          ))}
        </div>
      ) : filteredRows.length === 0 ? (
        <div className="px-4 py-8 text-center text-gray-400 text-sm">{t("当日暂无考勤数据")}</div>
      ) : (
        <div className="max-h-[360px] overflow-auto">
          <table className="w-full min-w-[620px] text-sm">
            <thead><tr className="bg-gray-50/80 border-b sticky top-0 backdrop-blur">
              {["姓名","身份","签到","签退","时长","状态"].map(h => (
                <th key={h} className="text-left px-4 py-2 text-[11px] font-semibold text-gray-400 uppercase tracking-wide whitespace-nowrap">{t(h)}</th>
              ))}
            </tr></thead>
            <tbody>
              {filteredRows.map((item, idx) => (
                <tr key={idx}
                  onClick={() => item.person_id && onSelectPerson?.({ id: item.person_id, name: item.person_name, type: item.person_type })}
                  title={item.person_id ? t("点击查看该人本月出勤") : undefined}
                  className={`border-b border-gray-50 transition-colors ${item.person_id && onSelectPerson ? "cursor-pointer" : ""} ${item._isAbsent ? "" : "hover:bg-gray-50/50"}`}>
                  <td className="px-4 py-2.5">
                    <span className={`font-medium text-xs ${item._isAbsent ? "text-gray-400 line-through" : "text-gray-800"}`}>{item.person_name}</span>
                    {item.grade && <span className="text-[10px] text-gray-400 ml-1.5">{gradeLabel(item.grade)}</span>}
                  </td>
                  <td className="px-4 py-2.5 text-[11px] text-gray-500 whitespace-nowrap">{item.person_type === "teacher" ? t("教师") : t("学生")}</td>
                  <td className="px-4 py-2.5 font-mono text-xs text-gray-700 whitespace-nowrap">{item._isAbsent ? <span className="text-gray-300">—</span> : (item.check_in_time || "—")}</td>
                  <td className="px-4 py-2.5 font-mono text-xs text-gray-700 whitespace-nowrap">{item._isAbsent ? <span className="text-gray-300">—</span> : ((item as any).check_out_time || "—")}</td>
                  <td className="px-4 py-2.5 font-mono text-[11px] text-gray-500 whitespace-nowrap">{item._isAbsent ? <span className="text-gray-300">—</span> : calcDuration((item as any).check_in as any, (item as any).check_out as any)}</td>
                  <td className="px-4 py-2.5 text-[11px] whitespace-nowrap">
                    {item._isAbsent ? <span className="text-gray-400">{t("缺勤")}</span>
                      : item.is_late ? <span className="text-amber-600">{t("迟到")}</span>
                      : item.is_early ? <span className="text-amber-600">{t("早退")}</span>
                      : <span className="text-gray-500">{(item as any).check_out_time ? t("已签退") : t("仅签到")}</span>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  )
}
// ─── 考勤日历 ──────────────────────────────────────────

function CalendarReport({ people = [], jumpTo = null }: { people?: { id: string; name: string; type: string }[]; jumpTo?: { id: string; name: string; type: string } | null }) {
  const { t } = useLanguage()
  const [search, setSearch] = useState("")
  const [results, setResults] = useState<any[]>([])
  const [selected, setSelected] = useState<{ id: string; name: string; type: string } | null>(null)
  const [month, setMonth] = useState(() => toLocalMonthKey())
  const [calendar, setCalendar] = useState<Record<string, { check_ins: string[]; check_outs: string[] }>>({})
  const [loading, setLoading] = useState(false)
  const [selectedDay, setSelectedDay] = useState<string | null>(null)
  const [pickerTab, setPickerTab] = useState<"student" | "teacher">("student")
  const [viewMode, setViewMode] = useState<"calendar" | "list">("calendar")

  // 从「今日考勤」点人名跳进来 → 直接选中该人，并把分组切到他的身份
  // 依赖用 jumpTo?.id（字符串）：避免对象每次渲染换身份导致重复重置
  useEffect(() => {
    if (!jumpTo) return
    setSelected({ id: jumpTo.id, name: jumpTo.name, type: jumpTo.type })
    setPickerTab(jumpTo.type === "teacher" ? "teacher" : "student")
    setSelectedDay(null)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [jumpTo?.id])

  const doSearch = useCallback(async (q: string) => {
    if (q.length < 1) { setResults([]); return }
    try {
      const res = await fetch(`/api/search-persons?q=${encodeURIComponent(q)}`)
      const data = await res.json()
      if (data.success) setResults([...data.students, ...data.teachers].slice(0, 8))
    } catch { setResults([]) }
  }, [])

  const loadCalendar = useCallback(async () => {
    if (!selected) return
    setLoading(true)
    try {
      const res = await fetch(`/api/attendance/person-calendar?person_id=${selected.id}&person_type=${selected.type}&month=${month}`)
      const data = await res.json()
      if (data.success) setCalendar(data.calendar || {})
    } catch { setCalendar({}) }
    finally { setLoading(false) }
  }, [selected, month])

  useEffect(() => { loadCalendar() }, [loadCalendar])

  const [y, mn] = month.split("-").map(Number)
  const daysInMonth = new Date(y, mn, 0).getDate()
  const firstDow = new Date(y, mn - 1, 1).getDay() // 0=Sun
  const d = new Date()
  const todayStr = `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`

  const prevMonth = () => setMonth(toLocalMonthKey(new Date(y, mn - 2, 1)))
  const nextMonth = () => setMonth(toLocalMonthKey(new Date(y, mn, 1)))

  const fmtDayTime = (iso: string) => {
    try { return new Date(iso).toLocaleTimeString("zh-CN", { hour: "2-digit", minute: "2-digit" }) }
    catch { return iso.slice(11, 16) }
  }

  const monthLabel = `${y}年${mn}月`
  const summaryDays = Object.keys(calendar).length
  const totalIn = Object.values(calendar).reduce((s, d) => s + d.check_ins.length, 0)
  const totalOut = Object.values(calendar).reduce((s, d) => s + d.check_outs.length, 0)

  return (
    <div>
      {/* 点选名单：不用打字，直接点老师或学生 → 看他的考勤表 */}
      {people.length > 0 && (
        <div className="border-b bg-gray-50/50">
          <div className="flex items-center gap-1 px-4 pt-3">
            <div className="flex items-center gap-1 bg-gray-100 rounded-lg p-0.5">
              <button
                onClick={() => setPickerTab("student")}
                className={`px-3 py-1 rounded-md text-xs font-medium transition-colors ${
                  pickerTab === "student" ? "bg-white shadow text-gray-900" : "text-gray-500 hover:text-gray-700"
                }`}
              >{t("学生")} ({people.filter(p => p.type === "student").length})</button>
              <button
                onClick={() => setPickerTab("teacher")}
                className={`px-3 py-1 rounded-md text-xs font-medium transition-colors ${
                  pickerTab === "teacher" ? "bg-white shadow text-gray-900" : "text-gray-500 hover:text-gray-700"
                }`}
              >{t("教师")} ({people.filter(p => p.type === "teacher").length})</button>
            </div>
            {selected && (
              <button
                onClick={() => { setSelected(null); setCalendar({}); setSelectedDay(null) }}
                className="ml-auto text-xs text-gray-400 hover:text-gray-600"
              >{t("关闭")}</button>
            )}
          </div>
          <div className="flex flex-wrap gap-1.5 px-4 py-3 max-h-44 overflow-y-auto">
            {people.filter(p => p.type === pickerTab).map(p => (
              <button
                key={`${p.type}-${p.id}`}
                onClick={() => { setSelected({ id: p.id, name: p.name, type: p.type }); setSearch(""); setResults([]); setSelectedDay(null) }}
                className={`px-2.5 py-1 rounded-full text-xs border transition-colors ${
                  selected?.id === p.id
                    ? "bg-gray-900 text-white border-gray-900"
                    : "bg-white hover:bg-gray-50 border-gray-200 text-gray-700"
                }`}
              >{p.name}</button>
            ))}
          </div>
        </div>
      )}

      {/* 视图切换:日历 / 列表 */}
      {selected && (
        <div className="flex items-center gap-1 px-4 pt-3">
          <div className="flex items-center gap-1 bg-gray-100 rounded-lg p-0.5">
            <button onClick={() => setViewMode("calendar")}
              className={`px-3 py-1 rounded-md text-xs font-medium transition-colors ${viewMode === "calendar" ? "bg-white shadow text-gray-900" : "text-gray-500 hover:text-gray-700"}`}>
              {t("日历")}
            </button>
            <button onClick={() => setViewMode("list")}
              className={`px-3 py-1 rounded-md text-xs font-medium transition-colors ${viewMode === "list" ? "bg-white shadow text-gray-900" : "text-gray-500 hover:text-gray-700"}`}>
              {t("列表")}
            </button>
          </div>
        </div>
      )}

      {/* 列表视图:一行一条记录,方便逐条看 */}
      {selected && viewMode === "list" && (
        <div className="px-4 py-3">
          <div className="text-xs text-gray-500 mb-2">
            {selected.name} · {monthLabel} · {t("共")} {summaryDays} {t("天有记录")}
          </div>
          <div className="max-h-80 overflow-y-auto border rounded-lg divide-y bg-white text-sm">
            {Object.keys(calendar).sort().reverse().map(d => {
              const day = calendar[d] || { check_ins: [], check_outs: [] }
              const ins = day.check_ins || []
              const outs = day.check_outs || []
              return (
                <div key={d} className="flex items-center gap-3 px-3 py-2 flex-wrap">
                  <div className="w-20 shrink-0 font-medium">{d}</div>
                  <div className="text-xs text-gray-500">{t("签到")}</div>
                  <div className="w-12 shrink-0">{ins[0] ? fmtDayTime(ins[0]) : "—"}</div>
                  <div className="text-xs text-gray-500">{t("签退")}</div>
                  <div className="w-12 shrink-0">{outs.length ? fmtDayTime(outs[outs.length - 1]) : "—"}</div>
                  <div className="ml-auto text-xs text-gray-400">{ins.length} {t("进")} / {outs.length} {t("出")}</div>
                </div>
              )
            })}
            {Object.keys(calendar).length === 0 && (
              <div className="px-3 py-6 text-center text-gray-400 text-sm">
                {t("本月暂无考勤记录（可切换月份看看）")}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Search bar */}
      <div className="flex items-center gap-3 px-4 py-3 border-b">
        <div className="relative flex-1">
          <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-gray-400" />
          <input
            type="text" placeholder={t("搜索学生或教师姓名...")}
            value={search}
            onChange={(e) => { setSearch(e.target.value); doSearch(e.target.value) }}
            className="w-full text-sm border rounded-lg pl-8 pr-3 py-2 bg-white focus:outline-none focus:ring-2 focus:ring-blue-200"
          />
          {results.length > 0 && !selected && (
            <div className="absolute top-full mt-1 left-0 right-0 bg-white border rounded-lg shadow-xl z-20 max-h-56 overflow-y-auto">
              {results.map((r, i) => (
                <button key={i} className="w-full text-left px-3 py-2 text-sm hover:bg-gray-50 flex items-center gap-3 border-b border-gray-50 last:border-0"
                  onClick={() => { setSelected(r); setSearch(""); setResults([]); setSelectedDay(null) }}>
                  <p className="flex-1 font-medium text-gray-900 truncate">{r.name}</p>
                  <span className="text-[11px] text-gray-400">{r.type === "teacher" ? "教师" : "学生"}</span>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      {!selected ? (
        <div className="mx-4 my-4 border rounded-lg px-4 py-10 text-center text-xs text-gray-400">
          {t("搜索并选择一位学生或教师查看考勤日历")}
        </div>
      ) : loading ? (
        <div className="p-4 space-y-3">
          <div className="h-4 w-36 bg-gray-100 rounded" />
          <div className="grid grid-cols-7 gap-1">
            {Array.from({ length: 35 }).map((_, i) => <div key={i} className="h-14 bg-gray-100 rounded" />)}
          </div>
        </div>
      ) : (
        <div className="p-4">
          {/* Person header + month nav */}
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center gap-3">
              <div>
                <p className="font-semibold text-sm text-gray-900">{selected.name}</p>
                <p className="text-[11px] text-gray-400">
                  {selected.type === "teacher" ? "教师" : "学生"} · {summaryDays}{t("天记录 · 签到")}{totalIn}{t("次 签退")}{totalOut}{t("次")}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-1">
              <Button variant="ghost" size="sm" onClick={prevMonth} className="h-7 w-7 p-0"><ChevronLeft className="h-4 w-4" /></Button>
              <span className="text-sm font-medium w-24 text-center">{monthLabel}</span>
              <Button variant="ghost" size="sm" onClick={nextMonth} className="h-7 w-7 p-0"><ChevronRight className="h-4 w-4" /></Button>
            </div>
          </div>

          {/* 日历网格：统一走 components/calendar/MonthGrid */}
          <MonthGrid
            cells={monthCells(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0)}
            today={todayStr}
            selected={selectedDay}
            onPick={(key) => setSelectedDay(selectedDay === key ? null : key)}
            weekStartsOn={0}
            cellClassName="min-h-[60px] bg-white"
            dayClassName={(key) => (weekdayOf(key) === 7 || weekdayOf(key) === 6 ? "bg-gray-50/30" : "")}
            dayNumberClassName={(key) => (weekdayOf(key) === 7 || weekdayOf(key) === 6 ? "text-gray-400" : "text-gray-600")}
            renderDay={(dateStr) => {
              const data = calendar[dateStr]
              const hasIn = (data?.check_ins?.length || 0) > 0
              const hasOut = (data?.check_outs?.length || 0) > 0
              if (!hasIn && !hasOut) return null
              return (
                <div className="mt-1 space-y-0.5">
                  {hasIn && (
                    <div className="flex items-center gap-1">
                      <div className="w-1.5 h-1.5 rounded-full bg-gray-500 flex-shrink-0" />
                      <span className="text-[10px] text-gray-700 font-medium leading-none">
                        {data.check_ins.map(t => fmtDayTime(t)).join(", ")}
                      </span>
                    </div>
                  )}
                  {hasOut && (
                    <div className="flex items-center gap-1">
                      <div className="w-1.5 h-1.5 rounded-full bg-gray-300 flex-shrink-0" />
                      <span className="text-[10px] text-gray-500 font-medium leading-none">
                        {data.check_outs.map(t => fmtDayTime(t)).join(", ")}
                      </span>
                    </div>
                  )}
                </div>
              )
            }}
          />

          {/* Legend */}
          <div className="flex items-center gap-4 mt-3 text-[11px] text-gray-400">
            <span className="flex items-center gap-1"><div className="w-1.5 h-1.5 rounded-full bg-gray-500" /> {t("签到")}</span>
            <span className="flex items-center gap-1"><div className="w-1.5 h-1.5 rounded-full bg-gray-300" /> {t("签退")}</span>
          </div>

          {/* Selected day detail */}
          {selectedDay && calendar[selectedDay] && (
            <div className="mt-4 p-3 bg-gray-50 border rounded-lg">
              <p className="font-semibold text-sm text-gray-800 mb-1.5">{selectedDay}</p>
              <div className="space-y-1 text-xs">
                {calendar[selectedDay].check_ins.length > 0 && (
                  <div className="flex items-center gap-2">
                    <span className="w-12 text-[11px] text-gray-400">{t("签到")}</span>
                    <span className="font-mono text-gray-700">
                      {calendar[selectedDay].check_ins.map(t => fmtDayTime(t)).join(", ")}
                    </span>
                  </div>
                )}
                {calendar[selectedDay].check_outs.length > 0 && (
                  <div className="flex items-center gap-2">
                    <span className="w-12 text-[11px] text-gray-400">{t("签退")}</span>
                    <span className="font-mono text-gray-700">
                      {calendar[selectedDay].check_outs.map(t => fmtDayTime(t)).join(", ")}
                    </span>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  )
}

// ─── 筛选报表 ──────────────────────────────────────────

function FilterReport({ start, end, type, onStart, onEnd, onType, rows, loading, onQuery, onExport, fmtTimeSec }: {
  start: string; end: string; type: string
  onStart: (v: string) => void; onEnd: (v: string) => void; onType: (v: string) => void
  rows: ScanRecord[]; loading: boolean; onQuery: () => void; onExport: () => void
  fmtTimeSec: (iso: string) => string
}) {
  const { t } = useLanguage();
  const checkIns = rows.filter(r => r.action_key === "check_in").length
  const checkOuts = rows.filter(r => r.action_key === "check_out").length
  const teachers = rows.filter(r => r.person_type === "teacher").length

  return (
    <div>
      {/* 筛选控制条 */}
      <div className="flex items-center gap-2 px-4 py-3 border-b flex-wrap">
        <label className="text-xs text-gray-500">{t("从")}</label>
        <input type="date" value={start} onChange={e => onStart(e.target.value)} className="text-xs border rounded px-2 py-1 h-7 bg-white" />
        <label className="text-xs text-gray-500">{t("至")}</label>
        <input type="date" value={end} onChange={e => onEnd(e.target.value)} className="text-xs border rounded px-2 py-1 h-7 bg-white" />
        <select value={type} onChange={e => onType(e.target.value)} className="text-xs border rounded px-2 py-1 h-7 bg-white">
          <option value="all">{t("全部")}</option>
          <option value="student">{t("学生")}</option>
          <option value="teacher">{t("教师")}</option>
        </select>
        <Button size="sm" variant="outline" onClick={onQuery} className="h-7 gap-1"><Clock className="h-3.5 w-3.5" />{t("查询")}</Button>
        <Button size="sm" variant="outline" onClick={onExport} disabled={rows.length === 0} className="h-7 gap-1">
          <Download className="h-3.5 w-3.5" />{t("导出 CSV")}
        </Button>
        <span className="ml-auto text-[11px] text-gray-400">
          {t("共")} {rows.length} {t("条 · 签到")}{checkIns} {t("签退")}{checkOuts} {t("· 教师")}{teachers}
        </span>
      </div>

      {loading ? (
        <div>
          {[0, 1, 2, 3, 4].map(i => (
            <div key={i} className="flex items-center gap-4 px-4 py-2.5 border-b border-gray-50 last:border-0">
              <div className="h-3.5 w-28 bg-gray-100 rounded" />
              <div className="h-3 w-10 bg-gray-100 rounded" />
              <div className="h-3 w-14 bg-gray-100 rounded" />
              <div className="ml-auto h-3 w-16 bg-gray-100 rounded" />
            </div>
          ))}
        </div>
      ) : rows.length === 0 ? (
        <div className="px-4 py-8 text-center text-gray-400 text-sm">{t("所选区间暂无打卡记录")}</div>
      ) : (
        <div className="max-h-[420px] overflow-auto">
          <table className="w-full min-w-[560px] text-sm">
            <thead><tr className="bg-gray-50/80 border-b sticky top-0 backdrop-blur">
              {["姓名","身份","中心","动作","时间","方式"].map(h => (
                <th key={h} className="text-left px-4 py-2 text-[11px] font-semibold text-gray-400 uppercase tracking-wide whitespace-nowrap">{h}</th>
              ))}
            </tr></thead>
            <tbody>
              {rows.map((r, idx) => (
                <tr key={r.id || idx} className="border-b border-gray-50 hover:bg-gray-50/50">
                  <td className="px-4 py-2.5 font-medium text-xs whitespace-nowrap">{r.person_name}</td>
                  <td className="px-4 py-2.5 text-[11px] text-gray-500 whitespace-nowrap">{r.person_type === "teacher" ? "教师" : "学生"}</td>
                  <td className="px-4 py-2.5 text-xs text-gray-500">{r.center}</td>
                  <td className="px-4 py-2.5 text-[11px] text-gray-700 whitespace-nowrap">{r.action}</td>
                  <td className="px-4 py-2.5 font-mono text-[11px] text-gray-600 whitespace-nowrap">{fmtTimeSec(r.timestamp)}</td>
                  <td className="px-4 py-2.5 text-[11px] text-gray-400 whitespace-nowrap">{r.date}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}