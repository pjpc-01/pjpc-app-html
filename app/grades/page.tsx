"use client"

import { useState, useEffect, useCallback, useMemo } from "react"
import PageLayout from "@/components/layouts/PageLayout"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Badge } from "@/components/ui/badge"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { Skeleton } from "@/components/ui/skeleton"
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { useGrades, GradeRecord, GradeStats } from "@/hooks/useGrades"
import { useStudents } from "@/hooks/useStudents"
import { BarChart3, Search, Save, AlertCircle, GraduationCap, Download, Loader2, ExternalLink, ChevronRight } from "lucide-react"
import { useLanguage } from "@/contexts/language-context"
import { gradeLabel, gradeCanon, gradeRank, GRADE_CANON, gradeLetterDiff } from "@/lib/grades"
import { scoreToGrade } from "@/lib/utils"
import { SCHOOL_RESULT_SITE } from "@/lib/portal-links"

/** 学校成绩查询站（2026-12-11 老板：把旧的 DataStudio 链接换成这个） */
const SCHOOL_RESULT_URL = SCHOOL_RESULT_SITE.url

// 吸顶表头样式：滚动长名单时保持「学生 / 年级 / 各科目」始终可见
const STICKY_TH = "bg-slate-50"

const SUBJECTS = ["华文", "国文", "英文", "数学", "科学", "历史", "地理", "道德", "美术", "音乐", "体育", "电脑", "RBT", "伊斯兰教育", "阿拉伯文", "淡米尔文", "物理", "高级数学", "生物", "化学", "其他"]
const TERMS = ["midterm", "final"]
const CURRENT_YEAR = new Date().getFullYear()

const CENTERS = [
  { code: "PU1", name: "中学" },
  { code: "BATU14", name: "小学" },
]

const gradeBadgeCls = (letter: string) => {
  if (letter === "F") return "bg-red-50 text-red-600"
  if (letter === "D") return "bg-amber-50 text-amber-700"
  return "bg-slate-100 text-slate-600"
}
const gradeBarCls = (_l: string) => "bg-slate-500"

export default function GradesManagementPage() {
  const { t } = useLanguage()
  const { loading, error, getClassGrades, saveGrade, getStats } = useGrades()
  const { students, loading: studentsLoading, fetchStudents } = useStudents()

  const [subject, setSubject] = useState("数学")
  const [term, setTerm] = useState("midterm")
  const [reportTerm, setReportTerm] = useState("midterm")
  const [compareMode, setCompareMode] = useState(false)
  const [compareGrades, setCompareGrades] = useState<GradeRecord[]>([])
  const [compareDetailId, setCompareDetailId] = useState<string | null>(null)
  const [year, setYear] = useState(CURRENT_YEAR)
  const [grades, setGrades] = useState<GradeRecord[]>([])
  const [allGrades, setAllGrades] = useState<GradeRecord[]>([]) // all subjects for analysis（跟着「录入分析」的 term）
  const [reportGrades, setReportGrades] = useState<GradeRecord[]>([]) // 跟着「成绩报表」的 reportTerm —— 两个 term 各存一份，别混用
  const [stats, setStats] = useState<GradeStats | null>(null)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [editScore, setEditScore] = useState("")
  const [editComment, setEditComment] = useState("")
  const [searchTerm, setSearchTerm] = useState("")
  const [centerFilter, setCenterFilter] = useState("PU1")
  const [reportGradeFilter, setReportGradeFilter] = useState("all")
  const [editingCell, setEditingCell] = useState<string | null>(null)
  const [editCellScore, setEditCellScore] = useState("")
  const [importing, setImporting] = useState(false)
  const [importMsg, setImportMsg] = useState("")
  const [showAnalysis, setShowAnalysis] = useState(false)
  const [activeTab, setActiveTab] = useState<"entry" | "report">("report")
  const [reportDetailId, setReportDetailId] = useState<string | null>(null)
  const [entryLimit, setEntryLimit] = useState(20)

  const studentMap = useMemo(() => {
    const centerMap: Record<string, string> = {}
    const infoMap: Record<string, { name: string; grade: string }> = {}
    for (const s of students) {
      const id = (s as any).id || (s as any).student_id || ""
      centerMap[id] = (s as any).center || ""
      infoMap[id] = { name: (s as any).name || id, grade: (s as any).grade || "" }
    }
    return { centerMap, infoMap }
  }, [students])

  useEffect(() => { fetchStudents() }, [])

  const loadGrades = useCallback(async () => {
    const [data, allData, reportData] = await Promise.all([
      getClassGrades(term, year, subject),
      getClassGrades(term, year),
      // 「成绩报表」的 term 和「录入分析」是各自独立的：以前都拿 allData，切到 final 就一片空白
      reportTerm === term ? Promise.resolve(null) : getClassGrades(reportTerm, year),
    ])
    setGrades(data)
    setAllGrades(allData)
    setReportGrades(reportData === null ? allData : reportData)
    setStats(getStats(data, subject))
  }, [term, reportTerm, year, subject, getClassGrades, getStats])

  useEffect(() => { loadGrades() }, [loadGrades])

  useEffect(() => {
    if (!compareMode) return
    let alive = true
    Promise.all([getClassGrades("midterm", year), getClassGrades("final", year)])
      .then(([mid, fin]) => { if (alive) setCompareGrades([...mid, ...fin]) })
      .catch(() => { if (alive) setCompareGrades([]) })
    return () => { alive = false }
  }, [compareMode, year, getClassGrades])

  const handleSave = async (record: GradeRecord) => {
    const score = parseInt(editScore)
    if (isNaN(score) || score < 0 || score > 100) return
    await saveGrade({ studentId: record.studentId, subject, term, year, score, teacher_comment: editComment })
    setEditingId(null); setEditScore(""); setEditComment("")
    loadGrades()
  }

  const handleCellSave = async (studentId: string, subj: string) => {
    const score = parseInt(editCellScore)
    if (isNaN(score) || score < 0 || score > 100) { setEditingCell(null); return }
    await saveGrade({ studentId, subject: subj, term: reportTerm, year, score })
    setEditingCell(null); setEditCellScore("")
    loadGrades()
  }

  const handleImport = async () => {
    setImporting(true); setImportMsg("正在从 DataStudio 导入...")
    try {
      const res = await fetch("/api/grades/import-datastudio", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ center: centerFilter }) })
      const data = await res.json()
      setImportMsg(data.success ? `✅ 成功 ${data.ok}/${data.total}` : `❌ ${data.message || data.error || "导入失败"}`)
      if (data.success) loadGrades()
    } catch { setImportMsg("❌ 网络错误") } finally { setImporting(false) }
  }

  const filtered = useMemo(() => grades.filter(g => {
    const name = g.expand?.studentId?.name || ""
    if (!name.toLowerCase().includes(searchTerm.toLowerCase())) return false
    if (centerFilter !== "all" && studentMap.centerMap[g.studentId] !== centerFilter) return false
    return true
  }), [grades, searchTerm, centerFilter, studentMap])

  // Analysis data: all subjects, scored only, center filtered
  const analysisGrades = useMemo(() => allGrades.filter(g => {
    if (g.score == null) return false
    if (centerFilter !== "all" && studentMap.centerMap[g.studentId] !== centerFilter) return false
    return true
  }), [allGrades, centerFilter, studentMap])

  const overallStats = useMemo(() => {
    const scores = analysisGrades.map(g => g.score!)
    if (!scores.length) return null
    const avg = Math.round(scores.reduce((a, b) => a + b, 0) / scores.length * 10) / 10
    const pass = scores.filter(s => s >= 50).length
    return { avg, high: Math.max(...scores), low: Math.min(...scores), passRate: Math.round(pass / scores.length * 100), students: new Set(analysisGrades.map(g => g.studentId)).size, entries: scores.length }
  }, [analysisGrades])

  const subjectStats = useMemo(() => {
    const map: Record<string, { scores: number[]; dist: Record<string, number> }> = {}
    for (const g of allGrades) {
      if (!map[g.subject]) map[g.subject] = { scores: [], dist: { A: 0, B: 0, C: 0, D: 0, F: 0 } }
      map[g.subject].scores.push(g.score!)
      map[g.subject].dist[scoreToGrade(g.score)] = (map[g.subject].dist[scoreToGrade(g.score)] || 0) + 1
    }
    return Object.entries(map).map(([subj, d]) => ({
      subject: subj, avg: Math.round(d.scores.reduce((a, b) => a + b, 0) / d.scores.length * 10) / 10,
      count: d.scores.length, passRate: Math.round(d.scores.filter(s => s >= 50).length / d.scores.length * 100), dist: d.dist
    })).sort((a, b) => b.avg - a.avg)
  }, [analysisGrades])

  const studentSubjectMap = useMemo(() => {
    const map: Record<string, Record<string, {score:number;letter:string}>> = {}
    for (const g of reportGrades) {
      if (g.term !== reportTerm) continue
      if (g.score == null) continue
      if (!map[g.studentId]) map[g.studentId] = {}
      map[g.studentId][g.subject] = { score: g.score!, letter: scoreToGrade(g.score) }
    }
    return map
  }, [reportGrades, reportTerm])

  const compareMap = useMemo(() => {
    const map: Record<string, Record<string, { midterm?: { score: number; letter: string }; final?: { score: number; letter: string } }>> = {}
    for (const g of compareGrades) {
      if (g.score == null) continue
      if (g.term !== "midterm" && g.term !== "final") continue
      if (!map[g.studentId]) map[g.studentId] = {}
      if (!map[g.studentId][g.subject]) map[g.studentId][g.subject] = {}
      map[g.studentId][g.subject][g.term] = { score: g.score, letter: scoreToGrade(g.score) }
    }
    return map
  }, [compareGrades])

  const subjectLetter = (d?: { score: number; letter: string }) => d ? scoreToGrade(d.score) : ""
  const subjectDiff = (d?: { midterm?: { score: number; letter: string }; final?: { score: number; letter: string } }) =>
    d ? gradeLetterDiff(subjectLetter(d.midterm), subjectLetter(d.final)) : null
  const studentTotalDiff = (sid: string, subjects: string[]) => {
    let sum = 0, n = 0
    for (const subj of subjects) {
      const d = subjectDiff(compareMap[sid]?.[subj])
      if (d != null) { sum += d; n++ }
    }
    return n ? { sum, n } : null
  }
  const studentAvgPair = (sid: string, subjects: string[]) => {
    const mid: number[] = [], fin: number[] = []
    for (const subj of subjects) {
      const c = compareMap[sid]?.[subj]
      if (c?.midterm?.score != null) mid.push(c.midterm.score)
      if (c?.final?.score != null) fin.push(c.final.score)
    }
    const avg = (arr: number[]) => arr.length ? Math.round(arr.reduce((a, b) => a + b, 0) / arr.length * 10) / 10 : null
    return { mid: avg(mid), fin: avg(fin) }
  }

  const studentRanking = useMemo(() => {
    const map: Record<string, { scores: number[]; grade: string; name: string }> = {}
    for (const g of allGrades) {
      if (!map[g.studentId]) {
        const name = g.expand?.studentId?.name || studentMap.infoMap[g.studentId]?.name || g.studentId
        const grade = g.expand?.studentId?.grade || studentMap.infoMap[g.studentId]?.grade || ""
        map[g.studentId] = { scores: [], grade, name }
      }
      map[g.studentId].scores.push(g.score!)
    }
    return Object.entries(map).map(([id, d]) => ({
      id, name: d.name, student_name: d.name, grade: d.grade, standard: d.grade,
      avg: Math.round(d.scores.reduce((a, b) => a + b, 0) / d.scores.length * 10) / 10,
      subjects: d.scores.length,
    })).sort((a, b) => b.avg - a.avg)
  }, [analysisGrades, studentMap])

  const top10 = studentRanking.slice(0, 10)
  const bottom10 = studentRanking.slice(-10).reverse()

  return (
    <PageLayout title={t('exam.grade_management')} description={t("录入和分析学生考试成绩")}>
      {/* Tab switcher */}
      <div className="mb-3 inline-flex rounded-lg bg-slate-100 p-0.5">
        <button onClick={() => setActiveTab("report")} className={`rounded-md px-3 py-1.5 text-xs font-medium ${activeTab === "report" ? "bg-white text-slate-900 shadow-sm" : "text-slate-500"}`}>{t("成绩报表")}</button>
        <button onClick={() => setActiveTab("entry")} className={`rounded-md px-3 py-1.5 text-xs font-medium ${activeTab === "entry" ? "bg-white text-slate-900 shadow-sm" : "text-slate-500"}`}>{t("录入分析")}</button>
      </div>

      {/* Center + Import */}
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <div className="inline-flex rounded-lg bg-slate-100 p-0.5">
          {CENTERS.map(c => (
            <button key={c.code} type="button" onClick={() => setCenterFilter(c.code)} className={`rounded-md px-3 py-1.5 text-xs font-medium ${centerFilter === c.code ? "bg-white text-slate-900 shadow-sm" : "text-slate-500"}`}>{c.name}</button>
          ))}
        </div>
        <div className="flex-1" />
        <Button size="sm" variant="ghost" onClick={() => window.open(SCHOOL_RESULT_URL, "_blank")} className="h-8 text-xs text-slate-600"><ExternalLink className="h-3 w-3 mr-1" />{t("学校成绩查询站")}</Button>
        <Button size="sm" variant="outline" onClick={handleImport} disabled={importing} className="h-8 text-xs">
          {importing ? <Loader2 className="h-3 w-3 mr-1 animate-spin" /> : <Download className="h-3 w-3 mr-1" />}{t("从 DataStudio 导入")}
        </Button>
        {importMsg && <span className="text-[11px] text-slate-500">{importMsg}</span>}
      </div>

      {activeTab === "entry" && (<>
      {/* Filters */}
      <div className="flex flex-wrap gap-3 mb-6">
        <Select value={subject} onValueChange={setSubject}>
          <SelectTrigger className="w-28"><SelectValue /></SelectTrigger>
          <SelectContent>{SUBJECTS.map(s => <SelectItem key={s} value={s}>{s}</SelectItem>)}</SelectContent>
        </Select>
        <Select value={term} onValueChange={setTerm}>
          <SelectTrigger className="w-32"><SelectValue /></SelectTrigger>
          <SelectContent>{TERMS.map(t => <SelectItem key={t} value={t}>{t}</SelectItem>)}</SelectContent>
        </Select>
        <Input type="number" value={year} onChange={e => setYear(parseInt(e.target.value) || CURRENT_YEAR)} className="w-24" />
        <div className="relative flex-1 min-w-[200px]">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
          <Input className="pl-9" placeholder={t("搜索学生...")} value={searchTerm} onChange={e => setSearchTerm(e.target.value)} />
        </div>
      </div>

      {/* Stats strip */}
      {stats && (
        <div className="mb-4 grid grid-cols-2 gap-x-4 gap-y-3 rounded-xl border border-slate-200 bg-white p-3 sm:grid-cols-5">
          <div><p className="text-[11px] text-slate-500">{t('report.average_score')}</p><p className="mt-0.5 text-xl font-semibold tabular-nums text-slate-900">{stats.average}</p></div>
          <div><p className="text-[11px] text-slate-500">{t('grade.highest_score')}</p><p className="mt-0.5 text-xl font-semibold tabular-nums text-slate-900">{stats.highest}</p></div>
          <div><p className="text-[11px] text-slate-500">{t('grade.lowest_score')}</p><p className="mt-0.5 text-xl font-semibold tabular-nums text-slate-900">{stats.lowest}</p></div>
          <div><p className="text-[11px] text-slate-500">{t('exam.pass_rate')}</p><p className="mt-0.5 text-xl font-semibold tabular-nums text-slate-900">{stats.passRate}%</p></div>
          <div><p className="text-[11px] text-slate-500">{t("等级分布")}</p><div className="mt-1 flex flex-wrap gap-x-2 gap-y-0.5">{(["A", "B", "C", "D", "F"] as const).map(l => <span key={l} className={`text-[11px] tabular-nums ${l === "F" ? "text-red-600" : "text-slate-500"}`}>{l}:{stats.distribution[l]}</span>)}</div></div>
        </div>
      )}

      {/* Grades Table */}
      {loading || studentsLoading ? (
        <div className="space-y-3 mb-6">{Array.from({ length: 5 }).map((_, i) => <Skeleton key={i} className="h-12 w-full" />)}</div>
      ) : error ? (
        <Alert variant="destructive" className="mb-6"><AlertCircle className="h-4 w-4" /><AlertDescription>{error}</AlertDescription></Alert>
      ) : filtered.length === 0 ? (
        <Card className="mb-6"><CardContent className="p-12 text-center text-slate-400"><GraduationCap className="h-12 w-12 mx-auto mb-3 opacity-30" />{subject} · {term} · {year} {t("暂无成绩记录")}</CardContent></Card>
      ) : (
        <Card className="mb-6"><div className="overflow-x-auto">
          <Table>
            <TableHeader><TableRow><TableHead className="w-12">#</TableHead><TableHead>{t('common.student')}</TableHead><TableHead className="w-24">{t('student.grade')}</TableHead><TableHead className="w-24">{t("分数")}</TableHead><TableHead className="w-20">{t("等级")}</TableHead><TableHead>{t("评语")}</TableHead><TableHead className="w-24">{t('teacher.actions')}</TableHead></TableRow></TableHeader>
            <TableBody>
              {filtered.slice(0, entryLimit).map((g, i) => {
                const isEditing = editingId === g.id
                return (
                  <TableRow key={g.id || i}>
                    <TableCell className="text-slate-400 text-xs">{i + 1}</TableCell>
                    <TableCell className="font-medium">{g.expand?.studentId?.name || studentMap.infoMap[g.studentId]?.name || g.studentId}</TableCell>
                    <TableCell className="text-xs text-slate-500">{g.expand?.studentId?.grade || studentMap.infoMap[g.studentId]?.grade || "-"}</TableCell>
                    <TableCell>{isEditing ? <Input type="number" min={0} max={100} value={editScore} onChange={e => setEditScore(e.target.value)} className="w-16 h-8 text-sm" /> : <span className={g.score != null && g.score < 50 ? "text-red-600" : g.score != null && g.score >= 80 ? "font-semibold text-slate-900" : ""}>{g.score ?? "-"}</span>}</TableCell>
                    <TableCell>{g.score != null && <Badge className={gradeBadgeCls(scoreToGrade(g.score))}>{scoreToGrade(g.score)}</Badge>}</TableCell>
                    <TableCell>{isEditing ? <Input value={editComment} onChange={e => setEditComment(e.target.value)} className="h-8 text-sm" placeholder={t("评语...")} /> : <span className="text-xs text-slate-400 truncate max-w-[120px] block">{g.teacher_comment || "-"}</span>}</TableCell>
                    <TableCell>{isEditing ? <div className="flex gap-1"><Button size="sm" onClick={() => handleSave(g)}><Save className="h-3 w-3 mr-1" />{t('report.save')}</Button><Button size="sm" variant="ghost" onClick={() => setEditingId(null)}>{t('report.cancel')}</Button></div> : <Button size="sm" variant="outline" onClick={() => { setEditingId(g.id); setEditScore(String(g.score ?? "")); setEditComment(g.teacher_comment || "") }}>{t("编辑")}</Button>}</TableCell>
                  </TableRow>
                )
              })}
            </TableBody>
          </Table>
          {filtered.length > entryLimit && (
            <div className="flex justify-center border-t p-2">
              <Button size="sm" variant="ghost" onClick={() => setEntryLimit(n => n + 20)} className="text-xs text-slate-600">
                {t("显示更多")} ({filtered.length - entryLimit})
              </Button>
            </div>
          )}
        </div></Card>
      )}
      </>)}  {/* end entry tab */}

      {activeTab === "report" && (() => {
        const gradeSubjects = ["华文", "国文", "英文", "科学", "数学", "历史", "地理", "伊斯兰教育", "道德", "RBT", "美术", "体育", "电脑", "物理", "高级数学", "生物", "化学"]
        const std = (s: any) => s.grade || s.standard || ""
        const centerStudents = students
          .filter((s: any) => {
            if (centerFilter !== "all" && (s.center || s.centerId || "") !== centerFilter) return false
            if (s.status === "graduated" || s.status === "dropped") return false
            if (reportGradeFilter !== "all" && gradeCanon(std(s)) !== gradeCanon(reportGradeFilter)) return false
            return true
          })
          .sort((a: any, b: any) => gradeRank(std(a)) - gradeRank(std(b)))
        const tableSubjects = compareMode
          ? gradeSubjects.filter(subj => centerStudents.some((s: any) => compareMap[s.id]?.[subj]?.midterm || compareMap[s.id]?.[subj]?.final))
          : gradeSubjects
        const compareRows = compareMode
          ? centerStudents.map((s: any) => {
              const avg = studentAvgPair(s.id, tableSubjects)
              const diff = studentTotalDiff(s.id, tableSubjects)
              return { s, avg, diff }
            }).filter((r: any) => r.avg.mid != null || r.avg.fin != null || r.diff)
          : []
        const sortedCompareRows = [...compareRows].sort((a: any, b: any) => (b.diff?.sum ?? -999) - (a.diff?.sum ?? -999))
        const diffRows = compareRows.filter((r: any) => r.diff)
        const bestRow = [...diffRows].sort((a: any, b: any) => b.diff.sum - a.diff.sum)[0]
        const worstRow = [...diffRows].sort((a: any, b: any) => a.diff.sum - b.diff.sum)[0]
        const avgProgress = diffRows.length
          ? Math.round(diffRows.reduce((sum: number, r: any) => sum + r.diff.sum, 0) / diffRows.length * 10) / 10
          : null
        const detailStudent = compareRows.find((r: any) => r.s.id === compareDetailId)?.s || null
        const reportDetailStudent = centerStudents.find((r: any) => r.id === reportDetailId) || null
        const detailSubjects = detailStudent
          ? tableSubjects.filter(subj => compareMap[detailStudent.id]?.[subj]?.midterm || compareMap[detailStudent.id]?.[subj]?.final)
          : []
        return (
          <>
          {compareMode && (
            <div className="mb-4 grid grid-cols-3 divide-x divide-slate-100 rounded-xl border border-slate-200 bg-white py-3 text-center">
              <div className="px-2">
                <p className="text-[11px] text-slate-500">{t("进步最多")}</p>
                {bestRow && bestRow.diff ? (
                  <p className="mt-0.5 truncate text-base font-semibold text-slate-900">{bestRow.diff!.sum > 0 ? `+${bestRow.diff!.sum}` : `${bestRow.diff!.sum}`}<span className="ml-1 text-[11px] font-normal text-slate-500">{bestRow.s.name || bestRow.s.student_name}</span></p>
                ) : <p className="mt-0.5 text-base font-semibold text-slate-300">—</p>}
              </div>
              <div className="px-2">
                <p className="text-[11px] text-slate-500">{t("退步最多")}</p>
                {worstRow && worstRow.diff ? (
                  <p className={`mt-0.5 truncate text-base font-semibold ${worstRow.diff!.sum < 0 ? "text-red-600" : "text-slate-900"}`}>{worstRow.diff!.sum > 0 ? `+${worstRow.diff!.sum}` : `${worstRow.diff!.sum}`}<span className="ml-1 text-[11px] font-normal text-slate-500">{worstRow.s.name || worstRow.s.student_name}</span></p>
                ) : <p className="mt-0.5 text-base font-semibold text-slate-300">—</p>}
              </div>
              <div className="px-2">
                <p className="text-[11px] text-slate-500">{t("全班平均进步")}</p>
                <p className={`mt-0.5 text-base font-semibold ${avgProgress != null && avgProgress < 0 ? "text-red-600" : "text-slate-900"}`}>
                  {avgProgress != null ? (avgProgress > 0 ? `+${avgProgress}级` : `${avgProgress}级`) : "—"}
                </p>
              </div>
            </div>
          )}
          <Card className="mb-6">
            <CardHeader className="pb-3">
              <div className="flex flex-wrap items-center gap-2">
                <Button size="sm" variant={compareMode ? "default" : "outline"} onClick={() => setCompareMode(v => !v)} className="h-7 text-xs">
                  {t("对比中期 → 年终")}
                </Button>
                {!compareMode && (
                  <Select value={reportTerm} onValueChange={setReportTerm}>
                    <SelectTrigger className="h-7 w-28 text-xs"><SelectValue /></SelectTrigger>
                    <SelectContent>{TERMS.map(t => <SelectItem key={t} value={t}>{t}</SelectItem>)}</SelectContent>
                  </Select>
                )}
                {compareMode && <span className="text-[11px] text-slate-500">{t("中期 → 年终")}</span>}
                <Input type="number" value={year} onChange={e => setYear(parseInt(e.target.value) || CURRENT_YEAR)} className="h-7 w-20 text-xs" />
                <div className="flex-1" />
                <Select value={reportGradeFilter} onValueChange={setReportGradeFilter}>
                  <SelectTrigger className="h-7 w-28 text-xs"><SelectValue placeholder={t("全部年级")} /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">{t("全部年级")}</SelectItem>
                    {GRADE_CANON.map((g) => (
                      <SelectItem key={g} value={g}>{gradeLabel(g)}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </CardHeader>
            <CardContent className="p-0">
              {compareMode ? (
                <>
                  <div className="hidden md:block">
                    <Table>
                      <TableHeader>
                        <TableRow className="hover:bg-transparent">
                          <TableHead className="w-10 text-xs">#</TableHead>
                          <TableHead className="text-xs">{t("学生")}</TableHead>
                          <TableHead className="w-20 text-xs">{t("年级")}</TableHead>
                          <TableHead className="w-36 text-right text-xs">{t("平均")}</TableHead>
                          <TableHead className="w-24 text-center text-xs">{t("进步")}</TableHead>
                          <TableHead className="w-20 text-center text-xs">{t("查看")}</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {sortedCompareRows.length === 0 ? (
                          <TableRow><TableCell colSpan={6} className="py-8 text-center text-xs text-slate-400">{t("暂无对比数据")}</TableCell></TableRow>
                        ) : sortedCompareRows.map((r: any, i: number) => {
                          const sum = r.diff?.sum ?? null
                          return (
                            <TableRow key={r.s.id} className="cursor-pointer hover:bg-slate-50" onClick={() => setCompareDetailId(r.s.id)}>
                              <TableCell className="font-mono text-xs text-slate-400">{i + 1}</TableCell>
                              <TableCell className="text-sm font-medium text-slate-800">{r.s.name || r.s.student_name}</TableCell>
                              <TableCell className="text-xs text-slate-500">{r.s.standard || r.s.grade}</TableCell>
                              <TableCell className="text-right font-mono text-sm text-slate-700">
                                {r.avg.mid ?? "—"} <span className="text-slate-300">→</span> <span className="font-bold">{r.avg.fin ?? "—"}</span>
                              </TableCell>
                              <TableCell className="text-center text-sm font-bold">
                                {sum != null ? (
                                  <span className={sum > 0 ? "text-emerald-600" : sum < 0 ? "text-rose-600" : "text-slate-400"}>{sum > 0 ? `+${sum}级` : `${sum}级`}</span>
                                ) : <span className="text-slate-300">—</span>}
                              </TableCell>
                              <TableCell className="text-center">
                                <Button size="sm" variant="outline" className="h-7 text-xs" onClick={(e) => { e.stopPropagation(); setCompareDetailId(r.s.id) }}>
                                  {t("查看")}<ChevronRight className="ml-1 h-3 w-3" />
                                </Button>
                              </TableCell>
                            </TableRow>
                          )
                        })}
                      </TableBody>
                    </Table>
                  </div>
                  <div className="divide-y divide-slate-100 md:hidden">
                    {sortedCompareRows.length === 0 ? (
                      <p className="py-10 text-center text-sm text-slate-400">{t("暂无对比数据")}</p>
                    ) : sortedCompareRows.map((r: any) => {
                      const sum = r.diff?.sum ?? null
                      return (
                        <button key={r.s.id} type="button" onClick={() => setCompareDetailId(r.s.id)} className="flex w-full items-center justify-between gap-3 px-3 py-3 text-left active:bg-slate-50">
                          <span className="min-w-0">
                            <span className="block truncate text-sm font-semibold text-slate-800">{r.s.name || r.s.student_name}</span>
                            <span className="mt-0.5 block text-xs text-slate-500">{r.s.standard || r.s.grade} · {t("平均")} {r.avg.mid ?? "—"} → {r.avg.fin ?? "—"}</span>
                          </span>
                          <span className="flex shrink-0 items-center gap-1">
                            <span className={"text-sm font-bold " + (sum != null && sum > 0 ? "text-emerald-600" : sum != null && sum < 0 ? "text-rose-600" : "text-slate-400")}>
                              {sum != null ? (sum > 0 ? `+${sum}级` : `${sum}级`) : "—"}
                            </span>
                            <ChevronRight className="h-4 w-4 text-slate-300" />
                          </span>
                        </button>
                      )
                    })}
                  </div>
                </>
              ) : (
              <>
              {/* 滚动容器：必须中和 shadcn Table 自带的 overflow-auto 内层 div，否则 sticky 表头失效 */}
              <div className="grades-table-scroll hidden max-h-[70vh] overflow-auto md:block">
                <Table>
                  <TableHeader>
                    <TableRow className="hover:bg-transparent">
                      <TableHead className={STICKY_TH + " text-xs w-10"}>#</TableHead>
                      <TableHead className={STICKY_TH + " text-xs w-28"}>{t("学生")}</TableHead>
                      <TableHead className={STICKY_TH + " text-xs w-16"}>{t("年级")}</TableHead>
                      {tableSubjects.map(s => <TableHead key={s} className={STICKY_TH + " text-xs text-center " + (compareMode ? "w-24" : "w-16")}>{s}</TableHead>)}
                      <TableHead className={STICKY_TH + " text-xs text-right w-14"}>{t("平均")}</TableHead>
                      {compareMode && <TableHead className={STICKY_TH + " text-xs text-center w-16"}>{t("进步")}</TableHead>}
                      <TableHead className={STICKY_TH + " text-xs w-14"}>{t("核对")}</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {centerStudents.map((s, i) => {
                      const subjects = studentSubjectMap[s.id] || {}
                      return (
                        <TableRow key={s.id} className={i < 3 ? "bg-amber-50/30" : i >= centerStudents.length - 3 ? "bg-red-50/30" : ""}>
                          <TableCell className="text-xs font-mono text-slate-400">{i + 1}</TableCell>
                          <TableCell className="text-xs font-medium">{s.name || s.student_name}</TableCell>
                          <TableCell className="text-xs text-slate-500">{s.standard || s.grade}</TableCell>
                          {tableSubjects.map(subj => {
                            const d = subjects[subj]
                            const cmp = compareMap[s.id]?.[subj]
                            if (compareMode) {
                              const midL = subjectLetter(cmp?.midterm)
                              const finL = subjectLetter(cmp?.final)
                              const delta = subjectDiff(cmp)
                              return (
                                <TableCell key={subj} className="text-center p-1 align-top">
                                  <div className="text-[10px] font-mono leading-tight text-slate-600">
                                    <span>{cmp?.midterm?.score ?? "—"}</span><span className="mx-0.5 text-slate-300">→</span><span>{cmp?.final?.score ?? "—"}</span>
                                  </div>
                                  <div className="text-[10px] leading-tight text-slate-500">
                                    {midL || "—"} → {finL || "—"}
                                  </div>
                                  {delta != null && (
                                    <div className={`text-[10px] font-semibold leading-tight ${delta > 0 ? "text-emerald-600" : delta < 0 ? "text-rose-600" : "text-slate-400"}`}>
                                      {delta > 0 ? `+${delta}级` : delta < 0 ? `${delta}级` : "0级"}
                                    </div>
                                  )}
                                </TableCell>
                              )
                            }
                            return (
                              <TableCell key={subj} className="text-center p-1">
                                {(() => {
                              const cellKey = `${s.id}-${subj}`
                              const isEditing = editingCell === cellKey
                              if (isEditing) {
                                return <form onSubmit={e => { e.preventDefault(); handleCellSave(s.id, subj) }} className="flex items-center gap-1"><Input type="number" step="0.01" min={0} max={100} value={editCellScore} onChange={e => setEditCellScore(e.target.value)} className="w-14 h-6 text-xs p-1" autoFocus onBlur={() => handleCellSave(s.id, subj)} /></form>
                              }
                              if (d) {
                                return <span onClick={() => { setEditingCell(cellKey); setEditCellScore(String(d.score)) }} className={`text-xs font-mono cursor-pointer hover:bg-indigo-50 rounded px-1 -mx-1 ${d.score >= 80 ? "text-emerald-600" : d.score >= 50 ? "text-slate-700" : "text-red-600"}`}>{d.score}<span className="text-[10px] ml-0.5 text-slate-400">{d.letter}</span></span>
                              }
                              return <span onClick={() => { setEditingCell(cellKey); setEditCellScore("") }} className="text-xs text-slate-300 cursor-pointer hover:bg-indigo-50 rounded px-1 -mx-1">+</span>
                            })()}
                              </TableCell>
                            )
                          })}
                          <TableCell className="text-xs text-right font-bold">{(() => {
                            if (compareMode) {
                              const { mid, fin } = studentAvgPair(s.id, tableSubjects)
                              return <span className="text-[11px] font-mono text-slate-600">{mid ?? "—"} → {fin ?? "—"}</span>
                            }
                            const subjects = studentSubjectMap[s.id] || {}; const scores = Object.values(subjects).filter((d) => !isNaN(d.score)).map((d) => d.score); const avg = scores.length ? Math.round(scores.reduce((a,b) => a+b, 0) / scores.length * 10) / 10 : 0; return <span className={avg >= 70 ? "text-emerald-600" : avg >= 50 ? "text-slate-700" : "text-red-600"}>{avg > 0 ? avg : "-"}</span>
                          })()}</TableCell>
                          {compareMode && (
                            <TableCell className="text-center text-xs font-bold">
                              {(() => {
                                const t = studentTotalDiff(s.id, tableSubjects)
                                if (!t) return <span className="text-slate-300">—</span>
                                return <span className={t.sum > 0 ? "text-emerald-600" : t.sum < 0 ? "text-rose-600" : "text-slate-400"}>{t.sum > 0 ? `+${t.sum}级` : `${t.sum}级`}</span>
                              })()}
                            </TableCell>
                          )}
                          <TableCell className="text-center">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.preventDefault()
                                const ic4 = String((s as any).nric || '').replace(/\D/g, '').slice(-4)
                                if (ic4) {
                                  navigator.clipboard?.writeText(ic4).catch(() => {})
                                  alert(`已复制该生 IC 后 4 位：${ic4}\n\n点击确定后，在打开的学校成绩查询站选班级，再填 IC 后 4 位 + 名字连续 4 个字母，即可看到该生成绩`)
                                }
                                window.open(SCHOOL_RESULT_URL, "_blank")
                              }}
                              className="inline-flex items-center gap-1 text-[10px] px-2 py-1 rounded border border-slate-200 text-slate-600 hover:bg-indigo-50 hover:text-indigo-600"
                            >
                              <ExternalLink className="h-3 w-3" />{t("核对")}
                            </button>
                          </TableCell>
                        </TableRow>
                      )
                    })}
                  </TableBody>
                </Table>
              </div>

              {/* 手机：摘要一行一个学生，点开看各科（不再铺 18 格） */}
              <div className="divide-y divide-slate-100 md:hidden">
                {centerStudents.length === 0 ? (
                  <p className="py-10 text-center text-sm text-slate-400">{t("暂无")}</p>
                ) : (
                  centerStudents.map((s, i) => {
                    const subjects = studentSubjectMap[s.id] || {}
                    const scores = Object.values(subjects).filter((d) => !isNaN(d.score)).map((d) => d.score)
                    const avg = scores.length ? Math.round((scores.reduce((a, b) => a + b, 0) / scores.length) * 10) / 10 : 0
                    return (
                      <button key={s.id} type="button" onClick={() => setReportDetailId(s.id)} className="flex w-full items-center justify-between gap-3 px-3 py-3 text-left active:bg-slate-50">
                        <span className="min-w-0">
                          <span className="flex items-center gap-1.5">
                            <span className="font-mono text-xs text-slate-400">{i + 1}</span>
                            <span className="truncate text-sm font-semibold text-slate-800">{s.name || s.student_name}</span>
                          </span>
                          <span className="mt-0.5 block text-xs text-slate-500">
                            {s.standard || s.grade} · {scores.length ? `${scores.length} ${t("科")}` : t("暂无成绩")}
                          </span>
                        </span>
                        <span className="shrink-0 text-right">
                          <span className={`text-lg font-bold leading-none ${avg > 0 && avg < 40 ? "text-red-600" : "text-slate-900"}`}>{avg > 0 ? avg : "-"}</span>
                          <span className="mt-0.5 block text-[10px] text-slate-400">{t("平均")}</span>
                        </span>
                      </button>
                    )
                  })
                )}
              </div>
              </>
              )}
            </CardContent>
          </Card>
          <Dialog open={!!compareDetailId} onOpenChange={(open) => { if (!open) setCompareDetailId(null) }}>
            <DialogContent className="max-h-[90dvh] max-w-2xl overflow-y-auto">
              <DialogHeader>
                <DialogTitle className="text-left">{detailStudent?.name || detailStudent?.student_name || t("对比明细")}</DialogTitle>
                {detailStudent && (
                  <p className="text-left text-xs text-slate-500">
                    {detailStudent.standard || detailStudent.grade}
                    {detailStudent && (() => {
                      const r = compareRows.find((x: any) => x.s.id === detailStudent.id)
                      if (!r) return null
                      return <> · {t("平均")} {r.avg.mid ?? "—"} → {r.avg.fin ?? "—"} · {t("进步")} {r.diff ? (r.diff.sum > 0 ? `+${r.diff.sum}级` : `${r.diff.sum}级`) : "—"}</>
                    })()}
                  </p>
                )}
              </DialogHeader>
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow className="hover:bg-transparent">
                      <TableHead className="text-xs">{t("科目")}</TableHead>
                      <TableHead className="text-center text-xs">{t("中期")}</TableHead>
                      <TableHead className="text-center text-xs">{t("年终")}</TableHead>
                      <TableHead className="text-center text-xs">{t("进步")}</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {detailStudent && detailSubjects.map((subj) => {
                      const cmp = compareMap[detailStudent.id]?.[subj]
                      const midL = subjectLetter(cmp?.midterm)
                      const finL = subjectLetter(cmp?.final)
                      const delta = subjectDiff(cmp)
                      return (
                        <TableRow key={subj}>
                          <TableCell className="text-sm text-slate-700">{subj}</TableCell>
                          <TableCell className="text-center">
                            {cmp?.midterm ? <span className="font-mono text-sm text-slate-600">{cmp.midterm.score} <Badge className={gradeBadgeCls(midL)}>{midL || "—"}</Badge></span> : <span className="text-slate-300">—</span>}
                          </TableCell>
                          <TableCell className="text-center">
                            {cmp?.final ? <span className="font-mono text-sm font-semibold text-slate-800">{cmp.final.score} <Badge className={gradeBadgeCls(finL)}>{finL || "—"}</Badge></span> : <span className="text-slate-300">—</span>}
                          </TableCell>
                          <TableCell className="text-center text-sm font-bold">
                            {delta != null ? (
                              <span className={delta > 0 ? "text-emerald-600" : delta < 0 ? "text-rose-600" : "text-slate-400"}>{delta > 0 ? `+${delta}级` : `${delta}级`}</span>
                            ) : <span className="text-slate-300">—</span>}
                          </TableCell>
                        </TableRow>
                      )
                    })}
                  </TableBody>
                </Table>
              </div>
            </DialogContent>
          </Dialog>
          <Dialog open={!!reportDetailId} onOpenChange={(open) => { if (!open) { setReportDetailId(null); setEditingCell(null) } }}>
            <DialogContent className="max-h-[90dvh] max-w-lg overflow-y-auto">
              <DialogHeader>
                <DialogTitle className="text-left">{reportDetailStudent?.name || reportDetailStudent?.student_name || t("成绩明细")}</DialogTitle>
                {reportDetailStudent && (() => {
                  const subjects = studentSubjectMap[reportDetailStudent.id] || {}
                  const scores = Object.values(subjects).filter((d) => !isNaN(d.score)).map((d) => d.score)
                  const avg = scores.length ? Math.round((scores.reduce((a, b) => a + b, 0) / scores.length) * 10) / 10 : 0
                  return <p className="text-left text-xs text-slate-500">{reportDetailStudent.standard || reportDetailStudent.grade} · {scores.length} {t("科")} · {t("平均")} {avg > 0 ? avg : "-"}</p>
                })()}
              </DialogHeader>
              {reportDetailStudent && (
                <div className="grid grid-cols-2 gap-2">
                  {tableSubjects.map((subj) => {
                    const subjects = studentSubjectMap[reportDetailStudent.id] || {}
                    const d = subjects[subj]
                    const cellKey = `${reportDetailStudent.id}-${subj}`
                    const isEditing = editingCell === cellKey
                    return (
                      <div key={subj} className="rounded-lg border border-slate-100 bg-slate-50/60 px-2.5 py-2">
                        <p className="truncate text-[11px] text-slate-500">{subj}</p>
                        {isEditing ? (
                          <form onSubmit={(e) => { e.preventDefault(); handleCellSave(reportDetailStudent.id, subj) }}>
                            <Input
                              type="number" step="0.01" min={0} max={100} value={editCellScore}
                              onChange={(e) => setEditCellScore(e.target.value)}
                              onBlur={() => handleCellSave(reportDetailStudent.id, subj)}
                              className="mt-0.5 h-6 w-full p-0 text-xs" autoFocus
                            />
                          </form>
                        ) : d ? (
                          <button
                            type="button"
                            onClick={() => { setEditingCell(cellKey); setEditCellScore(String(d.score)) }}
                            className={`mt-0.5 w-full text-left text-sm font-mono font-semibold ${d.score < 50 ? "text-red-600" : "text-slate-800"}`}
                          >
                            {d.score}<span className="ml-0.5 text-[10px] font-normal text-slate-400">{d.letter}</span>
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => { setEditingCell(cellKey); setEditCellScore("") }}
                            className="mt-0.5 w-full text-left text-sm text-slate-300"
                          >+</button>
                        )}
                      </div>
                    )
                  })}
                </div>
              )}
            </DialogContent>
          </Dialog>
          </>
        )
      })()}

      {activeTab === "entry" && (<>
      {/* Analysis: toggle */}
      <div className="flex items-center gap-2 mb-4">
        <Button size="sm" variant="ghost" onClick={() => setShowAnalysis(!showAnalysis)} className="h-7 text-xs text-slate-500">
          <BarChart3 className="h-3 w-3 mr-1" />{showAnalysis ? t("隐藏分析") : t("显示分析")}
        </Button>
        <span className="text-xs text-slate-400">{t("全部科目 ·")} {term} · {year}</span>
      </div>

      {/* Analysis section */}
      {showAnalysis && !loading && analysisGrades.length > 0 && overallStats && (
        <>
          <div className="mb-4 grid grid-cols-2 gap-x-4 gap-y-3 rounded-xl border border-slate-200 bg-white p-3 sm:grid-cols-5">
            <div><p className="text-[11px] text-slate-500">{t("学生数")}</p><p className="mt-0.5 text-xl font-semibold tabular-nums text-slate-900">{overallStats.students}</p><p className="text-[10px] text-slate-400">{overallStats.entries} {t("科次")}</p></div>
            <div><p className="text-[11px] text-slate-500">{t("全科均分")}</p><p className={`mt-0.5 text-xl font-semibold tabular-nums ${overallStats.avg < 40 ? "text-red-600" : "text-slate-900"}`}>{overallStats.avg}</p></div>
            <div><p className="text-[11px] text-slate-500">{t("及格率")}</p><p className={`mt-0.5 text-xl font-semibold tabular-nums ${overallStats.passRate < 40 ? "text-red-600" : "text-slate-900"}`}>{overallStats.passRate}%</p></div>
            <div><p className="text-[11px] text-slate-500">{t("最高分")}</p><p className="mt-0.5 text-xl font-semibold tabular-nums text-slate-900">{overallStats.high}</p></div>
            <div><p className="text-[11px] text-slate-500">{t("最低分")}</p><p className={`mt-0.5 text-xl font-semibold tabular-nums ${overallStats.low < 40 ? "text-red-600" : "text-slate-900"}`}>{overallStats.low}</p></div>
          </div>

          <Card className="mb-6">
            <CardHeader className="pb-2"><CardTitle className="text-sm font-medium text-slate-700">{t("科目分析")}</CardTitle></CardHeader>
            <CardContent>
              <div className="space-y-3">
                {subjectStats.map(s => {
                  const max = Math.max(...Object.values(s.dist), 1)
                  return (
                    <div key={s.subject} className="flex items-center gap-3">
                      <div className="w-20 text-xs font-medium shrink-0 text-right">{t(s.subject)}</div>
                      <div className="flex-1 flex items-center gap-1">
                        {(["A", "B", "C", "D", "F"] as const).map(l => {
                          const c = s.dist[l] || 0
                          return <div key={l} className="flex-1 flex flex-col items-center"><div className="w-full bg-gray-100 rounded h-4 relative"><div className={`h-full rounded ${gradeBarCls(l)}`} style={{ width: `${(c / max) * 100}%`, minWidth: c ? '4px' : '0' }} /></div><span className="text-[10px] text-slate-500 mt-0.5">{l}:{c}</span></div>
                        })}
                      </div>
                      <div className="w-16 text-xs text-right"><span className="font-semibold">{s.avg > 0 ? s.avg : "-"}</span><span className="text-slate-400 ml-1">{s.passRate}%</span></div>
                    </div>
                  )
                })}
              </div>
            </CardContent>
          </Card>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mb-6">
            <Card>
              <CardHeader className="pb-2"><CardTitle className="text-sm font-medium text-slate-700">{t("前十名")}</CardTitle></CardHeader>
              <CardContent className="p-0">
                <Table>
                  <TableHeader><TableRow><TableHead className="w-10 text-xs">#</TableHead><TableHead className="text-xs">{t("学生")}</TableHead><TableHead className="text-xs w-16">{t("班级")}</TableHead><TableHead className="text-xs w-14 text-right">{t("平均")}</TableHead></TableRow></TableHeader>
                  <TableBody>
                    {top10.length === 0 ? <TableRow><TableCell colSpan={4} className="text-center text-slate-400 py-4">{t("暂无")}</TableCell></TableRow> :
                      top10.map((s, i) => (
                        <TableRow key={s.id}>
                          <TableCell className="text-xs text-slate-400">{i + 1}</TableCell>
                          <TableCell className="font-medium text-sm">{s.name || s.student_name}</TableCell>
                          <TableCell className="text-xs text-slate-500">{s.standard || s.grade}</TableCell>
                          <TableCell className="text-xs text-right font-semibold tabular-nums text-slate-700">{s.avg > 0 ? s.avg : "-"}</TableCell>
                        </TableRow>
                      ))
                    }
                  </TableBody>
                </Table>
              </CardContent>
            </Card>
            <Card>
              <CardHeader className="pb-2"><CardTitle className="text-sm font-medium text-slate-700">{t("需关注")}</CardTitle></CardHeader>
              <CardContent className="p-0">
                <Table>
                  <TableHeader><TableRow><TableHead className="w-10 text-xs">#</TableHead><TableHead className="text-xs">{t("学生")}</TableHead><TableHead className="text-xs w-16">{t("班级")}</TableHead><TableHead className="text-xs w-14 text-right">{t("平均")}</TableHead></TableRow></TableHeader>
                  <TableBody>
                    {bottom10.length === 0 ? <TableRow><TableCell colSpan={4} className="text-center text-slate-400 py-4">{t("暂无")}</TableCell></TableRow> :
                      bottom10.map((s, i) => (
                        <TableRow key={s.id}>
                          <TableCell className="text-xs text-slate-400">{studentRanking.length - i}</TableCell>
                          <TableCell className="font-medium text-sm">{s.name || s.student_name}</TableCell>
                          <TableCell className="text-xs text-slate-500">{s.standard || s.grade}</TableCell>
                          <TableCell className={`text-xs text-right font-semibold tabular-nums ${s.avg < 40 ? "text-red-600" : "text-slate-700"}`}>{s.avg > 0 ? s.avg : "-"}</TableCell>
                        </TableRow>
                      ))
                    }
                  </TableBody>
                </Table>
              </CardContent>
            </Card>
          </div>

          <Card>
            <CardHeader className="pb-2"><CardTitle className="text-sm font-medium text-slate-700">{t("全部排名")}</CardTitle></CardHeader>
            <CardContent className="p-0">
              <div className="max-h-[600px] overflow-auto">
                <Table>
                  <TableHeader><TableRow><TableHead className="w-10 text-xs">#</TableHead><TableHead className="text-xs">{t("学生")}</TableHead><TableHead className="text-xs w-16">{t("班级")}</TableHead><TableHead className="text-xs w-14 text-right">{t("平均")}</TableHead><TableHead className="text-xs w-12 text-right">{t("科数")}</TableHead></TableRow></TableHeader>
                  <TableBody>
                    {studentRanking.map((s, i) => (
                      <TableRow key={s.id}>
                        <TableCell className="text-xs text-slate-400">{i + 1}</TableCell>
                        <TableCell className="font-medium text-sm">{s.name || s.student_name}</TableCell>
                        <TableCell className="text-xs text-slate-500">{s.standard || s.grade}</TableCell>
                        <TableCell className={`text-xs text-right font-semibold tabular-nums ${s.avg < 40 ? "text-red-600" : "text-slate-700"}`}>{s.avg > 0 ? s.avg : "-"}</TableCell>
                        <TableCell className="text-xs text-right text-slate-400">{s.subjects}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            </CardContent>
          </Card>
        </>
      )}
      </>)}  {/* end entry tab (analysis) */}
    </PageLayout>
  )
}
