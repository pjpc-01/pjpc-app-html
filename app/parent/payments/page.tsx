"use client"

import React, { useEffect, useMemo, useState } from "react"
import { ChevronLeft, Receipt } from "lucide-react"
import { useParentChild } from "@/hooks/useParentChild"
import { fetchAllPaged } from "@/lib/paged-client"
import { useLanguage } from "@/contexts/language-context"

/**
 * 家长缴费页（2026-12-05）
 *
 * 多孩子：顶部一排「全部 / 孩子甲 / 孩子乙」。
 *  · 选了某个孩子 → 只显示他的票与对账单
 *  · 选了全部 → 待付是合计，票按孩子分段；对账单每行带孩子的短名
 * 余额算法见 skill pjpc-parent-portal：每笔收款只抵到该票剩余，多付不重复减。
 */

type Inv = {
  id: string
  invoiceNumber: string
  studentId: string
  period?: string
  issueDate?: string
  dueDate?: string
  totalAmount?: number
  status?: string
  notes?: string
  items?: { name: string; amount: number; quantity?: number; unitPrice?: number }[]
}

type Pay = { id: string; invoiceId?: string; amount?: number; date?: string; voucher_no?: string }

const money = (n: number) =>
  n.toLocaleString("en-MY", { minimumFractionDigits: 2, maximumFractionDigits: 2 })

const shortName = (n?: string) => {
  const raw = String(n || "").trim()
  const han = raw.replace(/[^\u4e00-\u9fa5]/g, "")
  if (han) return han.slice(-2)
  return raw.split(/\s+/)[0]?.slice(0, 6) || ""
}

export default function ParentPaymentsPage() {
  const { kids, kid, multi, loading, error } = useParentChild()
  const { t } = useLanguage()
  const [all, setAll] = useState(false)
  const [invoices, setInvoices] = useState<Inv[]>([])
  const [pays, setPays] = useState<Pay[]>([])
  const [busy, setBusy] = useState(true)
  const [statement, setStatement] = useState(false)
  const [detail, setDetail] = useState<Inv | null>(null)

  const ids = all && multi ? kids.map((k) => k.id) : kid ? [kid.id] : []
  const key = ids.join(",")

  const nameOf = useMemo(() => {
    const m: Record<string, string> = {}
    for (const k of kids) m[k.id] = shortName(k.name)
    return m
  }, [kids])

  useEffect(() => {
    if (!ids.length) { setBusy(false); return }
    let alive = true
    ;(async () => {
      setBusy(true)
      try {
        const filter = `(${ids.map((id) => `studentId='${id}'`).join("||")}) && status!='cancelled' && deleted!=true`
        const res = await fetch(
          `/api/pocketbase-proxy/api/collections/invoices/records?perPage=200&sort=-issueDate&filter=${encodeURIComponent(filter)}`
        )
        const data = await res.json()
        const list: Inv[] = data?.items || []
        if (!alive) return
        setInvoices(list)

        if (list.length) {
          const f = list.map((i) => `invoiceId='${i.id}'`).join("||")
          const rows = await fetchAllPaged<Pay>("payments", `filter=${encodeURIComponent(f + "&&deleted!=true")}`).catch(() => [])
          if (alive) setPays(rows)
        } else if (alive) setPays([])
      } finally {
        if (alive) setBusy(false)
      }
    })()
    return () => { alive = false }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])

  const paidBy = useMemo(() => {
    const m: Record<string, number> = {}
    for (const p of pays) {
      const k = p.invoiceId || ""
      if (!k) continue
      m[k] = (m[k] || 0) + Number(p.amount || 0)
    }
    return m
  }, [pays])

  const dueTotal = useMemo(
    () => invoices.reduce((s, i) => s + Math.max(0, Number(i.totalAmount || 0) - (paidBy[i.id] || 0)), 0),
    [invoices, paidBy]
  )

  const ledger = useMemo(() => {
    type Row = { d: string; label: string; debit: number; credit: number }
    const rows: Row[] = []
    const remaining: Record<string, number> = {}
    for (const i of invoices) remaining[i.id] = Number(i.totalAmount || 0)

    for (const i of invoices) {
      rows.push({
        d: String(i.issueDate || "").slice(0, 10),
        label: `${all ? nameOf[i.studentId] + " " : ""}${i.period || ""} · ${i.invoiceNumber}`,
        debit: Number(i.totalAmount || 0),
        credit: 0,
      })
    }

    const sortedPays = [...pays].sort((a, b) =>
      String(a.date || "") < String(b.date || "") ? -1 : String(a.date || "") > String(b.date || "") ? 1 : 0
    )
    for (const p of sortedPays) {
      const k = p.invoiceId || ""
      const amt = Number(p.amount || 0)
      const cap = k && k in remaining ? remaining[k] : amt
      const applied = Math.min(amt, Math.max(0, cap))
      if (k && k in remaining) remaining[k] = Math.max(0, remaining[k] - applied)
      const extra = amt - applied
      const who = all ? nameOf[invoices.find((i) => i.id === k)?.studentId || ""] : ""
      rows.push({
        d: String(p.date || "").slice(0, 10),
        label:
          `${who ? who + " " : ""}${t("家长付款")}${p.voucher_no ? " · " + p.voucher_no : ""}` +
          (extra > 0.005 ? `（${t("多付")} ${money(extra)}，${t("已抵下期")}）` : ""),
        debit: 0,
        credit: applied,
      })
    }

    rows.sort((a, b) => (a.d < b.d ? -1 : a.d > b.d ? 1 : a.credit > 0 ? 1 : -1))
    let bal = 0
    return rows.map((r) => { bal += r.debit - r.credit; return { ...r, bal } })
  }, [invoices, pays, all, nameOf, t])

  const shown = invoices

  if (detail) {
    const total = Number(detail.totalAmount || 0)
    const paid = paidBy[detail.id] || 0
    const due = Math.max(0, total - paid)
    const items = detail.items || []
    const paidRows = pays
      .filter((x) => x.invoiceId === detail.id)
      .sort((a, b) => (String(a.date || "") < String(b.date || "") ? -1 : 1))
    const statusText =
      detail.status === "paid" ? t("已付款") : detail.status === "partially_paid" ? t("部分付款") : t("待付款")

    return (
      <div className="pt-3">
        <button type="button" onClick={() => setDetail(null)} className="mb-3 flex items-center gap-1 text-[13px] text-neutral-500">
          <ChevronLeft className="h-4 w-4" /> {t("返回")}
        </button>

        <div className="text-[17px] font-semibold text-neutral-900">{t("账单详情")}</div>
        <div className="mt-1 text-[12px] text-neutral-500">
          {detail.period || ""} · {detail.invoiceNumber}
          {all && multi ? ` · ${nameOf[detail.studentId]}` : ""}
        </div>

        <div className="mt-3 flex gap-2 text-[11.5px] text-neutral-500">
          <span className="rounded-full bg-white px-2.5 py-1 ring-1 ring-neutral-200">
            {t("开票")} {String(detail.issueDate || "").slice(5).replace("-", "/") || "—"}
          </span>
          <span className="rounded-full bg-white px-2.5 py-1 ring-1 ring-neutral-200">
            {t("到期")} {String(detail.dueDate || "").slice(5).replace("-", "/") || "—"}
          </span>
          <span className={"rounded-full px-2.5 py-1 ring-1 " + (detail.status === "paid" ? "bg-emerald-50 text-emerald-700 ring-emerald-200" : "bg-amber-50 text-amber-700 ring-amber-200")}>
            {statusText}
          </span>
        </div>

        <div className="mt-5 text-[12px] font-medium text-neutral-400">{t("明细")}</div>
        <div className="mt-1 divide-y divide-neutral-100">
          {items.map((it, idx) => (
            <div key={idx} className="flex items-baseline justify-between py-2.5 text-[13px]">
              <span className="min-w-0 flex-1 pr-3 text-neutral-900">
                {it.name}
                {Number(it.quantity || 1) > 1 ? ` × ${it.quantity}` : ""}
              </span>
              <span className={"shrink-0 tabular-nums " + (Number(it.amount) < 0 ? "text-emerald-700" : "text-neutral-900")}>
                {Number(it.amount) < 0 ? `−${money(Math.abs(Number(it.amount)))}` : money(Number(it.amount))}
              </span>
            </div>
          ))}
        </div>

        <div className="mt-1 flex items-baseline justify-between border-t border-neutral-200 py-3 text-[14px]">
          <span className="text-neutral-600">{t("合计")}</span>
          <span className="font-semibold tabular-nums text-neutral-900">RM {money(total)}</span>
        </div>

        <div className="mt-4 flex items-baseline justify-between">
          <span className="text-[13px] text-neutral-600">{t("已付")}</span>
          <span className="tabular-nums text-neutral-900">RM {money(paid)}</span>
        </div>

        {paidRows.length > 0 && (
          <div className="mt-1 divide-y divide-neutral-100">
            {paidRows.map((x) => (
              <div key={x.id} className="flex items-baseline justify-between py-2 text-[12px] text-neutral-500">
                <span>{String(x.date || "").slice(5).replace("-", "/")}{x.voucher_no ? ` · ${x.voucher_no}` : ""}</span>
                <span className="tabular-nums">RM {money(Number(x.amount || 0))}</span>
              </div>
            ))}
          </div>
        )}

        <div className="mt-3 flex items-baseline justify-between rounded-2xl bg-white px-4 py-3 ring-1 ring-neutral-200/70">
          <span className="text-[13px] text-neutral-600">{t("还欠")}</span>
          <span className={"text-[17px] font-semibold tabular-nums " + (due > 0 ? "text-neutral-900" : "text-emerald-700")}>
            RM {money(due)}
          </span>
        </div>

        {detail.notes ? <div className="mt-3 text-[12px] text-neutral-500">{detail.notes}</div> : null}
      </div>
    )
  }

  if (statement) {
    return (
      <div className="pt-3">
        <button type="button" onClick={() => setStatement(false)} className="mb-3 flex items-center gap-1 text-[13px] text-neutral-500">
          <ChevronLeft className="h-4 w-4" /> {t("返回")}
        </button>
        <div className="text-[17px] font-semibold text-neutral-900">{t("对账单")}</div>
        <div className="mt-1 text-[12px] text-neutral-500">
          {all && multi ? kids.map((k) => shortName(k.name)).join("、") : kid?.name || ""}
        </div>

        <div className="mt-4 flex border-b border-neutral-200 pb-2 text-[11px] text-neutral-400">
          <span className="w-[62px] shrink-0">{t("日期")}</span>
          <span className="flex-1">{t("项目")}</span>
          <span className="w-[68px] text-right">{t("金额")}</span>
          <span className="w-[68px] text-right">{t("余额")}</span>
        </div>

        {ledger.length === 0 ? (
          <div className="py-10 text-center text-[13px] text-neutral-400">{t("还没有记录")}</div>
        ) : (
          ledger.map((r, idx) => (
            <div key={idx} className={"flex py-3 text-[12.5px] " + (r.credit > 0 ? "bg-neutral-50/60" : "")}>
              <span className="w-[62px] shrink-0 text-neutral-400">{r.d ? r.d.slice(5).replace("-", "/") : "—"}</span>
              <span className="flex-1 pr-2 leading-snug text-neutral-900">{r.label}</span>
              <span className={"w-[68px] text-right tabular-nums " + (r.credit > 0 ? "text-emerald-700" : "text-neutral-900")}>
                {r.credit > 0 ? `−${money(r.credit)}` : money(r.debit)}
              </span>
              <span className="w-[68px] text-right tabular-nums text-neutral-500">{money(r.bal)}</span>
            </div>
          ))
        )}
      </div>
    )
  }

  return (
    <div className="pt-3">
      <div className="text-[17px] font-semibold text-neutral-900">{t("缴费")}</div>

      {multi && (
        <div className="-mx-5 mt-2 flex gap-2 overflow-x-auto px-5">
          <button
            type="button"
            onClick={() => setAll(true)}
            className={
              "shrink-0 rounded-full px-3 py-1.5 text-[12.5px] " +
              (all ? "bg-neutral-900 text-white" : "bg-white text-neutral-600 ring-1 ring-neutral-200")
            }
          >
            {t("全部")}
          </button>
          {kids.map((k) => (
            <button
              key={k.id}
              type="button"
              onClick={() => setAll(false)}
              className={
                "shrink-0 rounded-full px-3 py-1.5 text-[12.5px] " +
                (!all && kid?.id === k.id ? "bg-neutral-900 text-white" : "bg-white text-neutral-600 ring-1 ring-neutral-200")
              }
            >
              {shortName(k.name)}
            </button>
          ))}
        </div>
      )}

      <div className="mt-3 rounded-2xl bg-white p-4 ring-1 ring-neutral-200/70">
        <div className="text-[12px] text-neutral-500">{t("还没付")}</div>
        <div className="mt-1 text-[28px] font-bold tracking-tight text-neutral-900">RM {money(dueTotal)}</div>
      </div>

      {loading || busy ? (
        <div className="mt-4 space-y-3">
          {[1, 2, 3].map((i) => <div key={i} className="h-16 animate-pulse rounded-xl bg-neutral-200/50" />)}
        </div>
      ) : error ? (
        <div className="pt-6 text-[13px] text-neutral-500">{error}</div>
      ) : shown.length === 0 ? (
        <div className="py-12 text-center text-[13px] text-neutral-400">{t("还没有账单")}</div>
      ) : (
        <div className="mt-2 divide-y divide-neutral-100">
          {shown.map((i) => {
            const paid = paidBy[i.id] || 0
            const due = Math.max(0, Number(i.totalAmount || 0) - paid)
            const st =
              i.status === "paid" ? t("已付款") : i.status === "partially_paid" ? t("部分付款") : t("待付款")
            return (
              <button
                key={i.id}
                type="button"
                onClick={() => setDetail(i)}
                className="block w-full py-3.5 text-left active:bg-neutral-50"
              >
                <div className="flex items-baseline justify-between">
                  <div className="text-[13.5px] font-medium text-neutral-900">
                    {all && multi ? `${nameOf[i.studentId]} · ` : ""}{i.period || "—"}
                  </div>
                  <div className={"text-[12px] " + (i.status === "paid" ? "text-emerald-700" : "text-amber-700")}>{st}</div>
                </div>
                <div className="mt-1 flex items-baseline justify-between">
                  <div className="text-[11.5px] text-neutral-500">
                    {i.invoiceNumber} · {t("到期")} {String(i.dueDate || "").slice(5).replace("-", "/") || "—"}
                  </div>
                  <div className="text-[13px] tabular-nums text-neutral-900">RM {money(Number(i.totalAmount || 0))}</div>
                </div>
                {paid > 0 && due > 0 && (
                  <div className="mt-0.5 text-right text-[11.5px] text-neutral-500">
                    {t("已付")} {money(paid)} · {t("还欠")} {money(due)}
                  </div>
                )}
              </button>
            )
          })}
        </div>
      )}

      <button
        type="button"
        onClick={() => setStatement(true)}
        className="mt-6 flex w-full items-center justify-center gap-2 rounded-2xl bg-neutral-900 py-3 text-[13.5px] font-medium text-white active:bg-neutral-800"
      >
        <Receipt className="h-4 w-4" /> {t("对账单")}
      </button>
    </div>
  )
}
