"use client"
import { localDateKey } from '@/lib/date-utils'

import { useEffect, useState, useMemo, useCallback } from "react"
import Link from "next/link"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import {
  Calendar, Clock, Users, GraduationCap, BookOpen, Bell, School,
  ChevronLeft, ChevronRight, MapPin, X,
} from "lucide-react"

// ── Hooks ──
import { gradeLabel } from "@/lib/grades"
import { useSchedule, Schedule } from "@/hooks/useSchedule"
import { useCourses } from "@/hooks/useCourses"
import { useStudents } from "@/hooks/useStudents"
import { useTeachers } from "@/hooks/useTeachers"
import { useLanguage } from "@/contexts/language-context"
import PageHelpButton from "@/components/help/PageHelpButton"

// ── Constants ──
const WEEKDAYS_SHORT = ["日", "一", "二", "三", "四", "五", "六"]
const MONTH_NAMES = ["一月", "二月", "三月", "四月", "五月", "六月", "七月", "八月", "九月", "十月", "十一月", "十二月"]

const EVENT_COLORS: Record<string, string> = {
  scheduled:   "bg-blue-500",
  confirmed:   "bg-emerald-500",
  in_progress: "bg-amber-500",
  completed:   "bg-gray-400",
  cancelled:   "bg-red-400",
  activity:    "bg-purple-500",
}

// ── Helpers ──
function fmtDate(y: number, m: number, d: number): string {
  const mm = String(m).padStart(2, "0")
  const dd = String(d).padStart(2, "0")
  return `${y}-${mm}-${dd}`
}

function todayStr(): string {
  return localDateKey()
}

// ─────────────────────────────────────────────
//  Monthly Calendar Sub-Component
// ─────────────────────────────────────────────
function MonthCalendar({
  schedules,
  loading,
  activities = [],
}: {
  schedules: Schedule[]
  loading: boolean
  activities?: { id: string; title: string; date: string; center: string }[]
}) {
  const now = new Date()
  const [year, setYear] = useState(now.getFullYear())
  const [month, setMonth] = useState(now.getMonth() + 1) // 1-indexed
  const [selectedDate, setSelectedDate] = useState<string | null>(null)
  const today = todayStr()
  const { t } = useLanguage()

  // Navigate
  const prevMonth = () => {
    if (month === 1) { setYear(y => y - 1); setMonth(12) }
    else setMonth(m => m - 1)
    setSelectedDate(null)
  }
  const nextMonth = () => {
    if (month === 12) { setYear(y => y + 1); setMonth(1) }
    else setMonth(m => m + 1)
    setSelectedDate(null)
  }
  const goToday = () => {
    setYear(now.getFullYear())
    setMonth(now.getMonth() + 1)
    setSelectedDate(null)
  }

  // Build calendar grid
  const grid = useMemo(() => {
    const firstDay = new Date(year, month - 1, 1)
    const lastDay = new Date(year, month, 0)
    const startDow = firstDay.getDay() // 0=Sun
    const totalDays = lastDay.getDate()

    const cells: (number | null)[] = []
    for (let i = 0; i < startDow; i++) cells.push(null) // leading blanks
    for (let d = 1; d <= totalDays; d++) cells.push(d)

    // pad to full weeks
    while (cells.length % 7 !== 0) cells.push(null)

    return cells
  }, [year, month])

  // Index schedules by date
  const scheduleMap = useMemo(() => {
    const map: Record<string, Schedule[]> = {}
    for (const s of schedules) {
      if (!s.date) continue
      const d = s.date.split("T")[0].split(" ")[0]
      if (!map[d]) map[d] = []
      map[d].push(s)
    }
    return map
  }, [schedules])

  // Selected day details
  const selectedSchedules = selectedDate ? (scheduleMap[selectedDate] || []) : []

  // Index activities by date
  const activityMap = useMemo(() => {
    const map: Record<string, { id: string; title: string; center: string }[]> = {}
    for (const a of activities) {
      const d = a.date.split("T")[0].split(" ")[0]
      if (!map[d]) map[d] = []
      map[d].push(a)
    }
    return map
  }, [activities])
  const selectedActivities = selectedDate ? (activityMap[selectedDate] || []) : []

  return (
    <Card className="overflow-hidden">
      <CardHeader className="pb-2">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Calendar className="h-5 w-5 text-primary" />
            <CardTitle>
              {year}{t("年")}{MONTH_NAMES[month - 1]}
            </CardTitle>
          </div>
          <div className="flex items-center gap-1">
            <Button variant="outline" size="sm" onClick={goToday} className="text-xs h-8">
                            {t("今天")}
                          </Button>
            <Button variant="ghost" size="icon" className="h-8 w-8" onClick={prevMonth}>
              <ChevronLeft className="h-4 w-4" />
            </Button>
            <Button variant="ghost" size="icon" className="h-8 w-8" onClick={nextMonth}>
              <ChevronRight className="h-4 w-4" />
            </Button>
          </div>
        </div>
      </CardHeader>
      <CardContent className="p-0">
        {loading ? (
          <div className="p-4 space-y-2">
            {[1, 2, 3].map(i => <Skeleton key={i} className="h-16 w-full" />)}
          </div>
        ) : (
          <div className="flex flex-col lg:flex-row">
            {/* ── Calendar Grid ── */}
            <div className="flex-1 p-2 sm:p-3">
              {/* Weekday headers */}
              <div className="grid grid-cols-7 mb-1">
                {WEEKDAYS_SHORT.map((d, i) => (
                  <div
                    key={i}
                    className="text-center text-xs font-medium text-gray-500 py-1"
                  >
                    {d}
                  </div>
                ))}
              </div>
              {/* Day cells */}
              <div className="grid grid-cols-7 gap-px bg-gray-100 rounded-lg overflow-hidden">
                {grid.map((day, idx) => {
                  if (day === null) {
                    return <div key={`empty-${idx}`} className="bg-white min-h-[60px] sm:min-h-[80px]" />
                  }
                  const dateStr = fmtDate(year, month, day)
                  const isToday = dateStr === today
                  const isSelected = dateStr === selectedDate
                  const dayEvents = scheduleMap[dateStr] || []
                  const uniqueClasses = [...new Set(dayEvents.map(s => s.class_name || s.teacher_name || "课"))]

                  return (
                    <button
                      key={dateStr}
                      onClick={() => setSelectedDate(isSelected ? null : dateStr)}
                      className={`bg-white text-left p-1 sm:p-1.5 min-h-[60px] sm:min-h-[80px] transition-colors hover:bg-gray-50 focus:outline-none focus:ring-2 focus:ring-inset focus:ring-primary ${
                        isSelected ? "ring-2 ring-inset ring-primary bg-primary/5" : ""
                      }`}
                    >
                      <span
                        className={`inline-flex items-center justify-center w-6 h-6 rounded-full text-xs font-medium ${
                          isToday
                            ? "bg-primary text-primary-foreground"
                            : "text-gray-700"
                        }`}
                      >
                        {day}
                      </span>
                      {/* Event indicators */}
                      <div className="mt-0.5 space-y-0.5">
                        {uniqueClasses.slice(0, 3).map((name, i) => (
                          <div
                            key={i}
                            className="flex items-center gap-1"
                            title={name}
                          >
                            <span
                              className={`w-1.5 h-1.5 rounded-full flex-shrink-0 ${
                                EVENT_COLORS[dayEvents[i]?.status || "scheduled"] || EVENT_COLORS.scheduled
                              }`}
                            />
                            <span className="text-[10px] text-gray-600 truncate leading-tight">
                              {name.length > 8 ? name.slice(0, 8) + "…" : name}
                            </span>
                          </div>
                        ))}
                        {(activityMap[dateStr] || []).slice(0, 3).map((act) => (
                          <div key={`act-${act.id}`} className="flex items-center gap-1" title={act.title}>
                            <span className={`w-1.5 h-1.5 rounded-full flex-shrink-0 ${act.center === 'all' ? 'bg-amber-400' : 'bg-violet-400'}`} />
                            <span className="text-[10px] text-gray-600 truncate leading-tight">
                              {(act.title || "活动").length > 8 ? (act.title || "活动").slice(0, 8) + "…" : (act.title || "活动")}
                            </span>
                          </div>
                        ))}
                        {(activityMap[dateStr] || []).length > 3 && (
                          <span className="text-[10px] text-gray-400">
                            +{(activityMap[dateStr] || []).length - 3} {t("活动")}
                          </span>
                        )}
                        {uniqueClasses.length > 3 && (
                          <span className="text-[10px] text-gray-400">
                            +{uniqueClasses.length - 3} {t("更多")}
                          </span>
                        )}
                      </div>
                    </button>
                  )
                })}
              </div>
            </div>

            {/* ── Side Panel: Selected Day Details ── */}
            {selectedDate && (
              <div className="lg:w-80 border-t lg:border-t-0 lg:border-l border-gray-200 p-3 sm:p-4 bg-gray-50/50">
                <div className="flex items-center justify-between mb-3">
                  <h4 className="font-semibold text-sm">
                    {selectedDate}
                    <span className="ml-2 text-xs text-gray-400 font-normal">
                      {new Date(selectedDate).toLocaleDateString("zh-CN", { weekday: "long" })}
                    </span>
                  </h4>
                  <Button variant="ghost" size="icon" className="h-6 w-6" onClick={() => setSelectedDate(null)}>
                    <X className="h-3.5 w-3.5" />
                  </Button>
                </div>
                {selectedSchedules.length === 0 && selectedActivities.length === 0 ? (
                  <div className="text-center py-8 text-gray-400">
                    <Calendar className="h-6 w-6 mx-auto mb-1 opacity-30" />
                    <p className="text-xs">{t("当日无课程安排")}</p>
                  </div>
                ) : (
                  <div className="space-y-2 max-h-[400px] overflow-y-auto">
                    {selectedSchedules
                      .sort((a, b) => a.start_time.localeCompare(b.start_time))
                      .map(s => (
                        <div
                          key={s.id}
                          className="bg-white rounded-lg border p-2.5 hover:shadow-sm transition-shadow"
                        >
                          <div className="flex items-center justify-between mb-1">
                            <span className="font-medium text-xs truncate">
                              {s.class_name || s.teacher_name || "—"}
                            </span>
                            <Badge
                              variant="outline"
                              className={`text-[10px] px-1.5 py-0 ${
                                s.status === "in_progress"
                                  ? "border-amber-300 bg-amber-50 text-amber-700"
                                  : s.status === "completed"
                                  ? "border-gray-300 bg-gray-50 text-gray-500"
                                  : s.status === "cancelled"
                                  ? "border-red-300 bg-red-50 text-red-500"
                                  : "border-blue-300 bg-blue-50 text-blue-700"
                              }`}
                            >
                              {s.status === "scheduled" ? t("待定") :
                               s.status === "confirmed" ? t("已确认") :
                               s.status === "in_progress" ? t("进行中") :
                               s.status === "completed" ? t("已完成") :
                               s.status === "cancelled" ? t("已取消") : s.status}
                            </Badge>
                          </div>
                          <div className="flex items-center gap-2 text-[11px] text-gray-500">
                            <Clock className="h-3 w-3" />
                            <span>{s.start_time?.slice(0, 5)} — {s.end_time?.slice(0, 5)}</span>
                          </div>
                          {(s.room || s.center) && (
                            <div className="flex items-center gap-2 text-[11px] text-gray-500 mt-0.5">
                              <MapPin className="h-3 w-3" />
                              <span>{s.room || s.center}</span>
                            </div>
                          )}
                        </div>
                      ))}
                  </div>
                )}
                {selectedActivities.length > 0 && (
                  <div className="mt-3 space-y-2">
                    <div className="text-[11px] font-semibold text-gray-500 flex items-center gap-1">
                      <span className="w-1.5 h-1.5 rounded-full bg-violet-400 inline-block" /> {t("活动")}
                    </div>
                    {selectedActivities.map(a => (
                      <div key={a.id} className="bg-white rounded-lg border p-2.5 hover:shadow-sm transition-shadow">
                        <div className="font-medium text-xs">{a.title}</div>
                        <div className="flex items-center gap-1.5 mt-1">
                          <span className={`text-[10px] px-1.5 py-0 rounded-full border ${a.center === 'all' ? "border-amber-300 bg-amber-50 text-amber-700" : "border-violet-300 bg-violet-50 text-violet-700"}`}>
                            {a.center === 'all' ? t("全中心") : (a.center === 'PU1' ? t("中学PU1") : t("小学BATU14"))}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </CardContent>
    </Card>
  )
}

// ─────────────────────────────────────────────
//  Main Page
// ─────────────────────────────────────────────
export default function EducationOverviewPage() {
  const today = todayStr()
  const { t } = useLanguage()

  const { schedules, loading: schedLoading, fetchSchedules } = useSchedule()
  // 这个页面用 useSchedule() 但从来没人调 fetchSchedules()（全项目只有 CalendarScheduleView 调过）
  // → 课程表/今日课节恒为空。这里补上首次拉取。
  useEffect(() => { fetchSchedules() }, [fetchSchedules])
  const { courses, loading: courseLoading } = useCourses()
  const { students, loading: studentLoading } = useStudents()
  const { teachers, loading: teacherLoading } = useTeachers()

  // Activities
  const [activities, setActivities] = useState<{ id: string; title: string; date: string; center: string }[]>([])
  useEffect(() => {
    // load current & next month activities
    fetch(`/api/pocketbase-proxy/api/collections/activities/records?sort=date&perPage=200`)
      .then(r => r.json())
      .then(d => {
        const items = (d?.items || []).map((a: any) => ({
          id: a.id, title: a.title, date: String(a.date).slice(0, 10), center: a.center || 'all',
        }))
        setActivities(items)
      })
      .catch(() => {})
  }, [])

  const loading = schedLoading || courseLoading || studentLoading || teacherLoading

  // 按年级分组的「班级」（PB 无 classes 表：班级 = 年级 + 该年级课程）
  const gradeGroups = useMemo<{ grade: string; students: number; courses: string[] }[]>(() => {
    const m = new Map<string, { grade: string; students: number; courses: string[] }>()
    students.forEach((s: any) => {
      const g = String(gradeLabel(s.grade) || "未分年级").trim()
      const cur = m.get(g) || { grade: g, students: 0, courses: [] as string[] }
      cur.students += 1
      m.set(g, cur)
    })
    courses.forEach((c: any) => {
      const g = String(gradeLabel(c.grade_level || c.grade) || "未分年级").trim()
      const cur = m.get(g) || { grade: g, students: 0, courses: [] as string[] }
      const title = String(c.title || c.name || "")
      if (title && !cur.courses.includes(title)) cur.courses.push(title)
      m.set(g, cur)
    })
    const out: { grade: string; students: number; courses: string[] }[] = []
    m.forEach(v => out.push(v))
    return out.sort((a, b) => b.students - a.students)
  }, [students, courses])

  // Stats
  const todayClasses = schedules.filter((s: Schedule) => s.date === today).length

  const stats = {
    totalStudents: students.length,
    totalTeachers: teachers.length,
    totalClasses: gradeGroups.length,
    totalCourses: courses.length,
    todayClasses,
  }

  return (
    <div className="p-4 sm:p-6 space-y-6 max-w-7xl mx-auto">
      <div>
        <div className="flex items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-2xl font-bold text-gray-900">{t("教育概览")}</h1>
              <PageHelpButton title={t("教育概览")} description={t("课程表 · 班级总览 · 公告动态")} />
            </div>
            <p className="text-gray-500 mt-1">{t("课程表 · 班级总览 · 公告动态")}</p>
          </div>
          <Link href="/activities">
            <Button variant="outline" size="sm" className="h-9 gap-1.5">
              <Calendar className="h-4 w-4" />{t("管理活动")}
            </Button>
          </Link>
        </div>
      </div>

      {/* ── Quick Stats ── */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
        {[
          { icon: GraduationCap, label: t("学生"), value: stats.totalStudents, color: "text-blue-600 bg-blue-50" },
          { icon: Users, label: t("教师"), value: stats.totalTeachers, color: "text-green-600 bg-green-50" },
          { icon: BookOpen, label: t("课程"), value: stats.totalCourses, color: "text-purple-600 bg-purple-50" },
          { icon: School, label: t("班级"), value: stats.totalClasses, color: "text-orange-600 bg-orange-50" },
          { icon: Clock, label: t("今日课节"), value: stats.todayClasses, color: "text-cyan-600 bg-cyan-50" },
        ].map((item, i) => (
          <Card key={i} className="border-0 shadow-sm">
            <CardContent className="p-3 sm:p-4 flex items-center gap-3">
              <div className={`p-2 rounded-lg ${item.color}`}>
                <item.icon className="h-4 w-4" />
              </div>
              <div>
                <p className="text-xs text-gray-500">{item.label}</p>
                <p className="text-lg font-bold text-gray-900">
                  {loading ? <Skeleton className="h-5 w-8" /> : item.value}
                </p>
              </div>
            </CardContent>
          </Card>
        ))}
      </div>

      {/* ═══════════════════════════════ */}
      {/*  📅 月度课程日历               */}
      {/* ═══════════════════════════════ */}
      <MonthCalendar schedules={schedules} loading={schedLoading} activities={activities} />

      {/* ═══════════════════════════════ */}
      {/* 班级总览 + 公告               */}
      {/* ═══════════════════════════════ */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* 班级总览 */}
        <Card>
          <CardHeader className="pb-2">
            <div className="flex items-center gap-2">
              <School className="h-5 w-5 text-primary" />
              <CardTitle>{t("班级总览")}</CardTitle>
            </div>
            <CardDescription>{t("所有班级及当前状态")}</CardDescription>
          </CardHeader>
          <CardContent>
            {loading ? (
              <div className="space-y-2">{[1, 2, 3].map(i => <Skeleton key={i} className="h-12 w-full" />)}</div>
            ) : gradeGroups.length === 0 ? (
              <div className="text-center py-8 text-gray-400">
                <School className="h-8 w-8 mx-auto mb-2 opacity-30" />
                <p>{t("暂无班级数据")}</p>
              </div>
            ) : (
              <div className="space-y-2 max-h-[400px] overflow-y-auto">
                {gradeGroups.slice(0, 10).map((g) => (
                  <div key={String(g.grade || g)} className="flex items-center justify-between p-3 rounded-lg border hover:bg-gray-50 transition-colors">
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-8 h-8 rounded-full bg-primary/10 flex items-center justify-center flex-shrink-0">
                        <Users className="h-4 w-4 text-primary" />
                      </div>
                      <div className="min-w-0">
                        <p className="font-medium text-sm truncate">{t(g.grade)}</p>
                        <p className="text-xs text-gray-500 truncate">
                          {g.courses.length > 0 ? g.courses.slice(0, 2).join("、") : t("未设课程")}
                          {g.courses.length > 2 ? ` ${t("等")} ${g.courses.length} ${t("门")}` : ""}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-3 flex-shrink-0">
                      <Badge variant="outline" className="text-xs">
                        {g.students} {t("人")}
                      </Badge>
                      <Badge variant="secondary" className="text-xs bg-green-100 text-green-700">
                        {g.courses.length} {t("门课")}
                      </Badge>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        {/* 最新公告（活动 = 公告动态，与 /activities 同源） */}
        <Card>
          <CardHeader className="pb-2">
            <div className="flex items-center gap-2">
              <Bell className="h-5 w-5 text-primary" />
              <CardTitle>{t("最新公告")}</CardTitle>
            </div>
            <CardDescription>{t("活动与通知动态（同「管理活动」）")}</CardDescription>
          </CardHeader>
          <CardContent>
            {activities.length === 0 ? (
              <div className="text-center py-8 text-gray-400">
                <Bell className="h-8 w-8 mx-auto mb-2 opacity-30" />
                <p>{t("暂无公告")}</p>
              </div>
            ) : (
              <div className="space-y-3 max-h-[400px] overflow-y-auto">
                {activities.slice(0, 8).map((a) => (
                  <div key={a.id} className="flex gap-3 p-3 rounded-lg border hover:bg-gray-50 transition-colors">
                    <div className="flex-shrink-0 mt-1"><div className="w-2 h-2 rounded-full bg-primary" /></div>
                    <div className="min-w-0 flex-1">
                      <p className="font-medium text-sm">{a.title}</p>
                      <p className="text-[10px] text-gray-400 mt-1">
                        {a.date}{a.center && a.center !== "all" ? ` · ${a.center}` : ""}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  )
}
