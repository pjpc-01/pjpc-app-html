"use client"

import { useState, useEffect } from 'react'
import { useCourses } from '@/hooks/useCourses'
import { GRADE_CANON, GRADE_LABEL, gradeCanon } from '@/lib/grades'
import { Course, CourseCreateData, SUBJECT_OPTIONS } from '@/lib/pocketbase-courses'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { RowActions } from '@/components/ui/row-actions'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@/components/ui/dialog'
import { useLanguage } from "@/contexts/language-context"
import {
  AlertCircle,
  RefreshCw,
  Loader2,
  Search,
  Plus,
  Edit,
  Trash2,
} from 'lucide-react'
import { toast } from 'sonner'

// 年级统一走 @/lib/grades：值 = canonical，显示 = 中文（原来这里中英混着写死，同一级被拆成两组）
const GRADE_OPTIONS = GRADE_CANON

// 默认空课程表单
const EMPTY_FORM: CourseCreateData = {
  title: '',
  description: '',
  subject: '',
  grade_level: '',
  teacher_id: '',
  duration: 60,
  max_students: 30,
  status: 'active',
}

// ============================================================
// 课程表单对话框（创建/编辑共用）
// ============================================================

function CourseFormDialog({
  open,
  onOpenChange,
  editingCourse,
  onSave,
  teachers,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  editingCourse: Course | null
  onSave: (data: CourseCreateData) => Promise<void>
  teachers: { id: string; name: string }[]
}) {
  const { t } = useLanguage()
  const [form, setForm] = useState<CourseCreateData>(EMPTY_FORM)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    if (editingCourse) {
      setForm({
        title: editingCourse.title,
        description: editingCourse.description || '',
        subject: editingCourse.subject,
        grade_level: editingCourse.grade_level || '',
        teacher_id: editingCourse.teacher_id || '',
        duration: editingCourse.duration || 60,
        max_students: editingCourse.max_students || 30,
        status: editingCourse.status || 'active',
      })
    } else {
      setForm(EMPTY_FORM)
    }
  }, [editingCourse, open])

  const handleSave = async () => {
    if (!form.title.trim()) {
      toast.error(t("请输入课程名称"))
      return
    }
    if (!form.subject) {
      toast.error(t("请选择科目"))
      return
    }
    try {
      setSaving(true)
      await onSave(form)
      toast.success(editingCourse ? '课程已更新' : '课程已创建')
      onOpenChange(false)
    } catch (err) {
      toast.error(err instanceof Error ? err.message : '操作失败')
    } finally {
      setSaving(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{editingCourse ? '编辑课程' : '创建新课程'}</DialogTitle>
          <DialogDescription>
            {editingCourse ? '修改课程设置和安排' : '填写课程基本信息'}
          </DialogDescription>
        </DialogHeader>

        <div className="grid gap-4 py-4">
          {/* 课程名称 */}
          <div className="grid gap-2">
            <Label htmlFor="title">{t("课程名称")} <span className="text-red-500">*</span></Label>
            <Input
              id="title"
              value={form.title}
              onChange={(e) => setForm({ ...form, title: e.target.value })}
              placeholder={t("如：一年级华文")}
            />
          </div>

          {/* 科目 + 年级 */}
          <div className="grid grid-cols-2 gap-4">
            <div className="grid gap-2">
              <Label htmlFor="subject">{t("科目")} <span className="text-red-500">*</span></Label>
              <Select value={form.subject || ""} onValueChange={(v) => setForm({ ...form, subject: v })}>
                <SelectTrigger>
                  <SelectValue placeholder={t("选择科目")} />
                </SelectTrigger>
                <SelectContent>
                  {SUBJECT_OPTIONS.map((s) => (
                    <SelectItem key={s} value={s}>{s}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="grid gap-2">
              <Label htmlFor="grade_level">{t("年级")}</Label>
              <Select value={form.grade_level || ''} onValueChange={(v) => setForm({ ...form, grade_level: v })}>
                <SelectTrigger>
                  <SelectValue placeholder={t("选择年级")} />
                </SelectTrigger>
                <SelectContent>
                  {GRADE_OPTIONS.map((g) => (
                    <SelectItem key={g} value={g}>{GRADE_LABEL[g] || g}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          {/* 授课教师 */}
          <div className="grid gap-2">
            <Label htmlFor="teacher_id">{t("授课教师")} <span className="text-xs text-gray-400 font-normal">{t("(可选，可在排课时指定)")}</span></Label>
            <Select
              value={form.teacher_id || ''}
              onValueChange={(v) => setForm({ ...form, teacher_id: v })}
            >
              <SelectTrigger>
                <SelectValue placeholder={t("选择授课教师")} />
              </SelectTrigger>
              <SelectContent>
                {teachers.map((teacher) => (
                  <SelectItem key={teacher.id} value={teacher.id}>{teacher.name}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {/* 双列：时长 + 最大人数 */}
          <div className="grid grid-cols-2 gap-4">
            <div className="grid gap-2">
              <Label htmlFor="duration">{t("每节课时长（分钟）")}</Label>
              <Input
                id="duration"
                type="number"
                step="1"
                value={form.duration || 60}
                onChange={(e) => setForm({ ...form, duration: parseInt(e.target.value) || 60 })}
              />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="max_students">{t("最大学生数")}</Label>
              <Input
                id="max_students"
                type="number"
                step="1"
                value={form.max_students || 30}
                onChange={(e) => setForm({ ...form, max_students: parseInt(e.target.value) || 30 })}
              />
            </div>
          </div>

          {/* 课程描述 */}
          <div className="grid gap-2">
            <Label htmlFor="description">{t("课程描述 / 大纲")}</Label>
            <Textarea
              id="description"
              value={form.description || ''}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
              placeholder={t("课程内容简介、教学目标、教材说明...")}
              rows={3}
            />
          </div>

          {/* 状态 */}
          <div className="grid gap-2">
            <Label>{t("状态")}</Label>
            <div className="flex gap-3">
              {[
                { value: 'active', label: '进行中' },
                { value: 'inactive', label: '已暂停' },
                { value: 'archived', label: '已归档' },
              ].map((opt) => (
                <Button
                  key={opt.value}
                  type="button"
                  variant={form.status === opt.value ? 'default' : 'outline'}
                  onClick={() => setForm({ ...form, status: opt.value })}
                  className={form.status === opt.value ? '' : ''}
                >
                  {opt.label}
                </Button>
              ))}
            </div>
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>{t("取消")}</Button>
          <Button onClick={handleSave} disabled={saving}>
            {saving ? <Loader2 className="h-4 w-4 animate-spin mr-1" /> : null}
            {editingCourse ? '保存修改' : '创建课程'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

// ============================================================
// ClassManagement 主组件 —— 卡片式课程管理（含创建/编辑/删除）
// ============================================================

export default function ClassManagement({ showTitle = true }: { showTitle?: boolean }) {
  const { t } = useLanguage()
  const { courses, loading, error, refetch, createCourse, updateCourse, deleteCourse } = useCourses()
  const [searchTerm, setSearchTerm] = useState('')
  const [gradeFilter, setGradeFilter] = useState('all')
  const [shown, setShown] = useState(50)
  useEffect(() => { setShown(50) }, [searchTerm, gradeFilter])

  // 对话框状态
  const [addDialogOpen, setAddDialogOpen] = useState(false)
  const [editingCourse, setEditingCourse] = useState<Course | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<Course | null>(null)

  // 教师列表
  const [teachers, setTeachers] = useState<{ id: string; name: string }[]>([])

  // 加载教师列表
  useEffect(() => {
    const loadTeachers = async () => {
      try {
        const res = await fetch('/api/teachers?limit=200')
        const data = await res.json()
        if (data.success && Array.isArray(data.data)) {
          setTeachers(data.data.map((tt: any) => ({ id: tt.id, name: tt.name || tt.teacher_name })))
        } else if (Array.isArray(data)) {
          setTeachers(data.map((tt: any) => ({ id: tt.id, name: tt.name })))
        }
      } catch {
        // 静默失败
      }
    }
    loadTeachers()
  }, [])

  // 有效课程（不含已归档）
  const activeCourses = courses.filter(c => c.status !== 'archived')

  // 筛选
  const filteredCourses = activeCourses.filter((c) => {
    if (searchTerm && !c.title.toLowerCase().includes(searchTerm.toLowerCase()) &&
        !c.subject?.toLowerCase().includes(searchTerm.toLowerCase())) return false
    if (gradeFilter !== 'all' && gradeCanon(c.grade_level) !== gradeFilter) return false
    return true
  })

  // 按年级分组显示（默认 50 条，其余「显示更多」）
  const visibleCourses = filteredCourses.slice(0, shown)
  const groupedByGrade = visibleCourses.reduce((acc, c) => {
    const grade = gradeCanon(c.grade_level) || '未分组'
    if (!acc[grade]) acc[grade] = []
    acc[grade].push(c)
    return acc
  }, {} as Record<string, Course[]>)

  // CRUD
  const handleCreate = async (data: CourseCreateData) => {
    await createCourse(data)
    refetch()
  }
  const handleUpdate = async (data: CourseCreateData) => {
    if (!editingCourse) return
    await updateCourse(editingCourse.id, data)
    refetch()
  }
  const handleDelete = async (course: Course) => {
    try {
      await deleteCourse(course.id)
      toast.success(t("课程已删除"))
      setDeleteTarget(null)
      refetch()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : '删除失败')
    }
  }

  const teacherNameFor = (course: Course) => {
    if (course.expand?.teacher_id?.name) return course.expand.teacher_id.name
    if (course.teacher_id) {
      const tt = teachers.find(tt => tt.id === course.teacher_id)
      return tt?.name
    }
    return ''
  }

  // 加载状态
  if (loading) {
    return (
      <div className="space-y-2">
        <div className="h-9 w-full rounded bg-gray-100" />
        <div className="h-8 w-full rounded bg-gray-100" />
        <div className="h-8 w-full rounded bg-gray-100" />
        <div className="h-8 w-full rounded bg-gray-100" />
        <div className="h-8 w-full rounded bg-gray-100" />
      </div>
    )
  }

  // 错误状态
  if (error) {
    return (
      <div className="rounded-lg border border-gray-200 bg-white p-4 text-sm text-gray-600">
        <div className="mb-1 flex items-center gap-2 text-gray-800">
          <AlertCircle className="h-4 w-4" />{t('course.load_failed')}
        </div>
        <p className="mb-3 text-xs text-gray-400">{error}</p>
        <Button variant="outline" size="sm" onClick={refetch}>
          <RefreshCw className="h-4 w-4 mr-1" /> {t("重试")}
        </Button>
      </div>
    )
  }

  return (
    <div className="space-y-3">
      {/* 搜索筛选栏 + 创建按钮 */}
      <div className="flex flex-col sm:flex-row gap-2">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 h-4 w-4" />
          <Input
            placeholder={t("搜索课程或科目...")}
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="pl-10"
          />
        </div>
        <Select value={gradeFilter} onValueChange={setGradeFilter}>
          <SelectTrigger className="w-[140px]">
            <SelectValue placeholder={t('course.grade_filter')} />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">{t('course.all_grades')}</SelectItem>
            {GRADE_OPTIONS.map((g) => (
              <SelectItem key={g} value={g}>{GRADE_LABEL[g] || g}</SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Button onClick={() => { setEditingCourse(null); setAddDialogOpen(true) }}>
          <Plus className="h-4 w-4 mr-1" />
          {t("创建课程")}
        </Button>
      </div>

      {/* 空状态 */}
      {filteredCourses.length === 0 && (
        <div className="rounded-lg border border-dashed border-gray-200 p-6 text-center text-sm text-gray-400">
          {searchTerm || gradeFilter !== 'all' ? '没有符合筛选条件的课程' : '暂无课程数据'}
        </div>
      )}

      {/* 课程列表 — 按年级分组，一行一门 */}
      {filteredCourses.length > 0 && (
        <div className="overflow-hidden rounded-lg border border-gray-200 bg-white">
          {Object.entries(groupedByGrade).map(([grade, gradeCourses]) => (
            <div key={grade}>
              <div className="bg-gray-50 px-3 py-1.5 text-xs font-medium text-gray-600">
                {GRADE_LABEL[grade] || grade}
                <span className="ml-2 text-gray-400">{gradeCourses.length} {t("个班级")}</span>
              </div>
              <div className="divide-y divide-gray-100">
                {gradeCourses.map((course) => {
                  const teacherName = teacherNameFor(course)
                  return (
                    <div key={course.id} className="flex items-center gap-2 px-3 py-2">
                      <div className="flex min-w-0 flex-1 items-baseline gap-2">
                        <span className="truncate text-sm font-medium text-gray-900" title={course.title}>
                          {course.title}
                        </span>
                        <span className="shrink-0 text-xs text-gray-500">{t(course.subject)}</span>
                      </div>
                      <span className="hidden w-28 shrink-0 truncate text-xs text-gray-500 md:inline">
                        {teacherName || '未分配教师'}
                      </span>
                      <span className="hidden w-14 shrink-0 text-xs text-gray-500 tabular-nums lg:inline">
                        {course.duration ? `${course.duration}分/节` : ''}
                      </span>
                      {course.status && course.status !== 'active' && (
                        <span className="shrink-0 text-xs text-amber-600">
                          {course.status === 'inactive' ? '已暂停' : '已归档'}
                        </span>
                      )}
                      <RowActions
                        primary={{
                          label: t("编辑"), icon: Edit,
                          onClick: () => { setEditingCourse(course); setAddDialogOpen(true) },
                        }}
                        actions={[{
                          label: t("删除"), icon: Trash2, destructive: true,
                          onClick: () => setDeleteTarget(course),
                        }]}
                      />
                    </div>
                  )
                })}
              </div>
            </div>
          ))}
        </div>
      )}

      {filteredCourses.length > shown && (
        <button
          onClick={() => setShown((s) => s + 50)}
          className="w-full rounded-md border border-gray-200 py-1.5 text-xs text-gray-600 hover:bg-gray-50"
        >
          {t("显示更多")} ({shown} / {filteredCourses.length})
        </button>
      )}

      {/* 创建/编辑对话框 */}
      <CourseFormDialog
        open={addDialogOpen}
        onOpenChange={setAddDialogOpen}
        editingCourse={editingCourse}
        onSave={editingCourse ? handleUpdate : handleCreate}
        teachers={teachers}
      />

      {/* 删除确认对话框 */}
      <Dialog open={!!deleteTarget} onOpenChange={(open) => !open && setDeleteTarget(null)}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>{t("删除课程")}</DialogTitle>
            <DialogDescription>
              {t("确定要删除「")}{deleteTarget?.title}{t("」吗？此操作不可撤销。")}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="gap-2">
            <Button variant="outline" onClick={() => setDeleteTarget(null)}>{t("取消")}</Button>
            <Button variant="destructive" onClick={() => deleteTarget && handleDelete(deleteTarget)}>
              {t("删除")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
