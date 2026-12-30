"use client"
import { localDateKey } from '@/lib/date-utils'
import { pbDateTime } from '@/lib/utils'

import { useState } from "react"
import { AlertCircle } from "lucide-react"
import { useLanguage } from "@/contexts/language-context"
import { useStudentHome } from "@/hooks/useStudentHome"

/** 请假（2026-12-07 改版：照家长端版式 —— 标题第一行 + 圆角白块表单 + 纯列表） */
export default function MyLeavePage() {
  const { t } = useLanguage()
  const { data, loading, error, reload } = useStudentHome()

  const [leaveType, setLeaveType] = useState("sick")
  const [start, setStart] = useState("")
  const [end, setEnd] = useState("")
  const [reason, setReason] = useState("")
  const [submitting, setSubmitting] = useState(false)
  const [msg, setMsg] = useState("")

  const submit = async () => {
    if (!start || !end) { setMsg(t("请选择开始和结束日期")); return }
    if (!data?.student?.id) { setMsg(t("找不到学生资料")); return }
    setSubmitting(true); setMsg("")
    try {
      const r = await fetch("/api/student-leave", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          student_id: data.student.id,
          leave_type: leaveType,
          start_date: start,
          end_date: end,
          reason,
          status: "pending",
          applied_date: localDateKey(),
        }),
      })
      if (!r.ok) {
        const b = await r.json().catch(() => ({}))
        throw new Error(b?.error || `提交失败（HTTP ${r.status}）`)
      }
      setMsg(t("已提交，等老师审批"))
      setReason(""); setStart(""); setEnd("")
      await reload()
    } catch (e: any) {
      setMsg(String(e?.message || e))
    } finally {
      setSubmitting(false)
    }
  }

  const leaves: any[] = data?.leaves || []

  return (
    <div className="pb-8">
      <div className="pt-3 text-[17px] font-semibold text-neutral-900">{t("请假")}</div>
      <div className="mt-0.5 text-[12.5px] text-neutral-500">{t("在这里提交请假申请")}</div>

      {loading ? (
        <div className="mt-4 space-y-3">
          {[1, 2].map((i) => <div key={i} className="h-24 animate-pulse rounded-2xl bg-neutral-200/50" />)}
        </div>
      ) : error ? (
        <div className="mt-6 rounded-2xl bg-white p-4 text-center text-[13px] text-neutral-500 ring-1 ring-neutral-200/70">
          <p className="flex items-center justify-center gap-1.5"><AlertCircle className="h-4 w-4" />{error}</p>
          <button type="button" className="mt-3 rounded-full bg-neutral-900 px-4 py-1.5 text-[12.5px] text-white" onClick={reload}>
            {t("重新加载")}
          </button>
        </div>
      ) : (
        <>
          <div className="mt-3 rounded-2xl bg-white p-4 ring-1 ring-neutral-200/70">
            <div className="text-[13.5px] font-medium text-neutral-900">{t("申请请假")}</div>
            <div className="mt-0.5 text-[11.5px] text-neutral-400">{t("提交后由老师审批")}</div>

            <div className="mt-3 space-y-2.5">
              <select
                className="h-10 w-full rounded-xl bg-neutral-50 px-3 text-[13px] text-neutral-900 ring-1 ring-neutral-200 focus:outline-none"
                value={leaveType}
                onChange={(e) => setLeaveType(e.target.value)}
              >
                <option value="sick">{t("病假")}</option>
                <option value="personal">{t("事假")}</option>
                <option value="other">{t("其他")}</option>
              </select>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <div className="mb-1 text-[11.5px] text-neutral-400">{t("开始日期")}</div>
                  <input
                    type="date"
                    value={start}
                    onChange={(e) => setStart(e.target.value)}
                    className="h-10 w-full rounded-xl bg-neutral-50 px-3 text-[13px] tabular-nums text-neutral-900 ring-1 ring-neutral-200 focus:outline-none"
                  />
                </div>
                <div>
                  <div className="mb-1 text-[11.5px] text-neutral-400">{t("结束日期")}</div>
                  <input
                    type="date"
                    value={end}
                    onChange={(e) => setEnd(e.target.value)}
                    className="h-10 w-full rounded-xl bg-neutral-50 px-3 text-[13px] tabular-nums text-neutral-900 ring-1 ring-neutral-200 focus:outline-none"
                  />
                </div>
              </div>

              <input
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder={t("简单说明一下")}
                className="h-10 w-full rounded-xl bg-neutral-50 px-3 text-[13px] text-neutral-900 ring-1 ring-neutral-200 placeholder:text-neutral-400 focus:outline-none"
              />

              <div className="flex items-center gap-3 pt-1">
                <button
                  type="button"
                  onClick={submit}
                  disabled={submitting}
                  className="rounded-full bg-neutral-900 px-4 py-2 text-[12.5px] font-medium text-white disabled:opacity-50"
                >
                  {submitting ? t("提交中…") : t("提交")}
                </button>
                {msg && <span className="text-[12px] leading-snug text-neutral-500">{msg}</span>}
              </div>
            </div>
          </div>

          <div className="mt-4 text-[13px] font-medium text-neutral-900">{t("我的请假记录")}</div>
          {leaves.length === 0 ? (
            <div className="py-10 text-center text-[13px] text-neutral-400">{t("还没有请假记录")}</div>
          ) : (
            <div className="mt-1 divide-y divide-neutral-100">
              {leaves.map((l) => {
                const st = l.status === "approved" ? t("已批准") : l.status === "rejected" ? t("被拒绝") : t("待审批")
                const tone = l.status === "approved" ? "text-emerald-600" : l.status === "rejected" ? "text-red-600" : "text-amber-600"
                return (
                  <div key={l.id} className="flex items-start justify-between gap-3 py-2.5">
                    <div className="min-w-0 flex-1">
                      <div className="text-[13.5px] text-neutral-900">
                        {t(l.leave_type === "sick" ? "病假" : l.leave_type === "personal" ? "事假" : "其他")}
                        <span className="text-neutral-400"> · </span>
                        {String(l.start_date || "").slice(0, 10)} → {String(l.end_date || "").slice(0, 10)}
                      </div>
                      {l.reason && <div className="mt-0.5 truncate text-[11.5px] text-neutral-400">{l.reason}</div>}
                      <div className="mt-0.5 text-[10.5px] text-neutral-400">{t("申请时间")}{t("：")}{pbDateTime(l.applied_date || l.created)}</div>
                    </div>
                    <span className={"shrink-0 text-[11.5px] " + tone}>{st}</span>
                  </div>
                )
              })}
            </div>
          )}
        </>
      )}
    </div>
  )
}
