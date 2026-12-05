"use client"

import { useCallback, useEffect, useMemo, useState } from "react"
import PageLayout from "@/components/layouts/PageLayout"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Badge } from "@/components/ui/badge"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { useLanguage } from "@/contexts/language-context"
import { RefreshCw, Search, AlertTriangle, Copy, FileWarning } from "lucide-react"

// 财务核对：只读。数据全部来自 /api/finance-check，页面本身不写任何东西。

type Summary = {
  periods: { period: string; invoices: number; face: number; paid: number; unpaid: number }[]
  scoped: { period: string; invoices: number; face: number; paid: number; duplicateGroups: number; faceVsDetailCount: number; faceVsPaidCount: number }
}

type DuplicateRow = {
  student: string
  studentId: string
  grade: string
  period: string
  count: number
  total: number
  ids: string[]
  amounts: number[]
  paid: number
}

type InvoiceRow = {
  number: string
  student: string
  grade: string
  period: string
  status: string
  issueDate: string
  face: number
  detail: number
  discount: number
  discountType: string
  paid: number
  faceVsDetail: number
  faceVsPaid: number
}

type CreditRow = {
  id: string
  student: string
  studentId: string
  center: string
  amount: number
  remaining: number
  usedAmount: number
  status: string
  sourceInvoice: string
  sourcePeriod: string
  usedInvoice: string
  usedAt: string
  note: string
}

const money = (n: number) => `RM ${(Number(n) || 0).toFixed(2)}`

export default function FinanceCheckPage() {
  const { t } = useLanguage()
  const [period, setPeriod] = useState("")
  const [loading, setLoading] = useState(false)
  const [summary, setSummary] = useState<Summary | null>(null)
  const [dups, setDups] = useState<DuplicateRow[]>([])
  const [detailDiff, setDetailDiff] = useState<InvoiceRow[]>([])
  const [paidDiff, setPaidDiff] = useState<InvoiceRow[]>([])
  const [detailCount, setDetailCount] = useState(0)
  const [paidCount, setPaidCount] = useState(0)
  const [query, setQuery] = useState("")
  const [studentRows, setStudentRows] = useState<InvoiceRow[]>([])
  const [studentMsg, setStudentMsg] = useState("")
  const [credits, setCredits] = useState<CreditRow[]>([])
  const [creditTotal, setCreditTotal] = useState(0)
  const [arrears, setArrears] = useState<any>(null)

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const qs = period ? `&period=${encodeURIComponent(period)}` : ""
      const [s, d, m, cr, ar] = await Promise.all([
        fetch(`/api/finance-check?view=summary${qs}`, { cache: "no-store" }).then((r) => r.json()),
        fetch(`/api/finance-check?view=duplicates${qs}`, { cache: "no-store" }).then((r) => r.json()),
        fetch(`/api/finance-check?view=mismatch${qs}`, { cache: "no-store" }).then((r) => r.json()),
        fetch(`/api/finance-check?view=credits`, { cache: "no-store" }).then((r) => r.json()),
        fetch(`/api/finance-check?view=arrears${qs}`, { cache: "no-store" }).then((r) => r.json()),
      ])
      setArrears(ar?.success ? ar : null)
      setCredits(cr?.rows || [])
      setCreditTotal(cr?.unusedTotal || 0)
      if (s?.success) setSummary(s)
      setDups(d?.rows || [])
      setDetailDiff(m?.faceVsDetail || [])
      setPaidDiff(m?.faceVsPaid || [])
      setDetailCount(m?.faceVsDetailCount || 0)
      setPaidCount(m?.faceVsPaidCount || 0)
    } finally {
      setLoading(false)
    }
  }, [period])

  useEffect(() => {
    load()
  }, [load])

  const searchStudent = async () => {
    const kw = query.trim()
    if (!kw) return
    setStudentMsg("")
    const res = await fetch(`/api/finance-check?view=student&name=${encodeURIComponent(kw)}`, { cache: "no-store" }).then((r) => r.json())
    if (res?.success) {
      setStudentRows(res.rows || [])
      setStudentMsg(res.count ? t("共 {n} 张，票面合计 {a}，已收 {b}").replace("{n}", String(res.count)).replace("{a}", money(res.totalFace)).replace("{b}", money(res.totalPaid)) : t("没找到这个学生的发票"))
    } else {
      setStudentMsg(res?.error || t("查询失败"))
    }
  }

  const periods = useMemo(() => summary?.periods || [], [summary])
  const scoped = summary?.scoped

  return (
    <PageLayout
      title={t("财务核对")}
      description={t("查重复发票、票面对不上、单张发票明细（只读，不改数据）")}
      userRole="admin"
      status={t("系统正常")}
      background="bg-gray-50"
      actions={
        <div className="flex items-center gap-2">
          <Input
            value={period}
            onChange={(e) => setPeriod(e.target.value)}
            placeholder={t("账期，例如 2026-11（留空=全部）")}
            className="w-56"
          />
          <Button variant="outline" onClick={load} disabled={loading}>
            <RefreshCw className={`h-4 w-4 mr-2 ${loading ? "animate-spin" : ""}`} />
            {t("重新检查")}
          </Button>
        </div>
      }
    >
      <div className="space-y-6">
        <div className="grid gap-4 md:grid-cols-4">
          <Card>
            <CardHeader className="pb-2">
              <CardDescription>{t("有效发票")}</CardDescription>
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-semibold">{scoped?.invoices ?? 0}</div>
              <p className="text-xs text-gray-500 mt-1">{scoped?.period || t("全部")}</p>
            </CardContent>
          </Card>
          <Card>
            <CardHeader className="pb-2">
              <CardDescription>{t("票面合计 / 已收")}</CardDescription>
            </CardHeader>
            <CardContent>
              <div className="text-lg font-semibold">{money(scoped?.face || 0)}</div>
              <p className="text-xs text-gray-500 mt-1">{t("已收")} {money(scoped?.paid || 0)}</p>
            </CardContent>
          </Card>
          <Card>
            <CardHeader className="pb-2">
              <CardDescription>{t("重复发票（同学生同账期）")}</CardDescription>
            </CardHeader>
            <CardContent>
              <div className={`text-2xl font-semibold ${dups.length ? "text-amber-600" : "text-green-600"}`}>{scoped?.duplicateGroups ?? 0}</div>
              <p className="text-xs text-gray-500 mt-1">{t("组")}</p>
            </CardContent>
          </Card>
          <Card>
            <CardHeader className="pb-2">
              <CardDescription>{t("票面 vs 明细 / 票面 vs 实收")}</CardDescription>
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-semibold">
                {scoped?.faceVsDetailCount ?? 0} / {scoped?.faceVsPaidCount ?? 0}
              </div>
              <p className="text-xs text-gray-500 mt-1">{t("条对不上")}</p>
            </CardContent>
          </Card>
        </div>

        <Tabs defaultValue="arrears">
          <TabsList>
            <TabsTrigger value="arrears">
              <AlertTriangle className="h-4 w-4 mr-1" />
              {t("欠款（含上月）")} ({arrears?.count ?? 0})
            </TabsTrigger>
            <TabsTrigger value="duplicates">
              <Copy className="h-4 w-4 mr-1" />
              {t("重复发票")} ({dups.length})
            </TabsTrigger>
            <TabsTrigger value="detail">
              <FileWarning className="h-4 w-4 mr-1" />
              {t("票面 vs 明细")} ({detailCount})
            </TabsTrigger>
            <TabsTrigger value="paid">
              <AlertTriangle className="h-4 w-4 mr-1" />
              {t("票面 vs 实收")} ({paidCount})
            </TabsTrigger>
            <TabsTrigger value="student">{t("按学生查")}</TabsTrigger>
            <TabsTrigger value="periods">{t("按账期汇总")}</TabsTrigger>
            <TabsTrigger value="credits">
              {t("待抵扣余额")} ({credits.filter((c) => c.status === "unused").length})
            </TabsTrigger>
          </TabsList>

          <TabsContent value="arrears" className="mt-4">
            <Card>
              <CardHeader>
                <CardTitle className="text-base">{t("欠款明细（含上月未付）")}</CardTitle>
                <CardDescription>
                  {t("按学生汇总还没付完的票；左边「上月」标记表示越期未付；右边是该学生可用的抵扣余额")}
                </CardDescription>
              </CardHeader>
              <CardContent>
                {!arrears ? (
                  <p className="text-sm text-gray-500">{t("加载中…")}</p>
                ) : !arrears.rows?.length ? (
                  <p className="text-sm text-gray-500">{t("全部收清了")}</p>
                ) : (
                  <>
                    <div className="flex flex-wrap gap-4 mb-4 text-sm">
                      <span>{t("欠款合计")} <b>{money(arrears.totalDue)}</b></span>
                      <span className="text-amber-700">{t("其中越期")} <b>{money(arrears.overdueDue)}</b></span>
                      <span className="text-emerald-700">{t("可用抵扣")} <b>{money(arrears.creditTotal)}</b></span>
                      <span className="text-gray-500">{t("当前账期")} {arrears.current}</span>
                    </div>
                    <div className="overflow-x-auto">
                      <table className="w-full text-sm">
                        <thead className="text-left text-gray-500 border-b">
                          <tr>
                            <th className="py-2 pr-3">{t("学生")}</th>
                            <th className="py-2 pr-3">{t("学号")}</th>
                            <th className="py-2 pr-3">{t("欠款")}</th>
                            <th className="py-2 pr-3">{t("可用抵扣")}</th>
                            <th className="py-2 pr-3">{t("发票明细")}</th>
                          </tr>
                        </thead>
                        <tbody>
                          {arrears.rows.map((r: any) => (
                            <tr key={r.studentId} className="border-b last:border-0 align-top">
                              <td className="py-2 pr-3">
                                <div className="font-medium">{r.student}</div>
                                {r.overdue ? (
                                  <Badge className="mt-1 bg-amber-100 text-amber-800">{t("上月")} {r.oldestPeriod}</Badge>
                                ) : null}
                              </td>
                              <td className="py-2 pr-3 text-gray-500">{r.studentNumber || "-"}</td>
                              <td className="py-2 pr-3 font-medium">{money(r.due)}</td>
                              <td className={`py-2 pr-3 ${r.credit > 0 ? "text-emerald-700" : "text-gray-400"}`}>
                                {r.credit > 0 ? money(r.credit) : "-"}
                              </td>
                              <td className="py-2 pr-3 text-gray-600">
                                {r.invoices.map((inv: any) => (
                                  <div key={inv.number} className="whitespace-nowrap">
                                    <span className="font-mono text-[11px]">{inv.number}</span>
                                    <span className="mx-1 text-gray-400">·</span>
                                    {inv.period}
                                    <span className="mx-1 text-gray-400">·</span>
                                    {money(inv.due)}
                                  </div>
                                ))}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </>
                )}
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="duplicates" className="mt-4">
            <Card>
              <CardHeader>
                <CardTitle className="text-base">{t("同一学生、同一账期开出多于一张有效发票")}</CardTitle>
                <CardDescription>{t("作废和已删的不算；这类票要人工确认留哪张")}</CardDescription>
              </CardHeader>
              <CardContent>
                {!dups.length ? (
                  <p className="text-sm text-gray-500">{t("没有重复发票")}</p>
                ) : (
                  <div className="space-y-3">
                    {dups.map((d) => (
                      <div key={`${d.studentId}-${d.period}`} className="border rounded-lg p-3">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-medium">{d.student}</span>
                          <Badge variant="outline">{d.period}</Badge>
                          <Badge className="bg-amber-100 text-amber-800">{d.count} {t("张")}</Badge>
                          <span className="text-sm text-gray-600">{t("合计")} {money(d.total)}</span>
                          <span className="text-sm text-gray-600">{t("已收")} {money(d.paid)}</span>
                        </div>
                        <div className="mt-2 flex flex-wrap gap-2">
                          {d.ids.map((no, idx) => (
                            <span key={no} className="text-xs bg-gray-100 rounded px-2 py-1">
                              {no} · {money(d.amounts[idx])}
                            </span>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="detail" className="mt-4">
            <Card>
              <CardHeader>
                <CardTitle className="text-base">{t("票面金额 ≠ 明细金额合计")}</CardTitle>
                <CardDescription>{t("常见于折扣口径改过、或手工改过票面")}</CardDescription>
              </CardHeader>
              <CardContent>
                {!detailDiff.length ? (
                  <p className="text-sm text-gray-500">{t("全部对得上")}</p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead className="text-left text-gray-500 border-b">
                        <tr>
                          <th className="py-2">{t("发票号")}</th>
                          <th>{t("学生")}</th>
                          <th>{t("账期")}</th>
                          <th className="text-right">{t("票面")}</th>
                          <th className="text-right">{t("明细")}</th>
                          <th className="text-right">{t("差额")}</th>
                          <th>{t("折扣")}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {detailDiff.map((r) => (
                          <tr key={r.number} className="border-b last:border-0">
                            <td className="py-2 font-mono text-xs">{r.number}</td>
                            <td>{r.student}</td>
                            <td>{r.period}</td>
                            <td className="text-right">{money(r.face)}</td>
                            <td className="text-right">{money(r.detail)}</td>
                            <td className={`text-right font-medium ${Math.abs(r.faceVsDetail) >= 1 ? "text-red-600" : "text-amber-600"}`}>
                              {money(r.faceVsDetail)}
                            </td>
                            <td>{r.discount ? `${r.discount}${r.discountType === "percent" ? "%" : ""}` : "-"}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="paid" className="mt-4">
            <Card>
              <CardHeader>
                <CardTitle className="text-base">{t("票面金额 ≠ 已收金额（只列已收过钱的）")}</CardTitle>
                <CardDescription>{t("多收、少收、部分付款都会出现在这里")}</CardDescription>
              </CardHeader>
              <CardContent>
                {!paidDiff.length ? (
                  <p className="text-sm text-gray-500">{t("全部对得上")}</p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead className="text-left text-gray-500 border-b">
                        <tr>
                          <th className="py-2">{t("发票号")}</th>
                          <th>{t("学生")}</th>
                          <th>{t("账期")}</th>
                          <th className="text-right">{t("票面")}</th>
                          <th className="text-right">{t("已收")}</th>
                          <th className="text-right">{t("差额")}</th>
                          <th>{t("状态")}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {paidDiff.map((r) => (
                          <tr key={r.number} className="border-b last:border-0">
                            <td className="py-2 font-mono text-xs">{r.number}</td>
                            <td>{r.student}</td>
                            <td>{r.period}</td>
                            <td className="text-right">{money(r.face)}</td>
                            <td className="text-right">{money(r.paid)}</td>
                            <td className={`text-right font-medium ${Math.abs(r.faceVsPaid) >= 1 ? "text-red-600" : "text-amber-600"}`}>
                              {money(r.faceVsPaid)}
                            </td>
                            <td>{r.status}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="student" className="mt-4">
            <Card>
              <CardHeader>
                <CardTitle className="text-base">{t("按学生查发票")}</CardTitle>
                <CardDescription>{t("输名字的一部分就行，比如 Rizwan")}</CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                <div className="flex gap-2">
                  <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t("学生姓名")} className="max-w-xs" />
                  <Button onClick={searchStudent}>
                    <Search className="h-4 w-4 mr-2" />
                    {t("查询")}
                  </Button>
                </div>
                {studentMsg && <p className="text-sm text-gray-600">{studentMsg}</p>}
                {!!studentRows.length && (
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead className="text-left text-gray-500 border-b">
                        <tr>
                          <th className="py-2">{t("发票号")}</th>
                          <th>{t("账期")}</th>
                          <th className="text-right">{t("票面")}</th>
                          <th className="text-right">{t("已收")}</th>
                          <th>{t("开票日")}</th>
                          <th>{t("状态")}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {studentRows.map((r) => (
                          <tr key={r.number} className="border-b last:border-0">
                            <td className="py-2 font-mono text-xs">{r.number}</td>
                            <td>{r.period}</td>
                            <td className="text-right">{money(r.face)}</td>
                            <td className="text-right">{money(r.paid)}</td>
                            <td>{r.issueDate}</td>
                            <td>{r.status}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="periods" className="mt-4">
            <Card>
              <CardHeader>
                <CardTitle className="text-base">{t("按账期汇总")}</CardTitle>
                <CardDescription>{t("按账期归月，不是按开票日")}</CardDescription>
              </CardHeader>
              <CardContent>
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead className="text-left text-gray-500 border-b">
                      <tr>
                        <th className="py-2">{t("账期")}</th>
                        <th className="text-right">{t("张数")}</th>
                        <th className="text-right">{t("票面")}</th>
                        <th className="text-right">{t("已收")}</th>
                        <th className="text-right">{t("未收")}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {periods.map((p) => (
                        <tr key={p.period} className="border-b last:border-0">
                          <td className="py-2">{p.period}</td>
                          <td className="text-right">{p.invoices}</td>
                          <td className="text-right">{money(p.face)}</td>
                          <td className="text-right">{money(p.paid)}</td>
                          <td className={`text-right ${p.unpaid > 0 ? "text-red-600 font-medium" : ""}`}>{money(p.unpaid)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="credits" className="mt-4">
            <Card>
              <CardHeader>
                <CardTitle className="text-base">{t("待抵扣余额（多收结转）")}</CardTitle>
                <CardDescription>
                  {t("家长多付的钱记在这里，抵下期学费后状态变「已抵用」。未抵扣合计")} {money(creditTotal)}
                </CardDescription>
              </CardHeader>
              <CardContent>
                {credits.length === 0 ? (
                  <div className="text-sm text-gray-500 py-6 text-center">{t("没有待抵扣记录")}</div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead className="text-left text-gray-500 border-b">
                        <tr>
                          <th className="py-2">{t("学生")}</th>
                          <th>{t("分行")}</th>
                          <th className="text-right">{t("金额")}</th>
                          <th className="text-right">{t("剩余")}</th>
                          <th>{t("来源发票")}</th>
                          <th>{t("账期")}</th>
                          <th>{t("状态")}</th>
                          <th>{t("抵用发票")}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {credits.map((c) => (
                          <tr key={c.id} className="border-b last:border-0">
                            <td className="py-2">{c.student}</td>
                            <td>{c.center || "-"}</td>
                            <td className="text-right text-gray-600">{money(c.amount)}</td>
                            <td className={`text-right font-medium ${c.remaining > 0 ? "text-red-600" : "text-gray-400"}`}>{money(c.remaining)}</td>
                            <td className="text-gray-600">{c.sourceInvoice}</td>
                            <td className="text-gray-600">{c.sourcePeriod}</td>
                            <td>
                              <Badge variant={c.status === "unused" ? "destructive" : "secondary"}>
                                {c.status === "unused" ? t("未抵扣") : c.status === "used" ? t("已抵用") : t("已退款")}
                              </Badge>
                            </td>
                            <td className="text-gray-600">{c.usedInvoice || "-"}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </CardContent>
            </Card>
          </TabsContent>
        </Tabs>
      </div>
    </PageLayout>
  )
}
