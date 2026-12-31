"use client"

import { useState, useEffect, useCallback } from "react"
import { Card, CardContent } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { useLanguage } from "@/contexts/language-context";

type Kind = "invoice" | "salary"

interface Closing {
  id: string
  month: string
  kind: Kind
  status: "closed" | "reopened"
  summary: any
  details: any
  closed_at?: string
  reopened_at?: string
  reopen_reason?: string
}

const money = (n: any) =>
  `RM ${Number(n || 0).toLocaleString("en-MY", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`

const thisMonth = () => {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`
}

const PAGE_SIZE = 50

const statusText: Record<string, string> = {
  paid: "已付款",
  partially_paid: "部分付款",
  carried_forward: "已结转",
  issued: "已开具",
  sent: "已发送",
  draft: "草稿",
  pending: "待付款",
  overdue: "逾期",
  cancelled: "已取消",
}

export default function MonthlyClosing() {
  const { t } = useLanguage();
  const [kind, setKind] = useState<Kind>("invoice")
  const [month, setMonth] = useState<string>(thisMonth())
  const [preview, setPreview] = useState<any>(null)
  const [existing, setExisting] = useState<Closing | null>(null)
  const [closings, setClosings] = useState<Closing[]>([])
  const [loading, setLoading] = useState(false)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState("")
  const [visibleRows, setVisibleRows] = useState(PAGE_SIZE)

  const load = useCallback(async () => {
    setLoading(true)
    setMsg("")
    setVisibleRows(PAGE_SIZE)
    try {
      const r = await fetch(`/api/monthly-closings?month=${month}&kind=${kind}`, { cache: "no-store" })
      const d = await r.json()
      if (!d.success) throw new Error(d.error || "读取失败")
      setPreview(d.preview)
      setExisting(d.existing || null)
    } catch (e: any) {
      setMsg(`读取失败：${e.message}`)
    } finally {
      setLoading(false)
    }
  }, [month, kind])

  const loadList = useCallback(async () => {
    try {
      const d = await (await fetch("/api/monthly-closings?list=1", { cache: "no-store" })).json()
      setClosings(d.closings || [])
    } catch { /* 忽略 */ }
  }, [])

  useEffect(() => { load() }, [load])
  useEffect(() => { loadList() }, [loadList])

  const close = async () => {
    if (!confirm(`确定把 ${month} 的${kind === "invoice" ? "发票" : "薪资"}结账吗？\n结账后该月数据不能再改。`)) return
    setBusy(true); setMsg("")
    try {
      const r = await fetch("/api/monthly-closings", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ month, kind, action: "close" }),
      })
      const d = await r.json()
      if (!d.success) throw new Error(d.error || "结账失败")
      setMsg(d.alreadyClosed ? "这个月已经结过账了" : "已结账并存档")
      await load(); await loadList()
    } catch (e: any) {
      setMsg(`结账失败：${e.message}`)
    } finally { setBusy(false) }
  }

  const reopen = async () => {
    const reason = prompt(t("反结账原因（会留痕，必填）：")) || ""
    if (!reason.trim()) { if (reason !== null) alert(t("原因不能为空")); return }
    setBusy(true); setMsg("")
    try {
      const r = await fetch("/api/monthly-closings", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ month, kind, action: "reopen", reason }),
      })
      const d = await r.json()
      if (!d.success) throw new Error(d.error || "反结账失败")
      setMsg("已反结账，该月可以修改了")
      await load(); await loadList()
    } catch (e: any) {
      setMsg(`反结账失败：${e.message}`)
    } finally { setBusy(false) }
  }

  const printAll = () => {
    setVisibleRows(Number.MAX_SAFE_INTEGER)
    setTimeout(() => window.print(), 80)
  }

  // 已结账 → 显示存档快照；未结账 → 显示实时预览
  const view = existing || preview
  const s = view?.summary || {}
  const isClosed = !!existing
  const invoiceRows: any[] = view?.details?.invoices || []
  const salaryRows: any[] = view?.details?.records || []
  const shownInvoices = invoiceRows.slice(0, visibleRows)
  const shownSalaries = salaryRows.slice(0, visibleRows)
  const showMoreFooter = (total: number) => total > visibleRows && (
    <div className="no-print flex items-center justify-between gap-3 border-t px-3 py-2">
      <span className="text-xs text-muted-foreground">{t("已显示")} {Math.min(visibleRows, total)} / {total}</span>
      <Button size="sm" variant="outline" className="h-7 text-xs" onClick={() => setVisibleRows(v => v + PAGE_SIZE)}>
        {t("显示更多")}
      </Button>
    </div>
  )

  const box = (label: string, value: any, bad?: boolean) => (
    <div className="rounded-md border px-3 py-2">
      <div className="text-[11px] text-muted-foreground">{label}</div>
      <div className={`text-base font-semibold tabular-nums ${bad ? "text-red-600" : ""}`}>{value}</div>
    </div>
  )

  return (
    <div className="space-y-3">
      {/* 打印/导出成 PDF 时:隐藏侧边栏和顶栏，只留报表本身 */}
      <style>{`@media print {
        aside, nav, header, [data-sidebar] { display: none !important; }
        main { margin: 0 !important; padding: 0 !important; }
        .no-print { display: none !important; }
      }`}</style>
      {/* 顶部:类型 + 月份 */}
      <Card>
        <CardContent className="p-3 space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex rounded-md border overflow-hidden">
              <button
                onClick={() => setKind("invoice")}
                className={`px-3 py-1.5 text-sm ${kind === "invoice" ? "bg-slate-900 text-white" : "bg-white"}`}
              >{t("发票")}</button>
              <button
                onClick={() => setKind("salary")}
                className={`px-3 py-1.5 text-sm border-l ${kind === "salary" ? "bg-slate-900 text-white" : "bg-white"}`}
              >{t("薪资")}</button>
            </div>
            <input
              type="month" value={month} onChange={e => setMonth(e.target.value)}
              className="h-9 rounded-md border px-2 text-sm"
            />
            <Button variant="outline" size="sm" onClick={load} disabled={loading}>
              {loading ? "读取中…" : "重新计算"}
            </Button>
            <div className="flex-1" />
            {isClosed ? (
              <>
                <span className="text-xs text-muted-foreground">{t("已结账")}</span>
                <Button variant="outline" size="sm" onClick={reopen} disabled={busy}>{t("反结账")}</Button>
              </>
            ) : (
              <Button size="sm" onClick={close} disabled={busy || loading}>
                {busy ? "处理中…" : "生成月结"}
              </Button>
            )}
            <Button variant="outline" size="sm" onClick={printAll}>{t("打印 / 导出")}</Button>
          </div>

          {isClosed && (
            <div className="text-xs text-muted-foreground">
              {t("这个月已结账并存档（")}{String(existing?.closed_at || "").slice(0, 19).replace("T", " ")}{"）。"}
              {t("存档当时的数字")}{t("，不是现在的实时数据。")}
            </div>
          )}
          {msg && <div className="text-xs text-slate-700">{msg}</div>}
        </CardContent>
      </Card>

      {/* 加载中骨架（版式与汇总区一致，不跳动） */}
      {loading && !view && (
        <Card>
          <CardContent className="p-3 space-y-3">
            <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
              {Array.from({ length: 8 }).map((_, i) => (
                <div key={i} className="h-14 rounded-md border bg-muted/40" />
              ))}
            </div>
            <div className="space-y-2">
              {Array.from({ length: 3 }).map((_, i) => (
                <div key={i} className="h-6 rounded bg-muted/40" />
              ))}
            </div>
          </CardContent>
        </Card>
      )}

      {/* 汇总 */}
      {view && (
        <Card>
          <CardContent className="p-3 space-y-3">
            {kind === "invoice" ? (
              <>
                <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
                  {box("开票张数", `${s.invoiceCount ?? 0} 张`)}
                  {box("开票金额", money(s.invoiced))}
                  {box("已收（本月票据）", money(s.collected))}
                  {box("未收（本月票据）", money(s.outstanding), s.outstanding > 0)}
                  {box("本月实收现金", money(s.cashIn))}
                  {box("未付清发票", `${s.unpaidCount ?? 0} 张`)}
                  {box("上月结转未收", money(s.carriedForward), s.carriedForward > 0)}
                  {box("本月退款", money(s.refunded))}
                </div>

                {(view.details?.carriedInvoices || []).length > 0 && (
                  <details className="rounded-md border">
                    <summary className="cursor-pointer px-3 py-2 text-sm font-medium">
                      {t("上月结转未收明细（")}{view.details.carriedInvoices.length}{t(" 张 · 共 ")}{money(s.carriedForward)}{t("）")}
                    </summary>
                    <div className="overflow-x-auto border-t">
                      <table className="w-full text-xs">
                        <thead className="bg-slate-50">
                          <tr className="text-left">
                            <th className="px-3 py-2">{t("账期")}</th>
                            <th className="px-3 py-2">{t("发票号")}</th>
                            <th className="px-3 py-2">{t("学生")}</th>
                            <th className="px-3 py-2 text-right">{t("金额")}</th>
                            <th className="px-3 py-2 text-right">{t("已收")}</th>
                            <th className="px-3 py-2 text-right">{t("未收")}</th>
                            <th className="px-3 py-2">{t("到期")}</th>
                          </tr>
                        </thead>
                        <tbody>
                          {view.details.carriedInvoices.map((r: any) => (
                            <tr key={r.id} className="border-t">
                              <td className="px-3 py-1.5 whitespace-nowrap">{r.period}</td>
                              <td className="px-3 py-1.5 font-mono whitespace-nowrap">{r.invoiceNumber}</td>
                              <td className="px-3 py-1.5">{r.studentName}</td>
                              <td className="px-3 py-1.5 text-right tabular-nums whitespace-nowrap">{money(r.total)}</td>
                              <td className="px-3 py-1.5 text-right tabular-nums whitespace-nowrap">{money(r.paid)}</td>
                              <td className="px-3 py-1.5 text-right tabular-nums whitespace-nowrap text-red-600">{money(r.outstanding)}</td>
                              <td className="px-3 py-1.5 whitespace-nowrap">{String(r.dueDate || "").slice(0, 10)}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </details>
                )}

                <div>
                  <div className="text-sm font-medium mb-2">{t("本月发票明细（")}{month}{t("）")}</div>
                  <div className="overflow-x-auto rounded-md border">
                    <table className="w-full text-xs">
                      <thead className="bg-slate-50">
                        <tr className="text-left">
                          <th className="px-3 py-2">{t("发票号")}</th>
                          <th className="px-3 py-2">{t("学生")}</th>
                          <th className="px-3 py-2 text-right">{t("金额")}</th>
                          <th className="px-3 py-2 text-right">{t("已收")}</th>
                          <th className="px-3 py-2 text-right">{t("未收")}</th>
                          <th className="px-3 py-2">{t("状态")}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {shownInvoices.map((r: any) => (
                          <tr key={r.id} className="border-t">
                            <td className="px-3 py-1.5 font-mono whitespace-nowrap">{r.invoiceNumber}</td>
                            <td className="px-3 py-1.5">{r.studentName}</td>
                            <td className="px-3 py-1.5 text-right tabular-nums whitespace-nowrap">{money(r.total)}</td>
                            <td className="px-3 py-1.5 text-right tabular-nums whitespace-nowrap">{money(r.paid)}</td>
                            <td className={`px-3 py-1.5 text-right tabular-nums whitespace-nowrap ${r.outstanding > 0 ? "text-red-600" : "text-muted-foreground"}`}>
                              {r.outstanding > 0 ? money(r.outstanding) : "—"}
                            </td>
                            <td className="px-3 py-1.5 whitespace-nowrap">{statusText[r.status] ? t(statusText[r.status]) : r.status}</td>
                          </tr>
                        ))}
                        {!invoiceRows.length && (
                          <tr><td colSpan={6} className="px-3 py-6 text-center text-muted-foreground">{t("这个月没有发票")}</td></tr>
                        )}
                      </tbody>
                    </table>
                    {showMoreFooter(invoiceRows.length)}
                  </div>
                </div>
              </>
            ) : (
              <>
                <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
                  {box("人数", `${s.headcount ?? 0} 人`)}
                  {box("应发合计", money(s.gross))}
                  {box("扣款合计", money((s.epf || 0) + (s.socso || 0) + (s.eis || 0) + (s.pcb || 0) + (s.other || 0)))}
                  {box("实发合计", money(s.net))}
                </div>
                <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
                  {box("EPF", money(s.epf))}
                  {box("SOCSO", money(s.socso))}
                  {box("EIS", money(s.eis))}
                  {box("PCB", money(s.pcb))}
                </div>

                <div>
                  <div className="text-sm font-medium mb-2">{t("本月薪资明细（")}{month}{t("）")}</div>
                  <div className="overflow-x-auto rounded-md border">
                    <table className="w-full text-xs">
                      <thead className="bg-slate-50">
                        <tr className="text-left">
                          <th className="px-3 py-2">{t("老师")}</th>
                          <th className="px-3 py-2 text-right">{t("应发")}</th>
                          <th className="px-3 py-2 text-right">EPF</th>
                          <th className="px-3 py-2 text-right">SOCSO</th>
                          <th className="px-3 py-2 text-right">EIS</th>
                          <th className="px-3 py-2 text-right">PCB</th>
                          <th className="px-3 py-2 text-right">{t("实发")}</th>
                          <th className="px-3 py-2">{t("状态")}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {shownSalaries.map((r: any) => (
                          <tr key={r.id} className="border-t">
                            <td className="px-3 py-1.5 whitespace-nowrap">{r.teacherName}</td>
                            <td className="px-3 py-1.5 text-right tabular-nums whitespace-nowrap">{money(r.gross)}</td>
                            <td className="px-3 py-1.5 text-right tabular-nums whitespace-nowrap">{money(r.epf)}</td>
                            <td className="px-3 py-1.5 text-right tabular-nums whitespace-nowrap">{money(r.socso)}</td>
                            <td className="px-3 py-1.5 text-right tabular-nums whitespace-nowrap">{money(r.eis)}</td>
                            <td className="px-3 py-1.5 text-right tabular-nums whitespace-nowrap">{money(r.pcb)}</td>
                            <td className="px-3 py-1.5 text-right tabular-nums whitespace-nowrap font-medium">{money(r.net)}</td>
                            <td className="px-3 py-1.5 whitespace-nowrap">{r.status}</td>
                          </tr>
                        ))}
                        {!salaryRows.length && (
                          <tr><td colSpan={8} className="px-3 py-6 text-center text-muted-foreground">{t("这个月没有薪资记录")}</td></tr>
                        )}
                      </tbody>
                    </table>
                    {showMoreFooter(salaryRows.length)}
                  </div>
                </div>
              </>
            )}
          </CardContent>
        </Card>
      )}

      {/* 存档列表 */}
      <Card>
        <CardContent className="p-3">
          <div className="text-sm font-medium mb-2">{t("存档记录")}</div>
          <div className="overflow-x-auto rounded-md border">
            <table className="w-full text-xs">
              <thead className="bg-slate-50">
                <tr className="text-left">
                  <th className="px-3 py-2">{t("月份")}</th>
                  <th className="px-3 py-2">{t("类型")}</th>
                  <th className="px-3 py-2">{t("状态")}</th>
                  <th className="px-3 py-2">{t("结账时间")}</th>
                  <th className="px-3 py-2">{t("关键金额")}</th>
                  <th className="px-3 py-2"></th>
                </tr>
              </thead>
              <tbody>
                {closings.map(c => (
                  <tr key={c.id} className="border-t">
                    <td className="px-3 py-1.5 font-medium whitespace-nowrap">{c.month}</td>
                    <td className="px-3 py-1.5 whitespace-nowrap">{c.kind === "invoice" ? "发票" : "薪资"}</td>
                    <td className="px-3 py-1.5 whitespace-nowrap">
                      {c.status === "closed" ? (
                        <span className="text-muted-foreground">{"已结账"}</span>
                      ) : (
                        <Badge variant="outline" className="border-amber-300 text-amber-700">{"已反结账"}</Badge>
                      )}
                    </td>
                    <td className="px-3 py-1.5 whitespace-nowrap">{String(c.closed_at || "").slice(0, 10)}</td>
                    <td className="px-3 py-1.5 whitespace-nowrap">
                      {c.kind === "invoice"
                        ? `开票 ${money(c.summary?.invoiced)} · 实收 ${money(c.summary?.cashIn)}`
                        : `实发 ${money(c.summary?.net)} · ${c.summary?.headcount ?? 0} 人`}
                    </td>
                    <td className="px-3 py-1.5">
                      <Button variant="ghost" size="sm" onClick={() => { setKind(c.kind); setMonth(c.month) }}>
                        {t("查看")}
                      </Button>
                    </td>
                  </tr>
                ))}
                {!closings.length && (
                  <tr><td colSpan={6} className="px-3 py-6 text-center text-muted-foreground">{t("还没有任何存档")}</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>
    </div>
  )
}
