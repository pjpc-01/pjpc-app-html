"use client"

import React, { useState, useEffect, useCallback, useMemo } from "react"
import PageLayout from "@/components/layouts/PageLayout"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog"
import { ChevronLeft, ChevronRight, Plus, Trash2, X, Users, Check, Images, Upload } from "lucide-react"
import { useLanguage } from "@/contexts/language-context"
import MonthGrid from "@/components/calendar/MonthGrid"
import { monthCells } from "@/lib/calendar-grid"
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
  const [loading, setLoading] = useState(true)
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
    setLoading(true)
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
    } finally {
      setLoading(false)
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

  const centerLabel = (c: string) =>
    c === "all" ? t("全中心") : c === "PU1" ? t("中学PU1") : t("小学BATU14")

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
    <PageLayout
      title={t("活动管理")}
      description={t("按日历管理中心活动")}
      backUrl="/"
      userRole="admin"
    >
      <div className="space-y-3">
        {/* 一行：月份切换 + 本月数量 + 中心筛选 + 添加活动 */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1">
            <Button variant="ghost" size="icon" className="h-8 w-8" onClick={prevMonth} aria-label={t("上个月")}>
              <ChevronLeft className="h-4 w-4" />
            </Button>
            <span className="min-w-[104px] text-center text-sm font-medium tabular-nums">
              {year}{t("年")}{MONTH_NAMES[month - 1]}
            </span>
            <Button variant="ghost" size="icon" className="h-8 w-8" onClick={nextMonth} aria-label={t("下个月")}>
              <ChevronRight className="h-4 w-4" />
            </Button>
          </div>
          <Button variant="outline" size="sm" className="h-8 text-xs" onClick={goToday}>{t("今天")}</Button>
          <span className="text-xs text-gray-500 tabular-nums">
            {t("本月")} {visibleActivities.length}{t("个")}
          </span>
          <div className="ml-auto flex items-center gap-2">
            <select
              value={centerFilter}
              onChange={e => setCenterFilter(e.target.value)}
              className="h-9 rounded-md border bg-white px-3 text-sm"
            >
              <option value="all">{t("全部中心")}</option>
              <option value="PU1">{t("中学（PU1）")}</option>
              <option value="BATU14">{t("小学（BATU14）")}</option>
            </select>
            <Button size="sm" className="h-9 gap-1" onClick={openCreate}>
              <Plus className="h-3.5 w-3.5" />{t("添加活动")}
            </Button>
          </div>
        </div>

        {error && <p className="text-sm text-red-500">{error}</p>}

        <div className="rounded-lg border bg-white">
          <div className="flex flex-col lg:flex-row">
            <div className="flex-1 p-2 sm:p-3">
              <MonthGrid
                cells={cells}
                today={today}
                selected={selectedDate}
                onPick={(key) => setSelectedDate(key === selectedDate ? null : key)}
                cellClassName="min-h-[60px] sm:min-h-[80px] bg-white"
                renderDay={(dateStr) => {
                  const dayActs = activityMap[dateStr] || []
                  const hol = holidayMap[dateStr]
                  const holStop = !!hol && hol.type !== "school"
                  const leaveN = leaveMap[dateStr]?.length || 0
                  return (
                    <div className="mt-0.5 space-y-0.5">
                      {hol && (
                        <div className="truncate text-[9px] leading-tight text-gray-500" title={hol.name}>
                          {holStop ? (hol.type === "closure" ? t("停课") : t("公假")) : t("学期假")} · {hol.name}
                        </div>
                      )}
                      {dayActs.slice(0, 3).map(a => (
                        <div
                          key={a.id}
                          className="truncate text-[10px] leading-tight text-gray-600"
                          title={`${timeRange(a)} ${a.title}`}
                        >
                          {(a.start_time || a.time) && (
                            <span className="font-medium tabular-nums text-gray-900">{a.start_time || a.time} </span>
                          )}
                          {a.title || t("活动")}
                        </div>
                      ))}
                      {dayActs.length > 3 && <span className="text-[10px] text-gray-400">+{dayActs.length - 3}</span>}
                      {leaveN > 0 && <span className="block text-[9px] leading-4 text-gray-400">{t("师假")} {leaveN}</span>}
                    </div>
                  )
                }}
              />
            </div>

            {selectedDate && (
              <div className="border-t border-gray-200 p-3 lg:w-[360px] lg:border-l lg:border-t-0">
                <div className="mb-2 flex items-center justify-between">
                  <div className="text-sm font-medium tabular-nums">
                    {selectedDate}
                    <span className="ml-2 text-xs font-normal text-gray-400">
                      {new Date(selectedDate).toLocaleDateString("zh-CN", { weekday: "long" })}
                    </span>
                  </div>
                  <button
                    onClick={() => setSelectedDate(null)}
                    className="text-gray-400 hover:text-gray-700"
                    aria-label={t("关闭")}
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>

                {loading && selectedActivities.length === 0 ? (
                  <div className="space-y-2">
                    {[0, 1, 2].map(i => (
                      <div key={i} className="animate-pulse rounded-md border px-2.5 py-2">
                        <div className="h-3.5 w-2/3 rounded bg-gray-100" />
                        <div className="mt-1.5 h-3 w-1/2 rounded bg-gray-100" />
                      </div>
                    ))}
                  </div>
                ) : selectedActivities.length === 0 ? (
                  <p className="py-6 text-center text-xs text-gray-400">{t("当日无活动")}</p>
                ) : (
                  <div className="max-h-[420px] space-y-2 overflow-y-auto">
                    {selectedActivities.map(a => {
                      const rt = timeRange(a)
                      const dl = String(a.reg_deadline || "").slice(0, 10)
                      const todayD = new Date(Date.now() + 8 * 3600 * 1000).toISOString().slice(0, 10)
                      const noDeadline = a.reg_enabled !== false && !/^\d{4}-\d{2}-\d{2}$/.test(dl)
                      const expired = a.reg_enabled !== false && !noDeadline && todayD > dl
                      return (
                        <div
                          key={a.id}
                          role="button"
                          tabIndex={0}
                          onClick={() => openEdit(a)}
                          onKeyDown={(e) => { if (e.key === "Enter") openEdit(a) }}
                          className="cursor-pointer rounded-md border bg-white px-2.5 py-2 hover:border-gray-300"
                        >
                          <div className="flex items-start gap-2">
                            {a.image && (
                              <img
                                src={`/api/pocketbase-proxy/api/files/activities/${a.id}/${encodeURIComponent(a.image)}`}
                                alt=""
                                className="h-10 w-10 shrink-0 rounded border object-cover"
                              />
                            )}
                            <div className="min-w-0 flex-1">
                              <div className="truncate text-sm font-medium">
                                {rt && <span className="mr-1.5 font-mono text-xs font-normal tabular-nums text-gray-500">{rt}</span>}
                                {a.title || t("活动")}
                              </div>
                              <div className="mt-0.5 truncate text-[11px] text-gray-500">
                                {[a.category, centerLabel(a.center), a.description].filter(Boolean).join(" · ")}
                              </div>
                              {a.reg_enabled !== false && (
                                <div className="mt-0.5 text-[11px]">
                                  {noDeadline ? (
                                    <span className="text-amber-600">{t("未设报名截止（不会自动关）")}</span>
                                  ) : (
                                    <span className="text-gray-400">
                                      {expired ? t("报名已截止") : t("报名截止")} {dl.slice(5).replace("-", "/")}
                                    </span>
                                  )}
                                </div>
                              )}
                            </div>
                          </div>
                          <div className="mt-1.5 flex items-center gap-3 text-[11px]">
                            <button
                              onClick={(e) => { e.stopPropagation(); openAlbum(a) }}
                              className="inline-flex items-center gap-1 text-gray-500 hover:text-gray-900"
                            >
                              <Images className="h-3 w-3" />{t("相册")}{a.photos?.length ? ` ${a.photos.length}` : ""}
                            </button>
                            <button
                              onClick={(e) => { e.stopPropagation(); openRegs(a) }}
                              className="inline-flex items-center gap-1 text-gray-500 hover:text-gray-900"
                            >
                              <Users className="h-3 w-3" />{t("报名名单")}{regCounts[a.id] ? ` ${regCounts[a.id]}` : ""}
                            </button>
                            <button
                              onClick={(e) => { e.stopPropagation(); deleteActivity(a.id) }}
                              className="ml-auto text-gray-400 hover:text-red-600"
                              aria-label={t("删除")}
                            >
                              <Trash2 className="h-3 w-3" />
                            </button>
                          </div>
                        </div>
                      )
                    })}
                  </div>
                )}

                {selectedLeaves.length > 0 && (
                  <div className="mt-3 border-t border-gray-200 pt-2">
                    <div className="mb-1 text-[11px] text-gray-500">
                      {t("老师请假")} {selectedLeaves.length}
                    </div>
                    <div className="space-y-1">
                      {selectedLeaves.map(l => (
                        <div key={l.id} className="flex items-center justify-between gap-2 text-xs">
                          <span className="truncate">{l.teacher || t("老师")}</span>
                          <span className="shrink-0 text-[11px] text-gray-500">
                            {l.type}{" "}
                            <span className={l.status === "approved" ? "text-gray-400" : "text-amber-600"}>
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
        </div>
      </div>

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="max-w-md max-h-[90vh] overflow-y-auto" key={editing?.id || "new"}>
          <DialogHeader>
            <DialogTitle>{editing ? t("编辑活动") : t("添加活动")}</DialogTitle>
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

      {/* 活动相册：老师一次传一批，家长在家长端看同一批 */}
      <Dialog open={albumOpen} onOpenChange={setAlbumOpen}>
        <DialogContent className="max-w-2xl" key={albumAct?.id || "album"}>
          <DialogHeader>
            <DialogTitle>
              {t("活动相册")}
              {albumAct && <span className="ml-1 text-sm font-normal text-gray-500">· {albumAct.title}</span>}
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
        <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>
              {t("报名名单")}
              {regAct && <span className="ml-1 text-sm font-normal text-gray-500">· {regAct.title}</span>}
            </DialogTitle>
          </DialogHeader>

          {regBusy ? (
            <div className="space-y-2 py-1">
              {[0, 1, 2].map(i => (
                <div key={i} className="animate-pulse rounded-md border px-2.5 py-2">
                  <div className="h-3.5 w-1/3 rounded bg-gray-100" />
                  <div className="mt-1.5 h-3 w-1/2 rounded bg-gray-100" />
                </div>
              ))}
            </div>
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
                        r.status === "confirmed" ? "text-gray-400" : r.status === "cancelled" ? "text-gray-400" : "text-amber-600"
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
    </PageLayout>
  )
}
