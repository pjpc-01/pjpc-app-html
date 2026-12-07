"use client"

import { useEffect, useMemo, useState } from "react"
import { Clock, UserX } from "lucide-react"
import { useLanguage } from "@/contexts/language-context"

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

      <div className="mt-3 flex gap-2 overflow-x-auto pb-1">
        {months.map((m) => (
          <button
            key={m}
            type="button"
            onClick={() => setMonth(m)}
            className={
              "shrink-0 rounded-full px-3 py-1.5 text-[12.5px] " +
              (m === month ? "bg-neutral-900 text-white" : "bg-white text-neutral-600 ring-1 ring-neutral-200")
            }
          >
            {m}
          </button>
        ))}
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
