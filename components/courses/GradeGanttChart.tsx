"use client"

import { useState, useEffect, useCallback } from "react"
import { Card, CardContent } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { AlertCircle, RefreshCw } from "lucide-react"
import { gradeCanon, gradeLabel, gradeRank } from "@/lib/grades"
import { useLanguage } from "@/contexts/language-context";

// ============================================================
// 类型
// ============================================================

interface GanttCourse {
  id: string
  title: string
  subject: string
  grade_level?: string
  duration?: number
  status?: string
}

interface GanttEntry {
  id: string
  course_id: string
  teacher_id: string
  day_of_week: string
  start_time: string
  end_time: string
  course_grade?: string
  course_title?: string
  teacher_name?: string
}

const PROXY_BASE = "/api/pocketbase-proxy/api/collections/schedules/records"

async function pbRequest(path: string, options?: RequestInit) {
  const res = await fetch(path, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      ...(options?.headers || {}),
    },
  })
  if (!res.ok) {
    const text = await res.text()
    throw new Error(`PB API Error (${res.status}): ${text.slice(0, 200)}`)
  }
  return res.json()
}

const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri"]
const DAY_LABELS: Record<string, string> = { Mon: "周一", Tue: "周二", Wed: "周三", Thu: "周四", Fri: "周五" }

// 甘特图时间轴范围
const START_HOUR = 7
const END_HOUR = 20

/** "HH:mm" → 分钟数（从 00:00 起） */
function toMinutes(t: string): number {
  const [h, m] = t.split(":").map(Number)
  return h * 60 + (m || 0)
}

/** 分钟数 → "HH:mm" */
function toTime(min: number): string {
  const h = Math.floor(min / 60)
  const m = min % 60
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`
}

/** 计算 bar 在时间轴上的左侧偏移（px/百分比）和宽度 */
function computeBar(start: string, end: string, totalMinutes: number) {
  const s = Math.max(toMinutes(start), START_HOUR * 60)
  const e = Math.min(toMinutes(end), END_HOUR * 60)
  const left = ((s - START_HOUR * 60) / totalMinutes) * 100
  const width = ((e - s) / totalMinutes) * 100
  return { left, width }
}

// ============================================================
// 甘特图主组件
// ============================================================

export default function GradeGanttChart() {
  const { t } = useLanguage();
  const [courses, setCourses] = useState<GanttCourse[]>([])
  const [entries, setEntries] = useState<GanttEntry[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  // 被隐藏的年级（空 = 全部显示）
  const [hiddenGrades, setHiddenGrades] = useState<Set<string>>(new Set())

  const loadData = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const [coursesRes, schedulesRes] = await Promise.all([
        fetch("/api/courses"),
        pbRequest(`${PROXY_BASE}?filter=(schedule_type="course_schedule")&sort=start_time&perPage=500`),
      ])

      const coursesData = await coursesRes.json()
      let courseList: GanttCourse[] = []
      if (coursesData.success && Array.isArray(coursesData.data?.items)) courseList = coursesData.data.items
      else if (Array.isArray(coursesData.items)) courseList = coursesData.items
      else if (Array.isArray(coursesData)) courseList = coursesData
      setCourses(courseList.filter((c) => c.status !== "archived") || [])

      const pbsItems = schedulesRes?.items || []
      setEntries(pbsItems.map((item: any) => ({
        id: item.id,
        course_id: item.course_id || item.class_id || "",
        teacher_id: item.teacher_id || "",
        day_of_week: item.day_of_week || "",
        start_time: item.start_time || "",
        end_time: item.end_time || "",
        course_grade: item.course_grade || "",
        course_title: item.course_title || "",
        teacher_name: item.teacher_name || "",
      })))
    } catch (err) {
      console.error("加载甘特图数据失败:", err)
      setError(err instanceof Error ? err.message : "加载失败")
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    loadData()
  }, [loadData])

  const courseMap = new Map(courses.map((c) => [c.id, c]))

  // 年级选项（用 courseMap 归一化，不依赖 course_grade 快照）
  const gradeOptions = (Array.from(new Set(courses.map((c) => gradeCanon(c.grade_level)).filter(Boolean))) as string[])
    .sort((a, b) => gradeRank(a) - gradeRank(b))

  // 当前显示的年级 = 全部年级 减 被隐藏的年级
  const activeGrades = gradeOptions.filter((g) => !hiddenGrades.has(g))

  // 过滤出该年级的排课
  const visibleEntries = entries.filter((e) => {
    const grade = gradeCanon(courseMap.get(e.course_id)?.grade_level || e.course_grade)
    return activeGrades.includes(grade as string)
  })

  const totalMinutes = (END_HOUR - START_HOUR) * 60

  const toggleGrade = (grade: string) => {
    setHiddenGrades(prev => {
      const next = new Set(prev)
      if (next.has(grade)) next.delete(grade)   // 再点 = 恢复显示
      else next.add(grade)                       // 点 = 隐藏该年级
      return next
    })
  }

  // 全选 = 清空隐藏集合（全部显示）
  const selectAll = () => setHiddenGrades(new Set())

  if (loading) {
    return (
      <div className="space-y-2 rounded-lg border border-gray-200 bg-white p-3">
        <div className="h-4 w-48 rounded bg-gray-100" />
        <div className="h-56 w-full rounded bg-gray-100" />
      </div>
    )
  }

  if (error) {
    return (
      <div className="flex items-center gap-3 rounded-lg border border-gray-200 bg-white p-4 text-sm text-gray-600">
        <AlertCircle className="h-4 w-4" />{error}
        <Button variant="outline" size="sm" className="ml-auto" onClick={loadData}><RefreshCw className="mr-1 h-4 w-4" />{t("重试")}</Button>
      </div>
    )
  }

  // 生成时间轴刻度（每小时）
  const hourTicks: string[] = []
  for (let h = START_HOUR; h <= END_HOUR; h++) {
    hourTicks.push(`${String(h).padStart(2, "0")}:00`)
  }

  return (
    <Card>
      <CardContent className="space-y-3 p-3">
        {/* 年级 filter bar */}
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="mr-1 text-xs text-gray-500">{t("年级：")}</span>
          <button
            onClick={selectAll}
            className="rounded-md border border-gray-200 px-2 py-0.5 text-xs text-gray-600 hover:bg-gray-50"
          >
            {t("全选")}
          </button>
          {gradeOptions.map((g) => {
            const on = activeGrades.includes(g)
            return (
              <button
                key={g}
                onClick={() => toggleGrade(g)}
                className={`rounded-md border px-2 py-0.5 text-xs transition-colors ${on ? "border-gray-900 bg-gray-900 text-white" : "border-gray-200 text-gray-500 hover:bg-gray-50"}`}
              >
                {gradeLabel(g)}
              </button>
            )
          })}
          <span className="ml-auto text-xs text-gray-500">{visibleEntries.length} {t("排课")}</span>
        </div>

        {/* 空状态 */}
        {gradeOptions.length === 0 && (
          <div className="rounded-lg border border-dashed border-gray-200 p-6 text-center text-sm text-gray-400">
            {t("暂无课程数据，请先在课程管理中创建课程")}
          </div>
        )}

        {/* 甘特图主体：统一一张时间表，行=星期，列=一天时间，选中年级的课平铺 */}
        {gradeOptions.length > 0 && (
          <div className="overflow-x-auto">
            <div className="min-w-[1280px] w-max">
              {/* 时间刻度头 */}
              <div className="flex">
                <div className="w-14 shrink-0" />
                <div className="relative flex-1 h-7 border-b border-gray-200">
                  {hourTicks.map((tick) => (
                    <div
                      key={tick}
                      className="absolute text-[10px] text-gray-400"
                      style={{ left: `${((toMinutes(tick) - START_HOUR * 60) / totalMinutes) * 100}%` }}
                    >
                      {tick}
                    </div>
                  ))}
                </div>
              </div>

              {/* 按星期分区（周一~周五，每行一个，选中年级的课都平铺在这行时间轴上） */}
              {DAYS.map((day) => {
                const dayEntries = visibleEntries.filter((e) => e.day_of_week === day)
                return (
                  <div key={day} className="flex items-start gap-2">
                    {/* 星期标签 */}
                    <div className="w-14 shrink-0 pt-1 text-xs font-medium text-gray-500">
                      {DAY_LABELS[day]}
                    </div>

                    <div className="relative flex-1">
                      {/* 背景时间网格 */}
                      <div
                        className="absolute inset-0 grid pointer-events-none"
                        style={{ gridTemplateColumns: `repeat(${hourTicks.length - 1}, 1fr)` }}
                      >
                        {hourTicks.slice(0, -1).map((tick) => (
                          <div key={tick} className="border-l border-gray-100" />
                        ))}
                      </div>

                      {/* 该星期的课程 bar */}
                      <div
                        className="relative"
                        style={{ minHeight: Math.max(dayEntries.length * 36 + 6, 34) }}
                      >
                        {dayEntries.length === 0 ? (
                          <div className="h-[34px] border border-dashed border-gray-100 rounded" />
                        ) : (
                          dayEntries.map((entry, idx) => {
                            const { left, width } = computeBar(entry.start_time, entry.end_time, totalMinutes)
                            const course = courseMap.get(entry.course_id)
                            const grade = gradeLabel(courseMap.get(entry.course_id)?.grade_level || entry.course_grade || "")
                            return (
                              <div
                                key={entry.id}
                                className="absolute h-[32px] rounded-md bg-gray-100 border border-gray-200 text-gray-700 text-[11px] px-2 flex items-center overflow-hidden cursor-pointer"
                                style={{ left: `${left}%`, width: `${width}%`, top: idx * 36 }}
                                title={`${course?.title || entry.course_title} · ${grade} · ${DAY_LABELS[day]} ${entry.start_time}-${entry.end_time}${entry.teacher_name ? ' · ' + entry.teacher_name : ''}`}
                              >
                                <span className="font-semibold shrink-0 mr-1.5">{grade}</span>
                                <span className="truncate font-medium">
                                  {course?.title || entry.course_title || entry.course_id.slice(0, 8)}
                                </span>
                                {entry.teacher_name ? (
                                  <span className="ml-auto shrink-0 pl-1.5 text-[10px] opacity-90 truncate max-w-[45%]">
                                    {entry.teacher_name}
                                  </span>
                                ) : null}
                              </div>
                            )
                          })
                        )}
                      </div>
                    </div>
                  </div>
                )
              })}
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  )
}