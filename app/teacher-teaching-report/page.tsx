"use client"
import { localDateKey } from '@/lib/date-utils'

import { useState, useEffect, useCallback, type ReactNode } from "react"
import { useRouter, useSearchParams } from "next/navigation"
import PageLayout from "@/components/layouts/PageLayout"
import { Card, CardContent } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { Checkbox } from "@/components/ui/checkbox"
import {
  Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectTrigger, SelectValue,
} from "@/components/ui/select"
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from "@/components/ui/table"
import { useAuth } from "@/contexts/pocketbase-auth-context"
import { GRADE_OPTIONS_ZH, gradeLabel, gradeRank } from "@/lib/grades"
import { useCurrentTeacher } from "@/hooks/useCurrentTeacher"
import { useTeachers } from "@/hooks/useTeachers"
import {
  FileText, Save, Send, Plus, Trash2, Edit,
  Printer, Search, Layers, X } from "lucide-react"
import { RowActions } from "@/components/ui/row-actions"
import { toast } from "sonner"
import { useLanguage } from "@/contexts/language-context"
import { fetchAllPaged } from '@/lib/paged-client'

// ── Constants ──
const RATING_OPTIONS = ["优秀", "良好", "中等", "待改善"] as const
type Rating = typeof RATING_OPTIONS[number] | ""

const SUBJECT_OPTIONS = [
  "华文", "国文", "英文", "数学", "科学",
  "历史", "地理", "道德", "美术", "体育", "音乐",
  "电脑", "科学与工艺", "RBT", "会计", "经济",
  "物理", "化学", "生物", "高数",
]

// 年级选项/显示名统一走 @/lib/grades（唯一定义处；原来这里自己写了一份，漏过「中学预备班」）
const GRADE_OPTIONS = GRADE_OPTIONS_ZH
const toGradeDisplay = (grade: string): string => gradeLabel(grade)

const ASSESSMENT_PERIODS = [
  { value: "first", label: "第一次（1–4月）" },
  { value: "second", label: "第二次（5–8月）" },
  { value: "third", label: "第三次（9–12月）" },
]

const PROGRESS_STATUSES = [
  { value: "on_track", label: "已达到课程进度" },
  { value: "ahead", label: "略快于课程进度" },
  { value: "behind", label: "略慢于课程进度" },
]

const PROBLEM_OPTIONS = [
  "阅读理解", "生字/词汇", "拼音", "写作",
  "数学计算", "应用题", "英文 Grammar", "国文 Tatabahasa",
  "上课专注力", "功课完成率",
]

const PLAN_OPTIONS = [
  "按照教学计划继续进行", "加强基础", "增加练习",
  "进行复习", "安排测验", "加强考试技巧",
]

type PerformanceKey = "focus" | "attitude" | "participation" | "homework" | "understanding" | "application"
const PERFORMANCE_COLUMNS: { key: PerformanceKey; label: string }[] = [
  { key: "focus", label: "课堂专注力" },
  { key: "attitude", label: "学习态度" },
  { key: "participation", label: "课堂参与" },
  { key: "homework", label: "功课完成率" },
  { key: "understanding", label: "学习理解能力" },
  { key: "application", label: "应用能力" },
]

// ── Types ──
interface StudentPerformance {
  student_id?: string      // 2026-11-17：对报告用，旧资料可能只有名字
  student_name: string
  student_grade: string
  comment?: string         // 每个学生一句话评语 ➜ 自动写进该学期学生报告的对应科目
  focus: Rating
  attitude: Rating
  participation: Rating
  homework: Rating
  understanding: Rating
  application: Rating
}

type AnalysisLevel = "" | "excellent" | "attention"

interface TeachingReport {
  id?: string
  teacher_id: string
  teacher_name: string
  subject: string
  grade: string
  date: string
  assessment_period: string
  teaching_content: string
  progress_status: string
  progress_reason: string
  student_performances: StudentPerformance[]
  excellent_students: string
  attention_students: string
  common_problems: string[]
  other_problem: string
  biggest_progress: string
  main_challenge: string
  teaching_effectiveness: string
  next_plan_options: string[]
  next_plan_other: string
  assistance_needed: string
  teacher_signature: string
  reviewer: string
  status: string
  center: string
  _photos?: string[]
  _documents?: string[]
}

const emptyReport = (teacherId: string, teacherName: string, center: string): TeachingReport => ({
  teacher_id: teacherId,
  teacher_name: teacherName,
  subject: "",
  grade: "",
  date: localDateKey(),
  assessment_period: "",
  teaching_content: "",
  progress_status: "",
  progress_reason: "",
  student_performances: [],
  excellent_students: "",
  attention_students: "",
  common_problems: [],
  other_problem: "",
  biggest_progress: "",
  main_challenge: "",
  teaching_effectiveness: "",
  next_plan_options: [],
  next_plan_other: "",
  assistance_needed: "",
  teacher_signature: "",
  reviewer: "",
  status: "draft",
  center,
})

// ── API helpers ──
const API_BASE = "/api/pocketbase-proxy/api/collections/teacher_teaching_reports"

async function uploadFiles(recordId: string, fieldName: string, files: File[]): Promise<void> {
  if (files.length === 0) return
  const formData = new FormData()
  // Use fieldName+ to append files
  files.forEach(f => formData.append(fieldName + "+", f))
  await fetch(`${API_BASE}/records/${recordId}`, {
    method: "PATCH",
    body: formData,
  })
}

async function saveReport(report: TeachingReport, photoFiles?: File[], docFiles?: File[]): Promise<string> {
  const isNew = !report.id
  const url = isNew ? `${API_BASE}/records` : `${API_BASE}/records/${report.id}`
  const method = isNew ? "POST" : "PATCH"

  const body: any = {
    teacher_id: report.teacher_id,
    teacher_name: report.teacher_name,
    subject: report.subject,
    grade: report.grade,
    date: report.date,
    assessment_period: report.assessment_period,
    teaching_content: report.teaching_content,
    progress_status: report.progress_status,
    progress_reason: report.progress_reason,
    student_performances: report.student_performances,
    excellent_students: report.excellent_students,
    attention_students: report.attention_students,
    common_problems: report.common_problems,
    other_problem: report.other_problem,
    biggest_progress: report.biggest_progress,
    main_challenge: report.main_challenge,
    teaching_effectiveness: report.teaching_effectiveness,
    next_plan_options: report.next_plan_options,
    next_plan_other: report.next_plan_other,
    assistance_needed: report.assistance_needed,
    teacher_signature: report.teacher_signature,
    reviewer: report.reviewer,
    status: report.status,
    center: report.center,
  }

  const resp = await fetch(url, {
    method,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  })
  if (!resp.ok) throw new Error(await resp.text())
  const data = await resp.json()
  return data.id || report.id || ""
}

async function fetchReport(id: string): Promise<TeachingReport | null> {
  const resp = await fetch(`${API_BASE}/records/${id}`)
  if (!resp.ok) return null
  const data = await resp.json()
  return {
    id: data.id,
    teacher_id: data.teacher_id || "",
    teacher_name: data.teacher_name || "",
    subject: data.subject || "",
    grade: data.grade || "",
    date: data.date || "",
    assessment_period: data.assessment_period || "",
    teaching_content: data.teaching_content || "",
    progress_status: data.progress_status || "",
    progress_reason: data.progress_reason || "",
    student_performances: data.student_performances || [],
    excellent_students: data.excellent_students || "",
    attention_students: data.attention_students || "",
    common_problems: data.common_problems || [],
    other_problem: data.other_problem || "",
    biggest_progress: data.biggest_progress || "",
    main_challenge: data.main_challenge || "",
    teaching_effectiveness: data.teaching_effectiveness || "",
    next_plan_options: data.next_plan_options || [],
    next_plan_other: data.next_plan_other || "",
    assistance_needed: data.assistance_needed || "",
    teacher_signature: data.teacher_signature || "",
    reviewer: data.reviewer || "",
    status: data.status || "draft",
    center: data.center || "",
    _photos: (data.photos || []).map((f: string) => 
      `/api/pocketbase-proxy/api/files/teacher_teaching_reports/${data.id}/${f}`
    ),
    _documents: (data.documents || []).map((f: string) =>
      `/api/pocketbase-proxy/api/files/teacher_teaching_reports/${data.id}/${f}`
    ),
  }
}

async function fetchReports(opts: { teacherId?: string; grade?: string; q?: string; page?: number; perPage?: number; bin?: boolean } = {}): Promise<{ items: any[]; totalPages: number; totalItems: number }> {
  const { teacherId, grade, q, page = 1, perPage = 15, bin = false } = opts
  // Load ALL matching records, then sort + paginate client-side (PB proxy can't sort by created field)
  // 真分页（以前 perPage=500，报告超过 500 条后列表就少东西）
  let items: any[] = []
  try {
    items = await fetchAllPaged('teacher_teaching_reports', '')
  } catch {
    return { items: [], totalPages: 1, totalItems: 0 }
  }
  
  // Filter deleted/non-deleted
  items = items.filter((r: any) => bin ? r.deleted === true : !r.deleted)
  
  // Filter
  if (teacherId) items = items.filter((r: any) => r.teacher_id === teacherId)
  if (grade) items = items.filter((r: any) => r.grade === grade)
  if (q && q.trim()) {
    const kw = q.trim().toLowerCase()
    items = items.filter((r: any) =>
      [r.teacher_name, r.subject, r.grade, r.date, r.assessment_period, r.teaching_content]
        .some(v => String(v || '').toLowerCase().includes(kw))
    )
  }
  
  // Sort by date descending, then created descending (newest first)
  items.sort((a: any, b: any) => {
    const dateDiff = new Date(b.date || '').getTime() - new Date(a.date || '').getTime()
    if (dateDiff !== 0) return dateDiff
    return new Date(b.created || 0).getTime() - new Date(a.created || 0).getTime()
  })
  
  const total = items.length
  const totalPages = Math.ceil(total / perPage)
  const paged = items.slice((page - 1) * perPage, page * perPage)
  return { items: paged, totalPages, totalItems: total }
}

async function deleteReport(id: string): Promise<void> {
  await fetch(`${API_BASE}/records/${id}`, { method: "DELETE" })
}

// ── Main Component ──
export default function TeacherTeachingReportPage() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const { user } = useAuth()
  const { teacher } = useCurrentTeacher()
  const { teachers, loading: teachersLoading } = useTeachers()
  const { t } = useLanguage()

  // Fetch students directly instead of using useStudents hook
  const [students, setStudents] = useState<any[]>([])
  useEffect(() => {
    fetchAllPaged('students', 'sort=name')
      .then(rows => setStudents(rows))
      .catch(e => console.error("Failed to load students:", e))
  }, [])

  const editId = searchParams.get("id")
  const [reports, setReports] = useState<any[]>([])
  const [loading, setLoading] = useState(true)
  const [report, setReport] = useState<TeachingReport>(
    emptyReport(teacher?.id || "", teacher?.name || teacher?.teacher_name || "", teacher?.center_assignment || "")
  )
  const [saving, setSaving] = useState(false)
  const [viewMode, setViewMode] = useState<"list" | "new" | "edit" | "view">("list")
  const [bulkOpen, setBulkOpen] = useState(false)
  const [bulkPending, setBulkPending] = useState<any[]>([])
  const [viewReportId, setViewReportId] = useState<string | null>(null)
  const [analysisLevels, setAnalysisLevels] = useState<Record<number, AnalysisLevel>>({})
  const [photoFiles, setPhotoFiles] = useState<File[]>([])
  const [docFiles, setDocFiles] = useState<File[]>([])
  const [binTab, setBinTab] = useState(false)

  // ── 筛选 + 分页 ──
  const [filterTeacher, setFilterTeacher] = useState("")
  const [filterGrade, setFilterGrade] = useState("")
  const [search, setSearch] = useState("")
  const [page, setPage] = useState(1)
  const [totalPages, setTotalPages] = useState(1)
  const [totalItems, setTotalItems] = useState(0)
  const PER_PAGE = 15

  // Set report editing mode
  useEffect(() => {
    if (editId) {
      setViewReportId(editId)
      setViewMode("view")
    }
  }, [editId])

  // Load reports — admin sees all, teachers see only their own
  const loadReports = useCallback(async (pageNum = 1) => {
    setLoading(true)
    const isAdmin = user?.role === "admin"
    const tid = (!isAdmin && (teacher?.id || user?.teacher_id)) ? (teacher?.id || user?.teacher_id) : undefined
    const effTeacherId = filterTeacher && filterTeacher !== '__all__' ? filterTeacher : tid || undefined
    const effGrade = filterGrade && filterGrade !== '__all__' ? filterGrade : undefined
    const { items, totalPages: tp, totalItems: ti } = await fetchReports({
      teacherId: effTeacherId,
      grade: effGrade,
      q: search,
      page: pageNum,
      perPage: PER_PAGE,
      bin: binTab,
    })
    setReports(items)
    setTotalPages(tp)
    setTotalItems(ti)
    setPage(pageNum)
    setLoading(false)
  }, [teacher?.id, user?.teacher_id, user?.role, filterTeacher, filterGrade, binTab, search])

  useEffect(() => {
    loadReports()
  }, [loadReports])

  // Load report for viewing/editing
  useEffect(() => {
    if (viewReportId && viewMode === "view") {
      fetchReport(viewReportId).then(r => {
        if (r) {
          setReport(r)
          // Restore analysis levels from excellent/attention fields
          const levels: Record<number, AnalysisLevel> = {}
          const excellentNames = (r.excellent_students || "").split("\n").filter(Boolean).map(s => s.trim())
          const attentionNames = (r.attention_students || "").split("\n").filter(Boolean).map(s => s.trim())
          r.student_performances.forEach((p, i) => {
            if (excellentNames.includes(p.student_name)) levels[i] = "excellent"
            else if (attentionNames.includes(p.student_name)) levels[i] = "attention"
          })
          setAnalysisLevels(levels)
        }
      })
    }
  }, [viewReportId, viewMode])

  // Update report with teacher info
  useEffect(() => {
    if (teacher?.id && !report.teacher_id) {
      setReport(prev => ({
        ...prev,
        teacher_id: teacher.id,
        teacher_name: teacher.name || teacher.teacher_name || "",
        center: teacher.center_assignment || prev.center,
      }))
    }
  }, [teacher, report.teacher_id])

  // All available students
  const centerStudents = students || []

  // Sync analysis levels to excellent_students / attention_students text fields
  const syncAnalysis = (levels: Record<number, AnalysisLevel>) => {
    setAnalysisLevels(levels)
    const excellent: string[] = []
    const attention: string[] = []
    report.student_performances.forEach((p, i) => {
      if (levels[i] === "excellent") excellent.push(p.student_name)
      else if (levels[i] === "attention") attention.push(p.student_name)
    })
    setReport(prev => ({
      ...prev,
      excellent_students: excellent.join("\n"),
      attention_students: attention.join("\n"),
    }))
  }

  // ── Handlers ──
  const updateField = (field: keyof TeachingReport, value: any) => {
    setReport(prev => ({ ...prev, [field]: value }))
  }

  const toggleArrayField = (field: "common_problems" | "next_plan_options", value: string) => {
    setReport(prev => {
      const arr = prev[field] as string[]
      if (arr.includes(value)) {
        return { ...prev, [field]: arr.filter(v => v !== value) }
      }
      return { ...prev, [field]: [...arr, value] }
    })
  }

  const updatePerformance = (idx: number, key: keyof StudentPerformance, value: string) => {
    setReport(prev => {
      const perfs = [...prev.student_performances]
      perfs[idx] = { ...perfs[idx], [key]: value }
      return { ...prev, student_performances: perfs }
    })
  }

  const addStudentToPerformance = (studentId: string) => {
    if (!studentId) return
    const student: any = centerStudents.find((s: any) => s.id === studentId)
    if (!student) return
    const name = student.name || student.student_name || ""
    if (report.student_performances.some(p => p.student_name === name)) return
    setReport(prev => ({
      ...prev,
      student_performances: [
        ...prev.student_performances,
        {
          student_id: student.id || "",
          student_name: name,
          student_grade: toGradeDisplay(student.grade || ""),
          focus: "", attitude: "", participation: "",
          homework: "", understanding: "", application: "", comment: "",
        },
      ],
    }))
  }

  // 一次把该年级还没加的学生全部加进来（不用一个一个点）
  const addAllStudentsToPerformance = (students: any[]) => {
    const existing = new Set(report.student_performances.map(p => p.student_name))
    const toAdd = students
      .filter((s: any) => !existing.has(s.name || s.student_name || ""))
      .map((s: any) => ({
        student_id: s.id || "",
        student_name: s.name || s.student_name || "",
        student_grade: toGradeDisplay(s.grade || ""),
        focus: "", attitude: "", participation: "",
        homework: "", understanding: "", application: "", comment: "",
      } as StudentPerformance))
    if (!toAdd.length) return
    setReport(prev => ({ ...prev, student_performances: [...prev.student_performances, ...toAdd] }))
  }

  const clearPerformances = () => {
    if (!report.student_performances.length) return
    if (!window.confirm(t("确定清空这份报告的学生名单？"))) return
    setReport(prev => ({ ...prev, student_performances: [] }))
    syncAnalysis({})
  }

  const removePerformance = (idx: number) => {
    setReport(prev => ({
      ...prev,
      student_performances: prev.student_performances.filter((_, i) => i !== idx),
    }))
    const newLevels = { ...analysisLevels }
    delete newLevels[idx]
    // Re-index
    const reindexed: Record<number, AnalysisLevel> = {}
    Object.entries(newLevels).forEach(([k, v]) => {
      const oldIdx = parseInt(k)
      if (oldIdx > idx) reindexed[oldIdx - 1] = v
      else if (oldIdx < idx) reindexed[oldIdx] = v
    })
    syncAnalysis(reindexed)
  }

  const setAnalysisForStudent = (idx: number, level: AnalysisLevel) => {
    const newLevels = { ...analysisLevels }
    if (newLevels[idx] === level) {
      delete newLevels[idx]
    } else {
      newLevels[idx] = level
    }
    syncAnalysis(newLevels)
  }

  const handleSave = async (submitStatus: string = "draft") => {
    if (!report.teacher_id) {
      toast.error(t("请先选择教师"))
      return
    }
    if (!report.subject) {
      toast.error(t("请先选择科目"))
      return
    }
    // 还没评完就保存 → 提醒一下（不阻止）
    const missing = report.student_performances.reduce(
      (n, perf) => n + PERFORMANCE_COLUMNS.filter(col => !perf[col.key]).length, 0
    )
    if (missing > 0 && !window.confirm(`${t("还有")} ${missing} ${t("个评价没填，确定要保存吗？")}`)) return
    setSaving(true)
    try {
      const id = await saveReport({ ...report, status: submitStatus }, photoFiles, docFiles)
      // Upload files if any
      const recordId = id
      if (photoFiles.length > 0) await uploadFiles(recordId, "photos", photoFiles)
      if (docFiles.length > 0) await uploadFiles(recordId, "documents", docFiles)
      setPhotoFiles([])
      setDocFiles([])
      // 提交后：把每个学生的评语自动写进该学期学生报告的对应科目（2026-11-17 老板定）
      if (submitStatus === "submitted") {
        try {
          const syncRes = await fetch("/api/reports/sync-evaluation", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ reportId: recordId }),
          })
          const syncJson = await syncRes.json()
          if (syncJson?.success && syncJson.updated > 0) {
            toast.success(`${t("已同步到学生报告")} ${syncJson.updated} ${t("份")}`)
          } else if (syncJson?.success && syncJson.missingReports > 0) {
            toast.warning(`${syncJson.missingReports} ${t("位学生该学期还没有学生报告，评语先存着")}`)
          }
        } catch {
          // 同步失败不影响评估本身已保存
        }
      }
      toast.success(submitStatus === "submitted" ? t("报告已提交") : t("草稿已保存"))
      if (submitStatus === "submitted") {
        setViewMode("list")
        loadReports()
      } else {
        if (!report.id && id) {
          setReport(prev => ({ ...prev, id }))
        }
        setViewMode("view")
        setViewReportId(id || report.id || null)
      }
    } catch (err: any) {
      toast.error(t("保存失败: ") + (err.message || t("未知错误")))
    } finally {
      setSaving(false)
    }
  }

  // 软删除
  const handleDelete = async (id: string) => {
    if (!confirm(t("确定要删除这份报告吗？将移入回收站。"))) return
    try {
      await fetch(`${API_BASE}/records/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ deleted: true }),
      })
      toast.success(t("已移入回收站"))
      loadReports()
    } catch {
      toast.error(t("删除失败"))
    }
  }

  const handleRestore = async (id: string) => {
    try {
      await fetch(`${API_BASE}/records/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ deleted: false }),
      })
      toast.success(t("已还原"))
      loadReports()
    } catch {
      toast.error(t("还原失败"))
    }
  }

  const handlePermanentDelete = async (id: string) => {
    if (!confirm(t("确定要永久删除吗？此操作不可恢复！"))) return
    try {
      await fetch(`${API_BASE}/records/${id}`, { method: "DELETE" })
      toast.success(t("已永久删除"))
      loadReports()
    } catch {
      toast.error(t("删除失败"))
    }
  }

  const handleStartNew = () => {
    setReport(emptyReport(
      teacher?.id || report.teacher_id,
      teacher?.name || teacher?.teacher_name || report.teacher_name,
      teacher?.center_assignment || report.center
    ))
    setAnalysisLevels({})
    setViewMode("new")
  }

  const selectTeacher = (teacherId: string) => {
    const t: any = (teachers || []).find((t: any) => t.id === teacherId)
    if (t) {
      setReport(prev => ({
        ...prev,
        teacher_id: t.id,
        teacher_name: t.teacher_name || t.name || "",
        center: t.center || prev.center,
      }))
    }
  }

  // 状态：草稿（未提交）标琥珀，已提交 / 已审核用普通文字
  const statusText = (status: string) => {
    const map: Record<string, string> = { draft: "草稿", submitted: "已提交", reviewed: "已审核" }
    return t(map[status] || status)
  }
  const statusClass = (status: string) => (status === "draft" ? "text-amber-700" : "text-gray-500")

  const periodLabel = (v: string) => {
    const p = ASSESSMENT_PERIODS.find(x => x.value === v)
    return p ? t(p.label) : (v || "—")
  }
  const fmtDate = (s: string) => String(s || "").slice(0, 10) || "—"

  // ── Render: List View ──
  if (viewMode === "list") {
    const openReport = (r: any) => {
      setViewReportId(r.id)
      // 草稿直接进编辑态 —— 之前一律进「查看」，框全是灰的，老师以为填不了
      setViewMode(r.status === "draft" && !binTab ? "edit" : "view")
    }
    const rowActions = (r: any): any[] => binTab
      ? [
          { label: t("还原"), onClick: () => handleRestore(r.id) },
          { label: t("永久删除"), destructive: true, onClick: () => handlePermanentDelete(r.id) },
        ]
      : [{ label: t("删除"), destructive: true, onClick: () => handleDelete(r.id) }]

    return (
      <PageLayout
        title={t("教学进度与评估报告")}
        description={t("兼职老师教学进展和学生程度评估")}
        userRole="admin"
        status={t("系统正常")}
        background="bg-gray-50"
        backUrl={user?.role === "teacher" ? "/teacher-workspace" : "/"}
        actions={
          <Button onClick={handleStartNew} className="h-9 gap-1.5">
            <Plus className="h-4 w-4" />
            {t("新建报告")}
          </Button>
        }
      >
        <Card>
          <CardContent className="p-4">
            {/* 工具栏：报告列表 / 回收站 + 筛选，一行 */}
            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex h-9 shrink-0 items-center rounded-md border border-gray-200 p-0.5">
                <button
                  type="button"
                  onClick={() => { setBinTab(false); setPage(1) }}
                  className={`h-8 rounded px-3 text-sm ${!binTab ? "bg-gray-900 text-white" : "text-gray-600 hover:bg-gray-100"}`}
                >
                  {t("报告列表")}
                </button>
                <button
                  type="button"
                  onClick={() => { setBinTab(true); setPage(1) }}
                  className={`h-8 rounded px-3 text-sm ${binTab ? "bg-gray-900 text-white" : "text-gray-600 hover:bg-gray-100"}`}
                >
                  {t("回收站")}
                </button>
              </div>
              <Select value={filterTeacher} onValueChange={(v) => { setFilterTeacher(v); setPage(1) }}>
                <SelectTrigger className="h-9 w-[160px]">
                  <SelectValue placeholder={t("全部教师")} />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="__all__">{t("全部教师")}</SelectItem>
                  {teachers.map((t: any) => (
                    <SelectItem key={t.id} value={t.id}>
                      {t.teacher_name || t.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Select value={filterGrade} onValueChange={(v) => { setFilterGrade(v); setPage(1) }}>
                <SelectTrigger className="h-9 w-[120px]">
                  <SelectValue placeholder={t("全部年级")} />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="__all__">{t("全部年级")}</SelectItem>
                  {GRADE_OPTIONS.map(g => (
                    <SelectItem key={g} value={g}>{t(g)}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <div className="relative">
                <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-gray-400" />
                <Input
                  value={search}
                  onChange={(e) => { setSearch(e.target.value); setPage(1) }}
                  placeholder={t("搜索教师 / 科目 / 日期")}
                  className="h-9 w-[200px] pl-8 text-sm"
                />
              </div>
              {(filterTeacher || filterGrade || search) && (
                <Button variant="ghost" size="sm" className="h-9" onClick={() => { setFilterTeacher(""); setFilterGrade(""); setSearch(""); setPage(1) }}>
                  {t("重置")}
                </Button>
              )}
            </div>

            {loading ? (
              <div className="mt-3 space-y-2">
                {Array.from({ length: 6 }).map((_, i) => (
                  <div key={i} className="h-11 rounded-md bg-gray-100 animate-pulse" />
                ))}
              </div>
            ) : reports.length === 0 ? (
              <p className="py-10 text-center text-sm text-gray-400">{t("暂无教学报告")}</p>
            ) : (
              <>
                {/* 桌面表格 */}
                <div className="hidden md:block mt-3 rounded-md border overflow-hidden">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>{t("科目")}</TableHead>
                        <TableHead className="w-24">{t("年级")}</TableHead>
                        <TableHead>{t("教师")}</TableHead>
                        <TableHead className="w-28">{t("日期")}</TableHead>
                        <TableHead className="w-40">{t("评估期间")}</TableHead>
                        <TableHead className="w-20">{t("状态")}</TableHead>
                        <TableHead className="w-12"></TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {reports.map((r: any) => (
                        <TableRow key={r.id} className="cursor-pointer" onClick={() => openReport(r)}>
                          <TableCell className="py-2 text-sm font-medium">{t(r.subject) || t("未指定科目")}</TableCell>
                          <TableCell className="py-2 text-sm text-gray-600 whitespace-nowrap">{t(r.grade) || t("未指定年级")}</TableCell>
                          <TableCell className="py-2 text-sm text-gray-600 truncate max-w-[180px]" title={r.teacher_name || ""}>{r.teacher_name || "—"}</TableCell>
                          <TableCell className="py-2 text-sm text-gray-600 whitespace-nowrap">{fmtDate(r.date)}</TableCell>
                          <TableCell className="py-2 text-sm text-gray-600 whitespace-nowrap">{periodLabel(r.assessment_period)}</TableCell>
                          <TableCell className={`py-2 text-xs whitespace-nowrap ${statusClass(r.status)}`}>{statusText(r.status)}</TableCell>
                          <TableCell className="py-2 text-right" onClick={(e) => e.stopPropagation()}>
                            <RowActions actions={rowActions(r)} />
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>

                {/* 手机：一条一份 */}
                <div className="md:hidden mt-3 rounded-md border divide-y">
                  {reports.map((r: any) => (
                    <div key={r.id} className="flex items-center justify-between gap-2 px-3 py-2.5">
                      <div className="min-w-0 flex-1 cursor-pointer" onClick={() => openReport(r)}>
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-medium truncate">{t(r.subject) || t("未指定科目")}</span>
                          <span className={`text-xs shrink-0 ${statusClass(r.status)}`}>{statusText(r.status)}</span>
                        </div>
                        <div className="mt-0.5 text-xs text-gray-500 truncate">
                          {[r.grade ? t(r.grade) : t("未指定年级"), r.teacher_name, fmtDate(r.date)].filter(Boolean).join(" · ")}
                        </div>
                        <div className="text-xs text-gray-500 truncate">{periodLabel(r.assessment_period)}</div>
                      </div>
                      <div className="shrink-0" onClick={(e) => e.stopPropagation()}>
                        <RowActions actions={rowActions(r)} />
                      </div>
                    </div>
                  ))}
                </div>
              </>
            )}

            {/* 数量 / 翻页常显 */}
            {!loading && (
              <div className="mt-3 flex items-center justify-between text-sm text-gray-500">
                <span>{t("共")} {totalItems} {t("份")}</span>
                {totalPages > 1 && (
                  <div className="flex items-center gap-1">
                    <Button size="sm" variant="outline" className="h-8" disabled={page <= 1} onClick={() => loadReports(page - 1)}>
                      {t("上一页")}
                    </Button>
                    <span className="px-2 text-xs text-gray-500">{page} / {totalPages}</span>
                    <Button size="sm" variant="outline" className="h-8" disabled={page >= totalPages} onClick={() => loadReports(page + 1)}>
                      {t("下一页")}
                    </Button>
                  </div>
                )}
              </div>
            )}
          </CardContent>
        </Card>
      </PageLayout>
    )
  }

  // ── Render: View/Edit/New Form ──
  // 删除单个已上传的附件（照片 / 文档）：把剩下的文件名 PATCH 回去
  const removeExistingAttachment = async (field: "photos" | "documents", idx: number) => {
    const rec: any = report
    if (!rec?.id) return
    // 现有文件名要从 _photos/_documents（URL）里取，state 里没有 raw 的 photos 字段
    const urls: string[] = ((rec[field === "photos" ? "_photos" : "_documents"] || []) as string[])
    const names = urls.map(u => decodeURIComponent(String(u).split("/").pop() || "")).filter(Boolean)
    if (!window.confirm(t("确定删除这个附件？"))) return
    const remaining = names.filter((_, i) => i !== idx)
    try {
      setSaving(true)
      // 必须用 JSON 传「要保留的文件名数组」：multipart 里塞字符串 PB 会当成新文件、把旧的连保留的一起清掉（实测会全删）
      const res = await fetch(`${API_BASE}/records/${rec.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ [field]: remaining }),
      })
      if (!res.ok) throw new Error(await res.text())
      const newUrls = remaining.map(f => `/api/pocketbase-proxy/api/files/teacher_teaching_reports/${rec.id}/${f}`)
      setReport(prev => ({
        ...(prev as any),
        [field]: remaining,
        [field === "photos" ? "_photos" : "_documents"]: newUrls,
      }))
      toast.success(t("已删除"))
    } catch (e: any) {
      toast.error(t("删除失败") + ": " + (e?.message || ""))
    } finally {
      setSaving(false)
    }
  }

  const isView = viewMode === "view"

  // 只读时字段直接用文字，不用灰框
  const readText = (v?: string) => (
    <p className="text-sm text-gray-800 whitespace-pre-line py-1">{v || "—"}</p>
  )

  const SectionTitle = ({ children }: { children: ReactNode }) => (
    <h3 className="mb-3 text-sm font-semibold text-gray-900">{children}</h3>
  )

  return (
    <PageLayout
      title={isView ? t("查看教学报告") : viewMode === "edit" ? t("编辑教学报告") : t("新建教学报告")}
      description={t("兼职老师教学进展和学生程度评估")}
      userRole="admin"
      status={t("系统正常")}
      background="bg-gray-50"
      backUrl={user?.role === "teacher" ? "/teacher-workspace" : "/"}
      onBack={() => setViewMode("list")}
      actions={
        <div className="flex gap-2">
          {isView ? (
            <>
              <Button variant="outline" onClick={() => window.print()} className="h-9 gap-1.5">
                <Printer className="h-4 w-4" />
                {t("打印 / 存 PDF")}
              </Button>
              <Button onClick={() => setViewMode("edit")} className="h-9 gap-1.5">
                <Edit className="h-4 w-4" />
                {t("编辑")}
              </Button>
            </>
          ) : (
            <>
              <Button variant="outline" onClick={() => handleSave("draft")} disabled={saving} className="h-9 gap-1.5">
                <Save className="h-4 w-4" />
                {t("保存草稿")}
              </Button>
              <Button onClick={() => handleSave("submitted")} disabled={saving} className="h-9 gap-1.5">
                <Send className="h-4 w-4" />
                {t("提交报告")}
              </Button>
            </>
          )}
        </div>
      }
    >
      <div className={isView ? "print-area" : ""}>
        {isView && (
          <p className="no-print mb-2 text-xs text-gray-500">
            {t("只读模式 —— 下面这些框点不动，要改请点右上角「编辑」。")}
          </p>
        )}
        <Card>
          <CardContent className="p-5 space-y-6">
            {/* 打印时才出表头，屏幕上页头已经有标题 */}
            <h2 className="hidden print:block text-center text-lg font-semibold">{t("教学进度与学生学习评估表")}</h2>

            {/* ── 评估期间 & 基本信息 ── */}
            <section>
              <SectionTitle>{t("评估期间 & 基本信息")}</SectionTitle>
              <div className="mb-3">
                {isView ? (
                  <p className="text-sm text-gray-800">{report.assessment_period ? periodLabel(report.assessment_period) : "—"}</p>
                ) : (
                  <div className="flex gap-x-6 gap-y-2 flex-wrap">
                    {ASSESSMENT_PERIODS.map(p => (
                      <label key={p.value} className="flex items-center gap-2">
                        <input
                          type="radio"
                          name="assessment_period"
                          value={p.value}
                          checked={report.assessment_period === p.value}
                          onChange={() => updateField("assessment_period", p.value)}
                          className="h-4 w-4"
                        />
                        <span className="text-sm">{t(p.label)}</span>
                      </label>
                    ))}
                  </div>
                )}
              </div>
              <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                <div>
                  <Label className="text-xs text-gray-500">{t("教师 Teacher")}</Label>
                  {isView ? (
                    <p className="mt-1 text-sm text-gray-900">{report.teacher_name || "—"}</p>
                  ) : (
                    <Select value={report.teacher_id || ""} onValueChange={selectTeacher}>
                      <SelectTrigger className="mt-1 h-9">
                        <SelectValue placeholder={t("选择教师...")} />
                      </SelectTrigger>
                      <SelectContent className="max-h-64 overflow-y-auto">
                        {(teachers || []).map((t: any) => (
                          <SelectItem key={t.id} value={t.id}>
                            {t.teacher_name || t.name || t.id}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  )}
                </div>
                <div>
                  <Label className="text-xs text-gray-500">{t("科目 Subject")}</Label>
                  {isView ? (
                    <p className="mt-1 text-sm text-gray-900">{t(report.subject) || "—"}</p>
                  ) : (
                    <Select value={report.subject || ""} onValueChange={v => updateField("subject", v)}>
                      <SelectTrigger className="mt-1 h-9">
                        <SelectValue placeholder={t("选择科目...")} />
                      </SelectTrigger>
                      <SelectContent className="max-h-64 overflow-y-auto">
                        {SUBJECT_OPTIONS.map(s => (
                          <SelectItem key={s} value={s}>{t(s)}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  )}
                </div>
                <div>
                  <Label className="text-xs text-gray-500">{t("年级 Grade")}</Label>
                  {isView ? (
                    <p className="mt-1 text-sm text-gray-900">{t(report.grade) || "—"}</p>
                  ) : (
                    <Select value={report.grade || ""} onValueChange={v => updateField("grade", v)}>
                      <SelectTrigger className="mt-1 h-9">
                        <SelectValue placeholder={t("选择年级...")} />
                      </SelectTrigger>
                      <SelectContent className="max-h-64 overflow-y-auto">
                        {GRADE_OPTIONS.map(g => (
                          <SelectItem key={g} value={g}>{t(g)}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  )}
                </div>
                <div>
                  <Label className="text-xs text-gray-500">{t("填写日期 Date")}</Label>
                  {isView ? (
                    <p className="mt-1 text-sm text-gray-900">{fmtDate(report.date)}</p>
                  ) : (
                    <Input
                      type="date"
                      value={report.date}
                      onChange={e => updateField("date", e.target.value)}
                      className="mt-1 h-9"
                    />
                  )}
                </div>
              </div>
            </section>

            {/* ── 教学进度 ── */}
            <section className="border-t pt-5">
              <SectionTitle>{t("教学进度 Teaching Progress")}</SectionTitle>
              <div className="space-y-3">
                <div>
                  <Label>{t("本阶段已完成的教学内容")}</Label>
                  {isView ? readText(report.teaching_content) : (
                    <Textarea
                      value={report.teaching_content}
                      onChange={e => updateField("teaching_content", e.target.value)}
                      placeholder={t("教材 / 单元 / 章节，每行一个")}
                      rows={4}
                      className="mt-1"
                    />
                  )}
                </div>
                <div>
                  <Label className="mb-2 block">{t("目前教学进度")}</Label>
                  {isView ? (
                    <p className="text-sm text-gray-800">
                      {report.progress_status
                        ? t(PROGRESS_STATUSES.find(p => p.value === report.progress_status)?.label || report.progress_status)
                        : "—"}
                    </p>
                  ) : (
                    <div className="flex gap-x-6 gap-y-2 flex-wrap">
                      {PROGRESS_STATUSES.map(p => (
                        <label key={p.value} className="flex items-center gap-2">
                          <input
                            type="radio"
                            name="progress_status"
                            value={p.value}
                            checked={report.progress_status === p.value}
                            onChange={() => updateField("progress_status", p.value)}
                            className="h-4 w-4"
                          />
                          <span className="text-sm">{t(p.label)}</span>
                        </label>
                      ))}
                    </div>
                  )}
                </div>
                <div>
                  <Label>{t("原因 Reason")}</Label>
                  {isView ? readText(report.progress_reason) : (
                    <Textarea
                      value={report.progress_reason}
                      onChange={e => updateField("progress_reason", e.target.value)}
                      rows={2}
                      className="mt-1"
                    />
                  )}
                </div>
              </div>
            </section>

            {/* ── 学生程度分析（打分 + 分类 + 评语合成一张表） ── */}
            <section className="border-t pt-5">
              <SectionTitle>{t("学生程度分析 Student Performance Analysis")}</SectionTitle>

              {/* 选学生：下拉按年级分组排序；批量添加 = 年级打勾 + 单个打勾 */}
              {!isView && (() => {
                const notAdded = (list: any[]) => list.filter((s: any) =>
                  !report.student_performances.some(p => p.student_name === (s.name || s.student_name)))
                const gradeOf = (s: any) => toGradeDisplay(s.grade) || t("未填年级")
                const allStudents = notAdded(centerStudents).slice().sort((a: any, b: any) => {
                  const d = gradeRank(gradeOf(a)) - gradeRank(gradeOf(b))
                  return d !== 0 ? d : String(a.name || a.student_name || "").localeCompare(String(b.name || b.student_name || ""))
                })
                const groups = Array.from(new Set(allStudents.map((s: any) => gradeOf(s))))
                  .sort((a: string, b: string) => gradeRank(a) - gradeRank(b))
                  .map((g: string) => ({ grade: g, students: allStudents.filter((s: any) => gradeOf(s) === g) }))
                const pendingIds = new Set(bulkPending.map(x => x.id))
                const toggleOne = (s: any) => setBulkPending(prev =>
                  prev.some(x => x.id === s.id) ? prev.filter(x => x.id !== s.id) : [...prev, s])
                const toggleGrade = (gStu: any[]) => setBulkPending(prev => {
                  const allIn = gStu.every(s => prev.some(x => x.id === s.id))
                  return allIn ? prev.filter(x => !gStu.some(s => s.id === x.id)) : [...prev, ...gStu.filter(s => !prev.some(x => x.id === s.id))]
                })
                return (
                  <div className="space-y-3 mb-3">
                    <div className="flex gap-2 flex-wrap items-center">
                      <Select value="" onValueChange={addStudentToPerformance}>
                        <SelectTrigger className="h-9 w-full sm:w-[260px]">
                          <SelectValue placeholder={`${t("选择学生添加...")}（${t("全部")} ${allStudents.length} ${t("人")}）`} />
                        </SelectTrigger>
                        <SelectContent className="max-h-80 overflow-y-auto">
                          {allStudents.length === 0 ? (
                            <div className="px-2 py-4 text-center text-sm text-gray-400">{t("没有可添加的学生")}</div>
                          ) : (
                            groups.map(g => (
                              <SelectGroup key={g.grade}>
                                <SelectLabel>{`${g.grade} — ${g.students.length} ${t("人")}`}</SelectLabel>
                                {g.students.map((s: any) => (
                                  <SelectItem key={s.id} value={s.id}>{s.name || s.student_name}</SelectItem>
                                ))}
                              </SelectGroup>
                            ))
                          )}
                        </SelectContent>
                      </Select>

                      <Button type="button" size="sm" variant={bulkOpen ? "default" : "outline"} className="h-9"
                        onClick={() => { setBulkOpen(!bulkOpen); setBulkPending([]) }}>
                        <Layers className="h-4 w-4 mr-1" />
                        {t("批量添加")}
                      </Button>

                      <span className="text-xs text-gray-500">
                        {`${t("名单已有")} ${report.student_performances.length} ${t("人")}`}
                      </span>
                      {report.student_performances.length > 0 && (
                        <button type="button" onClick={clearPerformances} className="text-xs text-gray-400 hover:text-red-600">
                          {t("清空名单")}
                        </button>
                      )}
                    </div>

                    {bulkOpen && (
                      <div className="rounded-md border bg-gray-50 p-3 space-y-2">
                        <div className="flex items-center justify-between gap-2 flex-wrap">
                          <span className="text-xs text-gray-600">{t("打勾选择（点年级＝整级，点名字＝单人）")}</span>
                          <div className="flex items-center gap-2">
                            <Button type="button" size="sm" variant="outline" className="h-7 text-xs bg-white"
                              onClick={() => setBulkPending(bulkPending.length === allStudents.length ? [] : allStudents.slice())}>
                              {bulkPending.length === allStudents.length && allStudents.length > 0 ? t("全不选") : t("全选")}
                            </Button>
                            <button type="button" className="text-xs text-gray-500 hover:text-gray-800" onClick={() => { setBulkOpen(false); setBulkPending([]) }}>
                              <X className="h-3 w-3 inline mr-0.5" />{t("关闭")}
                            </button>
                          </div>
                        </div>

                        <div className="max-h-80 overflow-y-auto rounded border bg-white">
                          {groups.length === 0 && <p className="px-3 py-4 text-xs text-gray-500">{t("没有可添加的学生")}</p>}
                          {groups.map(g => {
                            const selCount = g.students.filter(s => pendingIds.has(s.id)).length
                            const allIn = selCount === g.students.length && g.students.length > 0
                            return (
                              <div key={g.grade}>
                                <div className="flex items-center gap-2 border-b bg-gray-50 px-2 py-1.5">
                                  <Checkbox
                                    checked={allIn ? true : selCount > 0 ? "indeterminate" : false}
                                    onCheckedChange={() => toggleGrade(g.students)}
                                  />
                                  <span className="text-xs font-semibold text-gray-800">{t(g.grade)}</span>
                                  <span className="text-[11px] text-gray-500">
                                    {selCount > 0 ? `${selCount}/` : ""}{g.students.length} {t("人")}
                                  </span>
                                </div>
                                {g.students.map((s: any) => (
                                  <label key={s.id} className="flex items-center gap-2 border-b border-gray-50 px-2 py-1 text-xs hover:bg-gray-50 cursor-pointer">
                                    <Checkbox checked={pendingIds.has(s.id)} onCheckedChange={() => toggleOne(s)} />
                                    <span className="flex-1 truncate">{s.name || s.student_name}</span>
                                    <span className="text-[11px] text-gray-400 shrink-0">{t(g.grade)}</span>
                                  </label>
                                ))}
                              </div>
                            )
                          })}
                        </div>

                        <div className="flex items-center gap-2 flex-wrap">
                          <Button type="button" size="sm" disabled={bulkPending.length === 0}
                            onClick={() => { addAllStudentsToPerformance(bulkPending); setBulkPending([]); setBulkOpen(false) }}>
                            {`${t("加入名单")} ${bulkPending.length} ${t("人")}`}
                          </Button>
                          {bulkPending.length > 0 && (
                            <button type="button" className="text-xs text-gray-500 hover:text-gray-800" onClick={() => setBulkPending([])}>
                              {t("清空选择")}
                            </button>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                )
              })()}

              {report.student_performances.length === 0 ? (
                <p className="py-4 text-center text-sm text-gray-400">{t("尚未添加学生")}</p>
              ) : (
                <div className="overflow-x-auto rounded-md border">
                  <Table className="min-w-[900px]">
                    <TableHeader>
                      <TableRow>
                        <TableHead className="w-10">No</TableHead>
                        <TableHead>{t("姓名")}</TableHead>
                        <TableHead className="w-16">{t("年级")}</TableHead>
                        {PERFORMANCE_COLUMNS.map(col => (
                          <TableHead key={col.key} className="text-center">{t(col.label)}</TableHead>
                        ))}
                        <TableHead className="text-center w-24">{t("程度分类")}</TableHead>
                        <TableHead className="min-w-[220px]">{t("评语（自动进学生报告）")}</TableHead>
                        {!isView && <TableHead className="w-8"></TableHead>}
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {report.student_performances.map((perf, idx) => (
                        <TableRow key={idx}>
                          <TableCell className="text-sm text-gray-500">{idx + 1}</TableCell>
                          <TableCell className="py-2 text-sm font-medium">{perf.student_name}</TableCell>
                          <TableCell className="text-sm text-gray-500 whitespace-nowrap">{perf.student_grade}</TableCell>
                          {PERFORMANCE_COLUMNS.map(col => (
                            <TableCell key={col.key} className="text-center py-2">
                              {isView ? (
                                perf[col.key] ? (
                                  <span className={`text-xs ${perf[col.key] === "待改善" ? "text-red-600" : "text-gray-700"}`}>
                                    {t(perf[col.key])}
                                  </span>
                                ) : (
                                  <span className="text-xs text-gray-300">—</span>
                                )
                              ) : (
                                <Select
                                  value={perf[col.key] || undefined}
                                  onValueChange={v => updatePerformance(idx, col.key, v)}
                                >
                                  <SelectTrigger className="w-[84px] h-8 text-xs">
                                    <SelectValue placeholder="—" />
                                  </SelectTrigger>
                                  <SelectContent>
                                    {RATING_OPTIONS.map(r => (
                                      <SelectItem key={r} value={r}>{t(r)}</SelectItem>
                                    ))}
                                  </SelectContent>
                                </Select>
                              )}
                            </TableCell>
                          ))}
                          <TableCell className="text-center py-2">
                            {isView ? (
                              analysisLevels[idx] === "excellent" ? (
                                <span className="text-xs text-gray-700">{t("掌握良好")}</span>
                              ) : analysisLevels[idx] === "attention" ? (
                                <span className="text-xs text-red-600">{t("需关注")}</span>
                              ) : (
                                <span className="text-xs text-gray-300">—</span>
                              )
                            ) : (
                              <div className="flex gap-2 justify-center">
                                <button
                                  type="button"
                                  onClick={() => setAnalysisForStudent(idx, "excellent")}
                                  className={`text-xs ${analysisLevels[idx] === "excellent" ? "font-semibold text-gray-900" : "text-gray-400 hover:text-gray-700"}`}
                                >
                                  {t("优秀")}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setAnalysisForStudent(idx, "attention")}
                                  className={`text-xs ${analysisLevels[idx] === "attention" ? "font-semibold text-red-600" : "text-gray-400 hover:text-gray-700"}`}
                                >
                                  {t("关注")}
                                </button>
                              </div>
                            )}
                          </TableCell>
                          <TableCell className="py-2 align-top">
                            {isView ? (
                              perf.comment ? (
                                <p className="whitespace-pre-line text-xs text-gray-700">{perf.comment}</p>
                              ) : (
                                <span className="text-xs text-gray-300">—</span>
                              )
                            ) : (
                              <Textarea
                                rows={2}
                                value={perf.comment || ""}
                                onChange={e => updatePerformance(idx, "comment", e.target.value)}
                                placeholder={t("写一句评语，提交后自动写进该学期学生报告")}
                                className="min-h-[48px] w-[220px] text-xs"
                              />
                            )}
                          </TableCell>
                          {!isView && (
                            <TableCell className="py-2">
                              <Button size="sm" variant="ghost" className="h-7 w-7 p-0" onClick={() => removePerformance(idx)}>
                                <Trash2 className="h-3.5 w-3.5 text-gray-400" />
                              </Button>
                            </TableCell>
                          )}
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              )}

              {/* 学生普遍遇到的问题 */}
              <div className="mt-4">
                <Label className="mb-2 block font-medium">{t("学生普遍遇到的问题")}</Label>
                {isView ? (
                  <p className="text-sm text-gray-800">
                    {[...report.common_problems, report.other_problem].filter(Boolean).join("、") || "—"}
                  </p>
                ) : (
                  <>
                    <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
                      {PROBLEM_OPTIONS.map(problem => (
                        <label key={problem} className="flex items-center gap-2">
                          <Checkbox
                            checked={report.common_problems.includes(problem)}
                            onCheckedChange={() => toggleArrayField("common_problems", problem)}
                          />
                          <span className="text-sm">{t(problem)}</span>
                        </label>
                      ))}
                    </div>
                    <div className="mt-2 flex items-center gap-2">
                      <span className="text-sm text-gray-500">{t("其他：")}</span>
                      <Input
                        value={report.other_problem}
                        onChange={e => updateField("other_problem", e.target.value)}
                        className="max-w-xs h-9"
                      />
                    </div>
                  </>
                )}
              </div>
            </section>

            {/* ── 本阶段教学总结 ── */}
            <section className="border-t pt-5">
              <SectionTitle>{t("本阶段教学总结 Teacher&apos;s Summary")}</SectionTitle>
              <div className="space-y-3">
                <div>
                  <Label>{t("最大进步")}</Label>
                  {isView ? readText(report.biggest_progress) : (
                    <Textarea value={report.biggest_progress} onChange={e => updateField("biggest_progress", e.target.value)} rows={3} className="mt-1" />
                  )}
                </div>
                <div>
                  <Label>{t("主要挑战")}</Label>
                  {isView ? readText(report.main_challenge) : (
                    <Textarea value={report.main_challenge} onChange={e => updateField("main_challenge", e.target.value)} rows={3} className="mt-1" />
                  )}
                </div>
                <div>
                  <Label>{t("教学成效")}</Label>
                  {isView ? readText(report.teaching_effectiveness) : (
                    <Textarea value={report.teaching_effectiveness} onChange={e => updateField("teaching_effectiveness", e.target.value)} rows={3} className="mt-1" />
                  )}
                </div>
              </div>
            </section>

            {/* ── 下一阶段教学计划 ── */}
            <section className="border-t pt-5">
              <SectionTitle>{t("下一阶段教学计划 Next Teaching Plan")}</SectionTitle>
              {isView ? (
                <p className="text-sm text-gray-800">
                  {[...report.next_plan_options, report.next_plan_other].filter(Boolean).join("、") || "—"}
                </p>
              ) : (
                <>
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-2">
                    {PLAN_OPTIONS.map(plan => (
                      <label key={plan} className="flex items-center gap-2">
                        <Checkbox
                          checked={report.next_plan_options.includes(plan)}
                          onCheckedChange={() => toggleArrayField("next_plan_options", plan)}
                        />
                        <span className="text-sm">{t(plan)}</span>
                      </label>
                    ))}
                  </div>
                  <div className="mt-2 flex items-center gap-2">
                    <span className="text-sm text-gray-500">{t("其他：")}</span>
                    <Input
                      value={report.next_plan_other}
                      onChange={e => updateField("next_plan_other", e.target.value)}
                      className="max-w-xs h-9"
                    />
                  </div>
                </>
              )}
            </section>

            {/* ── 需要中心协助事项 ── */}
            <section className="border-t pt-5">
              <SectionTitle>{t("需要中心协助事项 (如有)")}</SectionTitle>
              {isView ? readText(report.assistance_needed) : (
                <Textarea
                  value={report.assistance_needed}
                  onChange={e => updateField("assistance_needed", e.target.value)}
                  rows={3}
                  placeholder={t("需要中心协助的事项...")}
                />
              )}
            </section>

            {/* ── 签名 ── */}
            <section className="border-t pt-5">
              <SectionTitle>{t("签名")}</SectionTitle>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div>
                  <Label className="text-xs text-gray-500">{t("教师签名")}</Label>
                  {isView ? (
                    <p className="mt-1 text-sm text-gray-900">{report.teacher_signature || "—"}</p>
                  ) : (
                    <Input
                      value={report.teacher_signature}
                      onChange={e => updateField("teacher_signature", e.target.value)}
                      placeholder={t("教师签名")}
                      className="mt-1 h-9"
                    />
                  )}
                </div>
                <div>
                  <Label className="text-xs text-gray-500">{t("审核")}</Label>
                  {isView ? (
                    <p className="mt-1 text-sm text-gray-900">{report.reviewer || "—"}</p>
                  ) : (
                    <Input
                      value={report.reviewer}
                      onChange={e => updateField("reviewer", e.target.value)}
                      placeholder={t("审核人")}
                      className="mt-1 h-9"
                    />
                  )}
                </div>
              </div>
            </section>

            {/* ── 照片 & 文档 ── */}
            <section className="border-t pt-5">
              <SectionTitle>{t("照片 & 文档")}</SectionTitle>
              <div className="space-y-4">
                {/* 照片 */}
                <div>
                  <Label className="mb-2 block">{t("照片（课堂活动、学生作业等）")}</Label>
                  {isView ? (
                    <div className="flex gap-3 flex-wrap">
                      {((report as any)._photos || []).length ? (report as any)._photos.map((url: string, i: number) => (
                        <div key={i} className="flex flex-col items-center gap-1">
                          <a href={url} target="_blank" rel="noopener noreferrer">
                            <img src={url} alt={`photo-${i}`} className="h-20 w-20 object-cover rounded border" />
                          </a>
                          <button
                            type="button"
                            onClick={() => removeExistingAttachment("photos", i)}
                            disabled={saving}
                            className="text-[11px] text-gray-400 hover:text-red-600 disabled:opacity-50"
                          >
                            {t("删除")}
                          </button>
                        </div>
                      )) : <span className="text-sm text-gray-400">{t("无照片")}</span>}
                    </div>
                  ) : (
                    <>
                      <Input
                        type="file"
                        accept="image/*"
                        multiple
                        onChange={(e) => {
                          const files = Array.from(e.target.files || [])
                          setPhotoFiles(prev => [...prev, ...files])
                        }}
                      />
                      {photoFiles.length > 0 && (
                        <div className="flex gap-2 flex-wrap mt-2">
                          {photoFiles.map((f, i) => (
                            <div key={i} className="relative group">
                              <img
                                src={URL.createObjectURL(f)}
                                alt={f.name}
                                className="h-16 w-16 object-cover rounded border"
                              />
                              <button
                                onClick={() => setPhotoFiles(prev => prev.filter((_, j) => j !== i))}
                                className="absolute -top-1 -right-1 bg-gray-900 text-white rounded-full w-5 h-5 text-xs flex items-center justify-center"
                              >
                                ×
                              </button>
                              <span className="text-[10px] text-gray-500 truncate block w-16">{f.name}</span>
                            </div>
                          ))}
                        </div>
                      )}
                      {((report as any)._photos || []).length > 0 && (
                        <div className="mt-2">
                          <p className="text-xs text-gray-500 mb-1">{t("已有 ")} {(report as any)._photos.length} {t(" 张照片，点「删除」可移除")}</p>
                          <div className="flex gap-3 flex-wrap">
                            {(report as any)._photos.map((url: string, i: number) => (
                              <div key={i} className="flex flex-col items-center gap-1">
                                <img src={url} alt={`saved-photo-${i}`} className="h-16 w-16 object-cover rounded border" />
                                <button
                                  type="button"
                                  onClick={() => removeExistingAttachment("photos", i)}
                                  disabled={saving}
                                  className="text-[11px] text-gray-400 hover:text-red-600 disabled:opacity-50"
                                >
                                  {t("删除")}
                                </button>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                    </>
                  )}
                </div>

                {/* 文档 */}
                <div className="border-t pt-4">
                  <Label className="mb-2 block">{t("文档（教案、习题等）")}</Label>
                  {isView ? (
                    <div className="flex flex-col gap-1">
                      {((report as any)._documents || []).length ? (report as any)._documents.map((url: string, i: number) => (
                        <div key={i} className="flex items-center gap-2 text-sm">
                          <FileText className="h-4 w-4 text-gray-400 shrink-0" />
                          <a href={url} target="_blank" rel="noopener noreferrer" className="text-gray-800 hover:underline truncate">
                            {decodeURIComponent(url.split('/').pop()?.split('_').slice(1).join('_') || `${t("文档")}${i+1}`)}
                          </a>
                          <button
                            type="button"
                            onClick={() => removeExistingAttachment("documents", i)}
                            disabled={saving}
                            className="text-[11px] text-gray-400 hover:text-red-600 disabled:opacity-50 shrink-0"
                          >
                            {t("删除")}
                          </button>
                        </div>
                      )) : <span className="text-sm text-gray-400">{t("无文档")}</span>}
                    </div>
                  ) : (
                    <>
                      <Input
                        type="file"
                        accept=".pdf,.doc,.docx,.txt"
                        multiple
                        onChange={(e) => {
                          const files = Array.from(e.target.files || [])
                          setDocFiles(prev => [...prev, ...files])
                        }}
                      />
                      {docFiles.length > 0 && (
                        <div className="space-y-1 mt-2">
                          {docFiles.map((f, i) => (
                            <div key={i} className="flex items-center gap-2 text-sm">
                              <FileText className="h-4 w-4 text-gray-400" />
                              <span className="truncate">{f.name}</span>
                              <button
                                onClick={() => setDocFiles(prev => prev.filter((_, j) => j !== i))}
                                className="text-xs text-gray-400 hover:text-red-600"
                              >
                                {t("移除")}
                              </button>
                            </div>
                          ))}
                        </div>
                      )}
                      {((report as any)._documents || []).length > 0 && (
                        <div className="mt-2 space-y-1">
                          <p className="text-xs text-gray-500">{t("已有 ")} {(report as any)._documents.length} {t(" 份文档，点「删除」可移除")}</p>
                          {(report as any)._documents.map((url: string, i: number) => (
                            <div key={i} className="flex items-center gap-2 text-sm">
                              <FileText className="h-4 w-4 text-gray-400 shrink-0" />
                              <span className="truncate max-w-[280px]">
                                {decodeURIComponent(url.split('/').pop()?.split('_').slice(1).join('_') || `${t("文档")}${i+1}`)}
                              </span>
                              <button
                                type="button"
                                onClick={() => removeExistingAttachment("documents", i)}
                                disabled={saving}
                                className="text-xs text-gray-400 hover:text-red-600 disabled:opacity-50 shrink-0"
                              >
                                {t("删除")}
                              </button>
                            </div>
                          ))}
                        </div>
                      )}
                    </>
                  )}
                </div>
              </div>
            </section>
          </CardContent>
        </Card>

        {/* 长表单底部再给一组保存按钮 */}
        {!isView && (
          <div className="flex justify-end gap-2 mt-4 pb-8">
            <Button variant="outline" onClick={() => handleSave("draft")} disabled={saving} className="h-9 gap-1.5">
              <Save className="h-4 w-4" />
              {t("保存草稿")}
            </Button>
            <Button onClick={() => handleSave("submitted")} disabled={saving} className="h-9 gap-1.5">
              <Send className="h-4 w-4" />
              {t("提交报告")}
            </Button>
          </div>
        )}
      </div>
    </PageLayout>
  )
}
