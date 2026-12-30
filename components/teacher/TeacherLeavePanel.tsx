"use client"

import { useEffect, useState } from "react"
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { useLanguage } from "@/contexts/language-context"
import { CalendarCheck, AlertCircle } from "lucide-react"
import { pbDateTime } from "@/lib/utils"

/**
 * 教师请假：提交 + 我的记录。
 *
 * 以前老师请假只能找办公室口头说，系统里有 teacher_leave_record 表却没有入口。
 * 走 /api/teacher-leave（已带登录校验），teacher_id 由服务端拿登录账号的绑定。
 */
export default function TeacherLeavePanel({ teacherId }: { teacherId: string }) {
  const { t } = useLanguage()
  const [rows, setRows] = useState<any[]>([])
  const [balance, setBalance] = useState<any>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState("")

  const [leaveType, setLeaveType] = useState("sick")
  const [period, setPeriod] = useState("full_day")
  const [start, setStart] = useState("")
  const [end, setEnd] = useState("")
  const [reason, setReason] = useState("")
  const [submitting, setSubmitting] = useState(false)
  const [msg, setMsg] = useState("")
  const [msgErr, setMsgErr] = useState(false)

  /** 请假类型必须跟 PocketBase teacher_leave_record.leave_type 的选项一致，
   *  否则提交会被后端拒绝（以前这里写了 personal / other，DB 根本没这两个值）。 */
  const LEAVE_LABEL: Record<string, string> = {
    annual: "年假", sick: "病假", emergency: "紧急事假",
    maternity: "产假", paternity: "陪产假", unpaid: "无薪假",
  }

  const load = async () => {
    try {
      const r = await fetch(`/api/teacher-leave?teacher_id=${encodeURIComponent(teacherId)}&limit=20`)
      const d = await r.json().catch(() => ({}))
      if (!r.ok) throw new Error(d?.error || `加载失败（HTTP ${r.status}）`)
      setRows(d?.data || d?.items || [])
      setError("")
    } catch (e: any) {
      setError(String(e?.message || e))
    } finally {
      setLoading(false)
    }
  }

  const loadBalance = async () => {
    try {
      const r = await fetch("/api/teacher-leave/balance", { cache: "no-store" })
      const d = await r.json().catch(() => ({}))
      setBalance(r.ok && d?.success ? d : null)
    } catch { /* 余额拉不到不挡请假表单 */ }
  }

  useEffect(() => { load(); loadBalance() }, [teacherId])

  const submit = async () => {
    if (!start || !end) { setMsgErr(true); setMsg(t("请选择开始和结束日期")); return }
    if (end < start) { setMsgErr(true); setMsg(t("结束日期不能早于开始日期")); return }
    setSubmitting(true); setMsg(""); setMsgErr(false)
    try {
      const r = await fetch("/api/teacher-leave", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ teacher_id: teacherId, leave_type: leaveType, start_date: start, end_date: end, reason, period, status: "pending" }),
      })
      const d = await r.json().catch(() => ({}))
      if (!r.ok || d?.success === false) throw new Error(d?.error || `提交失败（HTTP ${r.status}）`)
      setMsgErr(false)
      setMsg(t("已提交，等院长审批"))
      setReason(""); setStart(""); setEnd("")
      await Promise.all([load(), loadBalance()])
    } catch (e: any) {
      setMsgErr(true)
      setMsg(String(e?.message || e))
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="space-y-4">
      {balance && (
        <Card>
          <CardContent className="p-4">
            <div className="mb-2 text-[12px] font-medium text-neutral-500">{t("假期余额")} · {balance.cycle?.start} → {balance.cycle?.end}</div>
            <div className="grid grid-cols-2 gap-3">
              {(["annual", "sick"] as const).map((kind) => {
                const b = balance.balances?.[kind]
                if (!b) return null
                return (
                  <div key={kind} className="rounded-xl border border-neutral-200 bg-white p-3">
                    <div className="text-[11px] text-neutral-500">{t(kind === "annual" ? "年假余额" : "病假余额")}</div>
                    <div className="mt-0.5 text-2xl font-bold tabular-nums text-neutral-900">
                      {b.remaining}<span className="ml-1 text-xs font-normal text-neutral-400">{t("天")}</span>
                    </div>
                    <div className="mt-0.5 text-[10px] text-neutral-400">
                      {t("共")} {b.quota} {t("天")} · {t("已用")} {b.approved} · {t("待批")} {b.pending}
                    </div>
                  </div>
                )
              })}
            </div>
          </CardContent>
        </Card>
      )}
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="flex items-center gap-2 text-base"><CalendarCheck className="h-4 w-4" />{t("申请请假")}</CardTitle>
          <CardDescription>{t("提交后由院长审批")}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            <div className="grid gap-1.5">
              <Label>{t("类型")}</Label>
              <select className="h-9 rounded-md border px-2 text-sm" value={leaveType} onChange={(e) => setLeaveType(e.target.value)}>
                <option value="annual">{t("年假")}</option>
                <option value="sick">{t("病假")}</option>
                <option value="emergency">{t("紧急事假")}</option>
                <option value="maternity">{t("产假")}</option>
                <option value="paternity">{t("陪产假")}</option>
                <option value="unpaid">{t("无薪假")}</option>
              </select>
            </div>
            <div className="grid gap-1.5">
              <Label>{t("时段")}</Label>
              <select className="h-9 rounded-md border px-2 text-sm" value={period} onChange={(e) => setPeriod(e.target.value)}>
                <option value="full_day">{t("全天")}</option>
                <option value="morning">{t("上午")}</option>
                <option value="afternoon">{t("下午")}</option>
              </select>
            </div>
            <div className="grid gap-1.5">
              <Label>{t("开始日期")}</Label>
              <Input type="date" value={start} onChange={(e) => setStart(e.target.value)} />
            </div>
            <div className="grid gap-1.5">
              <Label>{t("结束日期")}</Label>
              <Input type="date" value={end} onChange={(e) => setEnd(e.target.value)} />
            </div>
          </div>
          <div className="grid gap-1.5">
            <Label>{t("原因")}</Label>
            <Input value={reason} onChange={(e) => setReason(e.target.value)} placeholder={t("简单说明一下")} />
          </div>
          <div className="flex items-center gap-3">
            <Button onClick={submit} disabled={submitting}>{submitting ? t("提交中…") : t("提交")}</Button>
            {msg && <span className={`text-sm ${msgErr ? "font-medium text-red-600" : "text-gray-600"}`}>{msg}</span>}
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-2"><CardTitle className="text-base">{t("我的请假记录")}</CardTitle></CardHeader>
        <CardContent>
          {loading ? (
            <p className="text-sm text-gray-500 py-2">{t("加载中...")}</p>
          ) : error ? (
            <p className="text-sm text-red-600 py-2 flex items-center gap-2"><AlertCircle className="h-4 w-4" />{error}</p>
          ) : rows.length === 0 ? (
            <p className="text-sm text-gray-500 py-2">{t("还没有请假记录")}</p>
          ) : (
            <ul className="divide-y">
              {rows.map((l: any) => (
                <li key={l.id} className="py-2.5 flex items-center justify-between text-sm">
                  <div>
                    <p>
                      {t(LEAVE_LABEL[l.leave_type] || "其他")}
                      {" · "}{String(l.start_date || "").slice(0, 10)} → {String(l.end_date || "").slice(0, 10)}
                      {l.total_days ? ` · ${l.total_days} ${t("天")}` : ""}
                    </p>
                    {l.reason && <p className="text-xs text-gray-500">{l.reason}</p>}
                    <p className="mt-0.5 text-[10px] text-gray-400">{t("申请时间")}{t("：")}{pbDateTime(l.applied_date)}</p>
                  </div>
                  <Badge variant={l.status === "approved" ? "default" : l.status === "rejected" ? "destructive" : "secondary"} className="text-[10px]">
                    {t(l.status === "approved" ? "已批准" : l.status === "rejected" ? "被拒绝" : "待审批")}
                  </Badge>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  )
}
