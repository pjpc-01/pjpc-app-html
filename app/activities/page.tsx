"use client"

import React, { useState, useEffect, useCallback, useMemo } from "react"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Badge } from "@/components/ui/badge"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog"
import { Calendar, ChevronLeft, ChevronRight, Plus, Trash2, X, Users, Check, Pencil, Images, Upload } from "lucide-react"
import { useLanguage } from "@/contexts/language-context"
import MonthGrid from "@/components/calendar/MonthGrid"
import { monthCells } from "@/lib/calendar-grid"
import PageHelpButton from "@/components/help/PageHelpButton"
import { modeLabel, optionsFor, DAY_MODES } from "@/lib/activity-days"

/** 报名档位压成一行：全天参加活动 8 · 半天含午餐 1 · 缺席 1（档位定义在 lib/activity-days） */
function daySummary(days: { date: string; mode: string }[], t: (s: string) => string): string {
  const counts = new Map<string, number>()
  for (const d of days) counts.set(d.mode, (counts.get(d.mode) || 0) + 1)
  return [...counts.entries()].map(([m, n]) => `${t(modeLabel(m))} ${n}`).join(" · ")
}

const PROXY = "/api/pocketbase-proxy/api/collections/activities/records"

interface Activity {
  id: string
  title: string
  date: string
  center: string
  category: string
  description?: string
  time?: string
  end_date?: string
  start_time?: string
  end_time?: string
  image?: string
  images?: string[]
  photos?: string[]
  reg_enabled?: boolean
  reg_options?: string[]
  reg_deadline?: string
  reg_instructions?: string
}

const CATEGORIES = ["假期营", "教学", "活动", "假期", "比赛", "其他"]
const LEAVE_PROXY = "/api/pocketbase-proxy/api/collections/teacher_leave_record/records"
const LEAVE_TYPE_LABEL: Record<string, string> = { annual: "年假", sick: "病假", emergency: "紧急", maternity: "产假", paternity: "陪产假", unpaid: "无薪假" }

interface TeacherLeave {
  id: string
  teacher: string
  type: string
  status: string
  start: string
  end: string
}
const WEEKDAYS_SHORT = ["日", "一", "二", "三", "四", "五", "六"]
const MONTH_NAMES = ["一月", "二月", "三月", "四月", "五月", "六月", "七月", "八月", "九月", "十月", "十一月", "十二月"]

// 可预约时段：10:00–17:00，每小时 1 格
const TIME_SLOTS = ["10:00", "11:00", "12:00", "13:00", "14:00", "15:00", "16:00", "17:00"]
const slotLabel = (s: string) => {
  const h = Number(s.split(":")[0])
  const ampm = h < 12 ? "AM" : "PM"
  const h12 = h % 12 === 0 ? 12 : h % 12
  return `${h12}:00 ${ampm}`
}
const slotShort = (s: string) => {
  const h = Number(s.split(":")[0])
  const ampm = h < 12 ? "AM" : "PM"
  const h12 = h % 12 === 0 ? 12 : h % 12
  return `${h12}${ampm}`
}

/** 时间范围显示：09:00–11:30；老数据只有 time（整点）也能显示 */
const timeRange = (a: { start_time?: string; end_time?: string; time?: string }) => {
  if (a.start_time && a.end_time) return `${a.start_time}–${a.end_time}`
  if (a.start_time) return a.start_time
  if (a.time) return a.time
  return ""
}
/** 时间比较用：'09:30' -> 570 */
const mins = (t?: string) => {
  if (!t || !t.includes(":")) return null
  const [h, m] = t.split(":")
  return Number(h) * 60 + Number(m)
}

const fmtDate = (y: number, m: number, d: number) => `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`
const todayStr = () => fmtDate(new Date().getFullYear(), new Date().getMonth() + 1, new Date().getDate())

export default function ActivitiesPage() {
  const { t } = useLanguage()
  const now = new Date()
  const [year, setYear] = useState(now.getFullYear())
  const [month, setMonth] = useState(now.getMonth() + 1)
  const [selectedDate, setSelectedDate] = useState<string | null>(null)
  const today = todayStr()
  const [activities, setActivities] = useState<Activity[]>([])
  const [leaves, setLeaves] = useState<TeacherLeave[]>([])
  // 本月的公假 / 学期假 / 停课：活动不能排在公假和停课那天（2026-12-07 加）
  const [holidays, setHolidays] = useState<{ date: string; name: string; type: string }[]>([])
  const [error, setError] = useState("")
  const [centerFilter, setCenterFilter] = useState("all")
  const [dialogOpen, setDialogOpen] = useState(false)
  // null = 新增；有值 = 正在编辑这条（2026-12-07 加编辑）
  const [editing, setEditing] = useState<Activity | null>(null)
  const [editImages, setEditImages] = useState<string[]>([])
  const [form, setForm] = useState({ title: "", center: "all", category: "假期营", description: "", startTime: "", endTime: "", endDate: "", startDate: "" })
  // 报名设置（2026-12-07）：老板建活动时自己勾开放哪几档、要不要截止、给家长的说明
  const [regEnabled, setRegEnabled] = useState(true)
  const [regOptions, setRegOptions] = useState<string[]>(DAY_MODES.map((m) => m.key))
  const [regDeadline, setRegDeadline] = useState("")
  const [regInstructions, setRegInstructions] = useState("")
  const [posters, setPosters] = useState<File[]>([])

  // 活动相册（2026-12-07）：一条活动一批照片，不用逐个学生传每日日志
  const [albumOpen, setAlbumOpen] = useState(false)
  const [albumAct, setAlbumAct] = useState<Activity | null>(null)
  const [albumPhotos, setAlbumPhotos] = useState<string[]>([])
  const [albumBusy, setAlbumBusy] = useState(false)
  const [albumMsg, setAlbumMsg] = useState("")
  const [saving, setSaving] = useState(false)

  // 活动报名名单（2026-12-06）：一个活动一个弹窗，pending → confirmed（＝回执）
  const [regOpen, setRegOpen] = useState(false)
  const [regAct, setRegAct] = useState<Activity | null>(null)
  // 每个活动有多少条报名（一次拉回来算，卡片上直接看到 N）
  const [regCounts, setRegCounts] = useState<Record<string, number>>({})
  const [regRows, setRegRows] = useState<{ id: string; studentName: string; parentName: string; status: string; note: string; created: string; consent?: boolean; days?: { date: string; mode: string }[] }[]>([])
  const [regBusy, setRegBusy] = useState(false)
  const [regSaving, setRegSaving] = useState("")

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

  const loadActivities = useCallback(async () => {
    const monthStart = fmtDate(year, month, 1)
    const monthEnd = fmtDate(year, month, new Date(year, month, 0).getDate())
    const filter = `date >= "${monthStart}" && date <= "${monthEnd}"`
    try {
      const res = await fetch(`${PROXY}?filter=${encodeURIComponent(filter)}&sort=date&perPage=200`)
      const data = await res.json()
      setActivities((data?.items || []).map((a: any) => ({
        id: a.id, title: a.title, date: String(a.date).slice(0, 10),
        center: a.center || 'all', category: a.category || '活动', description: a.description,
        time: a.time || "",
        end_date: a.end_date ? String(a.end_date).slice(0, 10) : undefined,
        start_time: a.start_time || "",
        end_time: a.end_time || "",
        image: Array.isArray(a.image) ? (a.image[0] || "") : (a.image || ""),
        images: Array.isArray(a.image) ? a.image.filter(Boolean) : (a.image ? [a.image] : []),
        photos: Array.isArray(a.photos) ? a.photos.filter(Boolean) : (a.photos ? [a.photos] : []),
        reg_enabled: a.reg_enabled !== false,
        reg_options: a.reg_options,
        reg_deadline: a.reg_deadline ? String(a.reg_deadline).slice(0, 10) : "",
        reg_instructions: a.reg_instructions || "",
      })))

      // 报名数：一次拉回来按 activity_id 数，卡片上显示「报名名单 N」
      try {
        const rc = await fetch(`/api/pocketbase-proxy/api/collections/activity_registrations/records?perPage=500&filter=${encodeURIComponent('status != "cancelled"')}&fields=activity_id`)
        const rd = await rc.json()
        const counts: Record<string, number> = {}
        for (const r of (rd?.items || [])) {
          const k = String(r.activity_id || "")
          if (k) counts[k] = (counts[k] || 0) + 1
        }
        setRegCounts(counts)
      } catch { /* 数不出来不影响日历 */ }

      setError("")
    } catch (e) {
      setError(t("加载活动失败"))
    }
  }, [year, month])

  const loadLeaves = useCallback(async () => {
    const monthStart = fmtDate(year, month, 1)
    const monthEnd = fmtDate(year, month, new Date(year, month, 0).getDate())
    const filter = `start_date <= "${monthEnd}" && end_date >= "${monthStart}"`
    try {
      const res = await fetch(`${LEAVE_PROXY}?filter=${encodeURIComponent(filter)}&sort=start_date&perPage=200&expand=teacher_id`)
      const data = await res.json()
      setLeaves((data?.items || []).map((l: any) => {
        let ex = (l.expand || {}).teacher_id
        if (Array.isArray(ex)) ex = ex[0]
        return {
          id: l.id,
          teacher: (ex && ex.name) || "",
          type: LEAVE_TYPE_LABEL[l.leave_type] || l.leave_type || "",
          status: l.status || "",
          start: String(l.start_date).slice(0, 10),
          end: String(l.end_date).slice(0, 10),
        }
      }))
    } catch (e) {
      // 请假加载失败不影响活动日历
    }
  }, [year, month])

  const loadHolidays = useCallback(async () => {
    const monthStart = fmtDate(year, month, 1)
    const monthEnd = fmtDate(year, month, new Date(year, month, 0).getDate())
    // PB 日期字段不能用「= 某天」查，一律范围比较
    const filter = `date >= "${monthStart} 00:00:00.000Z" && date < "${monthEnd} 23:59:59.999Z"`
    try {
      const res = await fetch(`/api/pocketbase-proxy/api/collections/public_holidays/records?filter=${encodeURIComponent(filter)}&sort=date&perPage=200`)
      const data = await res.json()
      setHolidays((data?.items || []).map((h: any) => ({
        date: String(h.date).slice(0, 10),
        name: h.name_zh || h.name || "",
        type: h.type || "public",
      })))
    } catch {
      setHolidays([])
    }
  }, [year, month])

  useEffect(() => { loadActivities(); loadLeaves(); loadHolidays() }, [loadActivities, loadLeaves, loadHolidays])

  // 日期 -> 假期（同一天可能两条，公假优先显示）
  const holidayMap = useMemo(() => {
    const m: Record<string, { name: string; type: string }> = {}
    for (const h of holidays) {
      const prev = m[h.date]
      if (!prev || (prev.type === 'school' && h.type !== 'school')) m[h.date] = { name: h.name, type: h.type }
    }
    return m
  }, [holidays])

  // 月历格子：统一走 lib/calendar-grid（周一开头）
  const cells = useMemo(() => monthCells(year, month, 1), [year, month])

  const visibleActivities = centerFilter === "all"
    ? activities
    : activities.filter(a => a.center === "all" || a.center === centerFilter)

  // 跨天活动（假期营 end_date）要铺到区间里的每一天，否则日历上只看到第一天
  const activityMap = useMemo(() => {
    const map: Record<string, Activity[]> = {}
    for (const s of visibleActivities) {
      if (!s.date) continue
      const startKey = s.date
      const endKey = s.end_date && s.end_date >= startKey ? s.end_date : startKey
      if (startKey === endKey) {
        (map[startKey] = map[startKey] || []).push(s)
        continue
      }
      const cur = new Date(startKey + "T00:00:00Z")
      const end = new Date(endKey + "T00:00:00Z")
      let guard = 0
      while (cur <= end && guard++ < 60) {
        const k = cur.toISOString().slice(0, 10)
        ;(map[k] = map[k] || []).push(s)
        cur.setUTCDate(cur.getUTCDate() + 1)
      }
    }
    return map
  }, [visibleActivities])

  const leaveMap = useMemo(() => {
    const map: Record<string, TeacherLeave[]> = {}
    for (const l of leaves) {
      if (!l.start) continue
      const cur = new Date(l.start + "T00:00:00")
      const endD = new Date((l.end || l.start) + "T00:00:00")
      let guard = 0
      while (cur <= endD && guard++ < 400) {
        const ds = fmtDate(cur.getFullYear(), cur.getMonth() + 1, cur.getDate())
        if (!map[ds]) map[ds] = []
        map[ds].push(l)
        cur.setDate(cur.getDate() + 1)
      }
    }
    return map
  }, [leaves])

  const selectedActivities = selectedDate
    ? [...(activityMap[selectedDate] || [])].sort((a, b) => (timeRange(a) || "99").localeCompare(timeRange(b) || "99"))
    : []

  const selectedLeaves = selectedDate ? (leaveMap[selectedDate] || []) : []

  const takenSet = useMemo(() => {
    const s = new Set<string>()
    if (!selectedDate) return s
    for (const a of activities) if (a.date === selectedDate && a.time) s.add(a.time)
    return s
  }, [activities, selectedDate])

  const openCreate = () => {
    setEditing(null)
    setEditImages([])
    setPosters([])
    setError("")
    setForm({ title: "", center: "all", category: "假期营", description: "", startTime: "", endTime: "", endDate: "", startDate: selectedDate || today })
    setRegEnabled(true)
    setRegOptions(DAY_MODES.map((m) => m.key))
    setRegDeadline("")
    setRegInstructions("")
    setDialogOpen(true)
  }

  /** 点铅笔：把这条活动填回表单，图片、日期、时间都带过来 */
  const openEdit = (a: Activity) => {
    setEditing(a)
    setEditImages(a.images && a.images.length ? a.images : (a.image ? [a.image] : []))
    setPosters([])
    setError("")
    setForm({
      title: a.title || "",
      center: a.center || "all",
      category: a.category || "活动",
      description: a.description || "",
      startTime: a.start_time || "",
      endTime: a.end_time || "",
      endDate: a.end_date || "",
      startDate: a.date || selectedDate || today,
    })
    setRegEnabled(a.reg_enabled !== false)
    setRegOptions(optionsFor(a))
    setRegDeadline(String(a.reg_deadline || "").slice(0, 10))
    setRegInstructions(a.reg_instructions || "")
    setDialogOpen(true)
  }

  /** 编辑时删掉一张旧海报（PB 的 file 字段只能整组写回，交给接口处理） */
  const removeEditImage = async (f: string) => {
    if (!editing) return
    try {
      const res = await fetch(`/api/activities/image?id=${encodeURIComponent(editing.id)}&f=${encodeURIComponent(f)}`, { method: "DELETE" })
      const d = await res.json().catch(() => null)
      if (!res.ok || !d?.success) { setError(d?.error || t("删海报失败")); return }
      setEditImages(prev => prev.filter(x => x !== f))
    } catch {
      setError(t("删海报失败"))
    }
  }

  const saveActivity = async () => {
    const day = (form.startDate || selectedDate || "").slice(0, 10)
    if (!form.title.trim() || !day || saving) return

    const endDate = form.endDate && form.endDate >= day ? form.endDate : day

    // 单日活动：撞公假/停课就拦。
    // 跨天活动（假期营）：公假落在里面是正常的 —— 那天不排活动而已（12/7–18 里 12/11 雪兰莪苏丹诞辰，
    // 家长名单那天照样有人来）。这里不拦，否则这条跨天活动永远存不进去。
    const blocked: string[] = []
    if (endDate === day) {
      const cur = new Date(day + "T00:00:00Z")
      const end = new Date(endDate + "T00:00:00Z")
      let guard = 0
      while (cur <= end && guard++ < 60) {
        const k = cur.toISOString().slice(0, 10)
        const h = holidayMap[k]
        if (h && h.type !== "school") blocked.push(`${k} ${h.name}`)
        cur.setUTCDate(cur.getUTCDate() + 1)
      }
    }
    if (blocked.length) {
      setError(t("这几天是公假或停课，不能排：") + blocked.join("、"))
      return
    }

    // 时间：留空＝全天；填了就要结束晚于开始
    const st = form.startTime.trim()
    const et = form.endTime.trim()
    if (st && et && mins(et)! <= mins(st)!) { setError(t("结束时间要晚于开始时间")); return }

    // 时段冲突：同一天、同中心、时间区间重叠
    if (st && et) {
      const clash = activities.find(a => {
        if (editing && a.id === editing.id) return false
        const sameDay = a.date === day
        const sameCenter = a.center === "all" || form.center === "all" || a.center === form.center
        const ast = a.start_time || a.time
        const aet = a.end_time || (a.time ? `${String(Number(a.time.split(":")[0]) + 1).padStart(2, "0")}:00` : "")
        if (!sameDay || !sameCenter || !ast || !aet) return false
        return mins(st)! < mins(aet)! && mins(ast)! < mins(et)!
      })
      if (clash) { setError(t("这个时段和「{title}」重叠了").replace("{title}", clash.title)); return }
    }

    setSaving(true)
    try {
      const payload = {
        title: form.title.trim(),
        date: day,
        end_date: endDate === day ? "" : endDate,
        start_time: st,
        end_time: et,
        center: form.center,
        category: form.category,
        description: form.description,
        reg_enabled: regEnabled,
        reg_options: regOptions,
        reg_deadline: regDeadline ? `${regDeadline} 00:00:00.000Z` : "",
        reg_instructions: regInstructions,
      }

      // 编辑 = PATCH 同一条记录；新增 = POST
      const isEdit = !!editing
      const res = await fetch(isEdit ? `${PROXY}/${editing!.id}` : PROXY, {
        method: isEdit ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      })
      const d = await res.json().catch(() => null)
      const recId = isEdit ? editing!.id : d?.id
      if (!recId || (!isEdit && !d?.id) || (isEdit && !res.ok)) {
        setError(d?.message || (isEdit ? t("保存失败") : t("添加失败")))
        return
      }

      // 海报：新选的追加到这条记录上（编辑时旧图保留，删图走垃圾桶）
      if (posters.length) {
        const keepCount = isEdit ? editImages.length : 0
        if (keepCount + posters.length > 5) {
          setError(t("最多 5 张海报"))
        } else {
          const fd = new FormData()
          fd.set("id", recId)
          for (const f of posters) fd.append("file", f, f.name)
          const up = await fetch("/api/activities/image", { method: "POST", body: fd })
          const ud = await up.json().catch(() => null)
          if (!up.ok || !ud?.success) setError(ud?.error || t("活动已保存，但海报上传失败"))
        }
      }

      setDialogOpen(false)
      setEditing(null)
      setEditImages([])
      setForm({ title: "", center: "all", category: "假期营", description: "", startTime: "", endTime: "", endDate: "", startDate: "" })
      setPosters([])
      await loadActivities()
    } catch {
      setError(editing ? t("保存失败") : t("添加失败"))
    } finally {
      setSaving(false)
    }
  }

  /** 打开某条活动的相册 */
  const openAlbum = (a: Activity) => {
    setAlbumAct(a)
    setAlbumPhotos(a.photos || [])
    setAlbumMsg("")
    setAlbumOpen(true)
  }

  /** 一次选几十张，追加到这条活动（不用逐个学生传） */
  const uploadPhotos = async (files: FileList | null) => {
    if (!albumAct || !files?.length) return
    const list = Array.from(files)
    if (albumPhotos.length + list.length > 100) {
      setAlbumMsg(t("一个活动最多 100 张照片"))
      return
    }
    setAlbumBusy(true)
    setAlbumMsg("")
    try {
      const fd = new FormData()
      fd.set("id", albumAct.id)
      for (const f of list) fd.append("file", f, f.name)
      const res = await fetch("/api/activities/photos", { method: "POST", body: fd })
      const d = await res.json().catch(() => null)
      if (!res.ok || !d?.success) { setAlbumMsg(d?.error || t("上传失败")); return }
      setAlbumPhotos(d.photos || [])
      setActivities(prev => prev.map(x => x.id === albumAct.id ? { ...x, photos: d.photos || [] } : x))
      setAlbumMsg(t("已上传") + " " + list.length + " " + t("张"))
    } catch {
      setAlbumMsg(t("上传失败"))
    } finally {
      setAlbumBusy(false)
    }
  }

  const removePhoto = async (f: string) => {
    if (!albumAct) return
    setAlbumBusy(true)
    try {
      const res = await fetch(`/api/activities/photos?id=${encodeURIComponent(albumAct.id)}&f=${encodeURIComponent(f)}`, { method: "DELETE" })
      const d = await res.json().catch(() => null)
      if (!res.ok || !d?.success) { setAlbumMsg(d?.error || t("删除失败")); return }
      setAlbumPhotos(d.photos || [])
      setActivities(prev => prev.map(x => x.id === albumAct.id ? { ...x, photos: d.photos || [] } : x))
    } finally {
      setAlbumBusy(false)
    }
  }

  const deleteActivity = async (id: string) => {
    try {
      await fetch(`${PROXY}/${id}`, { method: "DELETE" })
      setActivities(prev => prev.filter(a => a.id !== id))
    } catch (e) {
      setError(t("删除失败"))
    }
  }

  // 打开某个活动的报名名单
  const openRegs = async (a: Activity) => {
    setRegAct(a)
    setRegOpen(true)
    setRegBusy(true)
    setRegRows([])
    try {
      const res = await fetch(`/api/activities/registrations?activityId=${encodeURIComponent(a.id)}`, { cache: "no-store" })
      const d = await res.json()
      setRegRows(Array.isArray(d?.rows) ? d.rows : [])
    } catch {
      setRegRows([])
    } finally {
      setRegBusy(false)
    }
  }

  // 确认＝出回执（会给家长发通知）；取消＝中心代取消，不发通知
  const setRegStatus = async (id: string, status: "confirmed" | "cancelled") => {
    setRegSaving(id)
    try {
      const res = await fetch("/api/activities/registrations", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, status }),
      })
      const d = await res.json()
      if (d?.success) {
        setRegRows(prev => prev.map(r => (r.id === id ? { ...r, status } : r)))
      } else {
        setError(String(d?.error || t("改不了这条报名")))
      }
    } catch {
      setError(t("改不了这条报名"))
    } finally {
      setRegSaving("")
    }
  }

  return (
    <div className="p-4 sm:p-6 space-y-6 max-w-7xl mx-auto">
      <div className="flex items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-bold text-gray-900">{t("活动管理")}</h1>
            <PageHelpButton title={t("活动管理")} description={t("按日历管理中心活动")} />
          </div>
          <p className="text-gray-500 mt-1">{t("按日历管理中心活动")}</p>
        </div>
        <select
          value={centerFilter}
          onChange={e => setCenterFilter(e.target.value)}
          className="h-9 px-3 text-sm rounded-md border bg-white"
        >
          <option value="all">{t("全部中心")}</option>
          <option value="PU1">{t("中学（PU1）")}</option>
          <option value="BATU14">{t("小学（BATU14）")}</option>
        </select>
      </div>

      {error && <p className="text-red-500 text-sm">{error}</p>}

      <Card className="overflow-hidden">
        <CardHeader className="pb-2">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Calendar className="h-5 w-5 text-primary" />
              <CardTitle>{year}{t("年")}{MONTH_NAMES[month - 1]}</CardTitle>
            </div>
            <div className="flex items-center gap-1">
              <Button variant="outline" size="sm" onClick={goToday} className="text-xs h-8">{t("今天")}</Button>
              <Button variant="ghost" size="icon" className="h-8 w-8" onClick={prevMonth}><ChevronLeft className="h-4 w-4" /></Button>
              <Button variant="ghost" size="icon" className="h-8 w-8" onClick={nextMonth}><ChevronRight className="h-4 w-4" /></Button>
            </div>
          </div>
        </CardHeader>
        <CardContent className="p-0">
          <div className="flex flex-col lg:flex-row">
            <div className="flex-1 p-2 sm:p-3">
              <MonthGrid
                cells={cells}
                today={today}
                selected={selectedDate}
                onPick={(key) => setSelectedDate(key === selectedDate ? null : key)}
                cellClassName="min-h-[60px] sm:min-h-[80px] bg-white"
                dayClassName={(key) => {
                  const h = holidayMap[key]
                  return h && h.type !== "school" ? "bg-rose-50/70" : ""
                }}
                dayNumberClassName={(key) => {
                  const h = holidayMap[key]
                  return h && h.type !== "school" ? "text-rose-600" : ""
                }}
                renderDay={(dateStr) => {
                  const dayActs = activityMap[dateStr] || []
                  const hol = holidayMap[dateStr]
                  const holStop = !!hol && hol.type !== "school"
                  return (
                    <div className="mt-0.5 space-y-0.5">
                      {hol && (
                        <div className={`truncate text-[9px] leading-tight ${holStop ? "text-rose-600 font-medium" : "text-amber-600"}`} title={hol.name}>
                          {holStop ? (hol.type === "closure" ? t("停课") : t("公假")) : t("学期假")} · {hol.name}
                        </div>
                      )}
                      {dayActs.slice(0, 3).map(a => (
                        <div key={a.id} className="flex items-center gap-1" title={`${timeRange(a)} ${a.title}`}>
                          <span className={`w-1.5 h-1.5 rounded-full flex-shrink-0 ${a.center === 'all' ? 'bg-amber-400' : 'bg-violet-400'}`} />
                          <span className="text-[10px] text-gray-600 truncate leading-tight">
                            {(a.start_time || a.time) && <span className="text-primary font-semibold">{a.start_time || a.time} </span>}
                            {(a.title || t("活动")).length > 7 ? (a.title || t("活动")).slice(0, 7) + "…" : (a.title || t("活动"))}
                          </span>
                        </div>
                      ))}
                      {dayActs.length > 3 && <span className="text-[10px] text-gray-400">+{dayActs.length - 3} {t("活动")}</span>}
                      {(leaveMap[dateStr]?.length || 0) > 0 && (
                        <span className="inline-block text-[9px] px-1 rounded bg-indigo-100 text-indigo-600 font-medium leading-4">
                          {t("师假")} {leaveMap[dateStr].length}
                        </span>
                      )}
                    </div>
                  )
                }}
              />
            </div>

            {selectedDate && (
              <div className="lg:w-80 border-t lg:border-t-0 lg:border-l border-gray-200 p-3 sm:p-4 bg-gray-50/50">
                <div className="flex items-center justify-between mb-3">
                  <h4 className="font-semibold text-sm">
                    {selectedDate}
                    <span className="ml-2 text-xs text-gray-400 font-normal">
                      {new Date(selectedDate).toLocaleDateString("zh-CN", { weekday: "long" })}
                    </span>
                  </h4>
                  <Button variant="ghost" size="icon" className="h-6 w-6" onClick={() => setSelectedDate(null)}><X className="h-3.5 w-3.5" /></Button>
                </div>
                <Button size="sm" onClick={openCreate} className="w-full mb-3 h-8 text-xs gap-1">
                  <Plus className="h-3 w-3" />{t("添加活动")}
                </Button>
                <div className="mb-3 text-[11px] text-gray-500">
                  {t("当天活动")} · {selectedActivities.length} {t("个")}
                  {selectedActivities.length > 0 && (
                    <span className="ml-1 text-gray-400">
                      {t("（")}{selectedActivities.map(a => timeRange(a) || t("全天")).join("、")}{t("）")}
                    </span>
                  )}
                </div>
                {selectedActivities.length === 0 ? (
                  <div className="text-center py-8 text-gray-400">
                    <Calendar className="h-6 w-6 mx-auto mb-1 opacity-30" />
                    <p className="text-xs">{t("当日无活动")}</p>
                  </div>
                ) : (
                  <div className="space-y-2 max-h-[400px] overflow-y-auto">
                    {selectedActivities.map(a => (
                      <div key={a.id} className="p-2 rounded-lg border bg-white">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0 flex gap-2">
                            {a.image && (
                              <img
                                src={`/api/pocketbase-proxy/api/files/activities/${a.id}/${encodeURIComponent(a.image)}`}
                                alt=""
                                className="h-12 w-12 shrink-0 rounded border object-cover"
                              />
                            )}
                            <div className="min-w-0">
                            <div className="text-sm font-medium">
                              {timeRange(a) && <span className="text-primary font-mono text-xs mr-1.5">{timeRange(a)}</span>}
                              {a.title}
                            </div>
                            <div className="flex items-center gap-1 mt-1 flex-wrap">
                              <Badge variant="secondary" className="text-[9px]">{a.category}</Badge>
                              <Badge variant="outline" className={`text-[9px] ${a.center === 'all' ? "text-amber-600" : "text-blue-600"}`}>
                                {a.center === 'all' ? t("全中心") : (a.center === 'PU1' ? t("中学PU1") : t("小学BATU14"))}
                              </Badge>
                              {a.description && <span className="text-[10px] text-gray-400 w-full">{a.description}</span>}
                              {/* 报名截止：没填就红字提醒，填了过期的标「已截止」——不然家长那边一直能报 */}
                              {a.reg_enabled !== false && (() => {
                                const dl = String(a.reg_deadline || '').slice(0, 10)
                                const today = new Date(Date.now() + 8 * 3600 * 1000).toISOString().slice(0, 10)
                                if (!/^\d{4}-\d{2}-\d{2}$/.test(dl)) {
                                  return <span className="w-full text-[10px] text-amber-600">{t("未设报名截止（不会自动关）")}</span>
                                }
                                return (
                                  <span className={"w-full text-[10px] " + (today > dl ? "text-rose-600" : "text-gray-400")}>
                                    {today > dl ? t("报名已截止") : t("报名截止")} {dl.slice(5).replace("-", "/")}
                                  </span>
                                )
                              })()}
                            </div>
                            </div>
                          </div>
                          <div className="flex items-center gap-1 flex-shrink-0">
                            <button
                              onClick={() => openAlbum(a)}
                              className="inline-flex items-center gap-0.5 rounded-md border border-gray-200 px-1.5 py-0.5 text-[10px] text-gray-600 hover:border-primary hover:text-primary"
                            >
                              <Images className="h-3 w-3" />
                              {t("相册")}{a.photos?.length ? ` ${a.photos.length}` : ""}
                            </button>
                            <button
                              onClick={() => openRegs(a)}
                              className="inline-flex items-center gap-0.5 rounded-md border border-gray-200 px-1.5 py-0.5 text-[10px] text-gray-600 hover:border-primary hover:text-primary"
                            >
                              <Users className="h-3 w-3" />
                              {t("报名名单")}{regCounts[a.id] ? ` ${regCounts[a.id]}` : ""}
                            </button>
                            <button onClick={() => openEdit(a)} className="text-gray-300 hover:text-primary" aria-label={t("编辑")}>
                              <Pencil className="h-3.5 w-3.5" />
                            </button>
                            <button onClick={() => deleteActivity(a.id)} className="text-gray-300 hover:text-red-400" aria-label={t("删除")}>
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
                {selectedLeaves.length > 0 && (
                  <div className="mt-3 pt-3 border-t border-gray-200">
                    <div className="text-[11px] font-medium text-gray-500 mb-1.5">{t("老师请假")}</div>
                    <div className="space-y-1">
                      {selectedLeaves.map(l => (
                        <div key={l.id} className="flex items-center justify-between gap-2 bg-white rounded-md border px-2 py-1">
                          <span className="text-xs truncate">{l.teacher || t("老师")}</span>
                          <span className="flex items-center gap-1 flex-shrink-0">
                            <Badge variant="secondary" className="text-[9px]">{l.type}</Badge>
                            <span className={`text-[9px] font-medium ${l.status === "approved" ? "text-emerald-600" : "text-amber-600"}`}>
                              {l.status === "approved" ? t("已批") : t("待批")}
                            </span>
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        </CardContent>
      </Card>

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="max-w-md" key={editing?.id || "new"} >
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              {editing ? <Pencil className="h-4 w-4" /> : <Plus className="h-4 w-4" />}
              {editing ? t("编辑活动") : t("添加活动")}
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-3 py-2">
            <div>
              <Label className="text-xs">{t("活动名称")}</Label>
              <Input value={form.title} onChange={e => setForm({ ...form, title: e.target.value })} placeholder={t("例如：运动会")} className="mt-1" />
            </div>
            <div>
              <Label className="text-xs">{t("适用中心")}</Label>
              <Select value={form.center} onValueChange={v => setForm({ ...form, center: v })}>
                <SelectTrigger className="mt-1"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">{t("全中心")}</SelectItem>
                  <SelectItem value="PU1">{t("中学（PU1）")}</SelectItem>
                  <SelectItem value="BATU14">{t("小学（BATU14）")}</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label className="text-xs">{t("分类")}</Label>
              <Select value={form.category} onValueChange={v => setForm({ ...form, category: v })}>
                <SelectTrigger className="mt-1"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {CATEGORIES.map(c => <SelectItem key={c} value={c}>{c}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label className="text-xs">{t("开始日期")}</Label>
              <Input type="date" value={form.startDate} onChange={e => setForm({ ...form, startDate: e.target.value })} className="mt-1" />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <Label className="text-xs">{t("开始时间")}</Label>
                <Input type="time" value={form.startTime} onChange={e => setForm({ ...form, startTime: e.target.value })} className="mt-1" />
              </div>
              <div>
                <Label className="text-xs">{t("结束时间")}</Label>
                <Input type="time" value={form.endTime} onChange={e => setForm({ ...form, endTime: e.target.value })} className="mt-1" />
              </div>
            </div>
            <div>
              <Label className="text-xs">{t("结束日期（假期营才填）")}</Label>
              <Input type="date" value={form.endDate} min={form.startDate || undefined}
                onChange={e => setForm({ ...form, endDate: e.target.value })} className="mt-1" />
              <p className="mt-1 text-[11px] text-gray-400">{t("留空＝只排这一天；填了＝从上面那天一直排到这天")}</p>
            </div>
            {editing && editImages.length > 0 && (
              <div>
                <Label className="text-xs">{t("现有海报（点 × 删掉）")}</Label>
                <div className="mt-1 flex flex-wrap items-center gap-2">
                  {editImages.map(f => (
                    <div key={f} className="relative">
                      <img
                        src={`/api/pocketbase-proxy/api/files/activities/${editing.id}/${encodeURIComponent(f)}`}
                        alt=""
                        className="h-16 w-16 rounded border object-cover"
                      />
                      <button type="button" onClick={() => removeEditImage(f)} aria-label={t("移除")}
                        className="absolute -right-1.5 -top-1.5 rounded-full bg-slate-800 p-0.5 text-white">×</button>
                    </div>
                  ))}
                </div>
              </div>
            )}
            <div>
              <Label className="text-xs">{editing ? t("再加海报（会追加）") : t("活动海报（可选，会放大屏）")}</Label>
              <input type="file" accept="image/*" multiple
                onChange={e => setPosters(Array.from(e.target.files || []).slice(0, 5))}
                className="mt-1 block w-full text-xs text-gray-500 file:mr-2 file:rounded-md file:border-0 file:bg-primary file:px-3 file:py-1.5 file:text-xs file:text-primary-foreground" />
              {posters.length > 0 && (
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  {posters.map((pf, i) => (
                    <div key={i} className="relative">
                      <img src={URL.createObjectURL(pf)} alt="" className="h-16 w-16 rounded border object-cover" />
                      <button type="button" onClick={() => setPosters(posters.filter((_, k) => k !== i))}
                        className="absolute -right-1.5 -top-1.5 rounded-full bg-slate-800 p-0.5 text-white" aria-label={t("移除")}>×</button>
                    </div>
                  ))}
                </div>
              )}
            </div>
            <div>
              <Label className="text-xs">{t("备注（可选）")}</Label>
              <Input value={form.description} onChange={e => setForm({ ...form, description: e.target.value })} placeholder={t("补充说明")} className="mt-1" />
            </div>
            {/* 报名设置：家长端要不要报名、开放哪几档、截止日、给家长的说明 */}
            <div className="rounded-md border border-gray-200 p-3">
              <div className="flex items-center justify-between">
                <Label className="text-xs font-medium">{t("开放家长报名")}</Label>
                <label className="flex items-center gap-1.5 text-[11px] text-gray-500">
                  <input type="checkbox" checked={regEnabled} onChange={e => setRegEnabled(e.target.checked)} className="h-3.5 w-3.5" />
                  {regEnabled ? t("开放") : t("不开放")}
                </label>
              </div>

              {regEnabled && (
                <>
                  <div className="mt-2 text-[11px] text-gray-500">{t("家长报名时每天可选的档位（至少勾一个，不勾=全部）")}</div>
                  <div className="mt-1.5 flex flex-wrap gap-1.5">
                    {DAY_MODES.map(m => {
                      const on = regOptions.includes(m.key)
                      return (
                        <button
                          key={m.key}
                          type="button"
                          onClick={() => setRegOptions(prev => on ? prev.filter(x => x !== m.key) : [...prev, m.key])}
                          className={"rounded-full px-2.5 py-1 text-[11px] " + (on ? "bg-primary text-primary-foreground" : "border text-gray-600")}
                        >
                          {t(m.zh)}
                        </button>
                      )
                    })}
                  </div>

                  <div className="mt-2 grid grid-cols-2 gap-2">
                    <div>
                      <Label className="text-[11px]">{t("报名截止（可选）")}</Label>
                      <Input type="date" value={regDeadline} onChange={e => setRegDeadline(e.target.value)} className="mt-1 h-8 text-xs" />
                    </div>
                  </div>

                  <div className="mt-2">
                    <Label className="text-[11px]">{t("给家长的报名说明（可选）")}</Label>
                    <Input value={regInstructions} onChange={e => setRegInstructions(e.target.value)} placeholder={t("例如：半天只到午餐后，全天含活动与午餐")} className="mt-1 h-8 text-xs" />
                  </div>
                </>
              )}
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => { setDialogOpen(false); setEditing(null); setEditImages([]) }}>{t("取消")}</Button>
            <Button onClick={saveActivity} disabled={saving}>
              {editing ? <Check className="h-3 w-3 mr-1" /> : <Plus className="h-3 w-3 mr-1" />}
              {saving ? t("保存中...") : editing ? t("保存") : t("添加")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* 活动相册：老师一次传一批，家长在家长端看同一批（不用逐个学生传每日日志） */}
      <Dialog open={albumOpen} onOpenChange={setAlbumOpen}>
        <DialogContent className="max-w-2xl" key={albumAct?.id || "album"}>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Images className="h-4 w-4" />
              {t("活动相册")}
              {albumAct && <span className="text-sm font-normal text-gray-500">· {albumAct.title}</span>}
            </DialogTitle>
          </DialogHeader>

          <div className="space-y-3 py-1">
            <label
              className={
                "flex cursor-pointer items-center justify-center gap-2 rounded-lg border border-dashed px-3 py-3 text-xs " +
                (albumBusy ? "pointer-events-none opacity-60" : "border-gray-300 text-gray-500 hover:border-primary hover:text-primary")
              }
            >
              <Upload className="h-4 w-4" />
              {albumBusy ? t("处理中...") : t("选择照片（可多选，一次几十张都行）")}
              <input
                type="file"
                accept="image/*"
                multiple
                className="hidden"
                onChange={(e) => { uploadPhotos(e.target.files); e.currentTarget.value = "" }}
              />
            </label>

            {albumPhotos.length === 0 ? (
              <p className="py-6 text-center text-xs text-gray-400">{t("还没有照片")}</p>
            ) : (
              <div className="grid max-h-[52vh] grid-cols-3 gap-2 overflow-y-auto sm:grid-cols-4">
                {albumPhotos.map((f) => (
                  <div key={f} className="relative">
                    <img
                      src={`/api/pocketbase-proxy/api/files/activities/${albumAct?.id}/${encodeURIComponent(f)}?thumb=240x240`}
                      alt=""
                      className="h-24 w-full rounded-lg border object-cover"
                    />
                    <button
                      type="button"
                      onClick={() => removePhoto(f)}
                      aria-label={t("删除")}
                      className="absolute -right-1.5 -top-1.5 rounded-full bg-slate-800 p-0.5 text-white"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </div>
                ))}
              </div>
            )}

            <div className="flex items-center justify-between text-[11px] text-gray-400">
              <span>{albumPhotos.length} / 100</span>
              {albumMsg && <span className="text-gray-500">{albumMsg}</span>}
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setAlbumOpen(false)}>{t("关闭")}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* 活动报名名单：家长在家长端报名，这里确认（＝出回执）或代取消 */}
      <Dialog open={regOpen} onOpenChange={setRegOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Users className="h-4 w-4" />
              {t("报名名单")}
              {regAct && <span className="text-sm font-normal text-gray-500">· {regAct.title}</span>}
            </DialogTitle>
          </DialogHeader>

          {regBusy ? (
            <div className="py-8 text-center text-xs text-gray-400">{t("加载中")}</div>
          ) : regRows.length === 0 ? (
            <div className="py-8 text-center text-xs text-gray-400">{t("还没有家长报名")}</div>
          ) : (
            <div className="max-h-[420px] space-y-1.5 overflow-y-auto py-1">
              {regRows.map((r) => (
                <div key={r.id} className="flex items-center justify-between gap-2 rounded-md border bg-white px-2.5 py-2">
                  <div className="min-w-0">
                    <div className="truncate text-sm font-medium">{r.studentName || t("学生")}</div>
                    <div className="truncate text-[11px] text-gray-400">
                      {r.parentName || t("家长")}
                      {r.note ? " · " + r.note : ""}
                    </div>
                    {!!r.days?.length && (
                      <div className="mt-0.5 text-[10.5px] text-gray-500">
                        {t("每天安排")}{t("：")}{daySummary(r.days, t)}
                        {r.consent ? ` · ${t("已同意")}` : ` · ${t("未勾同意")}`}
                      </div>
                    )}
                  </div>
                  <div className="flex flex-shrink-0 items-center gap-1.5">
                    <span
                      className={`text-[10px] font-medium ${
                        r.status === "confirmed" ? "text-emerald-600" : r.status === "cancelled" ? "text-gray-400" : "text-amber-600"
                      }`}
                    >
                      {r.status === "confirmed" ? t("已确认") : r.status === "cancelled" ? t("已取消") : t("待确认")}
                    </span>
                    {r.status === "pending" && (
                      <>
                        <Button size="sm" className="h-6 gap-1 px-2 text-[11px]" disabled={regSaving === r.id} onClick={() => setRegStatus(r.id, "confirmed")}>
                          <Check className="h-3 w-3" />{t("确认")}
                        </Button>
                        <Button size="sm" variant="outline" className="h-6 px-2 text-[11px]" disabled={regSaving === r.id} onClick={() => setRegStatus(r.id, "cancelled")}>
                          {t("取消")}
                        </Button>
                      </>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}

          <DialogFooter>
            <Button variant="outline" onClick={() => setRegOpen(false)}>{t("关闭")}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}