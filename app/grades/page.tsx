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
import { Trophy, BarChart3, Search, Save, AlertCircle, GraduationCap, Building, Download, Loader2, Medal, AlertTriangle, ExternalLink, ChevronRight, TrendingUp, TrendingDown, Minus } from "lucide-react"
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
  switch (letter) {
    case "A": return "bg-emerald-100 text-emerald-700"
    case "B": return "bg-blue-100 text-blue-700"
    case "C": return "bg-amber-100 text-amber-700"
    case "D": return "bg-orange-100 text-orange-700"
    case "F": return "bg-red-100 text-red-700"
    default: return "bg-slate-100 text-slate-700"
  }
}
const gradeBarCls = (l: string) => {
  switch (l) { case "A": return "bg-emerald-500"; case "B": return "bg-blue-500"; case "C": return "bg-amber-500"; case "D": return "bg-orange-500"; case "F": return "bg-red-500"; default: return "bg-gray-300" }
}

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
  const [showAnalysis, setShowAnalysis] = useState(true)
  const [activeTab, setActiveTab] = useState<"entry" | "report">("report")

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
      <div className="flex gap-1 mb-3 border-b pb-0">
        <button onClick={() => setActiveTab("report")} className={`px-3 py-1.5 text-xs font-medium border-b-2 -mb-[2px] ${activeTab === "report" ? "border-indigo-600 text-indigo-600" : "border-transparent text-slate-500 hover:text-slate-700"}`}>{t("📊 成绩报表")}</button>
        <button onClick={() => setActiveTab("entry")} className={`px-3 py-1.5 text-xs font-medium border-b-2 -mb-[2px] ${activeTab === "entry" ? "border-indigo-600 text-indigo-600" : "border-transparent text-slate-500 hover:text-slate-700"}`}>{t("📝 录入分析")}</button>
      </div>

      {/* Center + Import */}
      <div className="flex items-center gap-2 mb-4 flex-wrap">
        {CENTERS.map(c => (
          <Button key={c.code} size="sm" variant={centerFilter === c.code ? "default" : "outline"} onClick={() => setCenterFilter(c.code)} className="h-8 text-xs"><Building className="h-3 w-3 mr-1" />{c.name}</Button>
        ))}
        <div className="flex-1" />
        <Button size="sm" variant="ghost" onClick={() => window.open(SCHOOL_RESULT_URL, "_blank")} className="h-8 text-xs text-blue-600"><ExternalLink className="h-3 w-3 mr-1" />{t("学校成绩查询站")}</Button>
        <Button size="sm" onClick={handleImport} disabled={importing} className="h-8 text-xs bg-green-600 hover:bg-green-700">
          {importing ? <Loader2 className="h-3 w-3 mr-1 animate-spin" /> : <Download className="h-3 w-3 mr-1" />}{t("从 DataStudio 导入")}
        </Button>
        {importMsg && <Badge className="text-[10px] bg-blue-50 text-blue-700">{importMsg}</Badge>}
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

      {/* Stats cards */}
      {stats && (
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 mb-6">
          <Card><CardContent className="p-4 text-center"><p className="text-xs text-slate-500">{t('report.average_score')}</p><p className="text-2xl font-bold text-indigo-600">{stats.average}</p></CardContent></Card>
          <Card><CardContent className="p-4 text-center"><p className="text-xs text-slate-500">{t('grade.highest_score')}</p><p className="text-2xl font-bold text-emerald-600">{stats.highest}</p></CardContent></Card>
          <Card><CardContent className="p-4 text-center"><p className="text-xs text-slate-500">{t('grade.lowest_score')}</p><p className="text-2xl font-bold text-red-600">{stats.lowest}</p></CardContent></Card>
          <Card><CardContent className="p-4 text-center"><p className="text-xs text-slate-500">{t('exam.pass_rate')}</p><p className="text-2xl font-bold text-blue-600">{stats.passRate}%</p></CardContent></Card>
          <Card><CardContent className="p-4 text-center"><p className="text-xs text-slate-500">{t("等级分布")}</p><div className="flex justify-center gap-1 mt-1">{(["A", "B", "C", "D", "F"] as const).map(l => <span key={l} className={`text-xs px-1.5 py-0.5 rounded ${gradeBadgeCls(l)}`}>{l}:{stats.distribution[l]}</span>)}</div></CardContent></Card>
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
              {filtered.map((g, i) => {
                const isEditing = editingId === g.id
                return (
                  <TableRow key={g.id || i} className={g.score && g.score >= 80 ? "bg-emerald-50/50" : ""}>
                    <TableCell className="text-slate-400 text-xs">{i + 1}</TableCell>
                    <TableCell className="font-medium">{g.expand?.studentId?.name || studentMap.infoMap[g.studentId]?.name || g.studentId}</TableCell>
                    <TableCell className="text-xs text-slate-500">{g.expand?.studentId?.grade || studentMap.infoMap[g.studentId]?.grade || "-"}</TableCell>
                    <TableCell>{isEditing ? <Input type="number" min={0} max={100} value={editScore} onChange={e => setEditScore(e.target.value)} className="w-16 h-8 text-sm" /> : <span className={g.score && g.score >= 80 ? "text-emerald-600 font-bold" : g.score && g.score < 50 ? "text-red-600" : ""}>{g.score ?? "-"}</span>}</TableCell>
                    <TableCell>{g.score != null && <Badge className={gradeBadgeCls(scoreToGrade(g.score))}>{scoreToGrade(g.score)}</Badge>}</TableCell>
                    <TableCell>{isEditing ? <Input value={editComment} onChange={e => setEditComment(e.target.value)} className="h-8 text-sm" placeholder={t("评语...")} /> : <span className="text-xs text-slate-400 truncate max-w-[120px] block">{g.teacher_comment || "-"}</span>}</TableCell>
                    <TableCell>{isEditing ? <div className="flex gap-1"><Button size="sm" onClick={() => handleSave(g)}><Save className="h-3 w-3 mr-1" />{t('report.save')}</Button><Button size="sm" variant="ghost" onClick={() => setEditingId(null)}>{t('report.cancel')}</Button></div> : <Button size="sm" variant="outline" onClick={() => { setEditingId(g.id); setEditScore(String(g.score ?? "")); setEditComment(g.teacher_comment || "") }}>{t("编辑")}</Button>}</TableCell>
                  </TableRow>
                )
              })}
            </TableBody>
          </Table>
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
        const detailSubjects = detailStudent
          ? tableSubjects.filter(subj => compareMap[detailStudent.id]?.[subj]?.midterm || compareMap[detailStudent.id]?.[subj]?.final)
          : []
        return (
          <>
          {compareMode && (
            <div className="mb-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
              <Card>
                <CardContent className="flex items-center gap-3 p-4">
                  <div className="rounded-xl bg-emerald-50 p-2 text-emerald-600"><TrendingUp className="h-5 w-5" /></div>
                  <div className="min-w-0">
                    <p className="text-xs text-slate-500">{t("进步最多")}</p>
                    {bestRow && bestRow.diff ? (
                      <p className="truncate text-lg font-bold text-emerald-600">{bestRow.diff!.sum > 0 ? `+${bestRow.diff!.sum}级` : `${bestRow.diff!.sum}级`} <span className="text-xs font-normal text-slate-500">{bestRow.s.name || bestRow.s.student_name}</span></p>
                    ) : <p className="text-lg font-bold text-slate-300">—</p>}
                  </div>
                </CardContent>
              </Card>
              <Card>
                <CardContent className="flex items-center gap-3 p-4">
                  <div className="rounded-xl bg-rose-50 p-2 text-rose-600"><TrendingDown className="h-5 w-5" /></div>
                  <div className="min-w-0">
                    <p className="text-xs text-slate-500">{t("退步最多")}</p>
                    {worstRow && worstRow.diff ? (
                      <p className="truncate text-lg font-bold text-rose-600">{worstRow.diff!.sum > 0 ? `+${worstRow.diff!.sum}级` : `${worstRow.diff!.sum}级`} <span className="text-xs font-normal text-slate-500">{worstRow.s.name || worstRow.s.student_name}</span></p>
                    ) : <p className="text-lg font-bold text-slate-300">—</p>}
                  </div>
                </CardContent>
              </Card>
              <Card>
                <CardContent className="flex items-center gap-3 p-4">
                  <div className="rounded-xl bg-slate-100 p-2 text-slate-600"><Minus className="h-5 w-5" /></div>
                  <div className="min-w-0">
                    <p className="text-xs text-slate-500">{t("全班平均进步")}</p>
                    <p className={`text-lg font-bold ${avgProgress != null && avgProgress > 0 ? "text-emerald-600" : avgProgress != null && avgProgress < 0 ? "text-rose-600" : "text-slate-600"}`}>
                      {avgProgress != null ? (avgProgress > 0 ? `+${avgProgress}级` : `${avgProgress}级`) : "—"}
                    </p>
                  </div>
                </CardContent>
              </Card>
            </div>
          )}
          <Card className="mb-6">
            <CardHeader className="pb-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <CardTitle className="flex shrink-0 items-center gap-2 whitespace-nowrap text-sm"><GraduationCap className="h-4 w-4" />{t("成绩报表")}</CardTitle>
                <div className="flex items-center gap-2">
                  <Button size="sm" variant={compareMode ? "default" : "outline"} onClick={() => setCompareMode(v => !v)} className="h-7 text-xs">
                    {t("对比中期 → 年终")}
                  </Button>
                  {!compareMode && (
                    <Select value={reportTerm} onValueChange={setReportTerm}>
                      <SelectTrigger className="w-28 h-7 text-xs"><SelectValue /></SelectTrigger>
                      <SelectContent>{TERMS.map(t => <SelectItem key={t} value={t}>{t}</SelectItem>)}</SelectContent>
                    </Select>
                  )}
                  {compareMode && <span className="text-[11px] text-slate-500">{t("中期 → 年终")}</span>}
                  <Input type="number" value={year} onChange={e => setYear(parseInt(e.target.value) || CURRENT_YEAR)} className="w-20 h-7 text-xs" />
                </div>
                <Select value={reportGradeFilter} onValueChange={setReportGradeFilter}>
                  <SelectTrigger className="w-28 h-7 text-xs"><SelectValue placeholder={t("全部年级")} /></SelectTrigger>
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

              {/* 手机：一个学生一张卡（这张表 18 列，390px 下只能看到 3 列，横拖着看没法用） */}
              <div className="divide-y divide-slate-100 md:hidden">
                {centerStudents.length === 0 ? (
                  <p className="py-10 text-center text-sm text-slate-400">{t("暂无")}</p>
                ) : (
                  centerStudents.map((s, i) => {
                    const subjects = studentSubjectMap[s.id] || {}
                    const scores = Object.values(subjects).filter((d) => !isNaN(d.score)).map((d) => d.score)
                    const avg = scores.length ? Math.round((scores.reduce((a, b) => a + b, 0) / scores.length) * 10) / 10 : 0
                    return (
                      <div key={s.id} className="px-3 py-3">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="truncate text-sm font-semibold text-slate-800">
                              <span className="mr-1 font-mono text-xs text-slate-400">{i + 1}</span>
                              {s.name || s.student_name}
                            </p>
                            <p className="mt-0.5 text-xs text-slate-500">{s.standard || s.grade}</p>
                          </div>
                          <div className="shrink-0 text-right">
                            {compareMode ? (
                              <>
                                {(() => { const { mid, fin } = studentAvgPair(s.id, tableSubjects); return <p className="text-[13px] font-mono font-bold leading-none text-slate-700">{mid ?? "—"} → {fin ?? "—"}</p> })()}
                                {(() => { const tdiff = studentTotalDiff(s.id, tableSubjects); return <p className={`mt-0.5 text-[11px] font-semibold ${tdiff && tdiff.sum > 0 ? "text-emerald-600" : tdiff && tdiff.sum < 0 ? "text-rose-600" : "text-slate-400"}`}>{t("进步")} {tdiff ? (tdiff.sum > 0 ? `+${tdiff.sum}级` : `${tdiff.sum}级`) : "—"}</p> })()}
                                <p className="mt-0.5 text-[10px] text-slate-400">{t("平均")} · {t("中期 → 年终")}</p>
                              </>
                            ) : (
                              <>
                                <p className={`text-lg font-bold leading-none ${avg >= 70 ? "text-emerald-600" : avg >= 50 ? "text-slate-700" : "text-red-600"}`}>
                                  {avg > 0 ? avg : "-"}
                                </p>
                                <p className="mt-0.5 text-[10px] text-slate-400">{t("平均")}</p>
                              </>
                            )}
                          </div>
                        </div>

                        <div className="mt-2 grid grid-cols-3 gap-1.5">
                          {tableSubjects.map((subj) => {
                            const d = subjects[subj]
                            const cellKey = `${s.id}-${subj}`
                            const isEditing = editingCell === cellKey
                            if (compareMode) {
                              const cmp = compareMap[s.id]?.[subj]
                              const midL = subjectLetter(cmp?.midterm)
                              const finL = subjectLetter(cmp?.final)
                              const delta = subjectDiff(cmp)
                              return (
                                <div key={subj} className="rounded-md border border-slate-100 bg-slate-50/60 px-1.5 py-1">
                                  <p className="truncate text-[10px] leading-tight text-slate-400">{subj}</p>
                                  <p className="text-[11px] font-mono leading-tight text-slate-700">{cmp?.midterm?.score ?? "—"} → {cmp?.final?.score ?? "—"}</p>
                                  <p className="text-[10px] leading-tight text-slate-500">{midL || "—"} → {finL || "—"}</p>
                                  {delta != null && <p className={`text-[10px] font-semibold leading-tight ${delta > 0 ? "text-emerald-600" : delta < 0 ? "text-rose-600" : "text-slate-400"}`}>{delta > 0 ? `+${delta}级` : delta < 0 ? `${delta}级` : "0级"}</p>}
                                </div>
                              )
                            }
                            return (
                              <div key={subj} className="rounded-md border border-slate-100 bg-slate-50/60 px-1.5 py-1">
                                <p className="truncate text-[10px] leading-tight text-slate-400">{subj}</p>
                                {isEditing ? (
                                  <form onSubmit={(e) => { e.preventDefault(); handleCellSave(s.id, subj) }}>
                                    <Input
                                      type="number"
                                      step="0.01"
                                      min={0}
                                      max={100}
                                      value={editCellScore}
                                      onChange={(e) => setEditCellScore(e.target.value)}
                                      onBlur={() => handleCellSave(s.id, subj)}
                                      className="h-6 w-full p-0 text-xs"
                                      autoFocus
                                    />
                                  </form>
                                ) : d ? (
                                  <button
                                    type="button"
                                    onClick={() => { setEditingCell(cellKey); setEditCellScore(String(d.score)) }}
                                    className={`w-full text-left text-sm font-mono font-semibold ${d.score >= 80 ? "text-emerald-600" : d.score >= 50 ? "text-slate-700" : "text-red-600"}`}
                                  >
                                    {d.score}
                                    <span className="ml-0.5 text-[10px] font-normal text-slate-400">{d.letter}</span>
                                  </button>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => { setEditingCell(cellKey); setEditCellScore("") }}
                                    className="w-full text-left text-sm text-slate-300"
                                  >
                                    +
                                  </button>
                                )}
                              </div>
                            )
                          })}
                        </div>

                        <div className="mt-2 flex justify-end">
                          <button
                            type="button"
                            onClick={() => {
                              const ic4 = String((s as any).nric || '').replace(/\D/g, '').slice(-4)
                              if (ic4) {
                                navigator.clipboard?.writeText(ic4).catch(() => {})
                                alert(`已复制该生 IC 后 4 位：${ic4}\n\n点击确定后，在打开的学校成绩查询站选班级，再填 IC 后 4 位 + 名字连续 4 个字母，即可看到该生成绩`)
                              }
                              window.open(SCHOOL_RESULT_URL, "_blank")
                            }}
                            className="inline-flex items-center gap-1 rounded border border-slate-200 px-2 py-1 text-[11px] text-slate-600"
                          >
                            <ExternalLink className="h-3 w-3" />{t("核对")}
                          </button>
                        </div>
                      </div>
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
          </>
        )
      })()}

      {activeTab === "entry" && (<>
      {/* Analysis: toggle */}
      <div className="flex items-center gap-2 mb-4">
        <Button size="sm" variant="ghost" onClick={() => setShowAnalysis(!showAnalysis)} className="h-7 text-xs text-slate-500">
          <BarChart3 className="h-3 w-3 mr-1" />{showAnalysis ? "隐藏分析" : "显示分析"}
        </Button>
        <span className="text-xs text-slate-400">{t("全部科目 ·")} {term} · {year}</span>
      </div>

      {/* Analysis section */}
      {showAnalysis && !loading && analysisGrades.length > 0 && overallStats && (
        <>
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 mb-6">
            <Card><CardContent className="p-4 text-center"><p className="text-xs text-slate-500">{t("学生数")}</p><p className="text-2xl font-bold text-indigo-600">{overallStats.students}</p><p className="text-[10px] text-slate-400">{overallStats.entries} {t("科次")}</p></CardContent></Card>
            <Card><CardContent className="p-4 text-center"><p className="text-xs text-slate-500">{t("全科均分")}</p><p className={`text-2xl font-bold ${overallStats.avg >= 60 ? "text-emerald-600" : overallStats.avg >= 40 ? "text-amber-600" : "text-red-600"}`}>{overallStats.avg}</p></CardContent></Card>
            <Card><CardContent className="p-4 text-center"><p className="text-xs text-slate-500">{t("及格率")}</p><p className={`text-2xl font-bold ${overallStats.passRate >= 60 ? "text-emerald-600" : overallStats.passRate >= 40 ? "text-amber-600" : "text-red-600"}`}>{overallStats.passRate}%</p></CardContent></Card>
            <Card><CardContent className="p-4 text-center"><p className="text-xs text-slate-500">{t("最高分")}</p><p className="text-2xl font-bold text-emerald-600">{overallStats.high}</p></CardContent></Card>
            <Card><CardContent className="p-4 text-center"><p className="text-xs text-slate-500">{t("最低分")}</p><p className="text-2xl font-bold text-red-600">{overallStats.low}</p></CardContent></Card>
          </div>

          <Card className="mb-6">
            <CardHeader className="pb-2"><CardTitle className="text-sm flex items-center gap-2"><BarChart3 className="h-4 w-4" />{t("科目分析")}</CardTitle></CardHeader>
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
              <CardHeader className="pb-2"><CardTitle className="text-sm flex items-center gap-2"><Trophy className="h-4 w-4 text-amber-500" />{t("前十名")}</CardTitle></CardHeader>
              <CardContent className="p-0">
                <Table>
                  <TableHeader><TableRow><TableHead className="w-10 text-xs">#</TableHead><TableHead className="text-xs">{t("学生")}</TableHead><TableHead className="text-xs w-16">{t("班级")}</TableHead><TableHead className="text-xs w-14 text-right">{t("平均")}</TableHead></TableRow></TableHeader>
                  <TableBody>
                    {top10.length === 0 ? <TableRow><TableCell colSpan={4} className="text-center text-slate-400 py-4">{t("暂无")}</TableCell></TableRow> :
                      top10.map((s, i) => (
                        <TableRow key={s.id} className={i < 3 ? "bg-amber-50/50" : ""}>
                          <TableCell className="text-xs">{i < 3 ? <Medal className={`h-3.5 w-3.5 ${i === 0 ? "text-amber-500" : i === 1 ? "text-slate-400" : "text-orange-400"}`} /> : i + 1}</TableCell>
                          <TableCell className="font-medium text-sm">{s.name || s.student_name}</TableCell>
                          <TableCell className="text-xs text-slate-500">{s.standard || s.grade}</TableCell>
                          <TableCell className={`text-xs text-right font-bold ${s.avg >= 70 ? "text-emerald-600" : s.avg >= 50 ? "text-blue-600" : "text-amber-600"}`}>{s.avg > 0 ? s.avg : "-"}</TableCell>
                        </TableRow>
                      ))
                    }
                  </TableBody>
                </Table>
              </CardContent>
            </Card>
            <Card>
              <CardHeader className="pb-2"><CardTitle className="text-sm flex items-center gap-2"><AlertTriangle className="h-4 w-4 text-red-500" />{t("需关注")}</CardTitle></CardHeader>
              <CardContent className="p-0">
                <Table>
                  <TableHeader><TableRow><TableHead className="w-10 text-xs">#</TableHead><TableHead className="text-xs">{t("学生")}</TableHead><TableHead className="text-xs w-16">{t("班级")}</TableHead><TableHead className="text-xs w-14 text-right">{t("平均")}</TableHead></TableRow></TableHeader>
                  <TableBody>
                    {bottom10.length === 0 ? <TableRow><TableCell colSpan={4} className="text-center text-slate-400 py-4">{t("暂无")}</TableCell></TableRow> :
                      bottom10.map((s, i) => (
                        <TableRow key={s.id} className={s.avg < 40 ? "bg-red-50/50" : ""}>
                          <TableCell className="text-xs text-slate-400">{studentRanking.length - i}</TableCell>
                          <TableCell className="font-medium text-sm">{s.name || s.student_name}</TableCell>
                          <TableCell className="text-xs text-slate-500">{s.standard || s.grade}</TableCell>
                          <TableCell className={`text-xs text-right font-bold ${s.avg < 40 ? "text-red-600" : "text-amber-600"}`}>{s.avg > 0 ? s.avg : "-"}</TableCell>
                        </TableRow>
                      ))
                    }
                  </TableBody>
                </Table>
              </CardContent>
            </Card>
          </div>

          <Card>
            <CardHeader className="pb-2"><CardTitle className="text-sm flex items-center gap-2"><GraduationCap className="h-4 w-4" />{t("全部排名")}</CardTitle></CardHeader>
            <CardContent className="p-0">
              <div className="max-h-[600px] overflow-auto">
                <Table>
                  <TableHeader><TableRow><TableHead className="w-10 text-xs">#</TableHead><TableHead className="text-xs">{t("学生")}</TableHead><TableHead className="text-xs w-16">{t("班级")}</TableHead><TableHead className="text-xs w-14 text-right">{t("平均")}</TableHead><TableHead className="text-xs w-12 text-right">{t("科数")}</TableHead></TableRow></TableHeader>
                  <TableBody>
                    {studentRanking.map((s, i) => (
                      <TableRow key={s.id} className={i < 3 ? "bg-amber-50/50" : s.avg < 40 ? "bg-red-50/50" : ""}>
                        <TableCell className="text-xs text-slate-400">{i + 1}</TableCell>
                        <TableCell className="font-medium text-sm">{s.name || s.student_name}</TableCell>
                        <TableCell className="text-xs text-slate-500">{s.standard || s.grade}</TableCell>
                        <TableCell className={`text-xs text-right font-bold ${s.avg >= 70 ? "text-emerald-600" : s.avg >= 50 ? "text-blue-600" : s.avg < 40 ? "text-red-600" : "text-amber-600"}`}>{s.avg > 0 ? s.avg : "-"}</TableCell>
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
