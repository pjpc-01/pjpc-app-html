"use client"

import { useEffect, useState } from "react"
import { AlertCircle, Download } from "lucide-react"
import { useLanguage } from "@/contexts/language-context"

/**
 * 我的账单（2026-12-07 建，照家长端版式）
 *
 * 数据：/api/student/billing（服务端代取，学生只能看自己）。
 * 收据 PDF 走 /api/student/invoice/pdf，跟后台发票管理、家长端是同一个出票口（lib/invoice-pdf）。
 */

type Row = {
  id: string
  invoiceNumber: string
  period: string
  issueDate: string
  dueDate: string
  total: number
  paid: number
  due: number
  status: string
  notes: string
}

const money = (n: number) => n.toLocaleString("en-MY", { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const dmy = (v: string) => (v ? `${v.slice(8, 10)}/${v.slice(5, 7)}/${v.slice(0, 4)}` : "—")

export default function MyBillingPage() {
  const { t } = useLanguage()
  const [rows, setRows] = useState<Row[]>([])
  const [summary, setSummary] = useState({ totalDue: 0, unpaidCount: 0, overdueCount: 0 })
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState("")
  const [busy, setBusy] = useState("")

  const today = new Date(Date.now() + 8 * 3600 * 1000).toISOString().slice(0, 10)

  useEffect(() => {
    let alive = true
    setLoading(true)
    fetch("/api/student/billing", { cache: "no-store" })
      .then((r) => r.json())
      .then((d) => {
        if (!alive) return
        if (!d?.success) { setError(String(d?.error || t("加载失败"))); return }
        setRows(Array.isArray(d.rows) ? d.rows : [])
        setSummary(d.summary || { totalDue: 0, unpaidCount: 0, overdueCount: 0 })
      })
      .catch(() => alive && setError(t("加载失败")))
      .finally(() => alive && setLoading(false))
    return () => { alive = false }
  }, [t])

  async function download(r: Row) {
    setBusy(r.id)
    try {
      const res = await fetch(`/api/student/invoice/pdf?id=${encodeURIComponent(r.id)}`)
      if (!res.ok) {
        const d = await res.json().catch(() => ({}))
        setError(String(d?.error || t("下载失败")))
        return
      }
      const blob = await res.blob()
      const url = URL.createObjectURL(blob)
      const a = document.createElement("a")
      a.href = url
      a.download = `${r.invoiceNumber || "invoice"}.pdf`
      document.body.appendChild(a)
      a.click()
      a.remove()
      setTimeout(() => URL.revokeObjectURL(url), 3000)
    } catch {
      setError(t("下载失败"))
    } finally {
      setBusy("")
    }
  }

  return (
    <div className="pb-8">
      <div className="pt-3 text-[17px] font-semibold text-neutral-900">{t("我的账单")}</div>
      <div className="mt-0.5 text-[12.5px] text-neutral-500">{t("学费单、已付与还欠，收据可下载")}</div>

      {loading ? (
        <div className="mt-4 space-y-3">
          {[1, 2, 3].map((i) => <div key={i} className="h-16 animate-pulse rounded-2xl bg-neutral-200/50" />)}
        </div>
      ) : error ? (
        <div className="mt-6 rounded-2xl bg-white p-4 text-center text-[13px] text-neutral-500 ring-1 ring-neutral-200/70">
          <p className="flex items-center justify-center gap-1.5"><AlertCircle className="h-4 w-4" />{error}</p>
        </div>
      ) : (
        <>
          <div className="mt-3 rounded-2xl bg-white p-4 ring-1 ring-neutral-200/70">
            <div className="text-[12px] text-neutral-400">{t("还欠")}</div>
            <div className="mt-1 text-[26px] font-semibold leading-none tabular-nums text-neutral-900">
              RM {money(summary.totalDue)}
            </div>
            <div className="mt-1.5 text-[11.5px] text-neutral-500">
              {summary.unpaidCount} {t("张未付")}
              {summary.overdueCount > 0 ? ` · ${summary.overdueCount} ${t("张逾期")}` : ""}
            </div>
          </div>

          {rows.length === 0 ? (
            <div className="py-12 text-center text-[13px] text-neutral-400">{t("还没有账单")}</div>
          ) : (
            <div className="mt-2 divide-y divide-neutral-100">
              {rows.map((r) => {
                const overdue = r.status === "unpaid" && r.dueDate && r.dueDate < today
                return (
                  <div key={r.id} className="flex items-start justify-between gap-3 py-3">
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-[13.5px] text-neutral-900">
                        {r.invoiceNumber || "—"}
                        {r.period ? <span className="text-neutral-400"> · {r.period}</span> : ""}
                      </div>
                      <div className="mt-0.5 text-[11.5px] text-neutral-400">
                        {t("到期")} {dmy(r.dueDate)} · {t("共")} RM {money(r.total)}
                        {r.paid > 0.005 ? ` · ${t("已付")} RM ${money(r.paid)}` : ""}
                      </div>
                      <div className="mt-1 text-[11.5px]">
                        {r.status === "paid" ? (
                          <span className="text-emerald-600">{t("已付清")}</span>
                        ) : r.status === "cancelled" ? (
                          <span className="text-neutral-400">{t("已作废")}</span>
                        ) : (
                          <span className={overdue ? "text-red-600" : "text-amber-600"}>
                            {overdue ? t("已逾期") : t("未付")} · RM {money(r.due)}
                          </span>
                        )}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => download(r)}
                      disabled={busy === r.id || r.status === "cancelled"}
                      className="inline-flex shrink-0 items-center gap-1 rounded-full bg-neutral-100 px-3 py-1.5 text-[11.5px] text-neutral-700 active:bg-neutral-200 disabled:opacity-40"
                    >
                      <Download className="h-3.5 w-3.5" strokeWidth={2} />
                      {busy === r.id ? t("生成中") : t("收据")}
                    </button>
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
