"use client"

import { useEffect, useState } from "react"
import { useLanguage } from "@/contexts/language-context"
import { AlertCircle, Clock } from "lucide-react"
import { pbClock } from "@/lib/utils"

/**
 * 我的排班 / 打卡记录（老师端手机版）
 *
 * 2026-12-11 改：以前只显示「进 1 / 出 1」，老板说看不出几点签到几点签退。
 * 现在一天一行：日期 + 签到时间 + 签退时间 + 当天工时（多刷几次就并排显示）。
 * 时间一律 pbClock() 转马来西亚时间，别直接贴 UTC 时间戳。
 */
export default function AttendanceAndPoints({ teacherId }: { teacherId: string }) {
  const { t } = useLanguage()
  const [records, setRecords] = useState<any[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    const fetchData = async () => {
      setLoading(true)
      setError(null)
      try {
        const month = new Date().toISOString().slice(0, 7)
        const res = await fetch(
          `/api/attendance/person-calendar?person_id=${encodeURIComponent(teacherId)}&person_type=teacher&month=${month}`
        )
        const data = await res.json()
        if (data.success && data.calendar) {
          setRecords(Object.entries(data.calendar) as any[])
        } else if (data.error) {
          setError(data.error)
        }
      } catch (e: any) {
        setError(e?.message || t("加载失败"))
      } finally {
        setLoading(false)
      }
    }
    fetchData()
  }, [teacherId])

  /** 当天工时：最早签到 → 最晚签退（没签退就不算） */
  const hoursOf = (ins: string[], outs: string[]) => {
    if (!ins.length || !outs.length) return ""
    const toT = (v: string) => new Date(v.includes("T") ? v : v.replace(" ", "T")).getTime()
    const a = Math.min(...ins.map(toT))
    const b = Math.max(...outs.map(toT))
    if (!Number.isFinite(a) || !Number.isFinite(b) || b <= a) return ""
    const min = Math.round((b - a) / 60000)
    const h = Math.floor(min / 60)
    const m = min % 60
    return m === 0 ? `${h} h` : `${h} h ${m} m`
  }

  return (
    <div>
      <div className="flex items-center gap-2 text-[15px] font-semibold text-neutral-900">
        <Clock className="h-4 w-4 text-neutral-400" strokeWidth={1.8} />
        {t("我的排班/打卡记录")}
      </div>
      <div className="mt-0.5 text-[12px] text-neutral-400">{t("本月每天几点签到、几点签退")}</div>

      {loading ? (
        <div className="mt-3 space-y-2">
          {[1, 2, 3].map((i) => <div key={i} className="h-12 animate-pulse rounded-2xl bg-neutral-200/50" />)}
        </div>
      ) : error ? (
        <div className="mt-4 rounded-2xl bg-white p-4 text-center text-[13px] text-neutral-500 ring-1 ring-neutral-200/70">
          <AlertCircle className="mx-auto mb-1 h-5 w-5 text-neutral-300" />
          {error}
        </div>
      ) : records.length === 0 ? (
        <div className="mt-4 rounded-2xl bg-white p-6 text-center text-[13px] text-neutral-400 ring-1 ring-neutral-200/70">
          <Clock className="mx-auto mb-1 h-5 w-5 text-neutral-300" />
          {t("本月暂无打卡记录")}
        </div>
      ) : (
        <div className="mt-2 divide-y divide-neutral-100 rounded-2xl bg-white px-4 ring-1 ring-neutral-200/70">
          {records.map(([date, info]: any) => {
            const ins: string[] = (info.check_ins || []).filter(Boolean)
            const outs: string[] = (info.check_outs || []).filter(Boolean)
            const h = hoursOf(ins, outs)
            return (
              <div key={date} className="flex items-center justify-between gap-3 py-3">
                <div className="min-w-0">
                  <div className="text-[13.5px] font-medium tabular-nums text-neutral-900">{String(date).slice(5)}</div>
                  {h ? <div className="mt-0.5 text-[11px] text-neutral-400">{t("工时")} {h}</div> : null}
                </div>
                <div className="flex shrink-0 items-center gap-3 text-[13px] tabular-nums">
                  <span className="text-emerald-700">
                    <span className="text-[11px] text-neutral-400">{t("签到")} </span>
                    {ins.length ? ins.map((v) => pbClock(v)).join(" / ") : "—"}
                  </span>
                  <span className="text-neutral-600">
                    <span className="text-[11px] text-neutral-400">{t("签退")} </span>
                    {outs.length ? outs.map((v) => pbClock(v)).join(" / ") : "—"}
                  </span>
                </div>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
