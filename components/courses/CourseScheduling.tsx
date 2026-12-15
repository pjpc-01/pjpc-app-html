"use client"

import { useState, useEffect, useCallback, useMemo, useRef } from 'react'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { gradeCanon, gradeLabel, gradeRank } from '@/lib/grades'
import { getSubjectColor } from '@/lib/subject-colors'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { useLanguage } from "@/contexts/language-context"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@/components/ui/dialog'
import {
  Calendar,
  Clock,
  BookOpen,
  Users,
  Trash2,
  Loader2,
  AlertCircle,
  Plus,
  X,
  UserCheck,
  GraduationCap,
  Check,
  Pencil,
  Save,
  Presentation,
  Info,
} from 'lucide-react'
import { toast } from 'sonner'
import { Input } from '@/components/ui/input'
import TimetablePreview, { type PreviewCell } from '@/components/courses/TimetablePreview'
import { Label } from '@/components/ui/label'
import { pbEsc } from '@/lib/pb-filter'

// ============================================================
// 类型定义
// ============================================================

interface Course {
  id: string
  title: string
  subject: string
  grade_level?: string
  duration?: number // 分钟
  status?: string
}

interface Teacher {
  id: string
  name: string
}

/** 课程排课记录 — 映射到 PB schedules 集合 */
interface CourseScheduleEntry {
  id: string
  course_id: string
  teacher_id: string
  day_of_week: DayOfWeek
  start_time: string
  end_time: string
  course_title?: string
  teacher_name?: string
  course_subject?: string
  course_grade?: string
  /** 是否时间表模板记录(原始 day_of_week 有值)。date生成的月度排班为 false，不进网格 */
  isTemplate: boolean
  /** 真实排班日期（模板行没有）。网格优先用「本月真实排班」而不是模板 */
  date?: string
}

type DayOfWeek = 'Mon' | 'Tue' | 'Wed' | 'Thu' | 'Fri'

const DAYS: DayOfWeek[] = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri']

// 课程表网格宽度：左「时间段」列 + 每天最小宽度 × 天数。
// ⚠️ 别再写死 680 —— 内容宽必须 ≥ TIME_COL_W + 天数×DAY_COL_MIN_W，写死会把最右一列裁掉（手机横滑也看不到）。
// 时段列取 170：编辑态里要放「开始/结束 两个下拉 + 保存/取消」，110 会被截断看不到时间。
const TIME_COL_W = 170
const DAY_COL_MIN_W = 140
const GRID_MIN_W = TIME_COL_W + DAYS.length * DAY_COL_MIN_W
const DAY_LABELS: Record<DayOfWeek, string> = {
  Mon: '周一',
  Tue: '周二',
  Wed: '周三',
  Thu: '周四',
  Fri: '周五',
}

interface TimeSlot {
  id: string
  start: string
  end: string
}

// ============================================================
// PB Proxy 工具函数
// ============================================================

const PROXY_BASE = '/api/pocketbase-proxy/api/collections/schedules/records'
// 每年级时段集合
const SLOT_BASE = '/api/pocketbase-proxy/api/collections/course_time_slots/records'

async function pbRequest(path: string, options?: RequestInit) {
  const res = await fetch(path, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...(options?.headers || {}),
    },
  })
  if (!res.ok) {
    const text = await res.text()
    throw new Error(`PB API Error (${res.status}): ${text.slice(0, 200)}`)
  }
  // PB 的 DELETE 返回 204 且没有 body —— 直接 res.json() 会抛 "Unexpected end of JSON input"，
  // 导致调用方以为删除失败（实际服务端已删）。统一容错：空响应返回 null。
  if (res.status === 204) return null
  const text = await res.text()
  return text ? JSON.parse(text) : null
}

// ============================================================
// 时间工具
// ============================================================

/** 时间字符串 + 分钟数 → 新时间字符串 (HH:mm) */
function addMinutes(time: string, minutes: number): string {
  const [h, m] = time.split(':').map(Number)
  const total = h * 60 + m + minutes
  const nh = Math.floor(total / 60)
  const nm = total % 60
  return `${String(nh).padStart(2, '0')}:${String(nm).padStart(2, '0')}`
}

function getTimeOptions() {
  // 5 分钟一格（原来是 15 分钟一格，10:40 这种时间选不到）
  const options: string[] = []
  for (let h = 7; h <= 19; h++) {
    for (let m = 0; m < 60; m += 5) {
      const t = `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`
      options.push(t)
    }
  }
  return options
}

// ============================================================
// 排课管理主组件
// ============================================================

export default function CourseScheduling() {
  const { t } = useLanguage()
  // 数据状态
  const [courses, setCourses] = useState<Course[]>([])
  const [teachers, setTeachers] = useState<Teacher[]>([])
  const [scheduleEntries, setScheduleEntries] = useState<CourseScheduleEntry[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const DEFAULT_SLOTS: TimeSlot[] = [
    { id: 's1', start: '08:00', end: '09:30' },
    { id: 's2', start: '09:30', end: '11:00' },
    { id: 's3', start: '11:00', end: '12:30' },
    { id: 's4', start: '14:00', end: '15:30' },
    { id: 's5', start: '15:30', end: '17:00' },
  ]
  // 当前年级的时段（网格用）
  const [timeSlots, setTimeSlots] = useState<TimeSlot[]>(DEFAULT_SLOTS)
  // 每年级时段缓存 { grade: TimeSlot[] }
  const [slotMap, setSlotMap] = useState<Record<string, TimeSlot[]>>({})
  // 每年级时段是否已加载过（避免重复建默认）
  const [slotLoaded, setSlotLoaded] = useState<Record<string, boolean>>({})

  // 新增时间段输入
  const [newSlotStart, setNewSlotStart] = useState('08:00')
  const [newSlotEnd, setNewSlotEnd] = useState('08:45')

  // 就地编辑时段
  const [editingSlotId, setEditingSlotId] = useState<string | null>(null)
  const [editSlotStart, setEditSlotStart] = useState('')
  const [editSlotEnd, setEditSlotEnd] = useState('')
  // 就地新增（网格底部加号）
  const [inlineAdding, setInlineAdding] = useState(false)
  const [inlineNewStart, setInlineNewStart] = useState('08:00')
  const [inlineNewEnd, setInlineNewEnd] = useState('08:45')

  // 时间表编辑态：非编辑态只读，编辑态才能改动，保存时触发自动生成排班
  const [isEditing, setIsEditing] = useState(false)
  // 全屏预览（只读，给家长/学生看）
  const [showPreview, setShowPreview] = useState(false)
  const [isSavingSchedule, setIsSavingSchedule] = useState(false)

  // 年级筛选
  const [gradeFilter, setGradeFilter] = useState('all')

  // 月份：每个月一份时间表。该月没改过 → 自动沿用上个月（只读），一改就落成本月自己的快照
  const [month, setMonth] = useState<string>(() => {
    const d = new Date()
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
  })
  const [monthMeta, setMonthMeta] = useState<{ sourceMonth: string | null; inherited: boolean }>({ sourceMonth: null, inherited: false })
  const idMapRef = useRef<Record<string, string>>({})

  // 弹窗状态
  const [assignCourseDialog, setAssignCourseDialog] = useState(false)
  const [targetDay, setTargetDay] = useState<DayOfWeek>('Mon')
  const [targetSlot, setTargetSlot] = useState<TimeSlot | null>(null)
  const [assignCourseId, setAssignCourseId] = useState('')
  const [assignStartTime, setAssignStartTime] = useState('08:00')
  const assignEndTime = (() => {
    const course = courses.find(c => c.id === assignCourseId)
    const dur = course?.duration || 60
    return addMinutes(assignStartTime, dur)
  })()

  // 选老师弹窗
  const [assignTeacherDialog, setAssignTeacherDialog] = useState(false)
  const [targetEntry, setTargetEntry] = useState<CourseScheduleEntry | null>(null)
  const [assignTeacherId, setAssignTeacherId] = useState('')

  // ============================================================
  // 数据加载
  // ============================================================

  const loadData = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const [coursesRes, teachersRes, schedulesRes] = await Promise.all([
        fetch('/api/courses'),
        fetch('/api/teachers?limit=200'),
        // 按月取时间表：该月有自己的一份就用它，没有就沿用更早的最近一个月（返回 inherited 标记）
        fetch(`/api/schedule/template?month=${month}`),
      ])

      const coursesData = await coursesRes.json()
      let courseList: Course[] = []
      if (coursesData.success && Array.isArray(coursesData.data?.items)) {
        courseList = coursesData.data.items
      } else if (Array.isArray(coursesData.items)) {
        courseList = coursesData.items
      } else if (Array.isArray(coursesData)) {
        courseList = coursesData
      }
      setCourses(courseList.filter((c: Course) => c.status !== 'archived') || [])

      const teachersData = await teachersRes.json()
      let teacherList: Teacher[] = []
      if (teachersData.success && Array.isArray(teachersData.data)) {
        teacherList = teachersData.data.map((tt: any) => ({
          id: tt.id,
          name: tt.name || tt.teacher_name || '',
        }))
      } else if (Array.isArray(teachersData)) {
        teacherList = teachersData.map((tt: any) => ({
          id: tt.id,
          name: tt.name || '',
        }))
      }
      setTeachers(teacherList.filter((tt: Teacher) => tt.name) || [])

      const schedPayload = await schedulesRes.json()
      setMonthMeta({ sourceMonth: schedPayload?.sourceMonth || null, inherited: !!schedPayload?.inherited })
      const pbsItems = schedPayload?.items || []
      const DAYS_SET = new Set(['Mon','Tue','Wed','Thu','Fri','Sat','Sun'])
      const entries: CourseScheduleEntry[] = pbsItems.map((item: any) => {
        const hasRawDay = DAYS_SET.has(item.day_of_week || '')
        // 模板 = 原始 day_of_week 是真实星期，且 date 是占位值(2026-01-05 或非当前排班月份)
        // 防生成记录被误标 day_of_week 而当模板(历史曾发生)：真实日期的生成记录一律不当模板
        const isPlaceholderDate = !(item.date && /^20\d{2}-(0[1-9]|1[0-2])-\d{2}/.test(String(item.date).split(' ')[0]) && String(item.date).split(' ')[0] !== '2026-01-05')
        const isTemplate = hasRawDay && isPlaceholderDate
        return {
          id: item.id,
          course_id: item.course_id || item.class_id || '',
          teacher_id: item.teacher_id || '',
          day_of_week: (item.day_of_week || getDayFromDate(item.date) || 'Mon') as DayOfWeek,
          start_time: item.start_time || '',
          end_time: item.end_time || '',
          course_title: item.course_title || '',
          teacher_name: item.teacher_name || '',
          course_subject: item.course_subject || '',
          course_grade: item.course_grade || '',
          date: String(item.date || '').slice(0, 10),
          // 只有原始 day_of_week 是真实星期且 date 为模板占位(2026-01-05)才算"时间表模板"
          isTemplate,
        }
      })
      setScheduleEntries(entries)
    } catch (err) {
      console.error('加载排课数据失败:', err)
      setError(err instanceof Error ? err.message : '加载失败')
    } finally {
      setLoading(false)
    }
  }, [month])

  useEffect(() => {
    loadData()
  }, [loadData])

  function getDayFromDate(dateStr: string): DayOfWeek | null {
    if (!dateStr) return null
    try {
      const d = new Date(dateStr)
      const days = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
      const day = days[d.getDay()]
      return DAYS.includes(day as DayOfWeek) ? (day as DayOfWeek) : null
    } catch {
      return null
    }
  }

  // ============================================================
  // 查找名称
  // ============================================================

  const courseMap = new Map(courses.map(c => [c.id, c]))
  const teacherMap = new Map(teachers.map(tt => [tt.id, tt]))

  // 年级选项：按 canonical 归并（'一年级' 与 'Standard 1' 是同一级，不再拆成两项）
  const gradeOptions = (Array.from(
    new Set(courses.map(c => gradeCanon(c.grade_level)).filter(Boolean))
  ) as string[]).sort((a, b) => gradeRank(a) - gradeRank(b))

  // 数据加载后若无有效年级（或仍在 all），自动选中第一个年级
  useEffect(() => {
    if (gradeFilter === 'all' && gradeOptions.length > 0) {
      setGradeFilter(gradeOptions[0])
    }
  }, [gradeOptions, gradeFilter])

  // 时段按年级独立加载（切年级 → 加载该年级时段；无则用默认）
  const loadGradeSlots = useCallback(async (grade: string) => {
    if (!grade || grade === 'all') return
    // 已在缓存
    if (slotLoaded[grade]) {
      setTimeSlots(slotMap[grade] || DEFAULT_SLOTS)
      return
    }
    try {
      const res = await pbRequest(`${SLOT_BASE}?filter=${encodeURIComponent(`grade="${pbEsc(grade)}"`)}&sort=sort&perPage=50`)
      const items = res?.items || []
      const slots: TimeSlot[] = items.map((it: any, i: number) => ({
        id: it.id,
        start: it.start || '',
        end: it.end || '',
      }))
      const list = slots.length > 0 ? slots : [...DEFAULT_SLOTS]
      setSlotMap(prev => ({ ...prev, [grade]: list }))
      setSlotLoaded(prev => ({ ...prev, [grade]: true }))
      setTimeSlots(list)
    } catch (e) {
      console.error('加载年级时段失败:', grade, e)
      setTimeSlots(DEFAULT_SLOTS)
    }
  }, [slotLoaded, slotMap])

  // 年级变化 → 重新加载该年级时段
  useEffect(() => {
    if (gradeFilter !== 'all') {
      loadGradeSlots(gradeFilter)
    }
  }, [gradeFilter])


  // 按年级过滤的课程
  const filteredCourses = gradeFilter === 'all'
    ? courses
    : courses.filter(c => gradeCanon(c.grade_level) === gradeFilter)

  // 按年级过滤的排课条目（网格 + 统计 + 列表共用）
  // 用 courseMap 的 grade_level 做源头归一化（不依赖 POST 写入的 course_grade 快照）
  // 只保留时间表模板(isTemplate=true)——date 生成的月度排班不属于时间表编辑器，不在此页显示
  const gradeEntries = gradeFilter === 'all'
    ? scheduleEntries
    : scheduleEntries.filter(e => gradeCanon(courseMap.get(e.course_id)?.grade_level || e.course_grade) === gradeFilter)

  /** 本月真的有排班的记录（12 月这类「特别安排」就是这种）。有它就以它为准。 */
  const datedEntries = gradeEntries.filter(e => e.isTemplate === false && e.date)

  const filteredEntries = gradeEntries.filter(e => e.isTemplate !== false)

  // 渲染用时段：年级已定义的时段 + 任何模板课实际占用的时段。
  // 不加这一步，课程放在「时段表里没有的时间」就会保存成功却永远不显示，用户以为没录进去又重录。
  const displaySlots = useMemo(() => {
    // 本月有真实排班 → 时段表直接由它生成（不然「时段表没有的时间」会被兜底塞进别的行，一格出现好几遍）
    const source = datedEntries.length > 0 ? datedEntries : filteredEntries
    const base = datedEntries.length > 0 ? [] : timeSlots.map(s => ({ id: s.id, start: s.start, end: s.end }))
    const seen = new Set(base.map(s => `${s.start}-${s.end}`))
    source.forEach(e => {
      if (!e.start_time || !e.end_time) return
      const k = `${e.start_time}-${e.end_time}`
      if (seen.has(k)) return
      seen.add(k)
      base.push({ id: `auto-${k}`, start: e.start_time, end: e.end_time })
    })
    return base.sort((a, b) => a.start.localeCompare(b.start) || a.end.localeCompare(b.end))
  }, [timeSlots, filteredEntries, datedEntries])

  function getCourseTitle(courseId: string): string {
    return courseMap.get(courseId)?.title || courseId.slice(0, 8)
  }
  function getCourseSubject(courseId: string): string {
    return courseMap.get(courseId)?.subject || ''
  }
  function getCourseGrade(courseId: string): string {
    return courseMap.get(courseId)?.grade_level || ''
  }
  function getTeacherName(teacherId: string): string {
    return teacherMap.get(teacherId)?.name || teacherId.slice(0, 8)
  }

  // ============================================================
  // 时间段增删
  // ============================================================

  // 同步当前年级时段到 slotMap（供切回时缓存）
  function commitSlots(grade: string, slots: TimeSlot[]) {
    const sorted = [...slots].sort((a, b) => a.start.localeCompare(b.start))
    setTimeSlots(sorted)
    if (grade && grade !== 'all') {
      setSlotMap(prev => ({ ...prev, [grade]: sorted }))
    }
  }

  // 确保该年级时段已入库，返回入库后的时段列表（默认时段首次编辑时落地为真实记录）
  async function ensureSlotsPersisted(): Promise<TimeSlot[]> {
    const grade = gradeFilter
    if (!grade || grade === 'all') return timeSlots
    // PB 记录 id 为 15-25 位字母数字；默认临时 id（s1..s5、s-<ts>）不符合 → 需先入库
    const isRealId = (id: string) => /^[A-Za-z0-9]{15,25}$/.test(id)
    const hasTemp = timeSlots.some(s => !isRealId(s.id))
    if (hasTemp) {
      // 把当前列表整体重建入库
      const persisted: TimeSlot[] = []
      for (let i = 0; i < timeSlots.length; i++) {
        const s = timeSlots[i]
        const rec = await pbRequest(SLOT_BASE, {
          method: 'POST',
          body: JSON.stringify({ grade, start: s.start, end: s.end, sort: i }),
        })
        persisted.push({ id: rec.id, start: s.start, end: s.end })
      }
      commitSlots(grade, persisted)
      setSlotLoaded(prev => ({ ...prev, [grade]: true }))
      return persisted
    }
    return timeSlots
  }

  async function handleRemoveTimeSlot(id: string) {
    if (!ensureEditing()) return
    const slot = timeSlots.find(s => s.id === id)
    if (slot) {
      // 只按「当前年级的时间表模板」判断，别拿全库排班来挡（别的年级用同一时段不算占用）
      const used = filteredEntries.some(
        e => e.isTemplate !== false && e.start_time === slot.start && e.end_time === slot.end
      )
      if (used) {
        toast.error(t("该时间段已有排课，无法删除"))
        return
      }
    }
    try {
      const grade = gradeFilter
      const persisted = await ensureSlotsPersisted()
      const target = persisted.find(s => s.id === id)
      if (target) {
        await pbRequest(`${SLOT_BASE}/${target.id}`, { method: 'DELETE' })
      }
      commitSlots(grade, persisted.filter(s => s.id !== id))
      toast.success(t("已删除时间段"))
    } catch (e) {
      console.error('删除时段失败:', e)
      toast.error(t("删除失败"))
    }
  }

  function startEditSlot(slot: TimeSlot) {
    if (!ensureEditing()) return
    setEditingSlotId(slot.id)
    setEditSlotStart(slot.start)
    setEditSlotEnd(slot.end)
  }

  async function saveEditSlot() {
    if (!editSlotStart || !editSlotEnd) {
      toast.error(t("请填写开始和结束时间"))
      return
    }
    if (editSlotStart >= editSlotEnd) {
      toast.error(t("结束时间必须晚于开始时间"))
      return
    }
    try {
      const grade = gradeFilter
      const persisted = await ensureSlotsPersisted()
      const edited = persisted.map(s => s.id === editingSlotId ? { ...s, start: editSlotStart, end: editSlotEnd } : s)
      const target = edited.find(s => s.id === editingSlotId)
      if (target) {
        await pbRequest(`${SLOT_BASE}/${target.id}`, {
          method: 'PATCH',
          body: JSON.stringify({ start: editSlotStart, end: editSlotEnd }),
        })
      }
      commitSlots(grade, edited)
      setEditingSlotId(null)
      toast.success(t("已更新时间段"))
    } catch (e) {
      console.error('编辑时段失败:', e)
      toast.error(t("保存失败"))
    }
  }

  async function addInlineSlot() {
    if (!inlineNewStart || !inlineNewEnd) {
      toast.error(t("请填写开始和结束时间"))
      return
    }
    if (inlineNewStart >= inlineNewEnd) {
      toast.error(t("结束时间必须晚于开始时间"))
      return
    }
    try {
      const grade = gradeFilter
      const persisted = await ensureSlotsPersisted()
      const rec = await pbRequest(SLOT_BASE, {
        method: 'POST',
        body: JSON.stringify({ grade, start: inlineNewStart, end: inlineNewEnd, sort: persisted.length }),
      })
      commitSlots(grade, [...persisted, { id: rec.id, start: inlineNewStart, end: inlineNewEnd }])
      setInlineAdding(false)
      setInlineNewStart('08:00')
      setInlineNewEnd('08:45')
      toast.success(t("已添加时间段"))
    } catch (e) {
      console.error('添加时段失败:', e)
      toast.error(t("添加失败"))
    }
  }

  // ============================================================
  // 排课 CRUD
  // ============================================================

  /** 第一步：点空格 → 选课程 + 开始时间 → 自动算结束 */
  function openAssignCourse(day: DayOfWeek, slot: TimeSlot) {
    if (!ensureEditing()) return
    setTargetDay(day)
    setTargetSlot(slot)
    setAssignCourseId('')
    setAssignStartTime(slot.start)
    setAssignCourseDialog(true)
  }

  async function handleAssignCourse() {
    if (!ensureEditing()) return
    if (!targetDay || !targetSlot) return
    if (!assignCourseId) {
      toast.error(t("请选择课程"))
      return
    }
    // 冲突检查：同一时间段可排多班（允许同一天同一时间同一年级排两个班）
    // 不同课程/班级同时间可以并存，不做阻止
    const start = assignStartTime
    const end = assignEndTime
    const conflict = filteredEntries.find(e =>
      e.day_of_week === targetDay &&
      e.course_id === assignCourseId && // 仅阻止同一课程重复排同一时间
      start < e.end_time && e.start_time < end
    )
    if (conflict) {
      toast.error(t("该课程在该时间段已排过"))
      return
    }

    try {
      await ensureMonthMaterialized()
      const course = courseMap.get(assignCourseId)
      await pbRequest(PROXY_BASE, {
        method: 'POST',
        body: JSON.stringify({
          course_id: assignCourseId,
          teacher_id: '', // 课程先行，老师后面再排
          day_of_week: targetDay,
          date: '2026-01-05',
          start_time: start,
          end_time: end,
          schedule_type: 'course_schedule',
          status: 'scheduled',
          center: '',
          course_title: course?.title || '',
          teacher_name: '',
          course_subject: course?.subject || '',
          course_grade: course?.grade_level || '',
          class_id: assignCourseId,
          notes: targetDay,
          timetable_month: month,
        }),
      })
      toast.success(t("课程已放入时间表"))
      setAssignCourseDialog(false)
      loadData()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : '创建排课失败')
    }
  }

  /** 第二步：点已放课程的格子 → 选老师 */
  function openAssignTeacher(entry: CourseScheduleEntry) {
    if (!ensureEditing()) return
    setTargetEntry(entry)
    setAssignTeacherId(entry.teacher_id || '')
    setAssignTeacherDialog(true)
  }

  async function handleAssignTeacher() {
    if (!ensureEditing()) return
    if (!targetEntry) return
    if (!assignTeacherId) {
      toast.error(t("请选择教师"))
      return
    }
    try {
      await ensureMonthMaterialized()
      const teacher = teacherMap.get(assignTeacherId)
      await pbRequest(`${PROXY_BASE}/${mapRowId(targetEntry.id)}`, {
        method: 'PATCH',
        body: JSON.stringify({
          teacher_id: assignTeacherId,
          teacher_name: teacher?.name || '',
        }),
      })
      toast.success(t("已指定教师"))
      setAssignTeacherDialog(false)
      loadData()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : '指定教师失败')
    }
  }

  async function handleDelete(entry: CourseScheduleEntry) {
    if (!ensureEditing()) return
    try {
      await ensureMonthMaterialized()
      await pbRequest(`${PROXY_BASE}/${mapRowId(entry.id)}`, { method: 'DELETE' })
      toast.success(t("排课已删除"))
      loadData()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : '删除排课失败')
    }
  }

  // 保存时间表 → 触发自动生成排班（时薪+有课程排班老师，本月真实日期，已过不动）
  async function handleSaveTimetable() {
    const [yy, mm] = month.split('-').map(Number)
    const res = await fetch('/api/schedule/generate-monthly', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ year: yy, month: mm }),
    })
    const data = await res.json()
    if (!data.success) {
      throw new Error(data.error || '生成排班失败')
    }
    setIsEditing(false)
    loadData()
    return data
  }

  function changeMonth(delta: number) {
    const [y, m] = month.split('-').map(Number)
    const d = new Date(y, m - 1 + delta, 1)
    idMapRef.current = {}
    setIsEditing(false)
    setMonth(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`)
  }

  // 该月目前只是「沿用上个月」→ 第一次真改动前，先把它落成本月自己的快照。
  // 落盘后旧行 id 会换成本月新行的 id，用 idMap 做映射，避免 PATCH/DELETE 打到历史月份的行。
  async function ensureMonthMaterialized(): Promise<void> {
    if (!monthMeta.inherited) return
    const res = await fetch('/api/schedule/materialize', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ month }),
    })
    const data = await res.json()
    if (!data.success) throw new Error(data.error || '生成本月课表失败')
    idMapRef.current = data.mapping || {}
    setMonthMeta({ sourceMonth: data.sourceMonth, inherited: false })
    await loadData()
  }

  function mapRowId(id: string): string {
    return idMapRef.current[id] || id
  }

  // 非编辑态：锁定所有改动入口
  function ensureEditing(): boolean {
    if (!isEditing) {
      toast.info(t("请先点击右上角「编辑」进入编辑状态"))
      return false
    }
    return true
  }

  // ============================================================
  // 网格构建
  // ============================================================

  function getEntries(day: DayOfWeek, start: string, end: string): CourseScheduleEntry[] {
    /**
     * 一个月可能有「特别安排」（例如 12 月补习时间表），跟全年模板不一样。
     * 以前这里只认模板 → 12 月看到的是模板 + 另一套老模板混在一起，同一节课出现两次。
     * 现在：这个月有真实排班就用真实排班（那才是真的在上什么课），没有才退回模板。
     */
    const useDated = datedEntries.length > 0
    const pool = useDated
      ? datedEntries.filter(e => e.day_of_week === day)
      : filteredEntries.filter(e => e.day_of_week === day)
    // ① 精确时段完全一致 → 落在「本行」，每节课只进自己那一行（不会重复）
    // 一个月有四个周一 → 同一节课会返回四次；按「课程+时段+老师」去重
    const seen = new Set<string>()
    const deduped = pool.filter(e => {
      const k = `${e.course_id}|${e.start_time}|${e.end_time}|${e.teacher_id}|${e.teacher_name || ''}`
      if (seen.has(k)) return false
      seen.add(k)
      return true
    })
    const exact = deduped.filter(e => e.start_time === start && e.end_time === end)
    // ② 兜底：某节课的时段在时段表里找不到对应行（比如后来新加的课时）→ 按「起始时间落在本行区间」安置，避免漏课
    const loose = (useDated ? [] : deduped).filter(e =>
      e.start_time >= start && e.start_time < end &&
      // 用它自己那行（displaySlots 里就有）就不算「找不到位置」；以前查 timeSlots，
      // 模板带来的新课时（例如 12 月 10:30–12:00）会被当成没位置 → 同一节课塞进好几行
      !displaySlots.some(sl => sl.start === e.start_time && sl.end === e.end_time))
    return [...exact, ...loose].sort((a, b) => a.start_time.localeCompare(b.start_time) || a.course_id.localeCompare(b.course_id))
  }

  function hasCourseInSlot(day: DayOfWeek, start: string, end: string): boolean {
    return getEntries(day, start, end).length > 0
  }

  // ============================================================
  // 颜色
  // ============================================================

  // 科目配色统一在 lib/subject-colors.ts（家长端/学生端课表也用同一份）

  // ============================================================
  // 渲染
  // ============================================================

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="text-center">
          <Loader2 className="h-8 w-8 animate-spin mx-auto text-indigo-500 mb-3" />
          <p className="text-gray-500 text-sm">{t("加载排课数据...")}</p>
        </div>
      </div>
    )
  }

  if (error) {
    return (
      <Card className="border-red-200 bg-red-50">
        <CardContent className="p-6 text-center">
          <AlertCircle className="h-10 w-10 mx-auto text-red-400 mb-3" />
          <p className="text-red-700 font-medium mb-1">{t('course.load_failed')}</p>
          <p className="text-red-500 text-sm mb-4">{error}</p>
          <Button variant="outline" onClick={loadData}>{t('course.retry')}</Button>
        </CardContent>
      </Card>
    )
  }

  // 构建预览数据：key = `${day}|${slotIndex}`
  const previewCells: Record<string, PreviewCell[]> = {}
  displaySlots.forEach((slot, si) => {
    DAYS.forEach(day => {
      const list = getEntries(day, slot.start, slot.end)
      if (list.length === 0) return
      previewCells[`${day}|${si}`] = list.map(e => {
        const course = courseMap.get(e.course_id)
        const subject = course?.subject || e.course_subject || ''
        return {
          title: getCourseTitle(e.course_id),
          subject: subject || undefined,
          teacher: e.teacher_id ? getTeacherName(e.teacher_id) : undefined,
          colorClass: getSubjectColor(subject),
        }
      })
    })
  })

  return (
    <div className="space-y-6">
      <TimetablePreview
        open={showPreview}
        onClose={() => setShowPreview(false)}
        gradeLabel={gradeFilter === 'all' ? '全部年级' : gradeLabel(gradeFilter)}
        days={DAYS.map(d => ({ key: d, label: DAY_LABELS[d] }))}
        slots={displaySlots.map(sl => ({ start: sl.start, end: sl.end }))}
        cells={previewCells}
      />
      {/* 标题 */}
      <div>
        <h2 className="text-xl font-bold text-gray-900 flex items-center gap-2">
          <Calendar className="h-5 w-5 text-indigo-500" />
          {t("排课管理")}
        </h2>
        <p className="text-sm text-gray-500 mt-1">
          {t("先把课程放入时间表（选课程 + 开始时间，自动算结束），再为每个时段指定教师")}
        </p>
      </div>

      {/* 统计 + 年级筛选 */}
      <div className="flex flex-wrap items-center gap-3">
        <div className="flex flex-wrap gap-3 text-sm">
          <Badge variant="secondary" className="bg-indigo-50 text-indigo-700 gap-1">
            <BookOpen className="h-3 w-3" />
            {filteredCourses.length} {t("课程")}
          </Badge>
          <Badge variant="secondary" className="bg-emerald-50 text-emerald-700 gap-1">
            <Users className="h-3 w-3" />
            {teachers.length} {t("教师")}
          </Badge>
          <Badge variant="secondary" className="bg-amber-50 text-amber-700 gap-1">
            <Clock className="h-3 w-3" />
            {filteredEntries.length} {t("排课")}
          </Badge>
          <Badge variant="secondary" className="bg-blue-50 text-blue-700 gap-1">
            {DAYS.filter(d => filteredEntries.some(e => e.day_of_week === d)).length}{t("/5 天")}
          </Badge>
        </div>

        {/* 年级筛选（排课表按当前年级编辑，无"全部"选项） */}
        <div className="flex flex-wrap items-center gap-2 ml-auto">
          <Button
            variant="outline"
            size="sm"
            onClick={() => setShowPreview(true)}
            title={t("全屏预览（适合给家长/学生看或投屏）")}
          >
            <Presentation className="h-3.5 w-3.5 mr-1" />{t("全屏预览")}
          </Button>
          {isEditing ? (
            <>
              <Button
                size="sm"
                onClick={async () => {
                  setIsSavingSchedule(true)
                  try {
                    await handleSaveTimetable()
                    toast.success(t("时间表已保存，排班已更新"))
                  } catch (e) {
                    toast.error(t("保存失败"))
                  } finally {
                    setIsSavingSchedule(false)
                  }
                }}
                disabled={isSavingSchedule}
                className="bg-green-600 hover:bg-green-700"
              >
                {isSavingSchedule ? <><Loader2 className="h-3.5 w-3.5 mr-1 animate-spin" />{t("保存中...")}</> : <><Save className="h-3.5 w-3.5 mr-1" />{t("保存")}</>}
              </Button>
              <Button variant="outline" size="sm" onClick={() => setIsEditing(false)}>
                <X className="h-3.5 w-3.5 mr-1" />{t("取消编辑")}
              </Button>
            </>
          ) : (
            <Button variant="outline" size="sm" onClick={() => setIsEditing(true)}>
              <Pencil className="h-3.5 w-3.5 mr-1" />{t("编辑")}
            </Button>
          )}
          {/* 月份切换：每个月一份课表，没改过就沿用上个月 */}
          <div className="flex items-center gap-1 rounded-md border border-gray-200 bg-white px-1 py-0.5">
            <button
              onClick={() => changeMonth(-1)}
              className="rounded px-1.5 text-sm text-gray-500 hover:bg-gray-50"
              title={t("上个月")}
            >‹</button>
            <span className="min-w-[84px] text-center text-xs font-semibold text-gray-800">
              {month.split('-')[0]}{t("年")}{Number(month.split('-')[1])}{t("月")}
            </span>
            <button
              onClick={() => changeMonth(1)}
              className="rounded px-1.5 text-sm text-gray-500 hover:bg-gray-50"
              title={t("下个月")}
            >›</button>
          </div>
          <GraduationCap className="h-4 w-4 text-gray-400" />
          <Select value={gradeFilter} onValueChange={setGradeFilter}>
            <SelectTrigger className="w-[150px]">
              <SelectValue placeholder={t("选择年级")} />
            </SelectTrigger>
            <SelectContent>
              {gradeOptions.map(g => (
                <SelectItem key={g} value={g}>{gradeLabel(g)}</SelectItem>
              ))}
              {gradeOptions.length === 0 && (
                <SelectItem value="all" disabled>{t("暂无年级")}</SelectItem>
              )}
            </SelectContent>
          </Select>
        </div>
      </div>

      {/* 每周课程表网格 — 行=时间段（左竖排），列=星期（顶横排）。手机端在容器内横滑，不顶破整页 */}
      {monthMeta.inherited && monthMeta.sourceMonth && (
        <div className="mb-2 flex items-center gap-2 rounded-md bg-amber-50 px-3 py-1.5 text-[11px] text-amber-800">
          <Info className="h-3.5 w-3.5 shrink-0" />
          <span>
            {t("本月沿用")} {monthMeta.sourceMonth.split('-')[0]}{t("年")}{Number(monthMeta.sourceMonth.split('-')[1])}{t("月")}
            {t("的课表（这月一改动就会自动存成这月自己的，之前的月份不受影响）")}
          </span>
        </div>
      )}
      <div className="overflow-x-auto -mx-1 px-1">
      <div className="grid gap-px bg-gray-200 rounded-lg overflow-hidden w-max min-w-full">
        {/* 表头行：左列标题 + 星期横排 */}
        <div
          className="grid items-stretch"
          style={{ gridTemplateColumns: `${TIME_COL_W}px repeat(${DAYS.length}, minmax(${DAY_COL_MIN_W}px, 1fr))`, minWidth: GRID_MIN_W }}
        >
          <div className="bg-gray-100 p-3 text-center text-xs font-semibold text-gray-500 uppercase tracking-wider">
            {t("时间段")}
          </div>
          {DAYS.map(day => (
            <div key={`h-${day}`} className="bg-gray-100 p-3 text-center font-semibold text-gray-700">
              <div>{DAY_LABELS[day]}</div>
              <div className="text-xs text-gray-400 font-normal mt-0.5">
                {filteredEntries.filter(e => e.day_of_week === day).length} {t("节")}
              </div>
            </div>
          ))}
        </div>

        {/* 每行一个时间段 */}
        {displaySlots.map(slot => (
          <div
            key={`row-${slot.id}`}
            className="grid items-stretch"
            style={{ gridTemplateColumns: `${TIME_COL_W}px repeat(${DAYS.length}, minmax(${DAY_COL_MIN_W}px, 1fr))`, minWidth: GRID_MIN_W }}
          >
            {/* 时间段列（左竖排）— 点击原地编辑 */}
            <div className="bg-white p-1.5 text-xs text-gray-500 font-medium flex items-center justify-center border-r border-gray-100">
              {editingSlotId === slot.id ? (
                <div className="flex items-center gap-1">
                  <select
                    value={editSlotStart}
                    onChange={e => setEditSlotStart(e.target.value)}
                    className="h-7 w-[54px] text-[11px] border rounded px-1"
                  >
                    {getTimeOptions().map(t => <option key={t} value={t}>{t}</option>)}
                  </select>
                  <span className="text-gray-300">-</span>
                  <select
                    value={editSlotEnd}
                    onChange={e => setEditSlotEnd(e.target.value)}
                    className="h-7 w-[54px] text-[11px] border rounded px-1"
                  >
                    {getTimeOptions().map(t => <option key={t} value={t}>{t}</option>)}
                  </select>
                  <button
                    className="text-green-600 hover:text-green-700 ml-0.5"
                    onClick={saveEditSlot}
                    title={t("保存")}
                  >
                    <Check className="h-3.5 w-3.5" />
                  </button>
                  <button
                    className="text-gray-400 hover:text-gray-600"
                    onClick={() => setEditingSlotId(null)}
                    title={t("取消")}
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              ) : isEditing ? (
                <div className="group flex items-center gap-1 w-full justify-center">
                  <button
                    className="flex items-center gap-1 hover:text-indigo-600"
                    onClick={() => startEditSlot(slot)}
                    title={t("点击修改时间段")}
                  >
                    <Clock className="h-3 w-3" />
                    <span>{slot.start}-{slot.end}</span>
                    <Pencil className="h-2.5 w-2.5 opacity-0 group-hover:opacity-100 text-indigo-400" />
                  </button>
                  <button
                    className="shrink-0 text-gray-300 hover:text-red-600"
                    onClick={() => handleRemoveTimeSlot(slot.id)}
                    title={t("删除时间段")}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ) : (
                <span className="flex items-center gap-1 text-gray-600">
                  <Clock className="h-3 w-3 text-gray-400" />
                  <span>{slot.start}-{slot.end}</span>
                </span>
              )}
            </div>

            {/* 该时段各星期格子 — 一个格子可堆叠多个课程 */}
            {DAYS.map(day => {
              const entries = getEntries(day, slot.start, slot.end)
              const hasCourse = entries.length > 0
              const cellKey = `${day}-${slot.id}`

              return (
                <div
                  key={cellKey}
                  className={`bg-white p-1 min-h-[84px] border rounded-sm flex flex-col gap-1 ${
                    hasCourse
                      ? 'border-gray-200'
                      : isEditing
                        ? 'border-dashed border-gray-200 hover:bg-indigo-50 hover:border-indigo-300 transition-all'
                        : 'border-dashed border-gray-100'
                  }`}
                >
                  {/* 堆叠的课程卡片（一个格子多个） */}
                  {entries.map(entry => {
                    const course = courseMap.get(entry.course_id)
                    const subject = course?.subject || entry.course_subject || ''
                    const colorClass = getSubjectColor(subject)
                    const noTeacher = !entry.teacher_id
                    return (
                      <div
                        key={entry.id}
                        className={`px-1.5 py-1 rounded-sm border ${colorClass} relative group ${
                          isEditing ? 'cursor-pointer' : ''
                        } ${noTeacher ? 'ring-1 ring-amber-300' : ''}`}
                        onClick={isEditing ? () => openAssignTeacher(entry) : undefined}
                        title={isEditing ? (noTeacher ? '点击指定教师' : '点击更换教师') : undefined}
                      >
                        <div className="font-semibold text-[11px] leading-tight truncate">
                          {getCourseTitle(entry.course_id)}
                        </div>
                        <div className="flex items-center gap-1 text-[10px] text-gray-500 mt-0.5">
                          {noTeacher ? (
                            <span className="text-amber-600 font-medium italic truncate">{t("待排教师")}</span>
                          ) : (
                            <>
                              <UserCheck className="h-2.5 w-2.5 shrink-0" />
                              <span className="truncate">{getTeacherName(entry.teacher_id)}</span>
                            </>
                          )}
                        </div>
                        {subject && (
                          <div className="text-[10px] text-gray-400 mt-0.5 truncate">
                            {subject}{course?.grade_level ? ` · ${gradeLabel(course.grade_level)}` : ''}
                          </div>
                        )}
                        {isEditing && (
                          <button
                            className="absolute top-0.5 right-0.5 opacity-0 group-hover:opacity-100 bg-white/80 rounded-full p-0.5 text-red-400 hover:text-red-600 transition-all"
                            onClick={(e) => {
                              e.stopPropagation()
                              handleDelete(entry)
                            }}
                            title={t("删除排课")}
                          >
                            <X className="h-3 w-3" />
                          </button>
                        )}
                      </div>
                    )
                  })}

                  {/* 空/追加按钮 — 仅编辑态显示 */}
                  {isEditing && (
                    <button
                      className={`flex items-center justify-center ${
                        hasCourse
                          ? 'mt-auto text-[10px] text-gray-300 hover:text-indigo-500 hover:bg-indigo-50 rounded py-0.5 transition-colors'
                          : 'flex-1 text-gray-300 hover:text-indigo-500 text-sm'
                      }`}
                      onClick={() => openAssignCourse(day, slot)}
                      title={t("点击放入课程")}
                    >
                      <Plus className={`${hasCourse ? 'h-3 w-3' : 'h-4 w-4'} mr-0.5`} />
                      <span className={hasCourse ? 'text-[10px]' : 'text-xs'}>{hasCourse ? '添加' : '添加课程'}</span>
                    </button>
                  )}
                </div>
              )
            })}
          </div>
        ))}

        {/* 添加时段行（网格底部加号）— 仅编辑态显示 */}
        {!isEditing ? null : inlineAdding ? (
          <div className="grid items-stretch" style={{ gridTemplateColumns: `${TIME_COL_W}px repeat(${DAYS.length}, minmax(${DAY_COL_MIN_W}px, 1fr))`, minWidth: GRID_MIN_W }}>
            <div className="bg-white p-1.5 flex items-center justify-center border-r border-gray-100">
              <div className="flex items-center gap-1">
                <select
                  value={inlineNewStart}
                  onChange={e => setInlineNewStart(e.target.value)}
                  className="h-7 w-[54px] text-[11px] border rounded px-1"
                >
                  {getTimeOptions().map(t => <option key={t} value={t}>{t}</option>)}
                </select>
                <span className="text-gray-300">-</span>
                <select
                  value={inlineNewEnd}
                  onChange={e => setInlineNewEnd(e.target.value)}
                  className="h-7 w-[54px] text-[11px] border rounded px-1"
                >
                  {getTimeOptions().map(t => <option key={t} value={t}>{t}</option>)}
                </select>
                <button className="text-green-600 hover:text-green-700 ml-0.5" onClick={addInlineSlot} title={t("保存时段")}>
                  <Check className="h-3.5 w-3.5" />
                </button>
                <button className="text-gray-400 hover:text-gray-600" onClick={() => setInlineAdding(false)} title={t("取消")}>
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
            <div className="col-span-7 bg-gray-50 text-[10px] text-gray-400 flex items-center justify-center">
              {t("新时段将按时间自动排序")}
            </div>
          </div>
        ) : (
          <div className="grid items-stretch" style={{ gridTemplateColumns: `${TIME_COL_W}px repeat(${DAYS.length}, minmax(${DAY_COL_MIN_W}px, 1fr))`, minWidth: GRID_MIN_W }}>
            <button
              className="bg-gray-50 hover:bg-indigo-50 text-indigo-500 flex items-center justify-center gap-1 py-2 border-r border-gray-100 text-xs font-medium transition-colors"
              onClick={() => setInlineAdding(true)}
              title={t("添加时间段")}
            >
              <Plus className="h-3.5 w-3.5" /> {t("时段")}
            </button>
            <div className="col-span-7 bg-gray-50" />
          </div>
        )}
      </div>
      </div>

      {/* 排课列表（底部） */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base flex items-center gap-2">
            <Clock className="h-4 w-4 text-indigo-500" />
            {t("所有排课 (")}{filteredEntries.length})
            {gradeFilter !== 'all' && (
              <Badge variant="secondary" className="text-xs bg-indigo-50 text-indigo-700">
                {gradeLabel(gradeFilter)}
              </Badge>
            )}
          </CardTitle>
          <CardDescription>{t("当前学期课程安排总览")}</CardDescription>
        </CardHeader>
        <CardContent>
          {filteredEntries.length === 0 ? (
            <div className="text-center py-8 text-gray-400">
              <Calendar className="h-10 w-10 mx-auto mb-2 text-gray-300" />
              <p className="text-sm">{t("暂无排课数据")}</p>
              <p className="text-xs mt-1">{t("点击时间表格子，选课程放入时间表")}</p>
            </div>
          ) : (
            <div className="space-y-2">
              {filteredEntries
                .sort((a, b) => DAYS.indexOf(a.day_of_week) - DAYS.indexOf(b.day_of_week) || a.start_time.localeCompare(b.start_time))
                .map(entry => {
                  const subject = getCourseSubject(entry.course_id)
                  const colorClass = getSubjectColor(subject)
                  const noTeacher = !entry.teacher_id
                  return (
                    <div
                      key={entry.id}
                      className={`flex items-center justify-between p-3 rounded-lg border ${colorClass} hover:shadow-sm transition-shadow`}
                    >
                      <div className="flex items-center gap-4 min-w-0">
                        {/* 时间 */}
                        <div className="text-center shrink-0 w-14">
                          <div className="text-xs font-bold text-gray-700">{entry.start_time}</div>
                          <div className="text-[10px] text-gray-400">{entry.end_time}</div>
                        </div>

                        {/* 分隔 */}
                        <div className="w-px h-8 bg-gray-200 shrink-0" />

                        {/* 信息 */}
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="font-semibold text-sm truncate">
                              {getCourseTitle(entry.course_id)}
                            </span>
                            {subject && (
                              <Badge variant="outline" className="text-[10px] px-1.5 py-0">
                                {subject}
                              </Badge>
                            )}
                          </div>
                          <div className="flex items-center gap-3 text-xs text-gray-500 mt-0.5">
                            <span className="flex items-center gap-1">
                              <UserCheck className="h-3 w-3" />
                              {noTeacher
                                ? <span className="text-amber-600 italic">{t("待排教师")}</span>
                                : getTeacherName(entry.teacher_id)}
                            </span>
                            <span className="flex items-center gap-1">
                              <Calendar className="h-3 w-3" />
                              {DAY_LABELS[entry.day_of_week]}
                            </span>
                            {getCourseGrade(entry.course_id) && (
                              <span className="flex items-center gap-1">
                                <GraduationCap className="h-3 w-3" />
                                {getCourseGrade(entry.course_id)}
                              </span>
                            )}
                          </div>
                        </div>
                      </div>

                      {/* 操作 — 仅编辑态显示 */}
                      {isEditing && (
                      <div className="flex items-center gap-1 shrink-0">
                        {noTeacher && (
                          <Button
                            variant="outline"
                            size="sm"
                            className="text-xs h-8"
                            onClick={() => openAssignTeacher(entry)}
                          >
                            <UserCheck className="h-3 w-3 mr-1" />
                            {t("排教师")}
                          </Button>
                        )}
                        <Button
                          variant="ghost"
                          size="sm"
                          className="text-red-400 hover:text-red-600 h-8 w-8 p-0"
                          onClick={() => handleDelete(entry)}
                          title={t("删除排课")}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                      )}
                    </div>
                  )
                })}
            </div>
          )}
        </CardContent>
      </Card>

      {/* ================================================================ */}
      {/* 弹窗：给空格子放课程（第一步） */}
      {/* ================================================================ */}
      <Dialog open={assignCourseDialog} onOpenChange={setAssignCourseDialog}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>{t("放入课程")}</DialogTitle>
            <DialogDescription>
              {targetDay ? `${DAY_LABELS[targetDay]} · ${targetSlot?.start}-${targetSlot?.end}` : ''}
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-2">
            <div>
              <Label className="text-sm font-medium text-gray-700 mb-1.5 block">
                {t("选择课程")} <span className="text-red-500">*</span>
              </Label>
              <Select value={assignCourseId} onValueChange={setAssignCourseId}>
                <SelectTrigger>
                  <SelectValue placeholder={t("选择要排课的课程")} />
                </SelectTrigger>
                <SelectContent>
                  {filteredCourses.map(course => (
                    <SelectItem key={course.id} value={course.id}>
                      {course.title}{course.grade_level ? ` (${gradeLabel(course.grade_level)})` : ''}
                      {course.duration ? ` · ${course.duration}分` : ''}
                    </SelectItem>
                  ))}
                  {filteredCourses.length === 0 && (
                    <SelectItem value="__none__" disabled>{t("该年级暂无课程")}</SelectItem>
                  )}
                </SelectContent>
              </Select>
            </div>

            <div>
              <Label className="text-sm font-medium text-gray-700 mb-1.5 block">
                {t("开始时间")} <span className="text-red-500">*</span>
              </Label>
              <select
                value={assignStartTime}
                onChange={e => setAssignStartTime(e.target.value)}
                className="h-10 w-full text-sm border rounded px-3"
              >
                {getTimeOptions().map(t => <option key={t} value={t}>{t}</option>)}
              </select>
            </div>

            {/* 自动算出的结束时间 */}
            {assignCourseId && (
              <div className="bg-indigo-50 rounded-lg p-3 flex items-center justify-between text-sm">
                <span className="text-gray-600">{t("结束时间（自动）")}</span>
                <span className="font-bold text-indigo-700">
                  {assignEndTime}
                  <span className="text-xs text-gray-500 ml-2">
                    ({courseMap.get(assignCourseId)?.duration || 60}{t("分)")}
                  </span>
                </span>
              </div>
            )}
          </div>

          <DialogFooter className="gap-2">
            <Button variant="outline" onClick={() => setAssignCourseDialog(false)}>
              {t("取消")}
            </Button>
            <Button onClick={handleAssignCourse}>
              <Plus className="h-4 w-4 mr-1" />
              {t("放入时间表")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ================================================================ */}
      {/* 弹窗：给已排课程指定教师（第二步） */}
      {/* ================================================================ */}
      <Dialog open={assignTeacherDialog} onOpenChange={setAssignTeacherDialog}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>{t("指定教师")}</DialogTitle>
            <DialogDescription>
              {targetEntry ? (
                <>{t("为「")}{getCourseTitle(targetEntry.course_id)}{t("」选择授课教师")}</>
              ) : ''}
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-2">
            <div>
              <Label className="text-sm font-medium text-gray-700 mb-1.5 block">
                {t("选择教师")} <span className="text-red-500">*</span>
              </Label>
              <Select value={assignTeacherId} onValueChange={setAssignTeacherId}>
                <SelectTrigger>
                  <SelectValue placeholder={t("选择授课教师")} />
                </SelectTrigger>
                <SelectContent>
                  {teachers.map(teacher => (
                    <SelectItem key={teacher.id} value={teacher.id}>
                      {teacher.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          <DialogFooter className="gap-2">
            <Button variant="outline" onClick={() => setAssignTeacherDialog(false)}>
              {t("取消")}
            </Button>
            <Button onClick={handleAssignTeacher}>
              <UserCheck className="h-4 w-4 mr-1" />
              {t("确认指定")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
