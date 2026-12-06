"use client"

import { useEffect, useMemo, useState } from "react"
import { CalendarDays, Clock, UserX } from "lucide-react"
import PageLayout from "@/components/layouts/PageLayout"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { useLanguage } from "@/contexts/language-context"

/**
 * 我的出勤（2026-12-06）
 *
 * 家长端一直有出勤页，学生端没有。数据在 student_attendance，
 * 走 /api/student/attendance 服务端代取（学生 token 直查集合是 401）。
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
  const { t } = useLanguage()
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

  // 月份选项：本月往前 6 个月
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
    <PageLayout title={t("我的出勤")} description={t("按月看上下学时间与缺勤")}>
      <div className="max-w-3xl space-y-4 p-4 md:p-6">
        <div className="flex flex-wrap gap-2">
          {months.map((m) => (
            <button
              key={m}
              onClick={() => setMonth(m)}
              className={
                "rounded-full px-3 py-1.5 text-[12.5px] " +
                (m === month ? "bg-neutral-900 text-white" : "bg-neutral-100 text-neutral-600 hover:bg-neutral-200")
              }
            >
              {m}
            </button>
          ))}
        </div>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 text-base">
              <CalendarDays className="h-4 w-4" />
              {month}
            </CardTitle>
            <CardDescription>
              {t("到校")} {summary.present} {t("天")} · {t("缺勤")} {summary.absent} {t("天")} · {t("共")} {summary.total} {t("天")}
            </CardDescription>
          </CardHeader>
          <CardContent>
            {loading ? (
              <div className="space-y-2 py-2">
                {Array.from({ length: 4 }).map((_, i) => (
                  <div key={i} className="h-9 animate-pulse rounded bg-neutral-100" />
                ))}
              </div>
            ) : error ? (
              <p className="py-6 text-center text-sm text-red-600">{error}</p>
            ) : items.length === 0 ? (
              <p className="py-6 text-center text-sm text-neutral-500">{t("这个月还没有出勤记录")}</p>
            ) : (
              <div className="divide-y divide-neutral-100">
                {items.map((r) => (
                  <div key={r.id} className="flex items-center gap-3 py-2.5">
                    <span className="w-[52px] shrink-0 text-[12.5px] tabular-nums text-neutral-500">{r.date.slice(5)}</span>
                    {r.status === "absent" ? (
                      <span className="inline-flex items-center gap-1 text-[12.5px] text-red-600">
                        <UserX className="h-3.5 w-3.5" />
                        {t("缺勤")}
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
          </CardContent>
        </Card>
      </div>
    </PageLayout>
  )
}
