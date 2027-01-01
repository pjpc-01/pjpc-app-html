"use client"

import { useState, useCallback, useEffect, useMemo } from "react"
import { Card, CardContent } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { useLanguage } from "@/contexts/language-context"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Textarea } from "@/components/ui/textarea"
import { Slider } from "@/components/ui/slider"
import { Plus } from "lucide-react"
import { RowActions } from "@/components/ui/row-actions"

import { useAuth } from "@/contexts/pocketbase-auth-context"
import { formatDate } from "@/lib/utils"
import { toast } from "sonner"

// Types
interface TeacherPerformanceEvaluation {
  id: string
  teacher_id: string
  evaluation_period: string
  year: number
  quarter: number
  evaluator_id: string
  teaching_quality: number
  student_satisfaction: number
  attendance_score: number
  punctuality_score: number
  teamwork_score: number
  communication_score: number
  overall_score: number
  strengths: string[]
  areas_for_improvement: string[]
  goals_next_period: string[]
  recommendations: string[]
  status: 'draft' | 'submitted' | 'reviewed' | 'finalized'
  evaluation_date: string
  review_date?: string
  notes?: string
  expand?: {
    teacher_id: {
      name: string
      email: string
    }
    evaluator_id: {
      name: string
      email: string
    }
  }
}

interface Teacher {
  id: string
  name: string
  email: string
  department?: string
  position?: string
}

// 6 项评分：查看与编辑共用
const SCORE_FIELDS = [
  ['teaching_quality', '教学质量'],
  ['student_satisfaction', '学生满意度'],
  ['attendance_score', '出勤情况'],
  ['punctuality_score', '守时情况'],
  ['teamwork_score', '团队合作'],
  ['communication_score', '沟通能力'],
] as const

const fmtDate = (d: any) => (d ? formatDate(d) : '—')

export default function TeacherPerformanceManagement() {
  const { t } = useLanguage()
  const { userProfile } = useAuth()

  // State
  const [teachers, setTeachers] = useState<Teacher[]>([])
  const [evaluations, setEvaluations] = useState<TeacherPerformanceEvaluation[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  // Dialog states
  const [evaluationDialogOpen, setEvaluationDialogOpen] = useState(false)
  const [editingEvaluation, setEditingEvaluation] = useState<TeacherPerformanceEvaluation | null>(null)
  const [viewingEvaluation, setViewingEvaluation] = useState<TeacherPerformanceEvaluation | null>(null)

  // Form states
  const [evaluationForm, setEvaluationForm] = useState({
    teacher_id: '',
    evaluation_period: '',
    year: new Date().getFullYear(),
    quarter: 1,
    teaching_quality: 5,
    student_satisfaction: 5,
    attendance_score: 5,
    punctuality_score: 5,
    teamwork_score: 5,
    communication_score: 5,
    strengths: [] as string[],
    areas_for_improvement: [] as string[],
    goals_next_period: [] as string[],
    recommendations: [] as string[],
    notes: ''
  })

  // Filters
  const [filters, setFilters] = useState({
    teacher_id: '',
    year: new Date().getFullYear(),
    quarter: '',
    status: ''
  })

  // 数据获取
  const fetchTeachers = useCallback(async () => {
    try {
      const response = await fetch('/api/teachers')
      const result = await response.json()
      // API returns: { success: true, data: [...teachers], total: N }
      if (result.success && result.data && Array.isArray(result.data)) {
        setTeachers(result.data)
      } else {
        console.error('获取教师列表失败:', result.error || '数据格式错误')
        setTeachers([])
      }
    } catch (error) {
      console.error('获取教师列表失败:', error)
      setTeachers([])
    }
  }, [])

  const fetchEvaluations = useCallback(async () => {
    try {
      const params = new URLSearchParams()
      if (filters.teacher_id && filters.teacher_id !== 'all') params.append('teacher_id', filters.teacher_id)
      if (filters.year) params.append('year', filters.year.toString())
      if (filters.quarter && filters.quarter !== 'all') params.append('quarter', filters.quarter)
      if (filters.status && filters.status !== 'all') params.append('status', filters.status)

      params.append('limit', '200')
      const response = await fetch(`/api/teacher-performance?${params}`)
      const result = await response.json()
      if (result.success) {
        setEvaluations(result.data)
      }
    } catch (error) {
      console.error('获取绩效评估失败:', error)
      setError(t("获取绩效评估失败"))
    }
  }, [filters])

  useEffect(() => {
    const loadData = async () => {
      setLoading(true)
      await Promise.all([
        fetchTeachers(),
        fetchEvaluations()
      ])
      setLoading(false)
    }
    loadData()
  }, [fetchTeachers, fetchEvaluations])

  // 计算总分
  const calculateOverallScore = useCallback((scores: {
    teaching_quality: number
    student_satisfaction: number
    attendance_score: number
    punctuality_score: number
    teamwork_score: number
    communication_score: number
  }) => {
    return Math.round(
      (scores.teaching_quality + scores.student_satisfaction + scores.attendance_score +
       scores.punctuality_score + scores.teamwork_score + scores.communication_score) / 6
    )
  }, [])

  const resetForm = () => {
    setEvaluationForm({
      teacher_id: '',
      evaluation_period: '',
      year: new Date().getFullYear(),
      quarter: 1,
      teaching_quality: 5,
      student_satisfaction: 5,
      attendance_score: 5,
      punctuality_score: 5,
      teamwork_score: 5,
      communication_score: 5,
      strengths: [],
      areas_for_improvement: [],
      goals_next_period: [],
      recommendations: [],
      notes: ''
    })
  }

  // 处理绩效评估表单
  const handleEvaluationSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    try {
      const overallScore = calculateOverallScore({
        teaching_quality: evaluationForm.teaching_quality,
        student_satisfaction: evaluationForm.student_satisfaction,
        attendance_score: evaluationForm.attendance_score,
        punctuality_score: evaluationForm.punctuality_score,
        teamwork_score: evaluationForm.teamwork_score,
        communication_score: evaluationForm.communication_score
      })

      const isEdit = !!editingEvaluation?.id
      const response = await fetch('/api/teacher-performance', {
        method: isEdit ? 'PUT' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(isEdit
          ? { id: editingEvaluation!.id, ...evaluationForm, overall_score: overallScore }
          : { ...evaluationForm, evaluator_id: userProfile?.id, overall_score: overallScore })
      })

      const result = await response.json()
      if (result.success) {
        setEvaluationDialogOpen(false)
        setEditingEvaluation(null)
        resetForm()
        fetchEvaluations()
      } else {
        setError(result.error)
      }
    } catch (error) {
      setError(t("创建绩效评估失败"))
    }
  }

  const openEdit = (evaluation: TeacherPerformanceEvaluation) => {
    setEditingEvaluation(evaluation)
    setEvaluationForm({
      teacher_id: evaluation.teacher_id,
      evaluation_period: evaluation.evaluation_period,
      year: evaluation.year,
      quarter: evaluation.quarter,
      teaching_quality: evaluation.teaching_quality,
      student_satisfaction: evaluation.student_satisfaction,
      attendance_score: evaluation.attendance_score,
      punctuality_score: evaluation.punctuality_score,
      teamwork_score: evaluation.teamwork_score,
      communication_score: evaluation.communication_score,
      strengths: evaluation.strengths || [],
      areas_for_improvement: evaluation.areas_for_improvement || [],
      goals_next_period: evaluation.goals_next_period || [],
      recommendations: evaluation.recommendations || [],
      notes: evaluation.notes || ''
    })
    setEvaluationDialogOpen(true)
  }

  // 状态流转：草稿 → 已提交 → 已审核 → 已确认
  const NEXT_STATUS: Record<string, string> = { draft: 'submitted', submitted: 'reviewed', reviewed: 'finalized' }
  const STATUS_ACTION_LABEL: Record<string, string> = { draft: '提交', submitted: '审核', reviewed: '确认' }

  const handleAdvanceStatus = async (evaluation: TeacherPerformanceEvaluation) => {
    const next = NEXT_STATUS[evaluation.status]
    if (!next) return
    try {
      const response = await fetch('/api/teacher-performance', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: evaluation.id, status: next }),
      })
      const result = await response.json()
      if (result.success) {
        toast.success(`${t("状态已更新为")}${t(getStatusName(next))}`)
        fetchEvaluations()
        if (viewingEvaluation?.id === evaluation.id) {
          setViewingEvaluation({ ...evaluation, ...result.data })
        }
      } else {
        toast.error(result.error || t("状态更新失败"))
      }
    } catch {
      toast.error(t("状态更新失败"))
    }
  }

  // 删除绩效评估
  const handleDeleteEvaluation = async (evaluationId: string) => {
    if (!confirm(t("确定要删除这条绩效评估记录吗？此操作不可恢复。"))) return
    try {
      const response = await fetch(`/api/teacher-performance?id=${evaluationId}`, {
        method: 'DELETE'
      })
      const result = await response.json()
      if (result.success) {
        toast.success(t("删除成功"))
        fetchEvaluations()
      } else {
        toast.error(t("删除失败"), { description: result.error })
      }
    } catch (error) {
      toast.error(t("删除失败"), { description: "网络错误，请重试" })
    }
  }

  // 统计数据
  const stats = useMemo(() => {
    const totalEvaluations = evaluations.length
    const submittedEvaluations = evaluations.filter(evaluation => evaluation.status === 'submitted').length
    const finalizedEvaluations = evaluations.filter(evaluation => evaluation.status === 'finalized').length

    const averageScore = totalEvaluations > 0
      ? evaluations.reduce((sum, evaluation) => sum + evaluation.overall_score, 0) / totalEvaluations
      : 0

    return {
      totalEvaluations,
      submittedEvaluations,
      finalizedEvaluations,
      averageScore
    }
  }, [evaluations])

  // 状态中文名称
  const getStatusName = (status: string) => {
    const statusMap: Record<string, string> = {
      'draft': '草稿',
      'submitted': '已提交',
      'reviewed': '已审核',
      'finalized': '已确认'
    }
    return statusMap[status] || status
  }

  // 草稿标琥珀，其余普通文字
  const statusClass = (status: string) => (status === 'draft' ? 'text-amber-700' : 'text-gray-500')

  // 评分等级（只有需加强标红）
  const getScoreLevel = (score: number) => {
    if (score >= 9) return '优秀'
    if (score >= 7) return '良好'
    if (score >= 5) return '一般'
    return '需加强'
  }
  const levelClass = (score: number) => (score >= 5 ? 'text-gray-500' : 'text-red-600')

  const hasFilter = !!(filters.teacher_id || filters.quarter || filters.status)

  const rowActions = (evaluation: TeacherPerformanceEvaluation) => [
    { label: t("查看"), onClick: () => setViewingEvaluation(evaluation) },
    { label: t("编辑"), onClick: () => openEdit(evaluation) },
    NEXT_STATUS[evaluation.status]
      ? { label: t(STATUS_ACTION_LABEL[evaluation.status]), onClick: () => handleAdvanceStatus(evaluation) }
      : null,
    { label: t("删除"), destructive: true, onClick: () => handleDeleteEvaluation(evaluation.id) },
  ]

  return (
    <div className="space-y-4">
      <Card>
        <CardContent className="p-4">
          {/* 汇总 + 新建 */}
          <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
            <div className="text-sm text-gray-600">
              {t("总评估数")}
              <span className="ml-1.5 text-base font-semibold text-gray-900 tabular-nums">{stats.totalEvaluations}</span>
            </div>
            <div className="text-sm text-gray-600">
              {t("平均评分")}
              <span className="ml-1.5 text-base font-semibold text-gray-900 tabular-nums">{stats.averageScore.toFixed(1)}</span>
            </div>
            <div className="text-sm text-gray-600">
              {t('admin.pending_review')}
              <span className={`ml-1.5 text-base font-semibold tabular-nums ${stats.submittedEvaluations > 0 ? 'text-amber-700' : 'text-gray-900'}`}>{stats.submittedEvaluations}</span>
            </div>
            <div className="text-sm text-gray-600">
              {t('teacher.confirmed')}
              <span className="ml-1.5 text-base font-semibold text-gray-900 tabular-nums">{stats.finalizedEvaluations}</span>
            </div>
            <Button
              className="ml-auto h-9 gap-1.5"
              onClick={() => { setEditingEvaluation(null); resetForm(); setEvaluationDialogOpen(true) }}
            >
              <Plus className="w-4 h-4" />
              {t("新建绩效评估")}
            </Button>
          </div>

          {/* 筛选一行 */}
          <div className="mt-3 flex flex-wrap items-center gap-2 border-t pt-3">
            <Select value={filters.teacher_id} onValueChange={(value) =>
              setFilters(prev => ({ ...prev, teacher_id: value }))
            }>
              <SelectTrigger className="h-9 w-[150px]">
                <SelectValue placeholder={t('teacher.all_teachers')} />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">{t('teacher.all_teachers')}</SelectItem>
                {Array.isArray(teachers) && teachers.map((teacher) => (
                  <SelectItem key={teacher.id} value={teacher.id}>
                    {teacher.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            <div className="flex items-center gap-1">
              <span className="text-xs text-gray-500">{t('teacher.year')}</span>
              <Input
                id="year_filter"
                type="number"
                className="h-9 w-20"
                value={filters.year}
                onChange={(e) => setFilters(prev => ({
                  ...prev,
                  year: parseInt(e.target.value) || new Date().getFullYear()
                }))}
              />
            </div>

            <Select value={filters.quarter} onValueChange={(value) =>
              setFilters(prev => ({ ...prev, quarter: value }))
            }>
              <SelectTrigger className="h-9 w-[120px]">
                <SelectValue placeholder={t("全部季度")} />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">{t("全部季度")}</SelectItem>
                <SelectItem value="1">{t("第一季度")}</SelectItem>
                <SelectItem value="2">{t("第二季度")}</SelectItem>
                <SelectItem value="3">{t("第三季度")}</SelectItem>
                <SelectItem value="4">{t("第四季度")}</SelectItem>
              </SelectContent>
            </Select>

            <Select value={filters.status} onValueChange={(value) =>
              setFilters(prev => ({ ...prev, status: value }))
            }>
              <SelectTrigger className="h-9 w-[120px]">
                <SelectValue placeholder={t('common.all_status')} />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">{t('common.all_status')}</SelectItem>
                <SelectItem value="draft">{t('teacher.draft')}</SelectItem>
                <SelectItem value="submitted">{t('teacher.submitted')}</SelectItem>
                <SelectItem value="reviewed">{t('admin.reviewed')}</SelectItem>
                <SelectItem value="finalized">{t('teacher.confirmed')}</SelectItem>
              </SelectContent>
            </Select>

            {hasFilter && (
              <Button
                variant="ghost"
                size="sm"
                className="h-9"
                onClick={() => setFilters(prev => ({ ...prev, teacher_id: '', quarter: '', status: '' }))}
              >
                {t("重置")}
              </Button>
            )}
          </div>

          {/* 列表 */}
          {loading ? (
            <div className="mt-3 space-y-2">
              {Array.from({ length: 6 }).map((_, i) => (
                <div key={i} className="h-11 rounded-md bg-gray-100 animate-pulse" />
              ))}
            </div>
          ) : evaluations.length === 0 ? (
            <p className="py-10 text-center text-sm text-gray-400">{t("暂无记录")}</p>
          ) : (
            <div className="mt-3 rounded-md border overflow-hidden">
              {/* 桌面表格 */}
              <div className="hidden md:block">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>{t('teacher.teacher')}</TableHead>
                      <TableHead>{t("评估期间")}</TableHead>
                      <TableHead className="w-28">{t("总分")}</TableHead>
                      <TableHead className="w-20">{t('teacher.status')}</TableHead>
                      <TableHead className="w-28">{t("评估日期")}</TableHead>
                      <TableHead className="w-12"></TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {evaluations.map((evaluation) => (
                      <TableRow
                        key={evaluation.id}
                        className="cursor-pointer"
                        onClick={() => setViewingEvaluation(evaluation)}
                      >
                        <TableCell
                          className="py-2 text-sm font-medium truncate max-w-[180px]"
                          title={evaluation.expand?.teacher_id?.email || ''}
                        >
                          {evaluation.expand?.teacher_id?.name || '—'}
                        </TableCell>
                        <TableCell className="py-2 text-sm text-gray-600">
                          <span className="whitespace-nowrap">{evaluation.year}{t("年Q")}{evaluation.quarter}</span>
                          {evaluation.evaluation_period && (
                            <span className="ml-2 text-xs text-gray-400">{evaluation.evaluation_period}</span>
                          )}
                        </TableCell>
                        <TableCell className="py-2 text-sm whitespace-nowrap">
                          <span className="tabular-nums">{evaluation.overall_score}</span>
                          <span className="text-xs text-gray-400">/10</span>
                          <span className={`ml-2 text-xs ${levelClass(evaluation.overall_score)}`}>{t(getScoreLevel(evaluation.overall_score))}</span>
                        </TableCell>
                        <TableCell className={`py-2 text-xs whitespace-nowrap ${statusClass(evaluation.status)}`}>
                          {t(getStatusName(evaluation.status))}
                        </TableCell>
                        <TableCell className="py-2 text-sm text-gray-600 whitespace-nowrap">
                          {fmtDate(evaluation.evaluation_date)}
                        </TableCell>
                        <TableCell className="py-2 text-right" onClick={(e) => e.stopPropagation()}>
                          <RowActions actions={rowActions(evaluation)} />
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>

              {/* 手机：一条一份 */}
              <div className="md:hidden divide-y">
                {evaluations.map((evaluation) => (
                  <div key={evaluation.id} className="flex items-center justify-between gap-2 px-3 py-2.5">
                    <div className="min-w-0 flex-1" onClick={() => setViewingEvaluation(evaluation)}>
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-medium truncate">{evaluation.expand?.teacher_id?.name || '—'}</span>
                        <span className={`text-xs shrink-0 ${statusClass(evaluation.status)}`}>{t(getStatusName(evaluation.status))}</span>
                      </div>
                      <div className="mt-0.5 text-xs text-gray-500 truncate">
                        {[
                          `${evaluation.year}${t("年Q")}${evaluation.quarter}`,
                          `${evaluation.overall_score}/10 ${t(getScoreLevel(evaluation.overall_score))}`,
                          fmtDate(evaluation.evaluation_date),
                        ].join(" · ")}
                      </div>
                    </div>
                    <div className="shrink-0" onClick={(e) => e.stopPropagation()}>
                      <RowActions actions={rowActions(evaluation)} />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {!loading && (
            <div className="mt-3 text-sm text-gray-500">{t("共")} {evaluations.length} {t("份")}</div>
          )}
        </CardContent>
      </Card>

      {/* 查看绩效评估详情对话框 */}
      <Dialog open={!!viewingEvaluation} onOpenChange={(open) => !open && setViewingEvaluation(null)}>
        <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{t("绩效评估详情")}</DialogTitle>
            <DialogDescription>
              {viewingEvaluation?.expand?.teacher_id?.name} — {viewingEvaluation?.year}{t("年Q")}{viewingEvaluation?.quarter}
            </DialogDescription>
          </DialogHeader>
          {viewingEvaluation && (
            <div className="space-y-4">
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-x-4 gap-y-2">
                <div>
                  <p className="text-xs text-gray-500">{t('teacher.teacher')}</p>
                  <p className="text-sm">{viewingEvaluation.expand?.teacher_id?.name || '—'}</p>
                </div>
                <div>
                  <p className="text-xs text-gray-500">{t("评估期间")}</p>
                  <p className="text-sm">{viewingEvaluation.evaluation_period || '—'}</p>
                </div>
                <div>
                  <p className="text-xs text-gray-500">{t("评估人")}</p>
                  <p className="text-sm">
                    {viewingEvaluation.expand?.evaluator_id?.name
                      || viewingEvaluation.expand?.evaluator_id?.email
                      || '—'}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-gray-500">{t('teacher.status')}</p>
                  <p className={`text-sm ${statusClass(viewingEvaluation.status)}`}>
                    {t(getStatusName(viewingEvaluation.status))}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-gray-500">{t("评估日期")}</p>
                  <p className="text-sm">{fmtDate(viewingEvaluation.evaluation_date)}</p>
                </div>
                <div>
                  <p className="text-xs text-gray-500">{t("审核日期")}</p>
                  <p className="text-sm">{fmtDate((viewingEvaluation as any).review_date)}</p>
                </div>
              </div>

              <div className="flex items-baseline gap-2 border-t pt-3">
                <span className="text-sm text-gray-500">{t("总分")}</span>
                <span className="text-xl font-semibold tabular-nums">{viewingEvaluation.overall_score}</span>
                <span className="text-sm text-gray-400">/10</span>
                <span className={`text-sm ${levelClass(viewingEvaluation.overall_score)}`}>
                  {t(getScoreLevel(viewingEvaluation.overall_score))}
                </span>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-x-4">
                {SCORE_FIELDS.map(([key, label]) => (
                  <div key={key} className="flex items-baseline justify-between border-b border-gray-100 py-1.5 text-sm">
                    <span className="text-gray-500">{t(label)}</span>
                    <span className="tabular-nums">{viewingEvaluation[key]}/10</span>
                  </div>
                ))}
              </div>

              {([
                ["优点", viewingEvaluation.strengths],
                ["待改进", viewingEvaluation.areas_for_improvement],
                ["下期目标", viewingEvaluation.goals_next_period],
                ["建议", viewingEvaluation.recommendations],
              ] as Array<[string, any]>).map(([label, arr]) => (
                Array.isArray(arr) && arr.length > 0 ? (
                  <div key={label} className="border-t pt-2">
                    <p className="text-xs text-gray-500">{t(label)}</p>
                    <ul className="list-disc pl-5 text-sm text-gray-700 mt-1 space-y-0.5">
                      {arr.map((x: string, i: number) => <li key={i}>{x}</li>)}
                    </ul>
                  </div>
                ) : null
              ))}
              {viewingEvaluation.notes && (
                <div className="border-t pt-2">
                  <p className="text-xs text-gray-500">{t("评估备注")}</p>
                  <p className="text-sm text-gray-700 mt-1 whitespace-pre-wrap">{viewingEvaluation.notes}</p>
                </div>
              )}
              <div className="flex justify-end gap-2">
                {NEXT_STATUS[viewingEvaluation.status] && (
                  <Button className="h-9" onClick={() => handleAdvanceStatus(viewingEvaluation)}>
                    {t(STATUS_ACTION_LABEL[viewingEvaluation.status])}
                  </Button>
                )}
                <Button variant="outline" className="h-9" onClick={() => setViewingEvaluation(null)}>{t('teacher.close')}</Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* 新建 / 编辑绩效评估对话框 */}
      <Dialog open={evaluationDialogOpen} onOpenChange={setEvaluationDialogOpen}>
        <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{t(editingEvaluation ? "编辑绩效评估" : "新建绩效评估")}</DialogTitle>
            <DialogDescription>{t("对教师进行全面的绩效评估")}</DialogDescription>
          </DialogHeader>
          <form onSubmit={handleEvaluationSubmit} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <Label htmlFor="teacher_id">{t('teacher.select_teacher')}</Label>
                <Select value={evaluationForm.teacher_id} onValueChange={(value) =>
                  setEvaluationForm(prev => ({ ...prev, teacher_id: value }))
                }>
                  <SelectTrigger className="mt-1">
                    <SelectValue placeholder={t('teacher.select_teacher')} />
                  </SelectTrigger>
                  <SelectContent>
                    {Array.isArray(teachers) && teachers.map((teacher) => (
                      <SelectItem key={teacher.id} value={teacher.id}>
                        {teacher.name}{teacher.email ? ` - ${teacher.email}` : ''}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div>
                <Label htmlFor="evaluation_period">{t("评估期间")}</Label>
                <Input
                  id="evaluation_period"
                  className="mt-1"
                  value={evaluationForm.evaluation_period}
                  onChange={(e) => setEvaluationForm(prev => ({
                    ...prev,
                    evaluation_period: e.target.value
                  }))}
                  placeholder={t("例如：2024年第一季度")}
                />
              </div>
            </div>

            <div className="grid grid-cols-3 gap-3 items-end">
              <div>
                <Label htmlFor="year">{t('teacher.year')}</Label>
                <Input
                  id="year"
                  type="number"
                  className="mt-1"
                  value={evaluationForm.year}
                  onChange={(e) => setEvaluationForm(prev => ({
                    ...prev,
                    year: parseInt(e.target.value) || new Date().getFullYear()
                  }))}
                />
              </div>

              <div>
                <Label htmlFor="quarter">{t("季度")}</Label>
                <Select value={evaluationForm.quarter.toString()} onValueChange={(value) =>
                  setEvaluationForm(prev => ({ ...prev, quarter: parseInt(value) }))
                }>
                  <SelectTrigger className="mt-1">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="1">{t("第一季度")}</SelectItem>
                    <SelectItem value="2">{t("第二季度")}</SelectItem>
                    <SelectItem value="3">{t("第三季度")}</SelectItem>
                    <SelectItem value="4">{t("第四季度")}</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="pb-2">
                <span className="text-sm text-gray-500">{t("总分")}</span>
                <span className="ml-1.5 text-lg font-semibold tabular-nums">
                  {calculateOverallScore({
                    teaching_quality: evaluationForm.teaching_quality,
                    student_satisfaction: evaluationForm.student_satisfaction,
                    attendance_score: evaluationForm.attendance_score,
                    punctuality_score: evaluationForm.punctuality_score,
                    teamwork_score: evaluationForm.teamwork_score,
                    communication_score: evaluationForm.communication_score
                  })}
                </span>
                <span className="text-sm text-gray-400">/10</span>
              </div>
            </div>

            {/* 评分部分 */}
            <div className="border-t pt-3">
              <p className="text-sm font-medium text-gray-700">{t("评分项目")}</p>
              <div className="mt-2 grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-3">
                {SCORE_FIELDS.map(([key, label]) => (
                  <div key={key} className="space-y-1">
                    <div className="flex items-baseline justify-between text-sm">
                      <span className="text-gray-600">{t(label)}</span>
                      <span className="tabular-nums text-gray-900">{evaluationForm[key]}/10</span>
                    </div>
                    <Slider
                      value={[evaluationForm[key]]}
                      onValueChange={([value]) => setEvaluationForm(prev => ({ ...prev, [key]: value }))}
                      max={10}
                      min={1}
                      step={1}
                      className="w-full"
                    />
                  </div>
                ))}
              </div>
            </div>

            <div className="border-t pt-3 space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {([
                  ["优点", "strengths"],
                  ["待改进", "areas_for_improvement"],
                  ["下期目标", "goals_next_period"],
                  ["建议", "recommendations"],
                ] as Array<[string, "strengths" | "areas_for_improvement" | "goals_next_period" | "recommendations"]>).map(([label, key]) => (
                  <div key={key}>
                    <Label htmlFor={key}>{t(label)}</Label>
                    <Textarea
                      id={key}
                      rows={2}
                      className="mt-1"
                      value={((evaluationForm as any)[key] || []).join("\n")}
                      onChange={(e) => setEvaluationForm(prev => ({
                        ...prev,
                        [key]: e.target.value.split("\n").map(x => x.trim()).filter(Boolean),
                      }))}
                      placeholder={t("一行一条")}
                    />
                  </div>
                ))}
              </div>
              <div>
                <Label htmlFor="notes">{t("评估备注")}</Label>
                <Textarea
                  id="notes"
                  className="mt-1"
                  value={evaluationForm.notes}
                  onChange={(e) => setEvaluationForm(prev => ({
                    ...prev,
                    notes: e.target.value
                  }))}
                  rows={3}
                  placeholder={t("详细的评估意见和改进建议...")}
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 border-t pt-3">
              <Button type="button" variant="outline" className="h-9" onClick={() => setEvaluationDialogOpen(false)}>
                {t("取消")}
              </Button>
              <Button type="submit" className="h-9">{t(editingEvaluation ? "保存修改" : "创建评估")}</Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  )
}
