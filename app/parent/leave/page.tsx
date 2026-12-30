"use client"

import React, { useCallback, useEffect, useState } from "react"
import { toast } from "sonner"
import { useParentChild } from "@/hooks/useParentChild"
import { useLanguage } from "@/contexts/language-context"
import { pbDateTime } from "@/lib/utils"

/**
 * 家长端请假（2026-12-05 改成一张表单）
 * 提交仍走 POST /api/student-leave，payload 不变。
 */

const TYPES = [
  { value: "sick", label: "病假" },
  { value: "personal", label: "事假" },
  { value: "emergency", label: "紧急" },
  { value: "other", label: "其他" },
]

function todayStr() {
  const d = new Date(Date.now() + 8 * 3600 * 1000)
  return d.toISOString().slice(0, 10)
}

function days(a: string, b: string) {
  const s = new Date(a + "T00:00:00Z").getTime()
  const e = new Date(b + "T00:00:00Z").getTime()
  if (isNaN(s) || isNaN(e)) return 1
  return Math.max(1, Math.round((e - s) / 86400000) + 1)
}

type HistoryRow = {
  id: string
  studentName: string
  type: string
  start: string
  end: string
  days: number
  reason: string
  status: string
  appliedDate: string
  appliedAt?: string
  approvedBy: string
  rejectionReason: string
}

const TYPE_ZH: Record<string, string> = {
  sick: "病假",
  personal: "事假",
  emergency: "紧急",
  other: "其他",
}

const STATUS_ZH: Record<string, string> = {
  pending: "等审批",
  approved: "已批准",
  rejected: "已驳回",
}

export default function ParentLeavePage() {
  const { kids, kid: current, loading } = useParentChild()
  const { t } = useLanguage()
  const [pickId, setPickId] = useState("")
  const [type, setType] = useState("sick")
  const [start, setStart] = useState(todayStr())
  const [end, setEnd] = useState(todayStr())
  const [reason, setReason] = useState("")
  const [busy, setBusy] = useState(false)
  /** 请假记录：以前提交完就看不到批没批 */
  const [history, setHistory] = useState<HistoryRow[]>([])
  const [hBusy, setHBusy] = useState(false)

  const studentId = pickId || current?.id || ""

  const loadHistory = useCallback(async () => {
    if (!studentId) return
    setHBusy(true)
    try {
      const res = await fetch(`/api/parent/leave?studentId=${encodeURIComponent(studentId)}`, { cache: "no-store" })
      const d = await res.json()
      setHistory(Array.isArray(d?.items) ? d.items : [])
    } catch {
      setHistory([])
    } finally {
      setHBusy(false)
    }
  }, [studentId])

  useEffect(() => { loadHistory() }, [loadHistory])
  const total = days(start, end)

  const submit = async () => {
    if (!studentId) return toast.error(t("请选择孩子"))
    if (!reason.trim()) return toast.error(t("请填写原因"))
    setBusy(true)
    try {
      const res = await fetch("/api/student-leave", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          student_id: studentId,
          leave_type: type,
          start_date: start,
          end_date: end,
          total_days: total,
          reason: reason.trim(),
          status: "pending",
          applied_date: todayStr(),
        }),
      })
      const data = await res.json()
      if (res.ok && data.success) {
        toast.success(t("已提交"))
        setReason("")
        await loadHistory()
      } else {
        toast.error(data?.error || t("提交失败"))
      }
    } catch {
      toast.error(t("提交失败"))
    } finally {
      setBusy(false)
    }
  }

  if (loading) return <div className="pt-6 text-[13px] text-neutral-400">{t("加载中...")}</div>

  return (
    <div className="pt-3">
      <div className="text-[17px] font-semibold text-neutral-900">{t("请假")}</div>

      <div className="mt-4 space-y-4">
        <div>
          <div className="text-[12px] text-neutral-500">{t("孩子")}</div>
          <div className="mt-1.5 flex flex-wrap gap-2">
            {kids.map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => setPickId(c.id)}
                className={
                  "rounded-full px-3 py-1.5 text-[12.5px] " +
                  (studentId === c.id ? "bg-neutral-900 text-white" : "bg-white text-neutral-700 ring-1 ring-neutral-200")
                }
              >
                {c.name}
              </button>
            ))}
          </div>
        </div>

        <div>
          <div className="text-[12px] text-neutral-500">{t("类型")}</div>
          <div className="mt-1.5 flex flex-wrap gap-2">
            {TYPES.map((x) => (
              <button
                key={x.value}
                type="button"
                onClick={() => setType(x.value)}
                className={
                  "rounded-full px-3 py-1.5 text-[12.5px] " +
                  (type === x.value ? "bg-neutral-900 text-white" : "bg-white text-neutral-700 ring-1 ring-neutral-200")
                }
              >
                {t(x.label)}
              </button>
            ))}
          </div>
        </div>

        <div className="flex gap-3">
          <label className="flex-1">
            <div className="text-[12px] text-neutral-500">{t("开始")}</div>
            <input
              type="date"
              value={start}
              onChange={(e) => { setStart(e.target.value); if (e.target.value > end) setEnd(e.target.value) }}
              className="mt-1.5 w-full rounded-xl bg-white px-3 py-2.5 text-[13.5px] text-neutral-900 ring-1 ring-neutral-200"
            />
          </label>
          <label className="flex-1">
            <div className="text-[12px] text-neutral-500">{t("结束")}</div>
            <input
              type="date"
              value={end}
              min={start}
              onChange={(e) => setEnd(e.target.value)}
              className="mt-1.5 w-full rounded-xl bg-white px-3 py-2.5 text-[13.5px] text-neutral-900 ring-1 ring-neutral-200"
            />
          </label>
        </div>

        <div className="text-[12px] text-neutral-400">{t("共")} {total} {t("天")}</div>

        <label className="block">
          <div className="text-[12px] text-neutral-500">{t("原因")}</div>
          <textarea
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            rows={3}
            className="mt-1.5 w-full resize-none rounded-xl bg-white px-3 py-2.5 text-[13.5px] text-neutral-900 ring-1 ring-neutral-200"
            placeholder={t("例如：发烧看医生")}
          />
        </label>

        <button
          type="button"
          onClick={submit}
          disabled={busy}
          className="w-full rounded-2xl bg-neutral-900 py-3 text-[13.5px] font-medium text-white active:bg-neutral-800 disabled:opacity-50"
        >
          {busy ? t("提交中...") : t("提交请假")}
        </button>
      </div>

      <div className="mt-7">
        <div className="flex items-baseline justify-between">
          <div className="text-[13px] font-medium text-neutral-900">{t("请假记录")}</div>
          <div className="text-[11.5px] text-neutral-400">{t("提交后在这里看批了没")}</div>
        </div>
        {hBusy ? (
          <div className="mt-3 space-y-2">
            {[1, 2].map((i) => <div key={i} className="h-12 animate-pulse rounded-xl bg-neutral-200/50" />)}
          </div>
        ) : history.length === 0 ? (
          <div className="mt-3 rounded-2xl bg-white p-4 text-[12.5px] text-neutral-400 ring-1 ring-neutral-200/70">
            {t("还没有请假记录")}
          </div>
        ) : (
          <div className="mt-2 divide-y divide-neutral-100">
            {history.map((h) => (
              <div key={h.id} className="py-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0 text-[13.5px] text-neutral-900">
                    {h.start === h.end ? h.start : `${h.start} – ${h.end}`}
                    <span className="ml-1.5 text-[11.5px] text-neutral-400">
                      {TYPE_ZH[h.type] || h.type} · {h.days} {t("天")}
                    </span>
                  </div>
                  <span
                    className={
                      "shrink-0 text-[11.5px] " +
                      (h.status === "approved" ? "text-emerald-600" : h.status === "rejected" ? "text-rose-600" : "text-amber-600")
                    }
                  >
                    {t(STATUS_ZH[h.status] || h.status)}
                  </span>
                </div>
                {h.reason ? <div className="mt-0.5 truncate text-[11.5px] text-neutral-400">{h.reason}</div> : null}
                <div className="mt-0.5 text-[10.5px] text-neutral-400">{t("申请时间")}{t("：")}{pbDateTime(h.appliedAt || h.appliedDate)}</div>
                {h.status === "rejected" && h.rejectionReason ? (
                  <div className="mt-1 text-[11.5px] text-rose-600">{t("原因")}{t("：")}{h.rejectionReason}</div>
                ) : null}
                {h.status === "approved" && h.approvedBy ? (
                  <div className="mt-1 text-[11.5px] text-neutral-400">{t("批准")}{t("：")}{h.approvedBy}</div>
                ) : null}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
