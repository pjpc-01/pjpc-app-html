"use client"

import { useCallback, useEffect, useMemo, useState } from "react"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Skeleton } from "@/components/ui/skeleton"
import { Button } from "@/components/ui/button"
import { formatGrade, isLatePickup } from "@/lib/utils"
import { fetchSecureData } from "@/lib/secure-api-client"
import { useLanguage } from "@/contexts/language-context"
import MonthGrid from "@/components/calendar/MonthGrid"
import { monthCells, todayKey } from "@/lib/calendar-grid"
import { CalendarDays, Truck, Clock, Users } from "lucide-react"

/**
 * 接送日历：按月看每天的接送记录。
 * 可以选年级、选月份（时间），点某一天看当天明细。
 */

type Rec = {
  id: string
  pickup_date: string
  pickup_time: string
  pickup_by: string
  relationship: string
  status: string
  notes?: string
  parent_confirmed: boolean
  expand?: { studentId?: { id: string; name: string; grade: string } }
}

const WD = ["一", "二", "三", "四", "五", "六", "日"]

const ymOf = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`

export default function PickupCalendar() {
  const { t } = useLanguage()
  const [month, setMonth] = useState(() => ymOf(new Date()))
  const [grade, setGrade] = useState("all")
  const [rows, setRows] = useState<Rec[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState("")
  const [picked, setPicked] = useState("")
  const [edit, setEdit] = useState<null | { id: string; date: string; time: string; pickup_by: string; status: string; notes: string }>(null)
  const [saving, setSaving] = useState(false)
  const [msg, setMsg] = useState("")

  const load = useCallback(async () => {
    try {
      setLoading(true); setError("")
      const start = `${month}-01`
      // 单条件过滤（PB 多条件 && 容易 400），月份上限在 JS 里筛
      const data = await fetchSecureData<Rec[]>("pickup_records", {
        fullList: true,
        filter: `pickup_date >= "${start}"`,
        sort: "pickup_date",
        expand: "studentId",
      })
      setRows((data || []).filter(r => String(r.pickup_date || "").slice(0, 7) === month))
    } catch (e: any) {
      setError(String(e?.message || e))
      setRows([])
    } finally {
      setLoading(false)
    }
  }, [month])

  useEffect(() => { load() }, [load])

  const grades = useMemo(() => {
    const s = new Set<string>()
    rows.forEach(r => { const g = r.expand?.studentId?.grade; if (g) s.add(formatGrade(g)) })
    return Array.from(s).sort()
  }, [rows])

  const filtered = useMemo(
    () => (grade === "all" ? rows : rows.filter(r => formatGrade(r.expand?.studentId?.grade) === grade)),
    [rows, grade]
  )

  // 每天笔数
  const byDay = useMemo(() => {
    const m: Record<string, Rec[]> = {}
    filtered.forEach(r => {
      const d = String(r.pickup_date || "").slice(0, 10)
      if (!d) return
      ;(m[d] = m[d] || []).push(r)
    })
    return m
  }, [filtered])

  const saveEdit = async () => {
    if (!edit) return
    setSaving(true); setMsg("")
    try {
      const res = await fetch("/api/pickup", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: edit.id, pickup_date: edit.date, pickup_time: edit.time, pickup_by: edit.pickup_by, status: edit.status, notes: edit.notes }),
      })
      const json = await res.json()
      if (!json.success) throw new Error(json.error || "更新失败")
      setEdit(null)
      setMsg(t("保存成功"))
      await load()
    } catch (e: any) {
      setMsg(String(e?.message || e))
    } finally {
      setSaving(false)
    }
  }

  const delRow = async () => {
    if (!edit) return
    if (!window.confirm(t("确定删除") + " ?")) return
    setSaving(true); setMsg("")
    try {
      const res = await fetch("/api/pickup", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: edit.id }),
      })
      const json = await res.json()
      if (!json.success) throw new Error(json.error || "删除失败")
      setEdit(null); setMsg(t("删除成功"))
      await load()
    } catch (e: any) {
      setMsg(String(e?.message || e))
    } finally {
      setSaving(false)
    }
  }

  const [y, mo] = month.split("-").map(Number)
  // 月历格子：统一走 lib/calendar-grid（周一开头）
  const cells = useMemo(() => monthCells(y, mo, 1), [y, mo])

  const dayRows = picked ? (byDay[picked] || []) : []
  const lateCount = filtered.filter(r => isLatePickup(r.pickup_time)).length
  const people = new Set(filtered.map(r => r.expand?.studentId?.id || r.id)).size

  return (
    <Card className="mb-4">
      <CardHeader className="pb-2">
        <CardTitle className="flex items-center gap-2 text-base">
          <CalendarDays className="h-4 w-4" />{t("接送日历")}
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        {/* 筛选 */}
        <div className="flex flex-wrap items-end gap-3">
          <div className="grid gap-1">
            <Label className="text-xs">{t("年级")}</Label>
            <select className="h-9 rounded-md border px-2 text-sm" value={grade} onChange={e => { setGrade(e.target.value); setPicked("") }}>
              <option value="all">{t("全部年级")}</option>
              {grades.map(g => <option key={g} value={g}>{g}</option>)}
            </select>
          </div>
          <div className="grid gap-1">
            <Label className="text-xs">{t("月份")}</Label>
            <Input type="month" className="h-9 w-[160px]" value={month} onChange={e => { setMonth(e.target.value || ymOf(new Date())); setPicked("") }} />
          </div>
          <div className="flex flex-wrap items-center gap-3 pb-1 text-xs text-muted-foreground">
            <span className="inline-flex items-center gap-1"><Truck className="h-3.5 w-3.5" />{t("本月接送")} <b className="text-foreground">{filtered.length}</b> {t("笔")}</span>
            <span className="inline-flex items-center gap-1"><Users className="h-3.5 w-3.5" />{t("涉及")} <b className="text-foreground">{people}</b> {t("人")}</span>
            <span className="inline-flex items-center gap-1"><Clock className="h-3.5 w-3.5" />{t("迟到")} <b className="text-foreground">{lateCount}</b> {t("笔")}</span>
          </div>
        </div>

        {loading ? (
          <Skeleton className="h-64 w-full" />
        ) : error ? (
          <div className="py-6 text-center text-sm text-red-600">{error}</div>
        ) : (
          <>
            {/* 月历 */}
            <div className="rounded-lg border overflow-hidden">
              <MonthGrid
                cells={cells}
                today={todayKey()}
                selected={picked}
                onPick={(key) => setPicked(picked === key ? "" : key)}
                weekStartsOn={1}
                cellClassName="min-h-20 bg-white"
                renderDay={(key) => {
                  const n = (byDay[key] || []).length
                  const late = (byDay[key] || []).some(r => isLatePickup(r.pickup_time))
                  const lateNames = (byDay[key] || [])
                    .filter(r => isLatePickup(r.pickup_time))
                    .map(r => r.expand?.studentId?.name || t("未知"))
                  if (n === 0 && lateNames.length === 0) return null
                  return (
                    <>
                      {n > 0 && (
                        <div className="flex justify-end">
                          <span className={`rounded px-1 text-[10px] font-semibold ${late ? "bg-amber-100 text-amber-700" : "bg-indigo-100 text-indigo-700"}`}>
                            {n}
                          </span>
                        </div>
                      )}
                      {lateNames.length > 0 && (
                        <div className="mt-0.5 space-y-0.5">
                          {lateNames.slice(0, 3).map((nm, k) => (
                            <div key={k} className="truncate text-[10px] font-semibold leading-tight text-red-600" title={nm}>{nm}</div>
                          ))}
                          {lateNames.length > 3 && (
                            <div className="text-[10px] leading-tight text-red-500">+{lateNames.length - 3}</div>
                          )}
                        </div>
                      )}
                    </>
                  )
                }}
              />
            </div>

            {/* 某天明细 */}
            {picked && (
              <div className="rounded-lg border">
                <div className="flex items-center justify-between border-b bg-gray-50 px-3 py-2 text-sm font-medium"><span>{picked} · {dayRows.length} {t("笔")}</span>{msg && <span className="text-xs text-emerald-600">{msg}</span>}</div>
                {dayRows.length === 0 ? (
                  <div className="p-4 text-center text-sm text-muted-foreground">{t("当天没有接送记录")}</div>
                ) : (
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b text-left text-xs text-muted-foreground">
                        <th className="px-3 py-2">{t("时间")}</th>
                        <th className="px-3 py-2">{t("学生")}</th>
                        <th className="px-3 py-2">{t("年级")}</th>
                        <th className="px-3 py-2">{t("接人者")}</th>
                        <th className="px-3 py-2">{t("状态")}</th>
                        <th className="px-3 py-2">{t("备注")}</th>
                        <th className="px-3 py-2"></th>
                      </tr>
                    </thead>
                    <tbody>
                      {dayRows
                        .slice()
                        .sort((a, b) => String(a.pickup_time).localeCompare(String(b.pickup_time)))
                        .map(r => {
                          if (edit && edit.id === r.id) {
                            return (
                              <tr key={r.id} className="border-b bg-amber-50/50 last:border-0">
                                <td className="px-3 py-2">
                                  <div className="flex flex-col gap-1">
                                    <Input type="date" value={edit.date} onChange={e => setEdit({ ...edit, date: e.target.value })} className="h-8 w-36 text-xs" />
                                    <Input value={edit.time} onChange={e => setEdit({ ...edit, time: e.target.value })} className="h-8 w-24 font-mono text-xs" placeholder="19:30" />
                                  </div>
                                </td>
                                <td className="px-3 py-2">{r.expand?.studentId?.name || "-"}</td>
                                <td className="px-3 py-2 text-xs text-muted-foreground">{formatGrade(r.expand?.studentId?.grade)}</td>
                                <td className="px-3 py-2">
                                  <Input value={edit.pickup_by} onChange={e => setEdit({ ...edit, pickup_by: e.target.value })} className="h-8 w-24 text-xs" />
                                </td>
                                <td className="px-3 py-2">
                                  <select value={edit.status} onChange={e => setEdit({ ...edit, status: e.target.value })} className="h-8 rounded-md border px-2 text-xs">
                                    <option value="picked_up">{t("已接走")}</option>
                                    <option value="delayed">{t("延迟")}</option>
                                    <option value="cancelled">{t("取消")}</option>
                                  </select>
                                </td>
                                <td className="px-3 py-2">
                                  <Input value={edit.notes} onChange={e => setEdit({ ...edit, notes: e.target.value })} className="h-8 text-xs" />
                                </td>
                                <td className="px-3 py-2 whitespace-nowrap">
                                  <Button size="sm" disabled={saving} onClick={saveEdit}>{t("保存")}</Button>
                                  <Button size="sm" variant="ghost" disabled={saving} onClick={() => { setEdit(null); setMsg("") }}>{t("取消")}</Button>
                                  <Button size="sm" variant="ghost" className="text-red-600" disabled={saving} onClick={delRow}>{t("删除")}</Button>
                                </td>
                              </tr>
                            )
                          }
                          return (
                          <tr key={r.id} className="border-b last:border-0">
                            <td className={`px-3 py-2 font-mono text-xs ${isLatePickup(r.pickup_time) ? "text-red-600 font-bold" : ""}`}>{r.pickup_time || "-"}</td>
                            <td className="px-3 py-2">{r.expand?.studentId?.name || "-"}</td>
                            <td className="px-3 py-2 text-xs text-muted-foreground">{formatGrade(r.expand?.studentId?.grade)}</td>
                            <td className="px-3 py-2">{r.pickup_by || "-"}</td>
                            <td className="px-3 py-2">
                              <Badge className={
                                r.status === "picked_up" && isLatePickup(r.pickup_time) ? "bg-red-100 text-red-700"
                                  : r.status === "picked_up" ? "bg-emerald-100 text-emerald-700"
                                  : r.status === "delayed" ? "bg-amber-100 text-amber-700"
                                  : r.status === "cancelled" ? "bg-slate-100 text-slate-500"
                                  : "bg-blue-100 text-blue-700"
                              }>
                                {t(r.status === "picked_up" ? "已接走" : r.status === "delayed" ? "延迟" : r.status === "cancelled" ? "取消" : "已安排")}
                              </Badge>
                            </td>
                            <td className="max-w-[160px] truncate px-3 py-2 text-xs text-muted-foreground" title={r.notes || ""}>{r.notes || "-"}</td>
                            <td className="px-3 py-2 whitespace-nowrap">
                              <Button size="sm" variant="ghost" onClick={() => { setMsg(""); setEdit({ id: r.id, date: String(r.pickup_date || "").slice(0, 10), time: r.pickup_time || "", pickup_by: r.pickup_by || "", status: r.status, notes: r.notes || "" }) }}>{t("编辑")}</Button>
                            </td>
                          </tr>
                          )
                        })}
                    </tbody>
                  </table>
                )}
              </div>
            )}

            {filtered.length === 0 && (
              <div className="py-4 text-center text-sm text-muted-foreground">{t("这个月还没有接送记录")}</div>
            )}
          </>
        )}
      </CardContent>
    </Card>
  )
}
