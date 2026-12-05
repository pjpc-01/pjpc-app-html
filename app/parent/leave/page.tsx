"use client"

import React, { useState } from "react"
import { useRouter } from "next/navigation"
import { toast } from "sonner"
import { useParentChild } from "@/hooks/useParentChild"
import { useLanguage } from "@/contexts/language-context"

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

export default function ParentLeavePage() {
  const { kids, kid: current, loading } = useParentChild()
  const { t } = useLanguage()
  const router = useRouter()
  const [pickId, setPickId] = useState("")
  const [type, setType] = useState("sick")
  const [start, setStart] = useState(todayStr())
  const [end, setEnd] = useState(todayStr())
  const [reason, setReason] = useState("")
  const [busy, setBusy] = useState(false)

  const studentId = pickId || current?.id || ""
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
        router.push("/parent/attendance")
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
    </div>
  )
}
