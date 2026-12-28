"use client"

import React, { useEffect, useMemo, useState } from "react"
import { ChevronLeft, Download, Loader2, Receipt, Search, X } from "lucide-react"
import { toast } from "sonner"
import { useParentChild } from "@/hooks/useParentChild"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { fetchAllPaged } from "@/lib/paged-client"
import { useLanguage } from "@/contexts/language-context"

/**
 * 家长缴费页（2026-12-05 建 / 2026-12-06 加搜索筛选与详情页签）
 *
 * 列表：还没付金额 + 搜索（票号/月份/学生）+ 状态筛选（全部/待付款/已付款）+ 按月一张一张。
 * 详情：Details / Transactions 两个页签。Details 有 Reference、学生、学号、班级、账单日、到期日、
 *       更新时间、状态、明细表（#/项目/金额）、合计、Balance(Due)、条款。
 * 对账单：日期 / 项目 / 金额 / 余额。
 * 余额算法见 skill pjpc-parent-portal：每笔收款只抵到该票剩余，多付不重复减。
 */

type Item = { name: string; amount: number; quantity?: number; unitPrice?: number }

type Inv = {
  id: string
  invoiceNumber: string
  studentId: string
  studentNumber?: string
  period?: string
  issueDate?: string
  dueDate?: string
  updated?: string
  totalAmount?: number
  status?: string
  notes?: string
  items?: Item[]
}

type Pay = { id: string; invoiceId?: string; amount?: number; date?: string; voucher_no?: string }

type Tx = {
  id: string
  date: string
  amount: number
  method: string
  voucher_no: string
  status: string
  notes: string
  updated: string
  reference: string
  proofId: string
  receipt: { id: string; receiptNumber: string; totalAmount: number; receipt_date: string; status: string } | null
}

/** 门户里的下载必须带 Authorization：<a href> 不会带 token，点下去只会拿到「请先登录」 */
function authToken(): string {
  try {
    const raw = localStorage.getItem("pocketbase_auth")
    if (!raw) return ""
    const p = JSON.parse(raw)
    return String(p?.token || p?.model?.token || "")
  } catch {
    return ""
  }
}

const money = (n: number) =>
  n.toLocaleString("en-MY", { minimumFractionDigits: 2, maximumFractionDigits: 2 })

const shortName = (n?: string) => {
  const raw = String(n || "").trim()
  const han = raw.replace(/[^\u4e00-\u9fa5]/g, "")
  if (han) return han.slice(-2)
  return raw.split(/\s+/)[0]?.slice(0, 6) || ""
}

const dmy = (v?: string) => {
  const s = String(v || "").slice(0, 10)
  if (!s) return "—"
  return `${s.slice(8, 10)}/${s.slice(5, 7)}/${s.slice(0, 4)}`
}

function ProofImage({ submissionId, className }: { submissionId: string; className?: string }) {
  const [src, setSrc] = useState("")
  useEffect(() => {
    let alive = true
    let objectUrl = ""
    ;(async () => {
      try {
        const res = await fetch(`/api/parent-payments/proof?id=${encodeURIComponent(submissionId)}`, {
          headers: { Authorization: "Bearer " + authToken() },
          cache: "no-store",
        })
        if (!res.ok) return
        const blob = await res.blob()
        if (!alive) return
        objectUrl = URL.createObjectURL(blob)
        setSrc(objectUrl)
      } catch { /* 拿不到就留空占位 */ }
    })()
    return () => {
      alive = false
      if (objectUrl) URL.revokeObjectURL(objectUrl)
    }
  }, [submissionId])
  if (!src) return <div className={"animate-pulse rounded-lg bg-neutral-100 " + (className || "h-[72px] w-[54px]")} />
  return <img src={src} alt="" className={"rounded-lg object-cover ring-1 ring-neutral-200 " + (className || "h-[72px] w-[54px]")} />
}

export default function ParentPaymentsPage() {
  const { kids, kid, multi, loading, error, select } = useParentChild()
  const { t } = useLanguage()
  const [all, setAll] = useState(false)
  const [invoices, setInvoices] = useState<Inv[]>([])
  const [pays, setPays] = useState<Pay[]>([])
  const [busy, setBusy] = useState(true)
  const [statement, setStatement] = useState(false)
  const [detail, setDetail] = useState<Inv | null>(null)
  const [tab, setTab] = useState<"details" | "transactions">("details")
  const [downloading, setDownloading] = useState("")
  const [tx, setTx] = useState<Tx[]>([])
  const [txBusy, setTxBusy] = useState(false)

  /** 账单 PDF：必须 fetch + blob，<a href> 点下去只会显示「请先登录」 */
  const downloadInvoice = async (inv: Inv) => {
    setDownloading(`i:${inv.id}`)
    try {
      const res = await fetch(`/api/parent/invoice/pdf?id=${encodeURIComponent(inv.id)}`, {
        headers: { Authorization: "Bearer " + authToken() },
        cache: "no-store",
      })
      if (!res.ok) {
        const d = await res.json().catch(() => ({}))
        throw new Error(d?.error || `下载失败（${res.status}）`)
      }
      const blob = await res.blob()
      const url = URL.createObjectURL(blob)
      const a = document.createElement("a")
      a.href = url
      a.download = `${inv.invoiceNumber || "Invoice"}.pdf`
      document.body.appendChild(a)
      a.click()
      a.remove()
      setTimeout(() => URL.revokeObjectURL(url), 4000)
    } catch (e: any) {
      toast.error(String(e?.message || e))
    } finally {
      setDownloading("")
    }
  }
  const downloadReceipt = async (receipt: NonNullable<Tx["receipt"]>) => {
    setDownloading(`r:${receipt.id}`)
    try {
      const res = await fetch(`/api/parent/receipt/pdf?id=${encodeURIComponent(receipt.id)}`, {
        headers: { Authorization: "Bearer " + authToken() },
        cache: "no-store",
      })
      if (!res.ok) {
        const d = await res.json().catch(() => ({}))
        throw new Error(d?.error || `下载失败（${res.status}）`)
      }
      const blob = await res.blob()
      const url = URL.createObjectURL(blob)
      const a = document.createElement("a")
      a.href = url
      a.download = `${receipt.receiptNumber || "Receipt"}.pdf`
      document.body.appendChild(a)
      a.click()
      a.remove()
      setTimeout(() => URL.revokeObjectURL(url), 4000)
    } catch (e: any) {
      toast.error(String(e?.message || e))
    } finally {
      setDownloading("")
    }
  }
  const [q, setQ] = useState("")
  const [statusFilter, setStatusFilter] = useState<"all" | "unpaid" | "paid">("all")
  /** 年份筛选："" = 全部。账单跨年就一坨，用下拉选年，底下按月分段 */
  const [year, setYear] = useState("")
  const [profile, setProfile] = useState<{ class_name?: string; student_id?: string } | null>(null)
  const [pdfBusy, setPdfBusy] = useState(false)
  const [subs, setSubs] = useState<any[]>([])
  const [claim, setClaim] = useState<Inv | null>(null)
  const [cAmount, setCAmount] = useState("")
  const [cDate, setCDate] = useState(() => new Date(Date.now() + 8 * 3600 * 1000).toISOString().slice(0, 10))
  const [cMethod, setCMethod] = useState("Bank Transfer")
  const [cRef, setCRef] = useState("")
  const [cNote, setCNote] = useState("")
  const [cFile, setCFile] = useState<File | null>(null)
  const [cBusy, setCBusy] = useState(false)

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
          // ⚠️ 必须把 OR 链括号包起来再 &&：写成 a||b&&c 时 PB 会当成 a || (b && c)，
          //    a 那一张票的软删除付款会漏进来 → 家长看到「还欠 0」（2026-12-06 实测）。
          const f = "(" + list.map((i) => `invoiceId='${i.id}'`).join("||") + ")"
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

  const loadSubs = React.useCallback(async () => {
    try {
      const r = await fetch("/api/parent/payment-submit")
      const d = await r.json()
      if (r.ok && d?.success) setSubs(Array.isArray(d.rows) ? d.rows : [])
    } catch { /* 拿不到就不显示待审标记 */ }
  }, [])

  useEffect(() => { loadSubs() }, [loadSubs, key])

  const pendingByInvoice = useMemo(() => {
    const m: Record<string, any> = {}
    for (const s of subs) {
      if (s.status === "pending" && s.invoiceId) m[s.invoiceId] = s
    }
    return m
  }, [subs])

  // 详情要显示学号/班级：家长 token 读不到 students，走服务端代取
  useEffect(() => {
    if (!detail) return
    let alive = true
    ;(async () => {
      try {
        const r = await fetch(`/api/parent/student?id=${encodeURIComponent(detail.studentId)}`)
        const d = await r.json()
        if (alive && d?.success) {
          setProfile({ class_name: d.student?.class_name || "", student_id: d.student?.student_id || "" })
        }
      } catch { /* 拿不到就不显示，不影响账单本身 */ }
    })()
    return () => { alive = false }
  }, [detail])

  useEffect(() => {
    if (!detail) return
    let alive = true
    setTxBusy(true)
    ;(async () => {
      try {
        const r = await fetch(`/api/parent/invoice/transactions?id=${encodeURIComponent(detail.id)}`, { cache: "no-store" })
        const d = await r.json()
        if (alive && d?.success) setTx(Array.isArray(d.rows) ? d.rows : [])
      } catch { if (alive) setTx([]) } finally { if (alive) setTxBusy(false) }
    })()
    return () => { alive = false }
  }, [detail?.id])

  const detailReceipts = useMemo(
    () => tx.flatMap((x) => (x.receipt ? [x.receipt] : [])),
    [tx]
  )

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

  const years = useMemo(
    () => Array.from(new Set(invoices.map((i) => String(i.period || "").slice(0, 4)).filter(Boolean))).sort().reverse(),
    [invoices]
  )

  const shown = useMemo(() => {
    const kw = q.trim().toLowerCase()
    return invoices.filter((i) => {
      const paid = paidBy[i.id] || 0
      const due = Number(i.totalAmount || 0) - paid
      if (year && String(i.period || "").slice(0, 4) !== year) return false
      if (statusFilter === "unpaid" && due <= 0) return false
      if (statusFilter === "paid" && due > 0) return false
      if (!kw) return true
      return [i.invoiceNumber, i.period, nameOf[i.studentId], i.studentNumber]
        .join(" ")
        .toLowerCase()
        .includes(kw)
    })
  }, [invoices, paidBy, q, statusFilter, nameOf, year])

  /** 按账期分组：同一个月的一起，月份倒序（账单多了不按月分，一屏全是票号） */
  const groups = useMemo(() => {
    const m: Record<string, Inv[]> = {}
    for (const i of shown) {
      const k = String(i.period || "—")
      ;(m[k] = m[k] || []).push(i)
    }
    return Object.entries(m).sort((a, b) => (a[0] < b[0] ? 1 : a[0] > b[0] ? -1 : 0))
  }, [shown])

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

  /* ---------------- 上传转账凭证 ---------------- */
  if (claim) {
    const total = Number(claim.totalAmount || 0)
    const paid = paidBy[claim.id] || 0
    const due = Math.max(0, total - paid)

    const submit = async () => {
      if (!cFile) { toast.error(t("请上传转账截图")); return }
      if (!(Number(cAmount) > 0)) { toast.error(t("金额要大于 0")); return }
      setCBusy(true)
      try {
        const fd = new FormData()
        fd.set("invoiceId", claim.id)
        fd.set("amount", String(Number(cAmount)))
        fd.set("paidDate", cDate)
        fd.set("method", cMethod)
        fd.set("reference", cRef)
        fd.set("note", cNote)
        fd.set("proof", cFile)
        const res = await fetch("/api/parent/payment-submit", { method: "POST", body: fd })
        const d = await res.json().catch(() => null)
        if (!res.ok || !d?.success) throw new Error(d?.error || t("提交失败"))
        toast.success(t("已提交，等中心核对"))
        await loadSubs()
        setClaim(null); setCFile(null); setCRef(""); setCNote("")
      } catch (e: any) {
        toast.error(String(e?.message || e))
      } finally {
        setCBusy(false)
      }
    }

    return (
      <div className="pt-3">
        <button
          type="button"
          onClick={() => setClaim(null)}
          className="mb-3 flex items-center gap-1 text-[13px] text-neutral-500"
        >
          <ChevronLeft className="h-4 w-4" /> {t("返回")}
        </button>

        <div className="text-[17px] font-semibold text-neutral-900">{t("上传转账凭证")}</div>
        <div className="mt-1 text-[12px] text-neutral-500">
          {claim.period || ""} · {claim.invoiceNumber} · {t("还欠")} RM {money(due)}
        </div>

        <div className="mt-4 space-y-3">
          <div>
            <div className="text-[12px] text-neutral-400">{t("转了多少钱")}</div>
            <input
              value={cAmount}
              onChange={(e) => setCAmount(e.target.value)}
              inputMode="decimal"
              className="mt-1 w-full rounded-xl border border-neutral-200 px-3 py-2.5 text-[14px] outline-none focus:border-neutral-900"
            />
          </div>

          <div>
            <div className="text-[12px] text-neutral-400">{t("转账日期")}</div>
            <input
              type="date"
              value={cDate}
              onChange={(e) => setCDate(e.target.value)}
              className="mt-1 w-full rounded-xl border border-neutral-200 px-3 py-2.5 text-[14px] outline-none focus:border-neutral-900"
            />
          </div>

          <div>
            <div className="text-[12px] text-neutral-400">{t("付款方式")}</div>
            <div className="mt-1 flex flex-wrap gap-2">
              {["Bank Transfer", "Touch n Go", "DuitNow QR", "Cash", "Other"].map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setCMethod(m)}
                  className={
                    "rounded-full px-3 py-1.5 text-[12px] " +
                    (cMethod === m ? "bg-neutral-900 text-white" : "bg-white text-neutral-600 ring-1 ring-neutral-200")
                  }
                >
                  {m}
                </button>
              ))}
            </div>
          </div>

          <div>
            <div className="text-[12px] text-neutral-400">{t("参考号 / 备注")}</div>
            <input
              value={cRef}
              onChange={(e) => setCRef(e.target.value)}
              placeholder={t("银行参考号，可不填")}
              className="mt-1 w-full rounded-xl border border-neutral-200 px-3 py-2.5 text-[14px] outline-none focus:border-neutral-900"
            />
            <input
              value={cNote}
              onChange={(e) => setCNote(e.target.value)}
              placeholder={t("想跟中心说的话，可不填")}
              className="mt-2 w-full rounded-xl border border-neutral-200 px-3 py-2.5 text-[14px] outline-none focus:border-neutral-900"
            />
          </div>

          <div>
            <div className="text-[12px] text-neutral-400">{t("转账截图")}</div>
            <label className="mt-1 flex cursor-pointer items-center justify-between rounded-xl border border-dashed border-neutral-300 px-3 py-3 text-[13px] text-neutral-500">
              <span className="truncate">{cFile ? cFile.name : t("点这里选截图或拍照")}</span>
              <input
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => setCFile(e.target.files?.[0] || null)}
              />
            </label>
          </div>

          <button
            type="button"
            disabled={cBusy}
            onClick={submit}
            className="flex w-full items-center justify-center gap-2 rounded-2xl bg-neutral-900 py-3 text-[14px] font-medium text-white disabled:opacity-50"
          >
            {cBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
            {t("提交给中心核对")}
          </button>
          <div className="text-center text-[11px] text-neutral-400">{t("中心核对后才会算已付，账单会变已付款。")}</div>
        </div>
      </div>
    )
  }

  /* ---------------- 账单详情 ---------------- */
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
        <button
          type="button"
          onClick={() => { setDetail(null); setTab("details"); setProfile(null) }}
          className="mb-3 flex items-center gap-1 text-[13px] text-neutral-500"
        >
          <ChevronLeft className="h-4 w-4" /> {t("返回")}
        </button>

        <div className="text-[17px] font-semibold text-neutral-900">{t("账单详情")}</div>
        <div className="mt-1 text-[12px] text-neutral-500">
          {detail.period || ""} · {detail.invoiceNumber}
        </div>

        <div className="mt-2 flex gap-4 border-b border-neutral-200 text-[13px]">
          {([["details", t("明细")], ["transactions", t("收款记录")]] as const).map(([k, label]) => (
            <button
              key={k}
              type="button"
              onClick={() => setTab(k)}
              className={
                "-mb-px border-b-2 pb-2 " +
                (tab === k ? "border-neutral-900 font-medium text-neutral-900" : "border-transparent text-neutral-400")
              }
            >
              {label}
            </button>
          ))}
        </div>

        {tab === "details" ? (
          <>
            <div className="mb-3 mt-3 flex gap-2">
              <button
                type="button"
                onClick={() => downloadInvoice(detail)}
                disabled={!!downloading}
                className="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-neutral-900 py-2.5 text-[13px] font-medium text-white disabled:opacity-60"
              >
                {downloading === `i:${detail.id}` ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
                {downloading === `i:${detail.id}` ? t("下载中...") : t("下载 Invoice")}
              </button>
              <a
                href={`/parent/messages?invoice=${encodeURIComponent(detail.invoiceNumber)}`}
                className="flex flex-1 items-center justify-center rounded-xl border border-neutral-200 py-2.5 text-[13px] font-medium text-neutral-700"
              >
                {t("发送消息")}
              </a>
            </div>
            <div className="mt-4 space-y-1.5 text-[12.5px]">
              <div className="flex justify-between gap-3"><span className="shrink-0 text-neutral-400">{t("Reference")}</span><span className="truncate text-neutral-900">{detail.invoiceNumber}</span></div>
              <div className="flex justify-between gap-3"><span className="shrink-0 text-neutral-400">{t("学生")}</span><span className="truncate text-neutral-900">{kids.find((x) => x.id === detail.studentId)?.name || nameOf[detail.studentId] || ""}</span></div>
              <div className="flex justify-between gap-3"><span className="shrink-0 text-neutral-400">{t("学号")}</span><span className="truncate text-neutral-900">{profile?.student_id || detail.studentNumber || "—"}</span></div>
              <div className="flex justify-between gap-3"><span className="shrink-0 text-neutral-400">{t("班级")}</span><span className="truncate text-neutral-900">{profile?.class_name || "—"}</span></div>
              <div className="flex justify-between gap-3"><span className="shrink-0 text-neutral-400">{t("账单日期")}</span><span className="text-neutral-900">{dmy(detail.issueDate)}</span></div>
              <div className="flex justify-between gap-3"><span className="shrink-0 text-neutral-400">{t("到期")}</span><span className="text-neutral-900">{dmy(detail.dueDate)}</span></div>
              <div className="flex justify-between gap-3"><span className="shrink-0 text-neutral-400">{t("更新")}</span><span className="text-neutral-900">{dmy(detail.updated)}</span></div>
              <div className="flex justify-between gap-3"><span className="shrink-0 text-neutral-400">{t("状态")}</span><span className={detail.status === "paid" ? "text-emerald-700" : "text-amber-700"}>{statusText}</span></div>
            </div>

            <div className="mt-5 flex border-b border-neutral-200 pb-2 text-[11px] text-neutral-400">
              <span className="w-6 shrink-0">#</span>
              <span className="flex-1">{t("项目")}</span>
              <span className="w-[78px] text-right">{t("金额")} (RM)</span>
            </div>
            {items.map((it, idx) => (
              <div key={idx} className="flex items-baseline py-2.5 text-[13px]">
                <span className="w-6 shrink-0 text-neutral-400">{idx + 1}</span>
                <span className="min-w-0 flex-1 pr-3 text-neutral-900">
                  {it.name}
                  {Number(it.quantity || 1) > 1 ? ` × ${it.quantity}` : ""}
                </span>
                <span className={"w-[78px] shrink-0 text-right tabular-nums " + (Number(it.amount) < 0 ? "text-emerald-700" : "text-neutral-900")}>
                  {Number(it.amount) < 0 ? `−${money(Math.abs(Number(it.amount)))}` : money(Number(it.amount))}
                </span>
              </div>
            ))}

            <div className="mt-1 flex justify-between border-t border-neutral-200 py-3 text-[13.5px]">
              <span className="text-neutral-600">{t("合计")}</span>
              <span className="font-medium tabular-nums text-neutral-900">RM {money(total)}</span>
            </div>
            <div className="flex justify-between py-1 text-[14px]">
              <span className="text-neutral-600">{t("Balance (Due)")}</span>
              <span className={"font-semibold tabular-nums " + (due > 0 ? "text-neutral-900" : "text-emerald-700")}>RM {money(due)}</span>
            </div>

            {detailReceipts.length > 0 && (
              <div className="mt-2 space-y-2">
                {detailReceipts.map((r) => (
                  <button
                    key={r.id}
                    type="button"
                    onClick={() => downloadReceipt(r)}
                    disabled={!!downloading}
                    className="flex w-full items-center justify-center gap-2 rounded-xl border border-neutral-200 bg-white py-2.5 text-[13px] font-medium text-neutral-900 disabled:opacity-50"
                  >
                    {downloading === `r:${r.id}` ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
                    {downloading === `r:${r.id}` ? t("下载中...") : `${t("下载 Receipt")} · ${r.receiptNumber}`}
                  </button>
                ))}
              </div>
            )}

            {pendingByInvoice[detail.id] ? (
              <div className="mt-3 rounded-xl bg-amber-50 px-3 py-2.5 text-[12px] leading-relaxed text-amber-800">
                {t("已提交转账凭证，等中心核对。核对通过后这张账单会变已付款。")}
                {pendingByInvoice[detail.id].reference ? ` · ${pendingByInvoice[detail.id].reference}` : ""}
              </div>
            ) : due > 0 ? (
              <button
                type="button"
                onClick={() => {
                  setClaim(detail)
                  setCAmount(String(due))
                  setCDate(new Date(Date.now() + 8 * 3600 * 1000).toISOString().slice(0, 10))
                  setCMethod("Bank Transfer")
                  setCRef("")
                  setCNote("")
                  setCFile(null)
                }}
                className="mt-3 w-full rounded-2xl bg-neutral-900 py-3 text-[13.5px] font-medium text-white"
              >
                {t("我已转账，上传凭证")}
              </button>
            ) : null}

            <div className="mt-5 text-[11.5px] font-medium text-neutral-400">{t("条款")}</div>
            <div className="mt-1 space-y-1 text-[11.5px] leading-relaxed text-neutral-500">
              <div>1. {t("学费必须在每月 7 日之前缴付。")}</div>
              <div>2. {t("因病、假期或其他任何原因缺席，均不延期缴费。")}</div>
              <div>3. {t("已缴费用不可退款、不可转让。")}</div>
            </div>

            {detail.notes ? <div className="mt-3 text-[12px] text-neutral-500">{detail.notes}</div> : null}
          </>
        ) : (
          <>
            <div className="mt-4 text-[12px] font-medium text-neutral-400">{t("Transactions")}</div>
            {txBusy ? (
              <div className="mt-3 space-y-2">
                {[1, 2].map((i) => <div key={i} className="h-32 animate-pulse rounded-2xl bg-neutral-200/40" />)}
              </div>
            ) : tx.length === 0 ? (
              <div className="py-10 text-center text-[13px] text-neutral-400">{t("还没有记录")}</div>
            ) : (
              <div className="mt-1 space-y-3">
                {tx.map((x) => (
                  <div key={x.id} className="rounded-2xl bg-white p-4 ring-1 ring-neutral-200/70">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="text-[11px] text-neutral-400">{t("付款方式")}</div>
                        <div className="mt-0.5 truncate text-[13px] font-medium text-neutral-900">{x.method || "—"}</div>
                      </div>
                      <div className="shrink-0 text-right">
                        <div className="text-[11px] text-neutral-400">{t("金额")}</div>
                        <div className="mt-0.5 text-[16px] font-semibold tabular-nums text-neutral-900">RM {money(x.amount)}</div>
                      </div>
                    </div>
                    <div className="mt-3 space-y-1 text-[12px]">
                      <div className="flex justify-between gap-3"><span className="text-neutral-400">{t("交易编号")}</span><span className="truncate font-mono text-[11px] text-neutral-700">{x.voucher_no || x.id}</span></div>
                      <div className="flex justify-between gap-3"><span className="text-neutral-400">{t("付款日期")}</span><span className="text-neutral-700">{dmy(x.date)}</span></div>
                      <div className="flex justify-between gap-3"><span className="text-neutral-400">{t("更新")}</span><span className="text-neutral-700">{dmy(x.updated)}</span></div>
                      <div className="flex justify-between gap-3"><span className="text-neutral-400">{t("状态")}</span><span className="text-emerald-700">{x.status === "completed" ? t("已完成") : x.status}</span></div>
                    </div>
                    {x.proofId ? (
                      <div className="mt-3 flex items-center gap-3">
                        <ProofImage submissionId={x.proofId} className="h-16 w-12 shrink-0" />
                        <div className="min-w-0 flex-1 text-[11.5px] text-neutral-400">
                          {t("转账凭证")}
                          {x.reference ? <div className="mt-0.5 truncate text-neutral-500">{x.reference}</div> : null}
                        </div>
                      </div>
                    ) : null}
                  </div>
                ))}
              </div>
            )}
          </>
        )}
      </div>
    )
  }

  /* ---------------- 对账单 ---------------- */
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

        <button
          type="button"
          disabled={pdfBusy}
          onClick={async () => {
            setPdfBusy(true)
            try {
              const res = await fetch(`/api/parent/statement/pdf?ids=${encodeURIComponent(ids.join(","))}`)
              if (!res.ok) throw new Error("fail")
              const blob = await res.blob()
              const url = URL.createObjectURL(blob)
              const a = document.createElement("a")
              a.href = url
              a.download = `PJPC-Statement-${new Date().toISOString().slice(0, 10)}.pdf`
              document.body.appendChild(a)
              a.click()
              a.remove()
              URL.revokeObjectURL(url)
            } catch {
              toast.error(t("下载失败"))
            } finally {
              setPdfBusy(false)
            }
          }}
          className="mt-6 flex w-full items-center justify-center gap-2 rounded-2xl border border-neutral-900 py-3 text-[13.5px] font-medium text-neutral-900 active:bg-neutral-50 disabled:opacity-50"
        >
          {pdfBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
          {t("下载 PDF")}
        </button>
      </div>
    )
  }

  /* ---------------- 列表 ---------------- */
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
              onClick={() => { setAll(false); select(k.id) }}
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

      <div className="mt-3 flex items-center gap-2 rounded-xl bg-white px-3 py-2 ring-1 ring-neutral-200">
        <Search className="h-4 w-4 shrink-0 text-neutral-400" />
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder={t("搜索票号 / 月份 / 学生")}
          className="min-w-0 flex-1 bg-transparent text-[13px] text-neutral-900 outline-none placeholder:text-neutral-400"
        />
        {q && (
          <button type="button" onClick={() => setQ("")} aria-label={t("清除")}>
            <X className="h-3.5 w-3.5 text-neutral-400" />
          </button>
        )}
      </div>

      <div className="mt-2 flex gap-2">
        {([["all", t("全部")], ["unpaid", t("待付款")], ["paid", t("已付款")]] as const).map(([k, label]) => (
          <button
            key={k}
            type="button"
            onClick={() => setStatusFilter(k)}
            className={
              "rounded-full px-3 py-1.5 text-[12px] " +
              (statusFilter === k ? "bg-neutral-900 text-white" : "bg-white text-neutral-600 ring-1 ring-neutral-200")
            }
          >
            {label}
          </button>
        ))}
      </div>

      {/* 年份下拉左右各一条线夹住，跟上下内容分开；线用 neutral-300，100 太浅看不见 */}
      {years.length > 0 && (
        <div className="mt-3 flex items-center gap-3">
          <div className="h-px flex-1 bg-neutral-300" />
          <Select value={year || "all"} onValueChange={(v) => setYear(v === "all" ? "" : v)}>
            <SelectTrigger className="h-8 w-auto min-w-[7rem] border-neutral-300 px-2.5 text-[12.5px]">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">{t("全部年份")}</SelectItem>
              {years.map((y) => (
                <SelectItem key={y} value={y}>{`${y} 年`}</SelectItem>
              ))}
            </SelectContent>
          </Select>
          <div className="h-px flex-1 bg-neutral-300" />
        </div>
      )}

      {loading || busy ? (
        <div className="mt-4 space-y-3">
          {[1, 2, 3].map((i) => <div key={i} className="h-16 animate-pulse rounded-xl bg-neutral-200/50" />)}
        </div>
      ) : error ? (
        <div className="pt-6 text-[13px] text-neutral-500">{error}</div>
      ) : shown.length === 0 ? (
        <div className="py-12 text-center text-[13px] text-neutral-400">
          {invoices.length === 0 ? t("还没有账单") : t("没有符合的记录")}
        </div>
      ) : (
        groups.map(([period, list]) => (
          <div key={period} className="mt-4">
            <div className="text-[12px] font-medium text-neutral-400">
              {/^\d{4}-\d{2}$/.test(period) ? `${period.slice(0, 4)} 年 ${Number(period.slice(5))} 月` : period}
            </div>
            <div className="mt-1 divide-y divide-neutral-100">
              {list.map((i) => {
                const paid = paidBy[i.id] || 0
                const due = Math.max(0, Number(i.totalAmount || 0) - paid)
                const st = i.status === "paid" ? t("已付款") : i.status === "partially_paid" ? t("部分付款") : t("待付款")
                return (
                  <button
                    key={i.id}
                    type="button"
                    onClick={() => { setDetail(i); setTab("details") }}
                    className="block w-full py-3.5 text-left active:bg-neutral-50"
                  >
                    <div className="flex items-baseline justify-between gap-2">
                      <div className="truncate text-[12.5px] text-neutral-500">
                        {kids.find((x) => x.id === i.studentId)?.name || ""}
                      </div>
                      <div className="flex shrink-0 items-center gap-1.5">
                        {pendingByInvoice[i.id] && (
                          <span className="rounded bg-amber-50 px-1.5 py-0.5 text-[10.5px] text-amber-700">{t("待核对")}</span>
                        )}
                        <span className={"text-[12px] " + (i.status === "paid" ? "text-emerald-700" : "text-amber-700")}>{st}</span>
                      </div>
                    </div>
                    <div className="mt-0.5 flex items-baseline justify-between">
                      <div className="text-[13px] text-neutral-500">{i.invoiceNumber}</div>
                      <div className="text-[13px] tabular-nums text-neutral-900">RM {money(Number(i.totalAmount || 0))}</div>
                    </div>
                    <div className="mt-0.5 flex items-baseline justify-between text-[11.5px] text-neutral-500">
                      <span>{i.dueDate ? `${t("到期")} ${dmy(i.dueDate)}` : ""}</span>
                      <span>{paid > 0 && due > 0 ? `${t("已付")} ${money(paid)} · ${t("还欠")} ${money(due)}` : ""}</span>
                    </div>
                  </button>
                )
              })}
            </div>
          </div>
        ))
      )}

      <button
        type="button"
        onClick={() => setStatement(true)}
        className="mt-6 flex w-full items-center justify-center gap-2 rounded-2xl border border-neutral-900 py-3 text-[13.5px] font-medium text-neutral-900 active:bg-neutral-50"
      >
        <Receipt className="h-4 w-4" /> {t("对账单")}
      </button>
    </div>
  )
}
