"use client"

import { useEffect, useMemo, useState } from "react"
import { Clock, UserX } from "lucide-react"
import { useLanguage } from "@/contexts/language-context"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"

/**
 * 我的出勤（2026-12-06 建，2026-12-07 改家长端版式）
 * 数据：/api/student/attendance（服务端代取，学生只能看自己）。
 */

type Row = { id: string; date: string; checkIn: string; checkOut: string; status: string; notes: string; center: string }

/** UTC 存库，显示要 +8 */
function hm(v: string) {
  if (!v) return ""
  const raw = String(v)
  if (/^\d{2}:\d{2}/.test(raw)) return raw.slice(0, 5)
  const d = new Date(raw)
  if (Number.isNaN(d.getTime())) return ""
  return new Date(d.getTime() + 8 * 3600 * 1000).toISOString().slice(11, 16)
}

export default function MyAttendancePage() {
  const { t, language } = useLanguage()
  const [month, setMonth] = useState(() => new Date(Date.now() + 8 * 3600 * 1000).toISOString().slice(0, 7))
  const [items, setItems] = useState<Row[]>([])
  const [summary, setSummary] = useState({ present: 0, absent: 0, total: 0 })
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState("")

  useEffect(() => {
    let alive = true
    setLoading(true)
    setError("")
    fetch(`/api/student/attendance?month=${month}`, { cache: "no-store" })
      .then((r) => r.json())
      .then((d) => {
        if (!alive) return
        if (!d?.success) { setError(String(d?.error || t("加载失败"))); setItems([]); return }
        setItems(Array.isArray(d.items) ? d.items : [])
        setSummary(d.summary || { present: 0, absent: 0, total: 0 })
      })
      .catch(() => alive && setError(t("加载失败")))
      .finally(() => alive && setLoading(false))
    return () => { alive = false }
  }, [month, t])

  const months = useMemo(() => {
    const out: string[] = []
    const base = new Date(Date.now() + 8 * 3600 * 1000)
    for (let i = 0; i < 6; i++) {
      const d = new Date(Date.UTC(base.getUTCFullYear(), base.getUTCMonth() - i, 1))
      out.push(`${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`)
    }
    return out
  }, [])

  return (
    <div className="pb-8">
      <div className="pt-3 text-[17px] font-semibold text-neutral-900">{t("我的出勤")}</div>
      <div className="mt-0.5 text-[12.5px] text-neutral-500">{t("按月看上下学时间与缺勤")}</div>

      {/* 月份改下拉：以前一排 chip，月份一多就横向挤成一长条 */}
      <div className="mt-3">
        <Select value={month} onValueChange={setMonth}>
          <SelectTrigger className="h-9 w-auto min-w-[8.5rem] text-[13px]">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {months.map((m) => (
              <SelectItem key={m} value={m}>
                {language === "zh"
                  ? `${m.slice(0, 4)} 年 ${Number(m.slice(5))} 月`
                  : new Date(Number(m.slice(0, 4)), Number(m.slice(5)) - 1, 1).toLocaleDateString("en-US", { month: "short", year: "numeric" })}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      <div className="mt-2 text-[12px] text-neutral-400">
        {t("到校")} {summary.present} {t("天")} · {t("缺勤")} {summary.absent} {t("天")} · {t("共")} {summary.total} {t("天")}
      </div>

      {loading ? (
        <div className="mt-3 space-y-2">
          {[1, 2, 3, 4].map((i) => <div key={i} className="h-10 animate-pulse rounded-xl bg-neutral-200/50" />)}
        </div>
      ) : error ? (
        <div className="mt-6 rounded-2xl bg-white p-4 text-center text-[13px] text-neutral-500 ring-1 ring-neutral-200/70">{error}</div>
      ) : items.length === 0 ? (
        <div className="py-12 text-center text-[13px] text-neutral-400">{t("这个月还没有出勤记录")}</div>
      ) : (
        <div className="mt-1 divide-y divide-neutral-100">
          {items.map((r) => (
            <div key={r.id} className="flex items-center gap-3 py-2.5">
              <span className="w-[46px] shrink-0 text-[12.5px] tabular-nums text-neutral-500">{r.date.slice(5)}</span>
              {r.status === "absent" ? (
                <span className="inline-flex items-center gap-1 text-[12.5px] text-red-600">
                  <UserX className="h-3.5 w-3.5" />{t("缺勤")}
                </span>
              ) : (
                <span className="inline-flex items-center gap-1.5 text-[12.5px] tabular-nums text-neutral-700">
                  <Clock className="h-3.5 w-3.5 text-neutral-400" />
                  {hm(r.checkIn) || "—"}
                  <span className="text-neutral-300">→</span>
                  {hm(r.checkOut) || "—"}
                </span>
              )}
              {r.notes && <span className="min-w-0 flex-1 truncate text-[11.5px] text-neutral-400">{r.notes}</span>}
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
