"use client"

import { useState, useCallback, useEffect, useMemo } from "react"
import { Card, CardContent } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Textarea } from "@/components/ui/textarea"
import { useLanguage } from "@/contexts/language-context"
import { formatGrade, pbDateTime } from "@/lib/utils"
import { toast } from "sonner"

export interface StudentLeaveRecord {
  id: string
  student_id: string
  leave_type: string
  start_date: string
  end_date: string
  total_days: number
  reason?: string
  status: "pending" | "approved" | "rejected" | "cancelled"
  applied_date?: string
  created?: string
  approved_by?: string
  approved_date?: string
  rejection_reason?: string
  notes?: string
  expand?: { student_id?: { id: string; name: string; grade?: string; center?: string } }
}

interface StudentLite { id: string; name: string; grade?: string; center?: string }

const LEAVE_TYPES: { value: string; label: string }[] = [
  { value: "sick", label: "病假" },
  { value: "personal", label: "事假" },
  { value: "emergency", label: "急事假" },
  { value: "other", label: "其他" },
]

export default function StudentLeaveManagement() {
  const { t } = useLanguage()
  const [students, setStudents] = useState<StudentLite[]>([])
  const [records, setRecords] = useState<StudentLeaveRecord[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [dialogOpen, setDialogOpen] = useState(false)
  const [editing, setEditing] = useState<StudentLeaveRecord | null>(null)
  const [saving, setSaving] = useState(false)
  const [filters, setFilters] = useState({ studentId: "all", status: "all", month: "" })
  const [form, setForm] = useState({
    student_id: "", leave_type: "sick", start_date: "", end_date: "",
    status: "approved" as StudentLeaveRecord["status"], reason: "", notes: "",
  })

  const typeLabel = (v: string) => LEAVE_TYPES.find(x => x.value === v)?.label || v
  const statusLabel = (s: string) =>
    s === "approved" ? t("已批准") : s === "rejected" ? t("已拒绝") : s === "cancelled" ? t("已取消") : t("待处理")
  // 只有待处理 / 已拒绝（要人处理的状态）标琥珀，其余普通灰字
  const statusTextClass = (s: string) =>
    s === "pending" || s === "rejected" ? "text-amber-600" : "text-gray-500"
  const dstr = (v?: string) => (v ? String(v).slice(0, 10) : "")
  const appliedText = (r: StudentLeaveRecord) => pbDateTime(r.applied_date || r.created) || "-"
  const studentName = (r: StudentLeaveRecord) =>
    r.expand?.student_id?.name || students.find(s => s.id === r.student_id)?.name || r.student_id
  const studentGrade = (r: StudentLeaveRecord) => {
    const g = r.expand?.student_id?.grade || students.find(s => s.id === r.student_id)?.grade
    return g ? formatGrade(g) : ""
  }

  const loadStudents = useCallback(async () => {
    try {
      const res = await fetch("/api/students")
      const d = await res.json()
      // /api/students 返回 { success, students }；以前没接 students，下拉一直是空的（新增请假选不到人）
      const raw = Array.isArray(d) ? d : (d.students || d.items || d.data?.items || d.data || d.records || [])
      setStudents(raw.map((s: any) => ({ id: s.id, name: s.name, grade: s.grade, center: s.center })))
    } catch { /* 学生列表失败不阻塞请假列表 */ }
  }, [])

  const loadRecords = useCallback(async () => {
    setLoading(true); setError(null)
    try {
      const params = new URLSearchParams()
      if (filters.studentId !== "all") params.append("student_id", filters.studentId)
      if (filters.status !== "all") params.append("status", filters.status)
      if (filters.month) { params.append("year", filters.month.slice(0, 4)); params.append("month", filters.month.slice(5, 7)) }
      params.append("limit", "200")
      const res = await fetch(`/api/student-leave?${params}`)
      const d = await res.json()
      if (!res.ok || d.success === false) throw new Error(d.error || "请求失败")
      setRecords(d.data || [])
    } catch (e: any) {
      setError(t("获取学生请假记录失败")); console.error(e)
    } finally { setLoading(false) }
  }, [filters, t])

  useEffect(() => { loadStudents() }, [loadStudents])
  useEffect(() => { loadRecords() }, [loadRecords])

  const stats = useMemo(() => {
    const pick = (s: string) => records.filter(r => r.status === s).length
    return {
      total: records.length,
      approved: pick("approved"), pending: pick("pending"), rejected: pick("rejected"),
      days: records.filter(r => r.status === "approved").reduce((a, r) => a + (r.total_days || 0), 0),
    }
  }, [records])

  const openCreate = () => {
    setEditing(null)
    setForm({ student_id: "", leave_type: "sick", start_date: "", end_date: "", status: "approved", reason: "", notes: "" })
    setDialogOpen(true)
  }
  const openEdit = (r: StudentLeaveRecord) => {
    setEditing(r)
    setForm({
      student_id: r.student_id, leave_type: r.leave_type, start_date: dstr(r.start_date), end_date: dstr(r.end_date),
      status: r.status, reason: r.reason || "", notes: r.notes || "",
    })
    setDialogOpen(true)
  }

  const save = async () => {
    if (!form.student_id) return toast.error(t("请选择学生"))
    if (!form.start_date || !form.end_date) return toast.error(t("请选择起止日期"))
    if (form.end_date < form.start_date) return toast.error(t("结束日期不能早于开始日期"))
    setSaving(true)
    try {
      const res = await fetch("/api/student-leave", {
        method: editing ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(editing ? { ...form, id: editing.id } : form),
      })
      const d = await res.json()
      if (!res.ok || d.success === false) throw new Error(d.error || "保存失败")
      toast.success(editing ? t("已更新") : t("已保存"))
      setDialogOpen(false); loadRecords()
    } catch (e: any) { toast.error(e.message || t("保存失败")) } finally { setSaving(false) }
  }

  const setStatus = async (r: StudentLeaveRecord, status: string) => {
    try {
      const res = await fetch("/api/student-leave", {
        method: "PUT", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: r.id, status }),
      })
      const d = await res.json()
      if (!res.ok || d.success === false) throw new Error(d.error || "更新失败")
      toast.success(t("已更新")); loadRecords()
    } catch (e: any) { toast.error(e.message || t("更新失败")) }
  }

  const remove = async (r: StudentLeaveRecord) => {
    if (!confirm(t("确定要删除这条请假记录吗？此操作不可恢复。"))) return
    try {
      const res = await fetch(`/api/student-leave?id=${r.id}`, { method: "DELETE" })
      const d = await res.json()
      if (!res.ok || d.success === false) throw new Error(d.error || "删除失败")
      toast.success(t("已删除")); loadRecords()
    } catch (e: any) { toast.error(e.message || t("删除失败")) }
  }

  const hasFilter = filters.studentId !== "all" || filters.status !== "all" || !!filters.month

  const rowActions = (r: StudentLeaveRecord, className = "") => (
    <div className={`flex items-center gap-1 ${className}`} onClick={(e) => e.stopPropagation()}>
      {r.status === "pending" && (
        <>
          <Button variant="ghost" size="sm" className="h-7 px-2 text-xs text-gray-700" onClick={() => setStatus(r, "approved")}>{t("批准")}</Button>
          <Button variant="ghost" size="sm" className="h-7 px-2 text-xs text-gray-700" onClick={() => setStatus(r, "rejected")}>{t("拒绝")}</Button>
        </>
      )}
      <Button variant="ghost" size="sm" className="h-7 px-2 text-xs text-gray-500" onClick={() => openEdit(r)}>{t("编辑")}</Button>
      <Button variant="ghost" size="sm" className="h-7 px-2 text-xs text-gray-500" onClick={() => remove(r)}>{t("删除")}</Button>
    </div>
  )

  return (
    <div className="space-y-3">
      {/* 汇总压一行：只有待处理 > 0 才标琥珀 */}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 text-xs text-gray-500">
        <span className="text-sm text-gray-900 tabular-nums">{t("共")} {stats.total} {t("条")}</span>
        <span className="tabular-nums">{t("已批准")} {stats.approved}</span>
        <span className={`tabular-nums ${stats.pending > 0 ? "text-amber-600" : ""}`}>{t("待处理")} {stats.pending}</span>
        <span className="tabular-nums">{t("已拒绝")} {stats.rejected}</span>
        <span className="tabular-nums">{t("批准天数")} {stats.days} {t("天")}</span>
        <Button size="sm" variant="outline" className="ml-auto h-8" onClick={openCreate}>{t("新增请假")}</Button>
      </div>

      <Card>
        <CardContent className="pt-4 space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <Select value={filters.studentId} onValueChange={(v) => setFilters(f => ({ ...f, studentId: v }))}>
              <SelectTrigger className="w-[220px]"><SelectValue placeholder={t("全部学生")} /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">{t("全部学生")}</SelectItem>
                {students.map(s => <SelectItem key={s.id} value={s.id}>{s.name}{s.grade ? ` (${formatGrade(s.grade)})` : ""}</SelectItem>)}
              </SelectContent>
            </Select>
            <Select value={filters.status} onValueChange={(v) => setFilters(f => ({ ...f, status: v }))}>
              <SelectTrigger className="w-[140px]"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">{t("全部状态")}</SelectItem>
                <SelectItem value="approved">{t("已批准")}</SelectItem>
                <SelectItem value="pending">{t("待处理")}</SelectItem>
                <SelectItem value="rejected">{t("已拒绝")}</SelectItem>
                <SelectItem value="cancelled">{t("已取消")}</SelectItem>
              </SelectContent>
            </Select>
            <Input type="month" className="w-[170px]" value={filters.month}
              onChange={(e) => setFilters(f => ({ ...f, month: e.target.value }))} />
            {hasFilter && (
              <Button variant="ghost" size="sm" className="text-xs text-gray-500" onClick={() => setFilters({ studentId: "all", status: "all", month: "" })}>{t("清除")}</Button>
            )}
          </div>

          {error && <div className="text-sm text-red-600">{error}</div>}
          {loading ? (
            <div className="space-y-2">
              {[0,1,2,3,4,5,6,7].map(i => <div key={i} className="h-10 rounded bg-gray-100" />)}
            </div>
          ) : records.length === 0 ? (
            <p className="py-6 text-center text-sm text-gray-500 border rounded">{t("暂无请假记录")}</p>
          ) : (<>
            {/* 桌面：7 列表格，整行可点进编辑 */}
            <div className="hidden md:block overflow-x-auto">
              <Table>
                <TableHeader><TableRow>
                  <TableHead>{t("学生")}</TableHead><TableHead>{t("类型")}</TableHead><TableHead>{t("起止")}</TableHead>
                  <TableHead>{t("状态")}</TableHead><TableHead>{t("申请时间")}</TableHead><TableHead>{t("原因")}</TableHead>
                  <TableHead className="text-right">{t("操作")}</TableHead>
                </TableRow></TableHeader>
                <TableBody>
                  {records.map(r => (
                    <TableRow key={r.id} className="cursor-pointer hover:bg-gray-50" onClick={() => openEdit(r)}>
                      <TableCell className="whitespace-nowrap py-2">
                        <span className="inline-block max-w-[150px] truncate align-bottom text-sm text-gray-900" title={studentName(r)}>{studentName(r)}</span>
                        {studentGrade(r) && <span className="ml-2 text-xs text-gray-500">{studentGrade(r)}</span>}
                      </TableCell>
                      <TableCell className="text-xs text-gray-600 whitespace-nowrap py-2">{t(typeLabel(r.leave_type))}</TableCell>
                      <TableCell className="text-xs whitespace-nowrap tabular-nums py-2">{dstr(r.start_date)} → {dstr(r.end_date)} · {r.total_days ?? "-"} {t("天")}</TableCell>
                      <TableCell className={`text-xs whitespace-nowrap py-2 ${statusTextClass(r.status)}`}>{statusLabel(r.status)}</TableCell>
                      <TableCell className="text-xs text-gray-500 whitespace-nowrap py-2">{appliedText(r)}</TableCell>
                      <TableCell className="text-xs text-gray-500 max-w-[150px] truncate py-2" title={r.reason || ""}>{r.reason || "-"}</TableCell>
                      <TableCell className="text-right whitespace-nowrap py-2">{rowActions(r, "justify-end")}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>

            {/* 手机：一条请假一行，点开编辑 */}
            <div className="divide-y divide-gray-100 md:hidden">
              {records.map((r) => (
                <div key={r.id} className="py-2.5 cursor-pointer" onClick={() => openEdit(r)}>
                  <div className="flex items-baseline justify-between gap-2">
                    <p className="min-w-0 truncate text-sm text-gray-900">
                      {studentName(r)}
                      {studentGrade(r) && <span className="ml-1.5 text-xs text-gray-500">{studentGrade(r)}</span>}
                    </p>
                    <span className={`shrink-0 text-xs ${statusTextClass(r.status)}`}>{statusLabel(r.status)}</span>
                  </div>
                  <p className="mt-0.5 text-xs text-gray-500 tabular-nums">
                    {t(typeLabel(r.leave_type))} · {dstr(r.start_date)} → {dstr(r.end_date)} · {r.total_days ?? "-"} {t("天")}
                  </p>
                  {r.reason ? <p className="mt-0.5 line-clamp-2 text-xs text-gray-500">{r.reason}</p> : null}
                  <div className="mt-1 flex items-center justify-between gap-2">
                    <span className="text-[11px] text-gray-400">{t("申请时间")}{t("：")}{appliedText(r)}</span>
                    {rowActions(r, "-mr-1")}
                  </div>
                </div>
              ))}
            </div>
          </>)}
        </CardContent>
      </Card>

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>{editing ? t("编辑请假记录") : t("新增学生请假")}</DialogTitle>
            <DialogDescription>{t("录入即生效：状态为「已批准」的学生当天不会被算缺勤")}</DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div>
              <Label>{t("学生")} *</Label>
              <Select value={form.student_id} onValueChange={(v) => setForm(f => ({ ...f, student_id: v }))}>
                <SelectTrigger><SelectValue placeholder={t("请选择学生")} /></SelectTrigger>
                <SelectContent>
                  {students.map(s => <SelectItem key={s.id} value={s.id}>{s.name}{s.grade ? ` (${formatGrade(s.grade)})` : ""}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label>{t("请假类型")}</Label>
                <Select value={form.leave_type} onValueChange={(v) => setForm(f => ({ ...f, leave_type: v }))}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {LEAVE_TYPES.map(x => <SelectItem key={x.value} value={x.value}>{t(x.label)}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label>{t("状态")}</Label>
                <Select value={form.status} onValueChange={(v) => setForm(f => ({ ...f, status: v as StudentLeaveRecord["status"] }))}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="approved">{t("已批准")}</SelectItem>
                    <SelectItem value="pending">{t("待处理")}</SelectItem>
                    <SelectItem value="rejected">{t("已拒绝")}</SelectItem>
                    <SelectItem value="cancelled">{t("已取消")}</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label>{t("开始日期")} *</Label>
                <Input type="date" value={form.start_date} onChange={(e) => setForm(f => ({ ...f, start_date: e.target.value }))} />
              </div>
              <div>
                <Label>{t("结束日期")} *</Label>
                <Input type="date" value={form.end_date} onChange={(e) => setForm(f => ({ ...f, end_date: e.target.value }))} />
              </div>
            </div>
            <div>
              <Label>{t("原因")}</Label>
              <Textarea rows={2} value={form.reason || ""} onChange={(e) => setForm(f => ({ ...f, reason: e.target.value }))} />
            </div>
            <div>
              <Label>{t("备注")}</Label>
              <Input value={form.notes} onChange={(e) => setForm(f => ({ ...f, notes: e.target.value }))} />
            </div>
            <div className="flex justify-end gap-2 pt-1">
              <Button variant="outline" onClick={() => setDialogOpen(false)}>{t("取消")}</Button>
              <Button onClick={save} disabled={saving}>{saving ? t("保存中…") : t("保存")}</Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  )
}
