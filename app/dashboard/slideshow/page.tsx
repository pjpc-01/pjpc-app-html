"use client"
import { localDateKey } from '@/lib/date-utils'

import { useState, useEffect, useCallback, useRef, useMemo, Suspense } from "react"
import { useRouter } from "next/navigation"
import PageLayout from "@/components/layouts/PageLayout"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Badge } from "@/components/ui/badge"
import { Loader2, Plus, Trash2, GripVertical, Play, Pause, Settings2, ChevronLeft, ChevronRight, LayoutGrid, MonitorPlay, Trophy, Cake, Calendar, Megaphone, X, MoveUp, MoveDown, Palette, Eye, EyeOff, Target, Gift, CalendarDays, Clock } from "lucide-react"
import { LeaderboardList, type LeaderboardStudent } from "@/components/shared/LeaderboardList"
import MonthGrid from "@/components/calendar/MonthGrid"
import { monthCells, todayKey } from "@/lib/calendar-grid"
import ExamTargetsWidget from "@/components/dashboard/ExamTargetsWidget"
import { useLanguage } from "@/contexts/language-context"
import { withThumb } from "@/lib/utils"
import { GlitchTitle, GlitchTransition, GlitchContent, SlideProgress } from "@/components/motion/SlideGlitch"
import { pbEsc } from '@/lib/pb-filter'

// ─── Types ──────────────────────────────────────────────────────────
interface Student {
  id: string; name: string; points: number; grade: string; center: string; status: string
  dob?: string; student_name?: string; standard?: string; avatar?: string; student_id?: string
}

interface WidgetConfig {
  id: string
  type: "leaderboard" | "birthdays" | "events" | "announcement" | "examTargetsRotate" | "examTargetsOverview" | "contribution" | "activityCalendar" | "classTimetable"
  title: string
  settings: Record<string, any>
  enabled: boolean
}

interface CenterInfo { code: string; name: string }

type WidgetTypeInfo = {
  type: WidgetConfig["type"]
  label: string
  icon: React.ReactNode
  defaultTitle: string
  defaultSettings: Record<string, any>
}

const WIDGET_TYPES: WidgetTypeInfo[] = [
  { type: "leaderboard", label: "积分排行", icon: <Trophy className="h-4 w-4" />, defaultTitle: "积分排行榜", defaultSettings: { limit: 10 } },
  { type: "birthdays", label: "本月生日", icon: <Cake className="h-4 w-4" />, defaultTitle: "本月寿星", defaultSettings: { showAge: false } },
  { type: "events", label: "活动预告", icon: <Calendar className="h-4 w-4" />, defaultTitle: "活动预告", defaultSettings: { events: [] } },
  { type: "announcement", label: "公告栏", icon: <Megaphone className="h-4 w-4" />, defaultTitle: "公告栏", defaultSettings: { text: "" } },
  { type: "examTargetsRotate", label: "考试目标（轮播）", icon: <Target className="h-4 w-4" />, defaultTitle: "考试目标", defaultSettings: { mode: "rotate", interval: 7 } },
  { type: "examTargetsOverview", label: "考试目标（总览）", icon: <Target className="h-4 w-4" />, defaultTitle: "考试目标 · 全班", defaultSettings: { mode: "overview" } },
  { type: "activityCalendar", label: "本月活动与假期", icon: <CalendarDays className="h-4 w-4" />, defaultTitle: "本月活动与假期", defaultSettings: {} },
  { type: "classTimetable", label: "课堂时间表", icon: <Clock className="h-4 w-4" />, defaultTitle: "课堂时间表", defaultSettings: {} },
  { type: "contribution", label: "贡献物品", icon: <Gift className="h-4 w-4" />, defaultTitle: "贡献物品 · 谁贡献了多少", defaultSettings: {} },
]

/** 考试目标总览在幻灯片里每页人数（与拆分幻灯片的逻辑保持一致）
 *  调大到 30：让一个年级（如 Form 1）能在一页里排完，不再被切成两页 */
const EXAM_PAGE_SIZE = 30

const DEFAULT_WIDGETS: WidgetConfig[] = [
  { id: "w1", type: "leaderboard", title: "积分排行榜", settings: { limit: 10 }, enabled: true },
  { id: "w2", type: "birthdays", title: "本月寿星", settings: { showAge: false }, enabled: true },
  { id: "w3", type: "events", title: "活动预告", settings: { events: [] }, enabled: true },
  { id: "w4", type: "contribution", title: "贡献物品 · 谁贡献了多少", settings: {}, enabled: true },
  { id: "w5", type: "activityCalendar", title: "本月活动与假期", settings: {}, enabled: true },
  { id: "w6", type: "classTimetable", title: "课堂时间表", settings: {}, enabled: true },
]

/** 载入存档时整理一次：
 *  1) 同一个模板只留一个（以前点两次「添加」就会叠出两份，改成合并成一份并记为开启）
 *  2) 没有「贡献物品」的老存档自动补上
 */
function normalizeWidgets(list: WidgetConfig[]): WidgetConfig[] {
  if (!Array.isArray(list) || list.length === 0) return DEFAULT_WIDGETS.map(w => ({ ...w, settings: { ...w.settings } }))
  const out: WidgetConfig[] = []
  for (const w of list) {
    if (!w || !w.type) continue
    const dup = out.find(x => x.type === w.type)
    if (dup) { if (w.enabled) dup.enabled = true; continue }
    out.push({ ...w, settings: { ...(w.settings || {}) } })
  }
  if (!out.some(w => w.type === "contribution")) {
    out.push({ id: "w_contrib", type: "contribution", title: "贡献物品 · 谁贡献了多少", settings: {}, enabled: true })
  }
  // 老存档没有「课堂时间表」就补上（跟贡献物品一样），不然大屏永远看不到这一屏
  if (!out.some(w => w.type === "classTimetable")) {
    out.push({ id: "w_timetable", type: "classTimetable", title: "课堂时间表", settings: {}, enabled: true })
  }
  return out
}


// ─── Class Timetable Widget ─────────────────────────────────────────
/** 课堂时间表（2026-12-08）
 *  大屏一屏：今天几点上什么课、哪个年级、谁教、哪间课室。
 *  数据就是排课表本身（schedules 有 course_id 的行），不另存一份，排课改了这里就跟着改。
 *  今天没课就往后找最近一天有课的，大屏不留空白。 */
type ClassSlot = { time: string; title: string; grade: string; teacher: string; room: string; center: string }

function ClassTimetableWidget({ centerCode }: { centerCode?: string }) {
  const { t } = useLanguage()
  const [slots, setSlots] = useState<ClassSlot[]>([])
  const [day, setDay] = useState("")
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let alive = true
    const shiftDay = (base: string, n: number) => {
      const d = new Date(base + "T00:00:00Z")
      return new Date(d.getTime() + n * 86400000).toISOString().slice(0, 10)
    }
    ;(async () => {
      try {
        // 课程 id → 科目/年级/分行（schedules.course_id 是文本，不能用 expand）
        const cr = await fetch("/api/pocketbase-proxy/api/collections/courses/records?perPage=500&fields=id,title,grade_level,subject,centerId")
        const cj = await cr.json()
        const cmap: Record<string, any> = {}
        for (const c of (cj?.items || [])) cmap[c.id] = c

        const start = todayKey()
        for (let i = 0; i < 14; i++) {
          const d = shiftDay(start, i)
          const filter = `date >= "${d} 00:00:00" && date <= "${d} 23:59:59" && course_id != ""`
          const r = await fetch(`/api/pocketbase-proxy/api/collections/schedules/records?perPage=200&sort=start_time&filter=${encodeURIComponent(filter)}`)
          const j = await r.json()
          const items = Array.isArray(j?.items) ? j.items : []
          const mapped: ClassSlot[] = items.map((x: any) => {
            const c = cmap[x.course_id] || {}
            return {
              time: `${x.start_time || ""}–${x.end_time || ""}`,
              title: String(c.title || "").trim(),
              grade: String(c.grade_level || "").trim(),
              teacher: String(x.teacher_name || "").trim(),
              room: String(x.room || "").trim(),
              center: String(x.center || c.centerId || "").toUpperCase(),
            }
          }).filter((s: ClassSlot) => s.title && s.time !== "–")

          const wantCenter = String(centerCode || "").toUpperCase()
          const byCenter = wantCenter && wantCenter !== "ALL"
            ? mapped.filter(s => s.center.includes(wantCenter))
            : mapped
          const use = byCenter.length ? byCenter : mapped
          if (use.length) {
            // 同一节可能同时有「每周模板行」和「真实日期行」，按 时段|课名|老师 去重
            const seen = new Set<string>()
            const deduped = use.filter(s => {
              const k = `${s.time}|${s.title}|${s.teacher}`
              if (seen.has(k)) return false
              seen.add(k)
              return true
            })
            if (!alive) return
            setSlots(deduped)
            setDay(d)
            setLoading(false)
            return
          }
        }
        if (!alive) return
        setSlots([]); setDay(start); setLoading(false)
      } catch {
        if (alive) setLoading(false)
      }
    })()
    return () => { alive = false }
  }, [centerCode])

  const wk = ["周日", "周一", "周二", "周三", "周四", "周五", "周六"]
  const weekLabel = day ? wk[new Date(day + "T00:00:00Z").getUTCDay()] : ""
  const isToday = day === todayKey()
  // 按开始时间分组成「时段」，同一时段内的课并排
  const grouped = useMemo(() => {
    const out: { time: string; items: ClassSlot[] }[] = []
    for (const s of slots) {
      const g = out.find(x => x.time === s.time)
      if (g) g.items.push(s)
      else out.push({ time: s.time, items: [s] })
    }
    return out
  }, [slots])

  if (loading) {
    return <div className="flex h-full items-center justify-center"><Loader2 className="h-6 w-6 animate-spin text-gray-300" /></div>
  }

  return (
    <div className="flex h-full w-full flex-col">
      <div className="mb-2 flex items-center justify-between px-1">
        <p className="text-lg font-bold text-gray-800">
          {t("课堂时间表")} · {day} {weekLabel}
          {!isToday && <span className="ml-2 text-xs font-normal text-gray-400">{t("今天没课，看最近一天")}</span>}
        </p>
        <span className="text-xs text-gray-500">{slots.length} {t("节")}</span>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto pr-1">
        {slots.length === 0 ? (
          <div className="flex h-full items-center justify-center text-sm text-gray-400">{t("接下来两周还没有排课")}</div>
        ) : (
          // 按「时段」分组：同一节同时上几班就并排在同一行，
          // 这样看的是时间轴，而不是一栏一栏跳时间。
          <div className="flex flex-col gap-2">
            {grouped.map((g) => (
              <div key={g.time} className="flex items-stretch gap-2.5 rounded-xl bg-neutral-50 px-4 py-3">
                <div className="flex w-[120px] shrink-0 items-center border-r border-neutral-200 pr-3 text-[17px] font-bold tabular-nums text-neutral-900 xl:w-[152px] xl:text-[22px]">
                  {g.time}
                </div>
                <div className="grid min-w-0 flex-1 gap-1.5" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(230px, 1fr))" }}>
                  {g.items.map((s, i) => (
                    <div key={i} className="min-w-0 rounded-lg bg-white px-3 py-2 ring-1 ring-neutral-200/70">
                      <div className="truncate text-[15px] font-semibold text-neutral-900 xl:text-[19px]">{s.title}</div>
                      <div className="truncate text-[12px] text-neutral-500 xl:text-[14px]">
                        {[s.grade, s.teacher, s.room].filter(Boolean).join(" · ")}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}

// ─── Main Page ──────────────────────────────────────────────────────
export default function DashboardPage() {
  const { t } = useLanguage()
  return (
    <Suspense fallback={
      <PageLayout title={t("分行仪表板")} description={t('teacher.loading')} userRole="admin" background="from-slate-50 to-gray-50">
        <div className="text-center py-16"><Loader2 className="h-6 w-6 mx-auto animate-spin text-gray-400" /></div>
      </PageLayout>
    }>
      <DashboardContent />
    </Suspense>
  )
}


// ─── Activity Calendar Widget ────────────────────────────────────────
/** 本月活动与假期（2026-12-07）
 *  大屏上单独一屏：左边不用点，只是看这个月哪几天有活动、哪天放假。
 *  海报归「活动预告」那一屏，这里只画格子。 */
function ActivityCalendarWidget() {
  const { t } = useLanguage()
  const [holidays, setHolidays] = useState<any[]>([])
  const [acts, setActs] = useState<any[]>([])
  const now = new Date(Date.now() + 8 * 3600 * 1000)
  const year = now.getUTCFullYear()
  const month = now.getUTCMonth() + 1

  useEffect(() => {
    fetch(`/api/holidays?year=${year}`)
      .then(r => r.json())
      .then(d => setHolidays(Array.isArray(d?.rows) ? d.rows : []))
      .catch(() => {})
    fetch(`/api/pocketbase-proxy/api/collections/activities/records?perPage=50&sort=date`)
      .then(r => r.json())
      .then(d => setActs(Array.isArray(d?.items) ? d.items : []))
      .catch(() => {})
  }, [year])

  // 当月没有活动和假期（比如十月份屏上摆着十二月的营）就跳到最近有活动的那个月，
  // 不然大屏一大片空格子等于没信息。
  const target = useMemo(() => {
    const ymKey = (y: number, m: number) => `${y}-${String(m).padStart(2, "0")}`
    const k = ymKey(year, month)
    const thisHas =
      holidays.some((h: any) => String(h.date || "").startsWith(k)) ||
      acts.some((a: any) => {
        const st = String(a.date || "").slice(0, 10)
        const en = a.end_date ? String(a.end_date).slice(0, 10) : st
        return st && st <= `${k}-31` && en >= `${k}-01`
      })
    if (thisHas) return { y: year, m: month }
    const future = acts.map((a: any) => String(a.date || "").slice(0, 10)).filter((d: string) => d >= `${k}-01`).sort()[0]
    if (future) return { y: Number(future.slice(0, 4)), m: Number(future.slice(5, 7)) }
    return { y: year, m: month }
  }, [acts, holidays, year, month])

  const cells = useMemo(() => monthCells(target.y, target.m, 1), [target.y, target.m])
  const today = todayKey()

  const holidayMap: Record<string, any[]> = {}
  for (const h of holidays) {
    const k = String(h.date || "").slice(0, 10)
    if (k) (holidayMap[k] = holidayMap[k] || []).push(h)
  }
  const actMap: Record<string, any[]> = {}
  for (const a of acts) {
    if (!a.date) continue
    const start = String(a.date).slice(0, 10)
    const end = a.end_date ? String(a.end_date).slice(0, 10) : start
    let d = new Date(start + "T00:00:00Z")
    const stop = new Date(end + "T00:00:00Z")
    let guard = 0
    while (d <= stop && guard++ < 60) {
      const k = d.toISOString().slice(0, 10)
      ;(actMap[k] = actMap[k] || []).push(a)
      d = new Date(d.getTime() + 86400000)
    }
  }

  return (
    <div className="flex h-full w-full flex-col">
      <div className="mb-2 flex items-center justify-between px-1">
        <p className="text-lg font-bold text-gray-800">{t("本月活动与假期")} · {target.y}-{String(target.m).padStart(2, "0")}</p>
        <div className="flex items-center gap-4 text-xs text-gray-500">
          <span className="flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-blue-500" />{t("活动")}</span>
          <span className="flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-rose-500" />{t("假期 / 停课")}</span>
        </div>
      </div>
      <div className="min-h-0 flex-1">
        <MonthGrid
          cells={cells}
          today={today}
          cellClassName="min-h-[92px]"
          dayClassName={(k) => (holidayMap[k]?.length ? "bg-rose-50" : "")}
          renderDay={(k) => (
            <div className="flex h-full flex-col gap-0.5 overflow-hidden text-left">
              {(holidayMap[k] || []).slice(0, 1).map((h: any, i: number) => (
                <span key={`h${i}`} className="truncate rounded bg-rose-100 px-1 text-[10px] leading-4 text-rose-700">
                  {h.name || t("假期")}
                </span>
              ))}
              {(actMap[k] || []).slice(0, 2).map((a: any, i: number) => (
                <span key={`a${i}`} className="truncate rounded bg-blue-100 px-1 text-[10px] leading-4 text-blue-700">
                  {a.title}
                </span>
              ))}
            </div>
          )}
        />
      </div>
    </div>
  )
}

// ─── Birthday Widget ────────────────────────────────────────────────
function BirthdayWidget({ students }: { students: Student[] }) {
  const { t } = useLanguage();
  const now = new Date()
  const currentMonth = now.getMonth() // 0-indexed

  const birthdays = students
    .filter(s => {
      if (!s.dob) return false
      try {
        const d = new Date(s.dob)
        return d.getMonth() === currentMonth
      } catch { return false }
    })
    .sort((a, b) => {
      try { return new Date(a.dob!).getDate() - new Date(b.dob!).getDate() }
      catch { return 0 }
    })

  if (birthdays.length === 0) {
    return <p className="text-gray-400 text-sm text-center py-8">{t("本月没有寿星 🎂")}</p>
  }

  const monthLabel = now.toLocaleDateString("zh-CN", { month: "long" })

  return (
    <div>
      <p className="text-xs text-gray-400 mb-3">{monthLabel} · {birthdays.length} {t("位寿星")}</p>
      <div className="space-y-2">
        {birthdays.map(s => {
          const day = s.dob ? new Date(s.dob).getDate() : "?"
          return (
            <div key={s.id} className="flex items-center gap-3 px-3 py-3 hover:bg-pink-50 rounded transition-colors">
              <div className="w-10 h-10 rounded-full bg-pink-100 flex items-center justify-center flex-shrink-0">
                <span className="text-lg">🎂</span>
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-sm font-semibold text-gray-800 truncate">{s.name}</p>
                <p className="text-[11px] text-gray-400">{t(s.grade)}</p>
              </div>
              <div className="text-right">
                <p className="text-lg font-bold text-pink-500">{day}</p>
                <p className="text-[10px] text-gray-400">{t("日")}</p>
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}

// ─── Events Widget ──────────────────────────────────────────────────
function EventsWidget({ events, onUpdate }: { events: any[]; onUpdate?: (events: any[]) => void }) {
  const { t } = useLanguage()
  const [editing, setEditing] = useState(false)
  const [newTitle, setNewTitle] = useState("")
  const [newDate, setNewDate] = useState("")

  const addEvent = () => {
    if (!newTitle.trim()) return
    const updated = [...events, { title: newTitle.trim(), date: newDate || "", id: Date.now().toString() }]
    onUpdate?.(updated)
    setNewTitle("")
    setNewDate("")
    setEditing(false)
  }

  const removeEvent = (id: string) => {
    onUpdate?.(events.filter((e: any) => e.id !== id))
  }

  // Sort by date, upcoming first
  const sorted = [...events].sort((a: any, b: any) => {
    if (!a.date && !b.date) return 0
    if (!a.date) return 1
    if (!b.date) return -1
    return new Date(a.date).getTime() - new Date(b.date).getTime()
  })

  // 一个活动可能挂多张海报（假期营一张记录放两张图），这里摊平轮着放
  const posterList = sorted.flatMap((e: any) => {
    const imgs: string[] = Array.isArray(e.images) && e.images.length ? e.images : (e.image ? [e.image] : [])
    return imgs.map((img) => ({ ...e, image: img }))
  })
  const [posterIdx, setPosterIdx] = useState(0)
  useEffect(() => {
    if (posterList.length <= 1) return
    const timer = setInterval(() => setPosterIdx(i => (i + 1) % posterList.length), 8000)
    return () => clearInterval(timer)
  }, [posterList.length])

  if (events.length === 0 && !editing) {
    return (
      <div className="text-center py-8">
        <p className="text-gray-400 text-sm mb-2">{t("暂无活动")}</p>
        {onUpdate && <Button variant="ghost" size="sm" className="text-xs" onClick={() => setEditing(true)}>{t("+ 添加活动")}</Button>}
      </div>
    )
  }

  // 有海报的活动优先放大图（假期营那种时间表/宣传图，大屏才有意义）
  const poster = posterList.length > 0 ? posterList[posterIdx % posterList.length] : undefined
  if (poster) {
    const posterUrl = `/api/pocketbase-proxy/api/files/activities/${poster.id}/${encodeURIComponent(poster.image)}`
    const d1 = poster.date ? String(poster.date).slice(5).replace("-", "/") : ""
    const d2 = poster.end_date && poster.end_date !== poster.date ? String(poster.end_date).slice(5).replace("-", "/") : ""
    const when = d1 && d2 ? `${d1} – ${d2}` : d1
    const timeText = poster.start_time && poster.end_time ? `${poster.start_time}–${poster.end_time}` : ""
    return (
      <div className="flex h-full w-full flex-col">
        <div className="flex-1 min-h-0 flex items-center justify-center bg-white">
          <img src={posterUrl} alt={poster.title} className="h-full w-full object-contain" />
        </div>
        <div className="flex items-center justify-between gap-3 px-3 py-2 border-t bg-white">
          <p className="text-sm font-semibold text-gray-800 truncate">{poster.title}</p>
          <p className="text-[12px] text-gray-500 whitespace-nowrap">
            {when}{timeText ? ` · ${timeText}` : ""}
          </p>
        </div>
      </div>
    )
  }

  return (
    <div>
      {sorted.map((e: any) => {
        const dateStr = e.date ? new Date(e.date).toLocaleDateString("zh-CN", { month: "short", day: "numeric" }) : ""
        const isUpcoming = e.date && new Date(e.date) >= new Date()
        return (
          <div key={e.id} className="flex items-center gap-3 px-3 py-3 hover:bg-blue-50 rounded transition-colors group">
            <div className={`w-10 h-10 rounded-lg flex items-center justify-center flex-shrink-0 ${isUpcoming ? "bg-blue-100" : "bg-gray-100"}`}>
              <Calendar className={`h-4 w-4 ${isUpcoming ? "text-blue-500" : "text-gray-400"}`} />
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-sm font-medium text-gray-800 truncate">{e.title}</p>
              {dateStr && <p className="text-[11px] text-gray-400">{dateStr}</p>}
            </div>
            {dateStr && (
              <Badge variant={isUpcoming ? "default" : "secondary"} className={`text-[10px] ${isUpcoming ? "bg-blue-100 text-blue-600" : ""}`}>
                {isUpcoming ? "即将" : "已过"}
              </Badge>
            )}
            {onUpdate && (
              <button onClick={() => removeEvent(e.id)} className="opacity-0 group-hover:opacity-100 text-gray-300 hover:text-red-400 transition-all">
                <Trash2 className="h-3 w-3" />
              </button>
            )}
          </div>
        )
      })}
      {onUpdate && (
        editing ? (
          <div className="flex items-center gap-2 mt-2 px-2">
            <Input placeholder={t("活动名称")} value={newTitle} onChange={e => setNewTitle(e.target.value)} className="h-7 text-xs flex-1" />
            <Input type="date" value={newDate} onChange={e => setNewDate(e.target.value)} className="h-7 text-xs w-28" />
            <Button size="sm" className="h-7 text-xs" onClick={addEvent}>{t('dashboard.add')}</Button>
            <Button size="sm" variant="ghost" className="h-7 text-xs" onClick={() => setEditing(false)}>{t('report.cancel')}</Button>
          </div>
        ) : (
          <Button variant="ghost" size="sm" className="text-xs mt-1 w-full" onClick={() => setEditing(true)}>{t("+ 添加活动")}</Button>
        )
      )}
    </div>
  )
}

// ─── Announcement Widget ────────────────────────────────────────────
function AnnouncementWidget({ text, onUpdate }: { text: string; onUpdate?: (text: string) => void }) {
  const { t } = useLanguage()
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState(text)

  const save = () => {
    onUpdate?.(draft)
    setEditing(false)
  }

  if (!text && !editing) {
    return (
      <div className="text-center py-8">
        <p className="text-gray-400 text-sm mb-2">{t("暂无公告")}</p>
        {onUpdate && <Button variant="ghost" size="sm" className="text-xs" onClick={() => setEditing(true)}>{t("+ 写公告")}</Button>}
      </div>
    )
  }

  return (
    <div>
      {editing ? (
        <div className="space-y-2">
          <textarea value={draft} onChange={e => setDraft(e.target.value)}
            className="w-full min-h-[80px] p-2 text-sm border rounded-lg resize-y focus:outline-none focus:ring-2 focus:ring-blue-200"
            placeholder={t("输入公告内容...")} />
          <div className="flex gap-2">
            <Button size="sm" className="h-7 text-xs" onClick={save}>{t('report.save')}</Button>
            <Button size="sm" variant="ghost" className="h-7 text-xs" onClick={() => { setDraft(text); setEditing(false) }}>{t('report.cancel')}</Button>
          </div>
        </div>
      ) : (
        <div className="relative group">
          <div className="p-5 bg-amber-50 border border-amber-100 rounded-lg whitespace-pre-wrap text-sm text-gray-700 leading-relaxed">
            {text}
          </div>
          {onUpdate && (
            <button onClick={() => { setDraft(text); setEditing(true) }}
              className="absolute top-2 right-2 opacity-0 group-hover:opacity-100 bg-white/80 rounded p-1 text-gray-400 hover:text-gray-600 transition-all">
              <Settings2 className="h-3 w-3" />
            </button>
          )}
        </div>
      )}
    </div>
  )
}

// ─── Contribution Widget（贡献物品 + 谁贡献了多少） ─────────────────
// 给学生看的：这一区有什么可以贡献积分的升级物品，谁贡献了多少分。
// 数据来源与「贡献积分管理」一致：contribution_items + /api/contribution/item-ranking
function ContributionWidget({ centerCode }: { centerCode: string }) {
  const { t } = useLanguage()
  const [items, setItems] = useState<any[]>([])
  const [ranks, setRanks] = useState<Record<string, any>>({})
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let alive = true
    ;(async () => {
      setLoading(true)
      try {
        const r = await fetch('/api/pocketbase-proxy/api/collections/contribution_items/records?perPage=50&sort=-created')
        const d = await r.json()
        const all = (d?.items || []) as any[]
        const code = centerCode && centerCode !== 'all' ? centerCode : ''
        const list = all.filter(x => {
          // 只放还差分数的物品：已完成(achieved)/已关闭/已下架 都不再上幻灯片
          const st = String(x.status || '').toLowerCase()
          if (st && st !== 'active') return false
          if (!code) return true
          const c = String(x.center || '')
          return !c || c === 'all' || c === code
        })
        if (!alive) return
        setItems(list)
        setLoading(false)
        // 物品数量很少，逐个取榜最准（跟管理端显示一致）
        const out: Record<string, any> = {}
        for (const it of list.slice(0, 12)) {
          try {
            const rr = await fetch(`/api/contribution/item-ranking?itemId=${it.id}`)
            const jj = await rr.json()
            if (jj?.success) out[it.id] = jj
          } catch {}
        }
        if (alive) setRanks(out)
      } catch {
        if (alive) { setItems([]); setLoading(false) }
      }
    })()
    return () => { alive = false }
  }, [centerCode])

  if (loading) {
    return <div className="py-10 text-center"><Loader2 className="h-6 w-6 mx-auto animate-spin text-gray-300" /></div>
  }
  if (!items.length) {
    return <p className="text-gray-400 text-sm text-center py-10">{t("这个分行还没有贡献物品")}</p>
  }

  // 有贡献的排前面（电视上先看到有人气的）
  const sortedItems = [...items].sort((a, b) => {
    const pa = Number(ranks[a.id]?.item?.current_points ?? a.current_points ?? 0)
    const pb = Number(ranks[b.id]?.item?.current_points ?? b.current_points ?? 0)
    return pb - pa
  })
  // 竖版卡：物品在上、名字和进度在中、贡献榜在下
  // 行列按物品数量算死，保证一屏看得完（最多 12 个，再多就只显示前 12 个，按积分排）
  const shown = sortedItems.slice(0, 12)
  const n = shown.length
  const cols = n <= 1 ? 1 : n === 2 ? 2 : n <= 4 ? 2 : n <= 6 ? 3 : 4
  const rows = Math.max(1, Math.ceil(n / cols))
  const oneRow = rows === 1
  const nameSize = oneRow ? (cols === 1 ? 32 : 24) : 18
  const subSize = oneRow ? (cols === 1 ? 19 : 15) : 13
  const topN = oneRow ? 5 : 3
  return (
    <div className="h-full overflow-hidden"
      style={{
        display: 'grid',
        gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))`,
        gridTemplateRows: `repeat(${rows}, minmax(0, ${oneRow ? '620px' : '1fr'}))`,
        alignContent: oneRow ? 'center' : 'stretch',
        gap: 12,
      }}>
      {shown.map((it) => {
        const rank = ranks[it.id]
        const cur = Number(rank?.item?.current_points ?? it.current_points ?? 0)
        const target = Number(rank?.item?.target_points ?? it.target_points ?? 0)
        const pct = target > 0 ? Math.min(100, Math.round((cur / target) * 100)) : 0
        const top = (rank?.rows || []).slice(0, topN)
        const donors = Number(rank?.donors || 0)
        const img = it.image ? withThumb(`/api/pocketbase-proxy/api/files/${it.collectionId}/${it.id}/${it.image}`, '400x400') || '' : ''
        return (
          <div key={it.id} className="flex h-full min-h-0 flex-col overflow-hidden rounded-2xl border border-gray-100 bg-white p-4 shadow-sm">
            {/* 图在上：撑满剩余高度，卡片再小也不会把内容挤出去 */}
            <div className="w-full min-h-0 flex-1 overflow-hidden rounded-xl bg-gray-100">
              {img
                ? <img src={img} alt={it.name} className="h-full w-full object-contain" />
                : <div className="flex h-full w-full items-center justify-center text-4xl">🎁</div>}
            </div>

            {/* 名字 + 人数 */}
            <div className="mt-3 flex shrink-0 items-baseline justify-between gap-2">
              <p className="truncate font-bold text-gray-900" style={{ fontSize: nameSize }}>{it.name}</p>
              <span className="shrink-0 text-gray-500" style={{ fontSize: subSize - 2 }}>{donors} {t("人贡献")}</span>
            </div>

            {/* 进度 */}
            <div className="mt-2 w-full shrink-0 overflow-hidden rounded-full bg-gray-100" style={{ height: cols === 1 ? 14 : 10 }}>
              <div className="h-full rounded-full bg-amber-400" style={{ width: `${pct}%` }} />
            </div>
            <p className="mt-1 shrink-0 text-gray-600" style={{ fontSize: subSize }}>
              {t("已筹")} {cur} {target > 0 ? `/ ${target}` : ''} · {pct}%
            </p>

            {/* 贡献榜：竖着往下排，占满剩余高度 */}
            <div className="mt-2 flex shrink-0 flex-col">
              <p className="shrink-0 font-semibold text-gray-400" style={{ fontSize: subSize - 3 }}>{t("贡献榜")}</p>
              {top.length > 0 ? (
                <div className="mt-1 space-y-1">
                  {top.map((r: any) => (
                    <div key={r.studentId} className="flex items-center justify-between gap-2" style={{ fontSize: subSize }}>
                      <span className="truncate text-gray-700">
                        <span className="mr-1.5 inline-block text-gray-400" style={{ width: 18 }}>{r.rank}</span>
                        {r.studentName}
                      </span>
                      <span className="shrink-0 font-semibold text-amber-700">{r.points}</span>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="mt-1 text-gray-300" style={{ fontSize: subSize }}>{t("还没有人投入")}</p>
              )}
            </div>
          </div>
        )
      })}
    </div>
  )
}

// ─── Slideshow Overlay ──────────────────────────────────────────────
function SlideshowOverlay({
  centerName, widgets, students, router, eventsByWidget, announcementsByWidget, onClose
}: {
  centerName: string
  widgets: WidgetConfig[]
  students: Student[]
  router: ReturnType<typeof useRouter>
  eventsByWidget: Record<string, any[]>
  announcementsByWidget: Record<string, string>
  onClose: () => void
}) {
  const { t } = useLanguage();
  const [idx, setIdx] = useState(0)
  const [paused, setPaused] = useState(false)
  const [events, setEvents] = useState<{ title: string; date: string; center: string }[]>([])

  // 映射中心：名称→code（大屏播放时拉活动用）
  const centerCode = centerName.includes("中学") ? "PU1" : centerName.includes("小学") ? "BATU14" : centerName

  // 从 activities 集合拉取即将到来的活动（本中心 or 全中心）
  useEffect(() => {
    const todayStr = localDateKey()
    // 直接读全中心活动，前端过滤
    fetch(`/api/pocketbase-proxy/api/collections/activities/records?filter=${encodeURIComponent(`date >= "${todayStr}"`)}&sort=date&perPage=100`)
      .then(r => r.json())
      .then(d => {
        const items = (d?.items || [])
          .filter((a: any) => a.center === "all" || a.center === centerCode || !a.center)
          .map((a: any) => ({
            id: a.id,
            title: a.title,
            date: String(a.date).slice(0, 10),
            end_date: a.end_date ? String(a.end_date).slice(0, 10) : "",
            start_time: a.start_time || a.time || "",
            end_time: a.end_time || "",
            center: a.center || "all",
            images: Array.isArray(a.image) ? a.image.filter(Boolean) : (a.image ? [a.image] : []),
            image: Array.isArray(a.image) ? (a.image[0] || "") : (a.image || ""),
          }))
        setEvents(items)
      })
      .catch(() => {})
  }, [centerCode])
  const [headerVisible, setHeaderVisible] = useState(true)
  const hideTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const interval = 8000
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null)

  const list = widgets.filter(w => w.enabled)
  const centerStudents = students.filter(s => s.center === centerName || s.center === (centerName.includes("中学") ? "PU1" : "BATU14"))

  // Expand leaderboard widgets into pages of 30（考试目标改为双栏一屏显示，不再拆页）
  const expandedList = list.flatMap(w => {
    if (w.type !== "leaderboard") return [{ ...w, page: 1, pageCount: 1 }]
    const sorted = [...centerStudents].sort((a, b) => b.points - a.points)
    if (sorted.length <= 30) return [{ ...w, page: 1, pageCount: 1 }]
    const pages = Math.ceil(sorted.length / 30)
    return Array.from({ length: pages }).map((_, p) => ({
      ...w,
      id: `${w.id}_page${p}`,
      page: p + 1,
      pageCount: pages,
    }))
  })
  const current = expandedList[idx] || null

  const go = (dir: 1 | -1) => {
    if (expandedList.length < 2) return
    setIdx(i => (i + dir + expandedList.length) % expandedList.length)
  }

  // Header auto-hide after 3s inactivity
  useEffect(() => {
    const resetTimer = () => {
      setHeaderVisible(true)
      if (hideTimerRef.current) clearTimeout(hideTimerRef.current)
      hideTimerRef.current = setTimeout(() => setHeaderVisible(false), 3000)
    }
    resetTimer()
    window.addEventListener('mousemove', resetTimer)
    window.addEventListener('touchstart', resetTimer)
    return () => {
      window.removeEventListener('mousemove', resetTimer)
      window.removeEventListener('touchstart', resetTimer)
      if (hideTimerRef.current) clearTimeout(hideTimerRef.current)
    }
  }, [])

  // Auto-advance
  useEffect(() => {
    if (expandedList.length <= 1 || paused) {
      if (intervalRef.current) clearInterval(intervalRef.current)
      return
    }
    intervalRef.current = setInterval(() => setIdx(i => (i + 1) % expandedList.length), interval)
    return () => { if (intervalRef.current) clearInterval(intervalRef.current) }
  }, [paused, expandedList.length, interval])

  // Keyboard — stable references via refs to avoid dependency churn
  const refOnClose = useRef(onClose)
  refOnClose.current = onClose
  const refGo = useRef(go)
  refGo.current = go
  useEffect(() => {
    const fn = (e: KeyboardEvent) => {
      if (e.key === "Escape") refOnClose.current()
      if (e.key === "ArrowRight") refGo.current(1)
      if (e.key === "ArrowLeft") refGo.current(-1)
      if (e.key === " ") { e.preventDefault(); setPaused(p => !p) }
    }
    window.addEventListener("keydown", fn)
    return () => window.removeEventListener("keydown", fn)
  }, [])

  if (!current) return null

  const renderWidget = (w: WidgetConfig) => {
    switch (w.type) {
      case "leaderboard": {
        const sorted = [...centerStudents].sort((a, b) => b.points - a.points)
        const mapped: LeaderboardStudent[] = sorted.map(s => ({
          id: s.id, name: s.name, points: s.points, center: s.center, grade: s.grade,
          student_id: s.student_id || undefined, avatar: s.avatar || undefined,
        }))
        const pageNum = (current as any).page || 1
        const pageCount = (current as any).pageCount || 1
        const startRank = (pageNum - 1) * 30 + 1
        const pageStudents = pageCount > 1 ? mapped.slice((pageNum - 1) * 30, pageNum * 30) : mapped
        return <LeaderboardList students={pageStudents} variant="light" multiColumn={true} startRank={startRank} />
      }
      case "examTargetsRotate":
      case "examTargetsOverview":
        return (
          <ExamTargetsWidget
            settings={{ ...w.settings, mode: w.type === "examTargetsOverview" ? "overview" : "rotate" }}
          />
        )
      case "activityCalendar": return <ActivityCalendarWidget />
      case "classTimetable": return <ClassTimetableWidget centerCode={centerCode} />
      case "birthdays": return <BirthdayWidget students={centerStudents} />
      case "events": return <EventsWidget
        events={events.length > 0 ? events : (eventsByWidget[w.id] || w.settings.events || [])} />
      case "announcement": return <AnnouncementWidget text={announcementsByWidget[w.id] || w.settings.text || ""} />
      case "contribution": return <ContributionWidget centerCode={centerCode} />
      default: return null
    }
  }

  return (
    <div className="fixed inset-0 z-50 bg-white flex flex-col">
      {/* Top bar */}
      {headerVisible && (
      <div className="flex items-center justify-between px-4 py-2 bg-white/95 text-neutral-700 border-b border-neutral-200 shrink-0">
        <div className="flex items-center gap-3">
          <MonitorPlay className="h-4 w-4 text-blue-500" />
          <span className="text-xs font-semibold">{centerName} {t("· 幻灯片模式")}</span>
          <Badge className="text-[10px] bg-neutral-100 text-neutral-500">{idx + 1}/{expandedList.length}</Badge>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="ghost" size="sm" className="text-neutral-500 hover:text-neutral-900 h-8 text-xs gap-1"
            onClick={() => setPaused(p => !p)}>
            {paused ? <Play className="h-3.5 w-3.5" /> : <Pause className="h-3.5 w-3.5" />}
            {paused ? "继续" : "暂停"}
          </Button>
          <Button variant="ghost" size="sm" className="text-neutral-400 hover:text-neutral-900 h-8 w-8"
            onClick={onClose}>
            <X className="h-3.5 w-3.5" />
          </Button>
        </div>
      </div>
      )}

      {/* 切页扫描光带（铺满整个覆盖层，只播一次） */}
      <GlitchTransition trigger={idx} />

      {/* Slide content */}
      <div className="flex-1 flex p-6 min-h-0">
        <div className="w-full flex flex-col min-h-0">
          <div className="text-center mb-4 shrink-0">
            <h1 className="flex flex-wrap items-center justify-center gap-x-2 text-3xl font-black tracking-tight text-neutral-900 sm:text-4xl lg:text-5xl">
              <GlitchTitle
                trigger={idx}
                text={`${current.title}${(current as any).pageCount > 1 ? `（第${(current as any).page}页，第${(current as any).page * 30 - 29}-${Math.min((current as any).page * 30, centerStudents.length)}名）` : ''}`}
                className="text-neutral-900"
              />
            </h1>
            <div className="flex justify-center">
              <div className="flex items-center gap-1.5 mt-2">
                {expandedList.map((_, i) => (
                  <div key={i} className={`rounded-full transition-all duration-300 ${i === idx ? "h-2 w-8 bg-neutral-900" : "h-2 w-2 bg-neutral-300"}`} />
                ))}
              </div>
            </div>
            <SlideProgress trigger={idx} durationMs={interval} paused={paused} />
          </div>
          <Card className="relative flex min-h-0 flex-1 flex-col overflow-hidden border-0 bg-white shadow-xl ring-1 ring-neutral-200">
            <GlitchContent trigger={idx} className="flex min-h-0 flex-1 flex-col">
              <CardContent className="p-6 flex-1 overflow-hidden min-h-0">
                {renderWidget(current)}
              </CardContent>
            </GlitchContent>
          </Card>
        </div>
      </div>

      {/* Left/right nav — pointer-events-none so they don't block header buttons */}
      <div className="absolute inset-y-0 left-4 flex items-center pointer-events-none">
        <Button variant="ghost" size="icon" className="text-black hover:text-gray-700 h-10 w-10 rounded-full hover:bg-black/10 pointer-events-auto"
          onClick={() => go(-1)}>
          <ChevronLeft className="h-6 w-6" />
        </Button>
      </div>
      <div className="absolute inset-y-0 right-4 flex items-center pointer-events-none">
        <Button variant="ghost" size="icon" className="text-black hover:text-gray-700 h-10 w-10 rounded-full hover:bg-black/10 pointer-events-auto"
          onClick={() => go(1)}>
          <ChevronRight className="h-6 w-6" />
        </Button>
      </div>
    </div>
  )
}

// ─── Main Content ───────────────────────────────────────────────────
function DashboardContent() {
  const { t } = useLanguage()
  const router = useRouter()
  const [students, setStudents] = useState<Student[]>([])
  const [loading, setLoading] = useState(true)
  const [centers, setCenters] = useState<CenterInfo[]>([])
  const [selectedCenter, setSelectedCenter] = useState<string>("all")

  // Widget state: per-center templates stored as JSON
  const [widgets, setWidgets] = useState<WidgetConfig[]>(DEFAULT_WIDGETS)
  const [editMode, setEditMode] = useState(false)
  const [slideshow, setSlideshow] = useState(false)

  // Dynamic data for editable widgets (stored per widget id)
  const [eventsByWidget, setEventsByWidget] = useState<Record<string, any[]>>({})
  const [announcementsByWidget, setAnnouncementsByWidget] = useState<Record<string, string>>({})
  const [widgetRecordId, setWidgetRecordId] = useState<string | null>(null)

  // Load from PocketBase (per center)
  useEffect(() => {
    const key = selectedCenter
    const loadFromPB = async () => {
      try {
        // 「全部」没有自己的存档 —— 以前这里直接掉回默认模板，
        // 于是 PU1/BATU14 里开着的「本月活动与假期」「课堂时间表」在全部模式就消失。
        // 现在把两个分行的存档并起来（按第一份的顺序，缺的类型补在后面）。
        if (key === "all") {
          const res = await fetch(`/api/pocketbase-proxy/api/collections/dashboard_widgets/records?perPage=20`)
          const data = await res.json()
          const recs = (data?.items || []).filter((r: any) => Array.isArray(r.widgets) && r.widgets.length > 0)
          if (recs.length > 0) {
            const merged: WidgetConfig[] = []
            for (const r of recs) {
              for (const w of normalizeWidgets(r.widgets)) {
                const dup = merged.find(x => x.type === w.type)
                if (!dup) merged.push({ ...w, settings: { ...(w.settings || {}) } })
                else if (w.enabled) dup.enabled = true
              }
            }
            setWidgets(merged)
            setEventsByWidget(recs[0].events || {})
            setAnnouncementsByWidget(recs[0].announcements || {})
            setWidgetRecordId(null) // 全部模式不写回某个分行的存档
            return
          }
        }
        // try fetch existing per-center record
        const res = await fetch(`/api/pocketbase-proxy/api/collections/dashboard_widgets/records?filter=${encodeURIComponent(`center="${pbEsc(key)}"`)}&perPage=5&sort=-updated`)
        const data = await res.json()
        // 空 widgets 的存档当没有（曾经留下一条 center 空、widgets 空的记录，会把整盘打回默认）
        const rec = (data?.items || []).find((r: any) => Array.isArray(r.widgets) && r.widgets.length > 0)
        if (rec) {
          setWidgets(normalizeWidgets(rec.widgets || DEFAULT_WIDGETS))
          setEventsByWidget(rec.events || {})
          setAnnouncementsByWidget(rec.announcements || {})
          setWidgetRecordId(rec.id)
        } else {
          // Fallback to localStorage (legacy migration), if any
          const legacyKey = `dashboard_widgets_${selectedCenter}`
          try {
            const saved = localStorage.getItem(legacyKey)
            if (saved) {
              const parsed = JSON.parse(saved)
              setWidgets(normalizeWidgets(parsed.widgets || DEFAULT_WIDGETS))
              setEventsByWidget(parsed.events || {})
              setAnnouncementsByWidget(parsed.announcements || {})
            } else {
              setWidgets(DEFAULT_WIDGETS)
              setEventsByWidget({})
              setAnnouncementsByWidget({})
            }
          } catch {
            setWidgets(DEFAULT_WIDGETS)
            setEventsByWidget({})
            setAnnouncementsByWidget({})
          }
        }
      } catch {
        setWidgets(DEFAULT_WIDGETS)
        setEventsByWidget({})
        setAnnouncementsByWidget({})
      }
    }
    loadFromPB()
  }, [selectedCenter])

  // Save to PocketBase (upsert per center)
  const saveWidgets = useCallback((w: WidgetConfig[], e: Record<string, any[]>, a: Record<string, string>) => {
    const key = selectedCenter
    // 本地乐观更新
    setWidgets(w)
    setEventsByWidget(e)
    setAnnouncementsByWidget(a)
    // 同步到 PocketBase
    const payload = JSON.stringify({ center: key, widgets: w, events: e, announcements: a })
    if (widgetRecordId) {
      fetch(`/api/pocketbase-proxy/api/collections/dashboard_widgets/records/${widgetRecordId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: payload,
      }).catch(err => console.error('保存 widget 失败', err))
    } else {
      fetch(`/api/pocketbase-proxy/api/collections/dashboard_widgets/records`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: payload,
      })
        .then(r => r.json())
        .then(d => { if (d?.id) setWidgetRecordId(d.id) })
        .catch(err => console.error('创建 widget 失败', err))
    }
  }, [selectedCenter, widgetRecordId])

  // Fetch centers
  useEffect(() => {
    fetch("/api/pocketbase-proxy/api/collections/centers/records")
      .then(r => r.json())
      .then(d => {
        const items = d?.items || []
        setCenters(items.map((c: any) => ({ code: c.code, name: c.name || c.code })))
        if (items.length > 0 && selectedCenter === "all") {
          setSelectedCenter(items[0].code)
        }
      })
      .catch(() => {})
  }, [])

  // 活动真数据：编辑预览以前只读 settings.events（空的），永远显示「暂无活动」
  const [liveActivities, setLiveActivities] = useState<any[]>([])
  useEffect(() => {
    const today = new Date(Date.now() + 8 * 3600 * 1000).toISOString().slice(0, 10)
    fetch(`/api/pocketbase-proxy/api/collections/activities/records?filter=${encodeURIComponent(`date >= "${today}"`)}&sort=date&perPage=20`)
      .then(r => r.json())
      .then(d => {
        setLiveActivities((d?.items || []).map((a: any) => ({
          id: a.id,
          title: a.title,
          date: String(a.date || '').slice(0, 10),
          end_date: a.end_date ? String(a.end_date).slice(0, 10) : '',
          images: Array.isArray(a.image) ? a.image.filter(Boolean) : (a.image ? [a.image] : []),
          image: Array.isArray(a.image) ? (a.image[0] || '') : (a.image || ''),
        })))
      })
      .catch(() => {})
  }, [selectedCenter])

  // Fetch students
  const fetchStudents = useCallback(async () => {
    setLoading(true)
    try {
      const res = await fetch("/api/points/records?limit=500")
      const data = await res.json()
      if (data.success) {
        const all = (data.students || []).filter((s: Student) => s.status === "active")
        // Also fetch detailed student list for birthdays
        const detailRes = await fetch("/api/students/list?limit=500")
        const detailData = await detailRes.json()
        if (detailData.success && detailData.students) {
          // Merge dob into points data
          const dobMap: Record<string, string> = {}
          for (const ds of detailData.students) {
            if (ds.student_name && ds.dob) {
              // Find matching student by name
              const match = all.find((s: Student) =>
                s.name === ds.student_name || s.name.toLowerCase() === ds.student_name?.toLowerCase()
              )
              if (match) dobMap[match.id] = ds.dob
            }
          }
          setStudents(all.map((s: Student) => ({ ...s, dob: dobMap[s.id] || (s as any).dob })))
        } else {
          setStudents(all)
        }
      }
    } catch (err) { console.error(err) }
    finally { setLoading(false) }
  }, [])

  useEffect(() => { fetchStudents() }, [fetchStudents])

  // Center filter
  const centerStudents = selectedCenter === "all"
    ? students
    : students.filter(s => s.center === selectedCenter ||
        (selectedCenter === "PU1" && (s.center === "中学（PU1）" || s.center === "PU1")) ||
        (selectedCenter === "BATU14" && (s.center === "小学（BATU14）" || s.center === "BATU14")))

  // Widget management
  // 一种模板只有一个：已存在就只是开/关，不再新增
  const toggleTemplate = (type: WidgetConfig["type"]) => {
    const existing = widgets.find(w => w.type === type)
    if (existing) {
      saveWidgets(
        widgets.map(w => (w.id === existing.id ? { ...w, enabled: !w.enabled } : w)),
        eventsByWidget, announcementsByWidget
      )
      return
    }
    const info = WIDGET_TYPES.find(t => t.type === type)!
    saveWidgets(
      [...widgets, { id: `w_${type}_${Date.now()}`, type, title: info.defaultTitle, settings: { ...info.defaultSettings }, enabled: true }],
      eventsByWidget, announcementsByWidget
    )
  }

  const removeWidget = (id: string) => {
    const newEvents = { ...eventsByWidget }; delete newEvents[id]
    const newAnnouncements = { ...announcementsByWidget }; delete newAnnouncements[id]
    saveWidgets(widgets.filter(w => w.id !== id), newEvents, newAnnouncements)
  }

  const toggleWidget = (id: string) => {
    saveWidgets(
      widgets.map(w => w.id === id ? { ...w, enabled: !w.enabled } : w),
      eventsByWidget, announcementsByWidget
    )
  }

  const moveWidget = (id: string, direction: "up" | "down") => {
    const idx = widgets.findIndex(w => w.id === id)
    if (idx < 0) return
    const newIdx = direction === "up" ? idx - 1 : idx + 1
    if (newIdx < 0 || newIdx >= widgets.length) return
    const copy = [...widgets];
    [copy[idx], copy[newIdx]] = [copy[newIdx], copy[idx]]
    saveWidgets(copy, eventsByWidget, announcementsByWidget)
  }

  const updateWidgetTitle = (id: string, title: string) => {
    saveWidgets(widgets.map(w => w.id === id ? { ...w, title } : w), eventsByWidget, announcementsByWidget)
  }

  const updateWidgetSetting = (id: string, key: string, value: any) => {
    saveWidgets(
      widgets.map(w => w.id === id ? { ...w, settings: { ...w.settings, [key]: value } } : w),
      eventsByWidget, announcementsByWidget
    )
  }

  const renderWidgetContent = (w: WidgetConfig) => {
    switch (w.type) {
      case "leaderboard": {
        const sorted = [...centerStudents].sort((a, b) => b.points - a.points)
        const mapped: LeaderboardStudent[] = sorted.map(s => ({
          id: s.id,
          name: s.name,
          points: s.points,
          center: s.center,
          grade: s.grade,
          student_id: s.student_id || undefined,
          avatar: s.avatar || undefined,
        }))
        return <LeaderboardList students={mapped} variant="light" />
      }
      case "examTargetsRotate":
      case "examTargetsOverview":
        return (
          <ExamTargetsWidget
            settings={{ ...w.settings, mode: w.type === "examTargetsOverview" ? "overview" : "rotate" }}
          />
        )
      case "activityCalendar":
        return <ActivityCalendarWidget />
      case "classTimetable":
        return <ClassTimetableWidget centerCode={selectedCenter} />
      case "birthdays":
        return <BirthdayWidget students={centerStudents} />
      case "events":
        return <EventsWidget
          events={liveActivities.length > 0 ? liveActivities : (eventsByWidget[w.id] || w.settings.events || [])}
          onUpdate={editMode ? (events) => { setEventsByWidget(prev => ({ ...prev, [w.id]: events })); saveWidgets(widgets, { ...eventsByWidget, [w.id]: events }, announcementsByWidget) } : undefined}
        />
      case "announcement":
        return <AnnouncementWidget
          text={announcementsByWidget[w.id] || w.settings.text || ""}
          onUpdate={editMode ? (text) => { setAnnouncementsByWidget(prev => ({ ...prev, [w.id]: text })); saveWidgets(widgets, eventsByWidget, { ...announcementsByWidget, [w.id]: text }) } : undefined}
        />
      case "contribution":
        return <ContributionWidget centerCode={selectedCenter || centerName} />
      default:
        return null
    }
  }

  const getWidgetIcon = (type: WidgetConfig["type"]) => {
    const info = WIDGET_TYPES.find(t => t.type === type)
    return info?.icon || <LayoutGrid className="h-3.5 w-3.5" />
  }

  const centerName = centers.find(c => c.code === selectedCenter)?.name || selectedCenter

  const enabledWidgets = widgets.filter(w => w.enabled)

  if (loading) {
    return (
      <PageLayout title={t("分行仪表板")} description={t('teacher.loading')} userRole="admin" background="from-slate-50 to-gray-50">
        <div className="text-center py-16"><Loader2 className="h-6 w-6 mx-auto animate-spin text-gray-400" /></div>
      </PageLayout>
    )
  }

  return (
    <>
      {/* Slideshow overlay */}
      {slideshow && (
        <SlideshowOverlay
          centerName={centerName}
          widgets={widgets}
          students={students}
          router={router}
          eventsByWidget={eventsByWidget}
          announcementsByWidget={announcementsByWidget}
          onClose={() => setSlideshow(false)}
        />
      )}

      <PageLayout
        title={t("分行仪表板")}
        description={`${centerStudents.length} 名学生 · ${enabledWidgets.length} 个组件`}
        userRole="admin"
        background="from-slate-50 to-gray-50"
      >
        <div className="space-y-4">
          {/* Top bar: center selector + actions */}
          <div className="flex items-center gap-2 flex-wrap">
            {/* Center tabs */}
            <div className="flex bg-gray-100 rounded-lg p-0.5 flex-1 min-w-0 overflow-x-auto">
              {centers.map(c => (
                <button key={c.code}
                  onClick={() => setSelectedCenter(c.code)}
                  className={`px-4 py-1.5 rounded-md text-xs font-medium whitespace-nowrap transition-all ${selectedCenter === c.code ? "bg-white shadow text-gray-800" : "text-gray-500 hover:text-gray-700"}`}>
                  {c.name}
                </button>
              ))}
            </div>

            {/* Actions */}
            <div className="flex items-center gap-1">
              <Button variant={editMode ? "default" : "outline"} size="sm" className="h-8 text-xs gap-1"
                onClick={() => setEditMode(!editMode)}>
                <Settings2 className="h-3 w-3" />
                {editMode ? "完成" : "编辑"}
              </Button>
              <Button variant="outline" size="sm" className="h-8 text-xs gap-1"
                onClick={() => setSlideshow(true)} disabled={enabledWidgets.length === 0}>
                <MonitorPlay className="h-3 w-3" />
                {t("幻灯片")}
              </Button>
            </div>
          </div>

          {/* Edit mode: 模板开关（每种模板只有一个，只能开或关） */}
          {editMode && (
            <div className="p-3 bg-gray-50 rounded-lg border border-dashed border-gray-200">
              <p className="text-xs text-gray-400 mb-2">{t("模板开关：每种组件只有一个，点一下开启或关闭")}</p>
              <div className="flex items-center gap-2 flex-wrap">
                {WIDGET_TYPES.map((info) => {
                  const w = widgets.find(x => x.type === info.type)
                  const on = !!w?.enabled
                  return (
                    <button key={info.type} onClick={() => toggleTemplate(info.type)}
                      className={`flex h-8 items-center gap-1.5 rounded-full border px-3 text-xs transition-colors ${on
                        ? "border-emerald-300 bg-emerald-50 text-emerald-700"
                        : "border-gray-200 bg-white text-gray-400 hover:text-gray-600"}`}>
                      {info.icon}
                      <span>{info.label}</span>
                      <span className="ml-1 font-medium">{on ? t("已开启") : t("已关闭")}</span>
                    </button>
                  )
                })}
              </div>
            </div>
          )}

          {/* Widget grid */}
          {enabledWidgets.length === 0 ? (
            <div className="text-center py-20">
              <LayoutGrid className="h-10 w-10 mx-auto text-gray-200 mb-3" />
              <p className="text-gray-400 mb-2">{t("还没有组件")}</p>
              <Button variant="outline" size="sm" className="text-xs" onClick={() => setEditMode(true)}>{t("编辑并添加组件")}</Button>
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {widgets.filter(w => w.enabled).map((w, idx) => (
                <Card key={w.id} className={`overflow-hidden shadow-sm ${editMode ? "ring-1 ring-blue-200" : ""} ${idx === 0 && widgets.filter(w => w.enabled).length % 2 === 1 ? "lg:col-span-2" : ""}`}>
                  {/* Widget header */}
                  <div className="px-4 py-3 flex items-center justify-between bg-white border-b">
                    <div className="flex items-center gap-2">
                      {editMode && <GripVertical className="h-3.5 w-3.5 text-gray-300" />}
                      <span className="text-gray-500">{getWidgetIcon(w.type)}</span>
                      {editMode ? (
                        <input
                          value={w.title}
                          onChange={e => updateWidgetTitle(w.id, e.target.value)}
                          className="text-sm font-semibold bg-transparent border-b border-dashed border-gray-200 outline-none text-gray-700"
                        />
                      ) : (
                        <h3 className="text-sm font-semibold text-gray-700">{w.title}</h3>
                      )}
                      <Badge variant="secondary" className="text-[10px]">{WIDGET_TYPES.find(t => t.type === w.type)?.label}</Badge>
                    </div>
                    {editMode && (
                      <div className="flex items-center gap-0.5">
                        <button onClick={() => moveWidget(w.id, "up")} className="p-1 text-gray-300 hover:text-gray-600"><MoveUp className="h-3 w-3" /></button>
                        <button onClick={() => moveWidget(w.id, "down")} className="p-1 text-gray-300 hover:text-gray-600"><MoveDown className="h-3 w-3" /></button>
                        <button onClick={() => toggleWidget(w.id)} className="p-1 text-gray-300 hover:text-gray-600"><EyeOff className="h-3 w-3" /></button>
                        <button onClick={() => removeWidget(w.id)} className="p-1 text-gray-300 hover:text-red-400"><Trash2 className="h-3 w-3" /></button>
                      </div>
                    )}
                  </div>
                  {/* Widget content */}
                  <CardContent className="p-4">
                    {editMode && w.type === "leaderboard" && (
                      <div className="flex items-center gap-2 mb-3">
                        <span className="text-[10px] text-gray-400">{t("显示数量：")}</span>
                        {[5, 10, 15, 20].map(n => (
                          <button key={n}
                            onClick={() => updateWidgetSetting(w.id, "limit", n)}
                            className={`text-[10px] px-2 py-0.5 rounded ${w.settings.limit === n ? "bg-amber-100 text-amber-700" : "bg-gray-100 text-gray-500"}`}>
                            {n}
                          </button>
                        ))}
                      </div>
                    )}
                    {renderWidgetContent(w)}
                  </CardContent>
                </Card>
              ))}
            </div>
          )}

          {/* Disabled widgets (edit mode only) */}
          {editMode && widgets.filter(w => !w.enabled).length > 0 && (
            <div className="mt-4">
              <p className="text-xs text-gray-400 mb-2">{t("已隐藏的组件：")}</p>
              <div className="flex gap-2 flex-wrap">
                {widgets.filter(w => !w.enabled).map(w => (
                  <Badge key={w.id} variant="outline" className="cursor-pointer gap-1 text-[11px] py-1"
                    onClick={() => toggleWidget(w.id)}>
                    <Eye className="h-3 w-3" />{w.title}
                  </Badge>
                ))}
              </div>
            </div>
          )}
        </div>
      </PageLayout>
    </>
  )
}
