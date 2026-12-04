"use client"

import React, { useEffect, useMemo, useState } from "react"
import { useParentPortal } from "@/hooks/useParentPortal"
import { fetchAllPaged } from "@/lib/paged-client"
import { ChevronLeft, Receipt } from "lucide-react"
import { useLanguage } from "@/contexts/language-context";

/**
 * 家长缴费页（2026-12-05 简化）
 *
 * 以前：卡片列表，一张票一堆按钮，家长看不出「我现在到底欠多少」。
 * 现在：上面一个数（本月待付）→ 下面按月一张一张 → 底部「对账单」按日期排成一本账，
 * 每行 日期 / 项目 / 金额 / 余额，跟家长手上那份 PDF 对得上。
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
}

type Pay = { id: string; invoiceId?: string; amount?: number; date?: string; voucher_no?: string }

const money = (n: number) =>
  n.toLocaleString("en-MY", { minimumFractionDigits: 2, maximumFractionDigits: 2 })

const STATUS: Record<string, string> = {
  paid: "已付款",
  partially_paid: "部分付款",
  issued: "待付款",
  overdue: "逾期",
}

export default function ParentPaymentsPage() {
  const { t } = useLanguage();
  const { children, loading, error } = useParentPortal()
  const [invoices, setInvoices] = useState<Inv[]>([])
  const [pays, setPays] = useState<Pay[]>([])
  const [busy, setBusy] = useState(true)
  const [statement, setStatement] = useState(false)

  const ids = children.map((c) => c.id)
  const key = ids.join(",")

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

  // 对账单：发票记借方、收款记贷方，按日期排，滚出余额。
  // 关键：一张票的「多付」金额已经体现在下期票的「上期多收抵扣」那一行里了，
  // 如果这里再按实收全额减一次，余额就会少算（Ivan 12 月会显示 814 而不是 882）。
  // 所以每笔收款只抵到该票剩余为止，超出部分在标签里注明「已抵下期」，金额不再重复减。
  const ledger = useMemo(() => {
    type Row = { d: string; label: string; debit: number; credit: number }
    const rows: Row[] = []
    const remaining: Record<string, number> = {}
    for (const i of invoices) remaining[i.id] = Number(i.totalAmount || 0)

    for (const i of invoices) {
      rows.push({
        d: String(i.issueDate || "").slice(0, 10),
        label: `${i.period || ""} · ${i.invoiceNumber}`,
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
      rows.push({
        d: String(p.date || "").slice(0, 10),
        label:
          `家长付款${p.voucher_no ? " · " + p.voucher_no : ""}` +
          (extra > 0.005 ? `（多付 ${money(extra)}，已抵下期）` : ""),
        debit: 0,
        credit: applied,
      })
    }

    rows.sort((a, b) => (a.d < b.d ? -1 : a.d > b.d ? 1 : a.credit > 0 ? 1 : -1))
    let bal = 0
    return rows.map((r) => { bal += r.debit - r.credit; return { ...r, bal } })
  }, [invoices, pays])

  if (loading || busy) {
    return (
      <div className="space-y-3 pt-6">
        <div className="h-20 animate-pulse rounded-2xl bg-neutral-200/60" />
        <div className="h-16 animate-pulse rounded-2xl bg-neutral-200/40" />
        <div className="h-16 animate-pulse rounded-2xl bg-neutral-200/40" />
      </div>
    )
  }

  if (error) return <div className="pt-6 text-[14px] text-neutral-600">{error}</div>

  if (statement) {
    return (
      <div className="pt-3">
        <button type="button" onClick={() => setStatement(false)} className="mb-3 flex items-center gap-1 text-[13px] text-neutral-500">
          <ChevronLeft className="h-4 w-4" /> {t("返回")}
        </button>
        <div className="text-[17px] font-semibold text-neutral-900">{t("对账单")}</div>
        <div className="mt-1 text-[12px] text-neutral-500">{children.map((c) => c.name).join("、")}</div>

        <div className="mt-4 flex border-b border-neutral-200 pb-2 text-[11px] text-neutral-400">
          <span className="w-[74px] shrink-0">{t("日期")}</span>
          <span className="flex-1">{t("项目")}</span>
          <span className="w-[70px] text-right">{t("金额")}</span>
          <span className="w-[70px] text-right">{t("余额")}</span>
        </div>

        {ledger.length === 0 ? (
          <div className="py-10 text-center text-[13px] text-neutral-400">{t("还没有记录")}</div>
        ) : (
          ledger.map((r, idx) => (
            <div key={idx} className={"flex py-3 text-[12.5px] " + (r.credit > 0 ? "bg-neutral-50/60" : "")}>
              <span className="w-[74px] shrink-0 text-neutral-400">{r.d ? r.d.slice(5).replace("-", "/") : "—"}</span>
              <span className="flex-1 pr-2 leading-snug text-neutral-900">{r.label}</span>
              <span className={"w-[70px] text-right tabular-nums " + (r.credit > 0 ? "text-emerald-700" : "text-neutral-900")}>
                {r.credit > 0 ? `−${money(r.credit)}` : money(r.debit)}
              </span>
              <span className="w-[70px] text-right tabular-nums text-neutral-500">{money(r.bal)}</span>
            </div>
          ))
        )}
      </div>
    )
  }

  return (
    <div className="pt-3">
      <div className="text-[17px] font-semibold text-neutral-900">{t("缴费")}</div>

      <div className="mt-3 rounded-2xl bg-white p-4 ring-1 ring-neutral-200/70">
        <div className="text-[12px] text-neutral-500">{t("还没付")}</div>
        <div className="mt-1 text-[28px] font-bold tracking-tight text-neutral-900">RM {money(dueTotal)}</div>
      </div>

      <div className="mt-4 divide-y divide-neutral-100">
        {invoices.length === 0 ? (
          <div className="py-10 text-center text-[13px] text-neutral-400">{t("还没有账单")}</div>
        ) : (
          invoices.map((i) => {
            const paid = paidBy[i.id] || 0
            const due = Math.max(0, Number(i.totalAmount || 0) - paid)
            const st = STATUS[i.status || ""] || i.status || ""
            return (
              <div key={i.id} className="py-3.5">
                <div className="flex items-baseline justify-between">
                  <div className="text-[13.5px] font-medium text-neutral-900">{i.period || "—"}</div>
                  <div className={"text-[12px] " + (i.status === "paid" ? "text-emerald-700" : "text-amber-700")}>{st}</div>
                </div>
                <div className="mt-1 flex items-baseline justify-between">
                  <div className="text-[11.5px] text-neutral-500">
                    {i.invoiceNumber} · {t("到期")} {String(i.dueDate || "").slice(5).replace("-", "/") || "—"}
                  </div>
                  <div className="text-[13px] tabular-nums text-neutral-900">
                    RM {money(Number(i.totalAmount || 0))}
                  </div>
                </div>
                {paid > 0 && due > 0 && (
                  <div className="mt-0.5 text-right text-[11.5px] text-neutral-500">
                    {t("已付")} {money(paid)} · {t("还欠")} {money(due)}
                  </div>
                )}
              </div>
            )
          })
        )}
      </div>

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
