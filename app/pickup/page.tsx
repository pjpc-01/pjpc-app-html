"use client"

import { formatGrade, isLatePickup } from "@/lib/utils"
import { useState, useEffect, useCallback } from "react"
import PageLayout from "@/components/layouts/PageLayout"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Badge } from "@/components/ui/badge"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { Skeleton } from "@/components/ui/skeleton"
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog"
import { usePickup, PickupRecord } from "@/hooks/usePickup"
import PickupCalendar from "@/components/pickup/PickupCalendar"
import { useStudents } from "@/hooks/useStudents"
import { Truck, User, Phone, Car, Clock, CheckCircle, AlertCircle, Plus, Search, Users } from "lucide-react"
import { useLanguage } from "@/contexts/language-context"

const RELATIONSHIPS = [
  { value: "father", label: "父亲" },
  { value: "mother", label: "母亲" },
  { value: "grandparent", label: "爷爷/奶奶" },
  { value: "sibling", label: "兄弟姐妹" },
  { value: "relative", label: "亲戚" },
  { value: "guardian", label: "监护人" },
  { value: "driver", label: "司机" },
  { value: "other", label: "其他" },
]

// t 由组件传进来：这个函数在模块作用域，直接调 useLanguage() 是违反 hooks 规则的
// （能跑是碰巧 —— 调用发生在页面 render 期间；一旦被别处调用就会拿到 undefined context）
const statusBadge = (t: (key: string) => string, status: string, late = false) => {
  switch (status) {
    case "picked_up": return late
      ? <Badge className="bg-red-100 text-red-700">{t("已接走")}</Badge>
      : <Badge className="bg-emerald-100 text-emerald-700">{t("已接走")}</Badge>
    case "scheduled": return <Badge className="bg-blue-100 text-blue-700">{t('exam.scheduled')}</Badge>
    case "delayed": return <Badge className="bg-amber-100 text-amber-700">{t("延迟")}</Badge>
    case "cancelled": return <Badge className="bg-slate-100 text-slate-500">{t('report.cancel')}</Badge>
    default: return <Badge>{status}</Badge>
  }
}

const relationLabel = (r: string) => RELATIONSHIPS.find(x => x.value === r)?.label || r

export default function PickupManagementPage() {
  const { t } = useLanguage()
  const { loading, getTodayPickups, recordPickup, updatePickup } = usePickup()
  const { students, loading: studentsLoading, fetchStudents } = useStudents()

  const [pickups, setPickups] = useState<PickupRecord[]>([])
  const [searchTerm, setSearchTerm] = useState("")
  const [dialogOpen, setDialogOpen] = useState(false)

  // New pickup form
  const [selectedStudent, setSelectedStudent] = useState("")
  const [gradeFilter, setGradeFilter] = useState("all")
  const [pickupDate, setPickupDate] = useState(() => {
    const d = new Date()
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`
  })
  const [pickupTime, setPickupTime] = useState(() => {
    const d = new Date()
    return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`
  })
  const [pickupBy, setPickupBy] = useState("")
  const [relationship, setRelationship] = useState("other")
  const [phone, setPhone] = useState("")
  const [vehiclePlate, setVehiclePlate] = useState("")
  const [notes, setNotes] = useState("")

  useEffect(() => { fetchStudents() }, [])
  
  const loadPickups = useCallback(async () => {
    const data = await getTodayPickups()
    setPickups(data)
  }, [getTodayPickups])

  useEffect(() => { loadPickups() }, [loadPickups])

  const openDialog = () => {
    const d = new Date()
    setPickupDate(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`)
    setPickupTime(`${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`)
    setGradeFilter("all"); setSelectedStudent("")
    setDialogOpen(true)
  }

  const handleRecord = async () => {
    if (!selectedStudent || !pickupBy) return
    await recordPickup({
      studentId: selectedStudent,
      pickup_date: pickupDate,
      pickup_time: pickupTime,
      pickup_by: pickupBy,
      relationship,
      phone,
      vehicle_plate: vehiclePlate,
      notes,
    })
    setDialogOpen(false)
    setPickupBy("")
    setVehiclePlate("")
    setPhone("")
    setNotes("")
    loadPickups()
  }

  const handleConfirm = async (id: string) => {
    await updatePickup(id, { parent_confirmed: true })
    loadPickups()
  }

  const stats = {
    total: pickups.length,
    pickedUp: pickups.filter(p => p.status === "picked_up").length,
    scheduled: pickups.filter(p => p.status === "scheduled").length,
    confirmed: pickups.filter(p => p.parent_confirmed).length,
  }

  return (
    <PageLayout title={t('pickup.pickup_management')} description={t("登记和追踪学生接送情况")}>
      {/* 晚点接送收费政策 */}
      <div className="mb-4 rounded-lg border border-amber-200 bg-amber-50 p-3">
        <div className="flex items-center gap-1 text-sm font-semibold text-amber-800">{t("⏰ 晚点接送收费政策")}</div>
        <div className="mt-1 text-xs leading-5 text-amber-700">
          {t("学生迟回家（家长晚来接）超过")} <b>{t("5 分钟")}</b>{t("即计费：")}<b>{t("7:05pm 之后")}</b>{t("开始，每个不足一小时按一小时计")} <b>{t("RM5 / 小时")}</b>{t("；首小时后每再多一小时")}<b>{t("再叠加 RM5")}</b>{t("。")}
        </div>
      </div>
      {/* 接送日历：按月看 + 选年级 */}
      <PickupCalendar />

      {/* Stats */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-6">
        <Card><CardContent className="p-4 text-center">
          <p className="text-xs text-slate-500">{t("今日接送")}</p>
          <p className="text-2xl font-bold text-indigo-600">{stats.total}</p>
        </CardContent></Card>
        <Card><CardContent className="p-4 text-center">
          <p className="text-xs text-slate-500">{t("已接走")}</p>
          <p className="text-2xl font-bold text-emerald-600">{stats.pickedUp}</p>
        </CardContent></Card>
        <Card><CardContent className="p-4 text-center">
          <p className="text-xs text-slate-500">{t("待接")}</p>
          <p className="text-2xl font-bold text-amber-600">{stats.scheduled}</p>
        </CardContent></Card>
        <Card><CardContent className="p-4 text-center">
          <p className="text-xs text-slate-500">{t("家长确认")}</p>
          <p className="text-2xl font-bold text-blue-600">{stats.confirmed}</p>
        </CardContent></Card>
      </div>

      {/* Toolbar */}
      <div className="flex flex-wrap gap-3 mb-4">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
          <Input className="pl-9" placeholder={t("搜索学生...")} value={searchTerm} onChange={e => setSearchTerm(e.target.value)} />
        </div>
        <Button onClick={openDialog}><Plus className="h-4 w-4 mr-2" />{t("登记接送")}</Button>
      </div>

      {/* Pickup List */}
      {loading || studentsLoading ? (
        <div className="space-y-3">{Array.from({ length: 5 }).map((_, i) => <Skeleton key={i} className="h-14 w-full" />)}</div>
      ) : pickups.length === 0 ? (
        <Card><CardContent className="p-12 text-center text-slate-400">
          <Truck className="h-12 w-12 mx-auto mb-3 opacity-30" />
          <p>{t("今日暂无接送记录")}</p>
          <Button variant="outline" className="mt-4" onClick={openDialog}><Plus className="h-4 w-4 mr-2" />{t("登记第一条接送")}</Button>
        </CardContent></Card>
      ) : (
        <Card>
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t('common.student')}</TableHead>
                  <TableHead>{t('student.grade')}</TableHead>
                  <TableHead>{t('announcement.time')}</TableHead>
                  <TableHead>{t("接人者")}</TableHead>
                  <TableHead>{t('student.relationship')}</TableHead>
                  <TableHead>{t('report.phone')}</TableHead>
                  <TableHead>{t("车牌")}</TableHead>
                  <TableHead>{t('teacher.status')}</TableHead>
                  <TableHead>{t('pickup.confirm')}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {pickups.filter(p => {
                  const name = p.expand?.studentId?.name || ""
                  return name.toLowerCase().includes(searchTerm.toLowerCase())
                }).map((p) => (
                  <TableRow key={p.id}>
                    <TableCell className="font-medium">{p.expand?.studentId?.name || p.studentId}</TableCell>
                    <TableCell className="text-xs text-slate-500">{formatGrade(p.expand?.studentId?.grade)}</TableCell>
                    <TableCell className={`text-sm ${isLatePickup(p.pickup_time) ? "text-red-600 font-bold" : ""}`}>{p.pickup_time || "-"}</TableCell>
                    <TableCell><span className="font-medium">{p.pickup_by}</span></TableCell>
                    <TableCell className="text-xs text-slate-500">{relationLabel(p.relationship)}</TableCell>
                    <TableCell className="text-xs">{p.phone || "-"}</TableCell>
                    <TableCell className="text-xs font-mono">{p.vehicle_plate || "-"}</TableCell>
                    <TableCell>{statusBadge(t, p.status, isLatePickup(p.pickup_time))}</TableCell>
                    <TableCell>
                      {p.parent_confirmed
                        ? <CheckCircle className="h-4 w-4 text-emerald-500" />
                        : <Button size="sm" variant="outline" onClick={() => handleConfirm(p.id)}>{t('pickup.confirm')}</Button>
                      }
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </Card>
      )}

      {/* Record Dialog */}
      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent>
          <DialogHeader><DialogTitle>{t("登记接送")}</DialogTitle></DialogHeader>
          <div className="space-y-4">
            <div>
              <Label>{t("选择年级")}</Label>
              <select
                className="h-9 w-full rounded-md border px-2 text-sm"
                value={gradeFilter}
                onChange={e => { setGradeFilter(e.target.value); setSelectedStudent("") }}
              >
                <option value="all">{t("全部年级")}</option>
                {Array.from(new Set(students.map(s => formatGrade(s.grade)).filter(Boolean))).sort().map(g => (
                  <option key={g} value={g}>{g}</option>
                ))}
              </select>
            </div>
            <div>
              <Label>{t("选择学生 *")}</Label>
              <Select value={selectedStudent} onValueChange={setSelectedStudent}>
                <SelectTrigger><SelectValue placeholder={t("选择学生...")} /></SelectTrigger>
                <SelectContent className="max-h-64 overflow-y-auto">
                  {students
                    .filter(s => gradeFilter === "all" || formatGrade(s.grade) === gradeFilter)
                    .map(s => (
                      <SelectItem key={s.id} value={s.id}>{s.name} ({formatGrade(s.grade)})</SelectItem>
                    ))}
                </SelectContent>
              </Select>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label>{t("接送日期")}</Label>
                <Input type="date" value={pickupDate} onChange={e => setPickupDate(e.target.value)} />
              </div>
              <div>
                <Label>{t("接送时间")}</Label>
                <Input type="time" value={pickupTime} onChange={e => setPickupTime(e.target.value)} />
              </div>
            </div>
            <div>
              <Label>{t("接人者姓名 *")}</Label>
              <Input value={pickupBy} onChange={e => setPickupBy(e.target.value)} placeholder={t("接人者姓名")} />
            </div>
            <div>
              <Label>{t('student.relationship')}</Label>
              <Select value={relationship} onValueChange={setRelationship}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>{RELATIONSHIPS.map(r => <SelectItem key={r.value} value={r.value}>{r.label}</SelectItem>)}</SelectContent>
              </Select>
            </div>
            <div>
              <Label>{t('report.phone')}</Label>
              <Input value={phone} onChange={e => setPhone(e.target.value)} placeholder={t("接人者电话")} />
            </div>
            <div>
              <Label>{t("车牌号")}</Label>
              <Input value={vehiclePlate} onChange={e => setVehiclePlate(e.target.value)} placeholder={t("接人车辆车牌")} />
            </div>
            <div>
              <Label>{t('teacher.notes')}</Label>
              <Input value={notes} onChange={e => setNotes(e.target.value)} placeholder={t("备注信息")} />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDialogOpen(false)}>{t('report.cancel')}</Button>
            <Button onClick={handleRecord} disabled={!selectedStudent || !pickupBy}>{t("确认登记")}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </PageLayout>
  )
}
