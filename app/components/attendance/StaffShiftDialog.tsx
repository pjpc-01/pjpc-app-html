"use client"

import { useEffect, useMemo, useState } from "react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog"
import { Clock } from "lucide-react"
import { toast } from "sonner"
import { useLanguage } from "@/contexts/language-context"

/**
 * 上班时段排班（助教 / 值班老师）—— 2026-12-07
 *
 * 为什么要有：排课管理只能排课程，assistant 没教书 → 永远排不进去，时薪工时就算不出来。
 * 这里按「老师 + 日期区间 + 每天时段」批量写 schedules（没有 course_id 的行），
 * 默认周一到周五、跳过公假。工时面板与薪资工时口径本来就包含这种行。
 */

const WD = [
  { n: 1, label: "一" }, { n: 2, label: "二" }, { n: 3, label: "三" },
  { n: 4, label: "四" }, { n: 5, label: "五" }, { n: 6, label: "六" }, { n: 0, label: "日" },
]

type T = { id: string; name: string }

export default function StaffShiftDialog() {
  const { t } = useLanguage()
  const [open, setOpen] = useState(false)
  const [teachers, setTeachers] = useState<T[]>([])
  const [teacherId, setTeacherId] = useState("")
  const [from, setFrom] = useState("")
  const [to, setTo] = useState("")
  const [startTime, setStartTime] = useState("12:30")
  const [endTime, setEndTime] = useState("18:30")
  const [weekdays, setWeekdays] = useState<number[]>([1, 2, 3, 4, 5])
  const [skipHolidays, setSkipHolidays] = useState(true)
  const [note, setNote] = useState("")
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (!open || teachers.length) return
    fetch("/api/teachers?limit=300")
      .then((r) => r.json())
      .then((d) => {
        const items = Array.isArray(d) ? d : d?.items || []
        setTeachers(items.map((x: any) => ({ id: x.id, name: (x.name || "").trim() })).filter((x: T) => x.id))
      })
      .catch(() => {})
  }, [open, teachers.length])

  const hours = useMemo(() => {
    const [h1, m1] = startTime.split(":").map(Number)
    const [h2, m2] = endTime.split(":").map(Number)
    if ([h1, m1, h2, m2].some((n) => Number.isNaN(n))) return 0
    return Math.max(0, (h2 * 60 + m2 - (h1 * 60 + m1)) / 60)
  }, [startTime, endTime])

  async function submit() {
    if (!teacherId || !from || !to) { toast.error(t("先选老师和日期")); return }
    setBusy(true)
    try {
      const res = await fetch("/api/schedule/staff-shift", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          teacher_id: teacherId, from, to, start_time: startTime, end_time: endTime,
          weekdays, skip_holidays: skipHolidays, note: note.trim(),
        }),
      })
      const d = await res.json().catch(() => ({}))
      if (!res.ok || !d?.success) { toast.error(String(d?.error || t("排班失败"))); return }
      toast.success(`${d.teacher_name}：${t("已排")} ${d.created} ${t("天")}（${t("跳过")} ${d.skipped}）`)
      setOpen(false)
    } catch {
      toast.error(t("排班失败"))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline" size="sm" className="gap-1.5">
          <Clock className="h-4 w-4" />
          {t("加上班时段")}
        </Button>
      </DialogTrigger>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>{t("上班时段（助教/值班）")}</DialogTitle>
        </DialogHeader>

        <div className="space-y-3">
          <div>
            <Label className="text-xs">{t("老师")}</Label>
            <select
              value={teacherId}
              onChange={(e) => setTeacherId(e.target.value)}
              className="mt-1 h-9 w-full rounded-md border border-input bg-background px-2 text-sm"
            >
              <option value="">{t("选老师")}</option>
              {teachers.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
            </select>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <Label className="text-xs">{t("开始日期")}</Label>
              <Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className="mt-1 h-9" />
            </div>
            <div>
              <Label className="text-xs">{t("结束日期")}</Label>
              <Input type="date" value={to} onChange={(e) => setTo(e.target.value)} className="mt-1 h-9" />
            </div>
            <div>
              <Label className="text-xs">{t("上班")}</Label>
              <Input type="time" value={startTime} onChange={(e) => setStartTime(e.target.value)} className="mt-1 h-9" />
            </div>
            <div>
              <Label className="text-xs">{t("下班")}</Label>
              <Input type="time" value={endTime} onChange={(e) => setEndTime(e.target.value)} className="mt-1 h-9" />
            </div>
          </div>

          <div>
            <Label className="text-xs">{t("排哪几天")}</Label>
            <div className="mt-1 flex gap-1.5">
              {WD.map((d) => {
                const on = weekdays.includes(d.n)
                return (
                  <button
                    key={d.n}
                    type="button"
                    onClick={() => setWeekdays(on ? weekdays.filter((x) => x !== d.n) : [...weekdays, d.n])}
                    className={"h-8 w-8 rounded-full text-xs " + (on ? "bg-primary text-primary-foreground" : "border text-muted-foreground")}
                  >
                    {d.label}
                  </button>
                )
              })}
            </div>
          </div>

          <label className="flex items-center gap-2 text-xs text-muted-foreground">
            <input type="checkbox" checked={skipHolidays} onChange={(e) => setSkipHolidays(e.target.checked)} />
            {t("跳过公假/停课日")}
          </label>

          <div>
            <Label className="text-xs">{t("备注（可选）")}</Label>
            <Input value={note} onChange={(e) => setNote(e.target.value)} placeholder={t("上班时段（助教/值班）")} className="mt-1 h-9" />
          </div>

          <div className="text-xs text-muted-foreground">
            {t("每天")} {hours.toFixed(2)} {t("小时")} · {t("已排过的同一天同一时段会跳过")}
          </div>

          <div className="flex justify-end gap-2 pt-1">
            <Button variant="ghost" onClick={() => setOpen(false)}>{t("取消")}</Button>
            <Button onClick={submit} disabled={busy}>{busy ? t("排班中") : t("生成排班")}</Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  )
}
