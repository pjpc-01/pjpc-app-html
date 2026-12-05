"use client"

import React, { useCallback, useEffect, useMemo, useState } from "react"
import { Check, ExternalLink, Loader2, X } from "lucide-react"
import { toast } from "sonner"
import { useLanguage } from "@/contexts/language-context";

/**
 * 财务 · 家长缴费（2026-12-06）
 *
 * 家长转账 → 上传凭证 → 这里待审 → 点通过才写 payments（hooks 开收据/同步发票）。
 * 金额和账单都允许财务在通过前改：家长常少转 20，也常把月份点错。
 * 驳回必填理由，家长端会看到。
 */

type Row = {
  id: string
  parentEmail: string
  parentName: string
  studentName: string
  studentId: string
  invoiceId: string
  invoiceNo: string
  amount: number
  paidDate: string
  method: string
  reference: string
  note: string
  status: string
  reviewNote: string
  reviewedBy: string
  paymentId: string
  created: string
  duplicates: number
  proof: string
}

const money = (n: number) => n.toLocaleString("en-MY", { minimumFractionDigits: 2, maximumFractionDigits: 2 })

const dmy = (v?: string) => {
  const s = String(v || "").slice(0, 10)
  return s ? `${s.slice(8, 10)}/${s.slice(5, 7)}/${s.slice(0, 4)}` : "—"
}

export default function ParentPaymentReview() {
  const { t } = useLanguage();
  const [tab, setTab] = useState<"pending" | "approved" | "rejected">("pending")
  const [rows, setRows] = useState<Row[]>([])
  const [busy, setBusy] = useState(true)
  const [open, setOpen] = useState<Row | null>(null)
  const [amount, setAmount] = useState("")
  const [note, setNote] = useState("")
  const [acting, setActing] = useState(false)

  const load = useCallback(async (st: typeof tab) => {
    setBusy(true)
    try {
      const res = await fetch(`/api/finance/parent-payments?status=${st}`)
      const d = await res.json()
      if (!res.ok || !d?.success) throw new Error(d?.error || "读取失败")
      setRows(Array.isArray(d.rows) ? d.rows : [])
    } catch (e: any) {
      toast.error(String(e?.message || e))
      setRows([])
    } finally {
      setBusy(false)
    }
  }, [])

  useEffect(() => { load(tab) }, [tab, load])

  const total = useMemo(() => rows.reduce((s, r) => s + Number(r.amount || 0), 0), [rows])

  const act = async (action: "approve" | "reject") => {
    if (!open) return
    if (action === "reject" && !note.trim()) {
      toast.error(t("驳回要写理由"))
      return
    }
    setActing(true)
    try {
      const res = await fetch("/api/finance/parent-payments/review", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: open.id,
          action,
          note: note.trim(),
          amount: action === "approve" ? Number(amount || open.amount) : undefined,
        }),
      })
      const d = await res.json().catch(() => null)
      if (!res.ok || !d?.success) throw new Error(d?.error || "操作失败")
      toast.success(
        action === "approve"
          ? `已入账 ${d.voucherNo || ""}${d.invoiceNo ? " · " + d.invoiceNo : ""}`
          : "已驳回"
      )
      setOpen(null)
      setNote("")
      setAmount("")
      load(tab)
    } catch (e: any) {
      toast.error(String(e?.message || e))
    } finally {
      setActing(false)
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        {([
          ["pending", "待审核"],
          ["approved", "已通过"],
          ["rejected", "已驳回"],
        ] as const).map(([k, label]) => (
          <button
            key={k}
            type="button"
            onClick={() => setTab(k)}
            className={
              "rounded-full px-4 py-1.5 text-sm " +
              (tab === k ? "bg-neutral-900 text-white" : "bg-white text-neutral-600 ring-1 ring-neutral-200")
            }
          >
            {label}
          </button>
        ))}
        <div className="ml-auto text-sm text-neutral-500">
          {t("共")} {rows.length} {t("条 · 合计 RM")} {money(total)}
        </div>
      </div>

      {busy ? (
        <div className="space-y-3">
          {[1, 2, 3].map((i) => <div key={i} className="h-20 animate-pulse rounded-xl bg-neutral-200/60" />)}
        </div>
      ) : rows.length === 0 ? (
        <div className="rounded-2xl bg-white py-16 text-center text-sm text-neutral-400 ring-1 ring-neutral-200/70">
          {tab === "pending" ? "没有待审核的凭证" : "没有记录"}
        </div>
      ) : (
        <div className="divide-y divide-neutral-100 overflow-hidden rounded-2xl bg-white ring-1 ring-neutral-200/70">
          {rows.map((r) => (
            <button
              key={r.id}
              type="button"
              onClick={() => { setOpen(r); setAmount(String(r.amount || "")); setNote(r.reviewNote || "") }}
              className="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-neutral-50"
            >
              {r.proof ? (
                /* eslint-disable-next-line @next/next/no-img-element */
                <img src={r.proof} alt="" className="h-12 w-12 shrink-0 rounded-lg object-cover ring-1 ring-neutral-200" />
              ) : (
                <div className="h-12 w-12 shrink-0 rounded-lg bg-neutral-100" />
              )}
              <div className="min-w-0 flex-1">
                <div className="flex items-baseline gap-2">
                  <span className="truncate text-sm font-medium text-neutral-900">{r.studentName || r.parentName}</span>
                  <span className="shrink-0 text-xs text-neutral-400">{r.invoiceNo}</span>
                  {r.duplicates > 0 && (
                    <span className="shrink-0 rounded bg-amber-50 px-1.5 py-0.5 text-[11px] text-amber-700">
                      {t("同票还有")} {r.duplicates} {t("条")}
                    </span>
                  )}
                </div>
                <div className="mt-0.5 truncate text-xs text-neutral-500">
                  {r.method} · {dmy(r.paidDate)}{r.reference ? " · " + r.reference : ""}
                </div>
              </div>
              <div className="shrink-0 text-right">
                <div className="text-sm tabular-nums text-neutral-900">RM {money(r.amount)}</div>
                <div className="text-[11px] text-neutral-400">{dmy(r.created)}</div>
              </div>
            </button>
          ))}
        </div>
      )}

      {/* 详情弹窗 */}
      {open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onClick={() => !acting && setOpen(null)}>
          <div
            className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl bg-white p-5 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between">
              <div>
                <div className="text-base font-semibold text-neutral-900">{open.studentName || open.parentName}</div>
                <div className="mt-0.5 text-xs text-neutral-500">
                  {open.invoiceNo} · {open.method} {t("· 转账日")} {dmy(open.paidDate)}
                </div>
              </div>
              <button type="button" onClick={() => !acting && setOpen(null)} className="text-neutral-400">
                <X className="h-5 w-5" />
              </button>
            </div>

            {open.proof ? (
              <a href={open.proof} target="_blank" rel="noreferrer" className="mt-3 block">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={open.proof} alt="" className="w-full rounded-xl ring-1 ring-neutral-200" />
                <div className="mt-1 flex items-center gap-1 text-xs text-neutral-500">
                  <ExternalLink className="h-3 w-3" /> {t("点开原图")}
                </div>
              </a>
            ) : (
              <div className="mt-3 rounded-xl bg-neutral-50 py-10 text-center text-xs text-neutral-400">{t("没有截图")}</div>
            )}

            <div className="mt-4 space-y-1.5 text-xs text-neutral-600">
              <div className="flex justify-between"><span className="text-neutral-400">{t("家长")}</span><span>{open.parentName}{t("（")}{open.parentEmail}{t("）")}</span></div>
              <div className="flex justify-between"><span className="text-neutral-400">{t("参考号")}</span><span>{open.reference || "—"}</span></div>
              <div className="flex justify-between"><span className="text-neutral-400">{t("家长备注")}</span><span className="max-w-[60%] text-right">{open.note || "—"}</span></div>
              {open.status !== "pending" && (
                <div className="flex justify-between"><span className="text-neutral-400">{t("审核")}</span><span>{open.reviewedBy || "—"} · {open.reviewNote || "—"}</span></div>
              )}
            </div>

            {open.status === "pending" ? (
              <>
                <div className="mt-4">
                  <div className="text-xs text-neutral-400">{t("实收金额（可改）")}</div>
                  <input
                    value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                    inputMode="decimal"
                    className="mt-1 w-full rounded-xl border border-neutral-200 px-3 py-2 text-sm outline-none focus:border-neutral-900"
                  />
                </div>
                <div className="mt-3">
                  <div className="text-xs text-neutral-400">{t("备注（驳回必填，家长端可见）")}</div>
                  <input
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                    placeholder={t("例如：截图模糊，请重传")}
                    className="mt-1 w-full rounded-xl border border-neutral-200 px-3 py-2 text-sm outline-none focus:border-neutral-900"
                  />
                </div>

                <div className="mt-4 flex gap-2">
                  <button
                    type="button"
                    disabled={acting}
                    onClick={() => act("reject")}
                    className="flex-1 rounded-xl border border-neutral-300 py-2.5 text-sm text-neutral-600 disabled:opacity-50"
                  >
                    {t("驳回")}
                  </button>
                  <button
                    type="button"
                    disabled={acting}
                    onClick={() => act("approve")}
                    className="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-neutral-900 py-2.5 text-sm text-white disabled:opacity-50"
                  >
                    {acting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}
                    {t("通过并入账")}
                  </button>
                </div>
                <div className="mt-2 text-[11px] text-neutral-400">
                  {t("通过后会生成付款单号 RCV 与收据 RCP，发票状态自动更新。")}
                </div>
              </>
            ) : (
              <div className="mt-4 rounded-xl bg-neutral-50 px-3 py-2 text-xs text-neutral-600">
                {t("状态：")}{open.status === "approved" ? "已通过" : "已驳回"}
                {open.paymentId ? ` · 付款记录 ${open.paymentId}` : ""}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
