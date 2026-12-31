"use client"

import { invoiceMonthKey } from '@/lib/finance-calc'
import { useEffect, useState } from "react"
import { Card, CardContent } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Button } from "@/components/ui/button"

import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Download, TrendingUp, Calendar, DollarSign } from "lucide-react"
import { useFinancialStats } from "@/hooks/useFinancialStats"
import { useInvoices } from "@/hooks/useInvoices"
import { usePayments } from "@/hooks/usePayments"
import { useExpenses } from "@/hooks/useExpenses"
import { useExpenseCategories } from "@/hooks/useExpenseCategories"
import { useCenterScope } from "@/hooks/useCenterScope"
import { inCenterScope, centerOfInvoice, centerOfInvoiceId, centerOfExpense, UNASSIGNED_CENTER } from "@/lib/center-scope"
import { exportPnLPDF } from "@/lib/pdf-export"
import { toast } from "sonner"
import dynamic from "next/dynamic"

// 图表库 recharts ~300 KB，只有这个页面和首页用得到。
// 静态 import 会让每个进财务页的人先下载整套图表引擎，改成进页面后再拉。
const chartLoading = () => <div className="h-[300px] w-full animate-pulse rounded-lg bg-gray-100" />
const RevenueChart = dynamic<{ data: { month: string; amount: number }[] }>(
  () => import("../charts/RevenueChart"),
  { ssr: false, loading: chartLoading },
)
const ProfitChart = dynamic<{ data: { month: string; profit: number }[] }>(
  () => import("../charts/ProfitChart"),
  { ssr: false, loading: chartLoading },
)
const ExpenseChart = dynamic<{ data: { name: string; value: number }[] }>(
  () => import("../charts/ExpenseChart"),
  { ssr: false, loading: chartLoading },
)
import { useLanguage } from "@/contexts/language-context"

const CATEGORY_LABELS: Record<string, string> = {
  salary: "教师薪资",
  rent: "办公室租金",
  utilities: "水电费",
  marketing: "市场推广",
  stationery: "办公文具",
  maintenance: "设备维护",
  misc: "其他杂项",
}

// 金额统一显示 2 位小数
const fmtMoney = (n: number) => (Number(n) || 0).toLocaleString('en-MY', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

export default function FinancialReports() {
  const { t } = useLanguage()
  // 类别名称以 PB 的 expense_categories 为准（key→name）；静态表只做兜底
  const expCats = useExpenseCategories()
  // 分行筛选：全部 / 各分行 / 未分配（归属规则见 lib/center-scope.ts）
  const [centerFilter, setCenterFilter] = useState("all")
  const { stats: financialStats, loading: financialLoading } = useFinancialStats(centerFilter)
  const { invoices } = useInvoices()
  const { payments } = usePayments()
  const { expenses } = useExpenses()
  const centerScope = useCenterScope()
  // 待抵扣余额（家长多付的钱）：属于负债，不能当收入，也不能算进未收
  const [creditRows, setCreditRows] = useState<{ center: string; remaining: number }[]>([])
  useEffect(() => {
    let alive = true
    fetch('/api/finance-check?view=credits', { cache: 'no-store' })
      .then((r) => r.json())
      .then((d) => {
        if (!alive || !d?.success) return
        setCreditRows((d.rows || []).map((x: any) => ({ center: String(x.center || ''), remaining: Number(x.remaining) || 0 })))
      })
      .catch(() => {})
    return () => { alive = false }
  }, [])
  const [selectedReportType, setSelectedReportType] = useState("monthly")
  // 选中的月份（默认当前月）—— 像翻日历一样看某个月的财务状况
  const [selectedMonth, setSelectedMonth] = useState(() => {
    const n = new Date()
    return `${n.getFullYear()}-${String(n.getMonth() + 1).padStart(2, "0")}`
  })

  const reportTypes = [
    { id: "monthly", name: "月度收入报告", icon: Calendar },
    { id: "fee", name: "收费项目分析", icon: DollarSign },
    { id: "profit", name: "收支利润分析", icon: TrendingUp },
    { id: "trend", name: "收入趋势分析", icon: TrendingUp },
  ]

  // Safe arrays —— 按分行筛选（源头统一在 lib/center-scope.ts）
  const safeInvoices = (Array.isArray(invoices) ? invoices : [])
    .filter((i: any) => inCenterScope(centerOfInvoice(i, centerScope), centerFilter))
  const safePayments = (Array.isArray(payments) ? payments : [])
    .filter((pp: any) => inCenterScope(centerOfInvoiceId(pp.invoiceId, centerScope), centerFilter))
  const safeExpenses = (Array.isArray(expenses) ? expenses : [])
    .filter((e: any) => inCenterScope(centerOfExpense(e, centerScope), centerFilter))

  // 发票归属月：走单源 lib/finance-calc.invoiceMonthKey（账期优先，没填退回开票日）
  const invMonthOf = (i: any): string => invoiceMonthKey(i)

  // Revenue data from real stats
  const revenueByMonth = financialStats.revenueByMonth || {}
  const revenueEntries = Object.entries(revenueByMonth)
    .sort(([a], [b]) => a.localeCompare(b))
    .slice(-6)

  // 月度数据 —— 口径统一来自 useFinancialStats.monthlySeries
  // 收入=实收(收款日,已扣退款) | 支出=expenses | 薪资=净发+雇主EPF/SOCSO/EIS(按发放日) | 利润=收入-总成本
  const allMonths = (financialStats.monthlySeries || []).map(m => ({
    month: m.month,
    revenue: m.revenue,
    expense: m.expense,
    salary: m.salary,
    cost: m.cost,
    profit: m.profit,
    invoices: m.invoices,
    invoiceAmount: m.invoiceAmount,
    // 缴费学生数：同样按【账期】归月，与收入口径一致
    students: new Set(safePayments
      .filter(p => (p.status ? p.status === "completed" : true))
      .filter(p => {
        const inv = safeInvoices.find(i => i.id === p.invoiceId)
        const pm = inv ? invMonthOf(inv) : String(p.date || p.created || "").slice(0, 7)
        return pm === m.month
      })
      .map(p => p.invoiceId)).size,
  }))


  // 资产负债概览（累计）数字
  const balanceSheet = (() => {
    const paidByInv = new Map<string, number>()
    safePayments.filter(pp => !pp.status || pp.status === 'completed').forEach(pp => {
      paidByInv.set(pp.invoiceId, (paidByInv.get(pp.invoiceId) || 0) + (Number(pp.amount) || 0))
    })
    let receivable = 0
    safeInvoices.forEach(iv => {
      const due = Number(iv.totalAmount || 0); const got = paidByInv.get(iv.id) || 0
      if (due - got > 0.01) receivable += due - got
    })
    const income = safePayments.filter(pp => !pp.status || pp.status === 'completed').reduce((a, pp) => a + (Number(pp.amount) || 0), 0)
    const expensesTotal = safeExpenses.reduce((a, e) => a + (Number(e.amount) || 0), 0)
    const salaryCost = financialStats.totalCost || 0
    const salaryOnly = Math.max(0, salaryCost - expensesTotal)
    const cost = expensesTotal + salaryOnly
    // 应付薪资:当月已生成但发薪日在未来的
    const now = new Date()
    const curYm = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`
    const payableSalary = (financialStats.monthlySeries || [])
      .filter(m => m.month === curYm)
      .reduce((a, m) => a + (m.salary || 0), 0)
    // 家长多付、还没抵掉的钱＝欠家长的债，从应收里扣掉，同时记进负债
    const creditPayable = creditRows
      .filter((c) => centerFilter === 'all' || !c.center || c.center === centerFilter)
      .reduce((a, c) => a + (Number(c.remaining) || 0), 0)
    return {
      receivable,
      creditPayable,
      netReceivable: receivable - creditPayable,
      payableSalary,
      income,
      cost,
      profit: income - cost,
    }
  })()

  // 图表只用最近 6 个月，避免太挤
  // 全部月份都可查看（不再截断成最近 6 个月）
  const monthlyReportData = allMonths

  // 选中月份的显示名，如 "2026年8月"
  const monthLabel = (() => {
    const m = String(selectedMonth || "").match(/^(\d{4})-(\d{2})/)
    return m ? `${m[1]}年${Number(m[2])}月` : String(selectedMonth || "")
  })()

  // 某月「未收金额」= 该月开票的票里，至今尚未收完的部分（跨月累计欠款）
  const unpaidOfMonth = (ym: string): number => {
    let unpaid = 0
    safeInvoices.filter(iv => invMonthOf(iv) === ym).forEach(iv => {
      const got = safePayments
        .filter(pp => pp.invoiceId === iv.id && (!pp.status || pp.status === "completed"))
        .reduce((a, pp) => a + (Number(pp.amount) || 0), 0)
      unpaid += Math.max((Number(iv.totalAmount) || 0) - got, 0)
    })
    return unpaid
  }

  // 选中月份的数据（顶部卡片 + 利润分析都用它，不再用累计总额）
  const cur = allMonths.find(m => m.month === selectedMonth) || {
    month: selectedMonth, revenue: 0, expense: 0, salary: 0, cost: 0, profit: 0, invoices: 0, invoiceAmount: 0, students: 0,
  }

  // Fee analysis from real fee items in payments
  const feeAnalysis = (() => {
    const totalRevenue = safePayments
      .filter(p => p.status === "completed")
      .reduce((sum, p) => sum + (Number(p.amount) || 0), 0)
    const categories: Record<string, { amount: number; count: number }> = {}
    safePayments.filter(p => p.status === "completed").forEach(p => {
      const cat = p.method || "其他"
      if (!categories[cat]) categories[cat] = { amount: 0, count: 0 }
      categories[cat].amount += Number(p.amount) || 0
      categories[cat].count++
    })
    return Object.entries(categories).map(([method, data]) => ({
      item: method === "Bank Transfer" ? "银行转账" : method === "Cash" ? "现金" : method === "Online Banking" ? "网银" : method,
      revenue: data.amount,
      percentage: totalRevenue > 0 ? Math.round((data.amount / totalRevenue) * 100) : 0,
      students: data.count,
    }))
  })()

  // Expense breakdown from real expenses
  const expenseBreakdown = (() => {
    const cats: Record<string, number> = {}
    // 只统计【所选月份】的支出（原来用的是全部累计）
    safeExpenses
      .filter(e => String(e.date || e.created || "").slice(0, 7) === selectedMonth)
      .forEach(e => {
        const catName = expCats.labelOf(e.category) || CATEGORY_LABELS[e.category] || e.category || "其他"
        cats[catName] = (cats[catName] || 0) + (Number(e.amount) || 0)
      })
    // 薪资是最大成本项，单列出来；取所选月份的薪资成本
    const salaryTotal = cur.salary || 0
    if (salaryTotal > 0) cats["薪资"] = salaryTotal
    const total = Object.values(cats).reduce((s, v) => s + v, 0)
    return Object.entries(cats).map(([category, amount]) => ({
      category,
      amount,
      percentage: total > 0 ? Math.round((amount / total) * 100) : 0,
    }))
  })()

  // Reconciliation
  const reconciliationStatus = (() => {
    const totalInvoiced = safeInvoices.reduce((sum, inv) => sum + (Number(inv.totalAmount) || 0), 0)
    // 用「实收(已扣退款)」而非缴费流水原额，差额才是真实未收；否则退款会被算成"差异"
    const totalPaid = financialStats.totalReceived
    const paidInvoices = safeInvoices.filter(inv => {
      const invoicePayments = safePayments.filter(p => p.invoiceId === inv.id)
      const paid = invoicePayments.reduce((sum, p) => sum + (Number(p.amount) || 0), 0)
      return paid >= (Number(inv.totalAmount) || 0)
    }).length
    return {
      totalInvoices: safeInvoices.length,
      totalPayments: safePayments.length,
      totalInvoiced,
      totalPaid,
      difference: totalPaid - totalInvoiced,
      isBalanced: Math.abs(totalPaid - totalInvoiced) < 0.01,
      paidInvoices,
      unpaidInvoices: safeInvoices.length - paidInvoices,
    }
  })()

  // Financial summary
  const financialSummary = (() => {
    const completedPayments = safePayments.filter(p => p.status === "completed")
    // 口径统一来自 useFinancialStats：收入=实收(收款日,扣退款)；成本=支出+薪资(含雇主法定缴款)
    const totalIncome = financialStats.totalReceived
    const totalExpenses = financialStats.totalCost
    const netProfit = totalIncome - totalExpenses
    const profitMargin = totalIncome > 0 ? (netProfit / totalIncome * 100) : 0
    return {
      totalIncome,
      totalExpenses,
      netProfit,
      profitMargin,
      expenses: expenseBreakdown.length > 0
        ? expenseBreakdown
        : [{ category: "暂无支出数据", amount: 0, percentage: 0 }],
      successfulPayments: completedPayments.length,
      totalPayments: safePayments.length,
    }
  })()

  const handleExportPnL = async () => {
    try {
      await exportPnLPDF({
        title: "PJPC 损益报表",
        period: new Date().toLocaleDateString("zh-CN"),
        totalRevenue: financialSummary.totalIncome,
        totalExpenses: financialSummary.totalExpenses,
        netProfit: financialSummary.netProfit,
        revenueItems: [{ label: "学费收入", amount: financialSummary.totalIncome }],
        expenseItems: financialSummary.expenses.map(e => ({ label: e.category, amount: e.amount })),
      })
      toast.success(t("PDF 报表已下载"))
    } catch (err) {
      toast.error(t("导出 PDF 失败"))
    }
  }

  // 加载骨架（全页只用这一种）
  const statsSkeleton = (
    <div className="grid grid-cols-2 md:grid-cols-4 gap-4 animate-pulse">
      {Array.from({ length: 4 }).map((_, i) => (
        <div key={i} className="space-y-2">
          <div className="h-3 w-16 rounded bg-gray-100" />
          <div className="h-6 w-28 rounded bg-gray-100" />
          <div className="h-3 w-20 rounded bg-gray-100" />
        </div>
      ))}
    </div>
  )

  const tableSkeleton = (
    <div className="space-y-2 animate-pulse">
      {Array.from({ length: 5 }).map((_, i) => (
        <div key={i} className="flex gap-4">
          {Array.from({ length: 5 }).map((_, j) => (
            <div key={j} className="h-4 flex-1 rounded bg-gray-100" />
          ))}
        </div>
      ))}
    </div>
  )

  const emptyBox = (text: string) => (
    <div className="rounded-lg border py-8 text-center text-sm text-gray-500">{text}</div>
  )

  const unpaidAll = reconciliationStatus.unpaidInvoices

  return (
    <div className="space-y-4">
      {/* 控制条 */}
      <div className="flex flex-wrap items-end gap-3">
        <div className="w-44">
          <Label className="text-xs text-gray-500">{t("报告类型")}</Label>
          <Select value={selectedReportType} onValueChange={setSelectedReportType}>
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {reportTypes.map(type => (
                <SelectItem key={type.id} value={type.id}>
                  {type.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="w-40">
          <Label className="text-xs text-gray-500">{t("分行")}</Label>
          <Select value={centerFilter} onValueChange={setCenterFilter}>
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">{t("全部分行")}</SelectItem>
              {centerScope.options.map(o => (
                <SelectItem key={o.code} value={o.code}>{o.name}</SelectItem>
              ))}
              <SelectItem value={UNASSIGNED_CENTER}>{t("未分配")}</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div className="w-40">
          <Label className="text-xs text-gray-500">{t("选择月份")}</Label>
          <Input
            type="month"
            value={selectedMonth}
            onChange={(e) => setSelectedMonth(e.target.value)}
          />
        </div>
        <Button variant="outline" className="ml-auto" onClick={handleExportPnL}>
          <Download className="h-4 w-4 mr-1" />
          {t("导出 PDF 报表")}
        </Button>
      </div>

      {/* 收支概览 */}
      <Card>
        <CardContent className="pt-5 space-y-4">
          <h3 className="text-sm font-semibold text-gray-900">
            {t("收支概览")} <span className="text-xs font-normal text-gray-400">{monthLabel}</span>
          </h3>
          {financialLoading ? statsSkeleton : (
            <>
              <div className="grid grid-cols-2 md:grid-cols-4 gap-4 tabular-nums">
                <div>
                  <p className="text-xs text-gray-500">{t("收入")}</p>
                  <p className="text-xl font-semibold text-gray-900">RM {fmtMoney(cur.revenue)}</p>
                  <p className="text-xs text-gray-400">{cur.students} {t("位学生缴费")}</p>
                </div>
                <div>
                  <p className="text-xs text-gray-500">{t("薪资")}</p>
                  <p className="text-xl font-semibold text-gray-900">RM {fmtMoney(cur.salary)}</p>
                  <p className="text-xs text-gray-400">{t("教师薪资（最大成本）")}</p>
                </div>
                <div>
                  <p className="text-xs text-gray-500">{t("其他支出")}</p>
                  <p className="text-xl font-semibold text-gray-900">RM {fmtMoney(cur.expense)}</p>
                  <p className="text-xs text-gray-400">{t("水电、杂项等")}</p>
                </div>
                <div>
                  <p className="text-xs text-gray-500">{t("净利润")}</p>
                  <p className={`text-xl font-semibold ${cur.profit < 0 ? "text-amber-600" : "text-gray-900"}`}>RM {fmtMoney(cur.profit)}</p>
                  <p className="text-xs text-gray-400">
                    {cur.revenue > 0 ? `利润率 ${((cur.profit / cur.revenue) * 100).toFixed(1)}%` : "利润率 —"}
                  </p>
                </div>
              </div>

              {/* 图表区 */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                {monthlyReportData.length > 0 && (
                  <RevenueChart data={monthlyReportData.map(d => ({ month: d.month.slice(5), amount: Math.round(d.revenue) }))} />
                )}
                {expenseBreakdown.length > 0 && (
                  <ExpenseChart data={expenseBreakdown.map(e => ({ name: e.category, value: Math.round(e.amount) }))} />
                )}
              </div>
              {monthlyReportData.length > 0 && (
                <ProfitChart data={monthlyReportData.map(d => {
                  return { month: d.month.slice(5), profit: Math.round(d.profit) }
                })} />
              )}

              {/* 支出明细 */}
              {expenseBreakdown.length > 0 && (
                <div className="space-y-1">
                  <h3 className="text-sm font-semibold text-gray-900">{t("支出明细")}</h3>
                  <div className="flex flex-wrap gap-x-5 gap-y-1 text-xs text-gray-600 tabular-nums">
                    {expenseBreakdown.map(exp => (
                      <span key={exp.category}>
                        {exp.category} {exp.percentage}%
                        <span className="font-medium text-gray-900"> RM {fmtMoney(exp.amount)}</span>
                      </span>
                    ))}
                  </div>
                </div>
              )}

              {/* 月度收支对比 */}
              {monthlyReportData.length > 0 && (
                <div className="space-y-2">
                  <h3 className="text-sm font-semibold text-gray-900">{t("月度收支对比")}</h3>
                  <div className="rounded-lg border overflow-x-auto">
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead className="whitespace-nowrap">{t("月份")}</TableHead>
                          <TableHead className="text-right whitespace-nowrap">{t("收入金额")}</TableHead>
                          <TableHead className="text-right whitespace-nowrap">{t("支出")}</TableHead>
                          <TableHead className="text-right whitespace-nowrap">{t("薪资")}</TableHead>
                          <TableHead className="text-right whitespace-nowrap">{t("开票")}</TableHead>
                          <TableHead className="text-right whitespace-nowrap">{t("未收")}</TableHead>
                          <TableHead className="text-right whitespace-nowrap">{t("净利润")}</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {monthlyReportData.map(data => {
                          const unpaid = unpaidOfMonth(data.month)
                          return (
                            <TableRow key={data.month}>
                              <TableCell className="text-sm whitespace-nowrap">{data.month}</TableCell>
                              <TableCell className="text-sm text-right tabular-nums whitespace-nowrap">RM {fmtMoney(data.revenue)}</TableCell>
                              <TableCell className="text-sm text-right tabular-nums whitespace-nowrap">RM {fmtMoney(data.expense)}</TableCell>
                              <TableCell className="text-sm text-right tabular-nums whitespace-nowrap">RM {fmtMoney(data.salary)}</TableCell>
                              <TableCell className="text-sm text-right tabular-nums whitespace-nowrap">{data.invoices} {t("张 / RM")} {fmtMoney(data.invoiceAmount)}</TableCell>
                              <TableCell className={`text-sm text-right tabular-nums whitespace-nowrap ${unpaid > 0.01 ? "text-amber-600" : "text-gray-500"}`}>RM {fmtMoney(unpaid)}</TableCell>
                              <TableCell className={`text-sm text-right tabular-nums whitespace-nowrap ${data.profit < 0 ? "text-amber-600" : "text-gray-900"}`}>
                                RM {fmtMoney(data.profit)}
                                <span className="text-xs text-gray-400 ml-1">
                                  {data.revenue > 0 ? `${((data.profit / data.revenue) * 100).toFixed(1)}%` : "—"}
                                </span>
                              </TableCell>
                            </TableRow>
                          )
                        })}
                      </TableBody>
                    </Table>
                  </div>
                </div>
              )}
            </>
          )}
        </CardContent>
      </Card>

      {/* 财务总览（全部） */}
      <Card>
        <CardContent className="pt-5 space-y-2">
          <h3 className="text-sm font-semibold text-gray-900">{t("财务总览（全部）")}</h3>
          <div className="flex flex-wrap gap-x-5 gap-y-1 text-xs text-gray-600 tabular-nums">
            <span>
              {t("对账状态")} <span className={`font-medium ${reconciliationStatus.isBalanced ? "text-gray-900" : "text-amber-600"}`}>
                {reconciliationStatus.isBalanced ? "已对平" : "尚有未收款"}
              </span>
            </span>
            <span>{t("发票总金额")} <span className="font-medium text-gray-900">RM {fmtMoney(reconciliationStatus.totalInvoiced)}</span></span>
            <span>{t("缴费总金额")} <span className="font-medium text-gray-900">RM {fmtMoney(reconciliationStatus.totalPaid)}</span></span>
            {/* 用资产负债表同一口径算（未收发票合计），不用「发票总额 − 实收」，那条会把退款扣两次 */}
            <span className={balanceSheet.receivable > 0.01 ? "text-amber-600" : ""}>
              {t("未收金额")} <span className="font-medium">RM {fmtMoney(balanceSheet.receivable)}</span>
            </span>
            <span>{t("总发票数")} <span className="font-medium text-gray-900">{reconciliationStatus.totalInvoices}</span></span>
            <span>{t("已缴费发票")} <span className="font-medium text-gray-900">{reconciliationStatus.paidInvoices}</span></span>
            <span className={unpaidAll > 0 ? "text-amber-600" : ""}>
              {t("未缴费发票")} <span className="font-medium">{unpaidAll}</span>
            </span>
          </div>
          {balanceSheet.creditPayable > 0 && (
            <p className="text-xs text-gray-500">
              {t("减待抵扣")} RM {fmtMoney(balanceSheet.creditPayable)} · {t("净应收")} RM {fmtMoney(balanceSheet.netReceivable)}
            </p>
          )}
        </CardContent>
      </Card>

      {/* 月度收入报告 */}
      {selectedReportType === "monthly" && (
        <Card>
          <CardContent className="pt-5 space-y-3">
            <h3 className="text-sm font-semibold text-gray-900">{t("月度收入报告")}</h3>
            {financialLoading ? tableSkeleton : monthlyReportData.length === 0 ? emptyBox(t("暂无月度数据")) : (
              <div className="rounded-lg border overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="whitespace-nowrap">{t("月份")}</TableHead>
                      <TableHead className="text-right whitespace-nowrap">{t("收入金额")}</TableHead>
                      <TableHead className="text-right whitespace-nowrap">{t("缴费学生")}</TableHead>
                      <TableHead className="text-right whitespace-nowrap">{t("发票数量")}</TableHead>
                      <TableHead className="text-right whitespace-nowrap">{t("平均收入")}</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {monthlyReportData.map(data => (
                      <TableRow key={data.month}>
                        <TableCell className="text-sm font-medium whitespace-nowrap">{data.month}</TableCell>
                        <TableCell className="text-sm text-right tabular-nums whitespace-nowrap">RM {fmtMoney(data.revenue)}</TableCell>
                        <TableCell className="text-sm text-right tabular-nums whitespace-nowrap">{data.students}</TableCell>
                        <TableCell className="text-sm text-right tabular-nums whitespace-nowrap">{data.invoices}</TableCell>
                        <TableCell className="text-sm text-right tabular-nums whitespace-nowrap">RM {data.students > 0 ? Math.round(data.revenue / data.students).toLocaleString() : 0}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {/* 收费项目分析 */}
      {selectedReportType === "fee" && (
        <Card>
          <CardContent className="pt-5 space-y-3">
            <h3 className="text-sm font-semibold text-gray-900">{t("收费项目分析")}</h3>
            {feeAnalysis.length === 0 ? emptyBox(t("暂无缴费数据")) : (
              <div className="rounded-lg border overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="whitespace-nowrap">{t("支付方式")}</TableHead>
                      <TableHead className="text-right whitespace-nowrap">{t("收入金额")}</TableHead>
                      <TableHead className="text-right whitespace-nowrap">{t("笔数")}</TableHead>
                      <TableHead className="text-right whitespace-nowrap">{t("占比")}</TableHead>
                      <TableHead className="text-right whitespace-nowrap">{t("平均金额")}</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {feeAnalysis.map(fee => (
                      <TableRow key={fee.item}>
                        <TableCell className="text-sm font-medium whitespace-nowrap">{fee.item}</TableCell>
                        <TableCell className="text-sm text-right tabular-nums whitespace-nowrap">RM {fmtMoney(fee.revenue)}</TableCell>
                        <TableCell className="text-sm text-right tabular-nums whitespace-nowrap">{fee.students}</TableCell>
                        <TableCell className="text-sm text-right tabular-nums whitespace-nowrap">{fee.percentage}%</TableCell>
                        <TableCell className="text-sm text-right tabular-nums whitespace-nowrap">RM {fee.students > 0 ? Math.round(fee.revenue / fee.students).toLocaleString() : 0}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {/* 收入趋势分析 */}
      {selectedReportType === "trend" && (
        <Card>
          <CardContent className="pt-5 space-y-3">
            <h3 className="text-sm font-semibold text-gray-900">{t("收入趋势分析")}</h3>
            {monthlyReportData.length === 0 ? emptyBox(t("暂无趋势数据")) : (
              <>
                <div className="flex flex-wrap gap-x-5 gap-y-1 text-xs text-gray-600 tabular-nums">
                  {(() => {
                    const mom = monthlyReportData.length >= 2
                      ? ((monthlyReportData[0].revenue - monthlyReportData[1].revenue) / (monthlyReportData[1].revenue || 1) * 100).toFixed(1)
                      : "N/A"
                    const longTerm = monthlyReportData.length >= 6
                      ? ((monthlyReportData[0].revenue - monthlyReportData[5].revenue) / (monthlyReportData[5].revenue || 1) * 100).toFixed(1)
                      : "N/A"
                    return (
                      <>
                        <span>{t("环比增长")} <span className={`font-medium ${parseFloat(String(mom)) < 0 ? "text-amber-600" : "text-gray-900"}`}>{mom}{mom === "N/A" ? "" : "%"}</span></span>
                        <span>{t("长期趋势")} <span className={`font-medium ${parseFloat(String(longTerm)) < 0 ? "text-amber-600" : "text-gray-900"}`}>{longTerm}{longTerm === "N/A" ? "" : "%"}</span></span>
                        <span>{t("当前月收入")} <span className="font-medium text-gray-900">RM {fmtMoney(monthlyReportData[0]?.revenue || 0)}</span></span>
                      </>
                    )
                  })()}
                </div>
                <div className="rounded-lg border overflow-x-auto">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead className="whitespace-nowrap">{t("月份")}</TableHead>
                        <TableHead className="text-right whitespace-nowrap">{t("收入金额")}</TableHead>
                        <TableHead className="text-right whitespace-nowrap">{t("环比增长")}</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {monthlyReportData.map((data, index) => {
                        const prevData = monthlyReportData[index + 1]
                        const growth = prevData ? ((data.revenue - prevData.revenue) / (prevData.revenue || 1) * 100).toFixed(1) : 0
                        return (
                          <TableRow key={data.month}>
                            <TableCell className="text-sm font-medium whitespace-nowrap">{data.month}</TableCell>
                            <TableCell className="text-sm text-right tabular-nums whitespace-nowrap">RM {fmtMoney(data.revenue)}</TableCell>
                            <TableCell className={`text-sm text-right tabular-nums whitespace-nowrap ${parseFloat(String(growth)) < 0 ? "text-amber-600" : "text-gray-900"}`}>
                              {parseFloat(String(growth)) >= 0 ? "+" : ""}{growth}%
                            </TableCell>
                          </TableRow>
                        )
                      })}
                    </TableBody>
                  </Table>
                </div>
              </>
            )}
          </CardContent>
        </Card>
      )}

      {/* 收支利润分析 */}
      {selectedReportType === "profit" && (
        <Card>
          <CardContent className="pt-5 space-y-4">
            <h3 className="text-sm font-semibold text-gray-900">
              {t("收支利润分析")} <span className="text-xs font-normal text-gray-400">{monthLabel}</span>
            </h3>
            <div className="flex flex-wrap gap-x-5 gap-y-1 text-xs text-gray-600 tabular-nums">
              <span>{t("收入")} <span className="font-medium text-gray-900">RM {fmtMoney(cur.revenue)}</span></span>
              <span>{t("总成本")} <span className="font-medium text-gray-900">RM {fmtMoney(cur.cost)}</span></span>
              <span>{t("净利润")} <span className={`font-medium ${cur.profit < 0 ? "text-amber-600" : "text-gray-900"}`}>RM {fmtMoney(cur.profit)}</span></span>
              <span className="text-gray-400">{cur.revenue > 0 ? `利润率 ${((cur.profit / cur.revenue) * 100).toFixed(1)}%` : "利润率 —"}</span>
            </div>

            {expenseBreakdown.length > 0 && (
              <div className="space-y-2">
                <h3 className="text-sm font-semibold text-gray-900">{t("支出明细表")}</h3>
                <div className="rounded-lg border overflow-x-auto">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead className="whitespace-nowrap">{t("支出类别")}</TableHead>
                        <TableHead className="text-right whitespace-nowrap">{t('finance.amount')}</TableHead>
                        <TableHead className="text-right whitespace-nowrap">{t("占比")}</TableHead>
                        <TableHead className="text-right whitespace-nowrap">{t("占收入比例")}</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {expenseBreakdown.map(exp => (
                        <TableRow key={exp.category}>
                          <TableCell className="text-sm font-medium whitespace-nowrap">{exp.category}</TableCell>
                          <TableCell className="text-sm text-right tabular-nums whitespace-nowrap">RM {fmtMoney(exp.amount)}</TableCell>
                          <TableCell className="text-sm text-right tabular-nums whitespace-nowrap">{exp.percentage}%</TableCell>
                          <TableCell className="text-sm text-right tabular-nums whitespace-nowrap">
                            {cur.revenue > 0
                              ? ((exp.amount / cur.revenue) * 100).toFixed(1)
                              : 0}%
                          </TableCell>
                        </TableRow>
                      ))}
                      <TableRow className="border-t">
                        <TableCell className="text-sm font-semibold whitespace-nowrap">{t('finance.total')}</TableCell>
                        <TableCell className="text-sm text-right font-semibold tabular-nums whitespace-nowrap">RM {fmtMoney(cur.cost)}</TableCell>
                        <TableCell className="text-sm text-right font-semibold tabular-nums whitespace-nowrap">100%</TableCell>
                        <TableCell className="text-sm text-right font-semibold tabular-nums whitespace-nowrap">
                          {financialSummary.totalIncome > 0
                            ? ((financialSummary.totalExpenses / financialSummary.totalIncome) * 100).toFixed(1)
                            : 0}%
                        </TableCell>
                      </TableRow>
                    </TableBody>
                  </Table>
                </div>
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {/* AR 账龄分析 */}
      <Card>
        <CardContent className="pt-5 space-y-2">
          <h3 className="text-sm font-semibold text-gray-900">{t("应收账款账龄分析")}</h3>
          {(() => {
            const now = new Date()
            const buckets = { current: 0, d1_30: 0, d31_60: 0, d61_90: 0, d90plus: 0 }
            safeInvoices
              .filter(inv => inv.status === "issued" || inv.status === "pending" || inv.status === "overdue")
              .forEach(inv => {
                const dueDate = inv.dueDate || inv.due_date
                if (!dueDate) {
                  buckets.current += Number(inv.totalAmount) || 0
                  return
                }
                const due = new Date(String(dueDate))
                const daysDiff = Math.floor((now.getTime() - due.getTime()) / (1000 * 60 * 60 * 24))
                if (daysDiff <= 0) buckets.current += Number(inv.totalAmount) || 0
                else if (daysDiff <= 30) buckets.d1_30 += Number(inv.totalAmount) || 0
                else if (daysDiff <= 60) buckets.d31_60 += Number(inv.totalAmount) || 0
                else if (daysDiff <= 90) buckets.d61_90 += Number(inv.totalAmount) || 0
                else buckets.d90plus += Number(inv.totalAmount) || 0
              })
            const agingBuckets = [
              { label: t("未逾期"), value: buckets.current, overdue: false },
              { label: t("1-30天"), value: buckets.d1_30, overdue: true },
              { label: t("31-60天"), value: buckets.d31_60, overdue: true },
              { label: t("61-90天"), value: buckets.d61_90, overdue: true },
              { label: t("90天+"), value: buckets.d90plus, overdue: true },
            ]
            return (
              <>
                <div className="flex flex-wrap gap-x-5 gap-y-1 text-xs text-gray-600 tabular-nums">
                  {agingBuckets.map((bucket, i) => (
                    <span key={i} className={bucket.overdue && bucket.value > 0.01 ? "text-amber-600" : ""}>
                      {bucket.label} <span className="font-medium">RM {fmtMoney(bucket.value)}</span>
                    </span>
                  ))}
                </div>
                <p className="text-xs text-gray-400">
                  {safeInvoices.filter(inv => inv.status !== "paid").length} {t("笔未结清发票")}
                </p>
              </>
            )
          })()}
        </CardContent>
      </Card>

      {/* 资产负债概览 —— 会计三大表里的第二张 */}
      <Card>
        <CardContent className="pt-5 space-y-4">
          <h3
            className="text-sm font-semibold text-gray-900"
            title={t("时点报表 · 截至数据最新日（累计口径，不随上方月份切换）：应收 / 应付 / 累计损益（银行与现金栏需先在「银行对账」导入真实流水）")}
          >
            {t("资产负债概览")}
          </h3>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {/* 资产 */}
            <div className="space-y-2">
              <h4 className="text-xs font-medium text-gray-400">{t("资产")}</h4>
              <div className="flex justify-between text-sm">
                <span className="text-slate-600">{t("应收账款（未收发票）")}</span>
                <span className="font-medium tabular-nums">RM {fmtMoney(balanceSheet.receivable)}</span>
              </div>
              <div className="flex justify-between text-sm">
                <span className="text-slate-600">{t("减：客户待抵扣（多付未抵）")}</span>
                <span className="font-medium tabular-nums">− RM {fmtMoney(balanceSheet.creditPayable)}</span>
              </div>
              <div className="flex justify-between text-sm">
                <span className="text-slate-600">{t("银行 + 现金")}</span>
                <span className="text-slate-400 text-xs">{t("待导入流水")}</span>
              </div>
              <div className="flex justify-between text-sm pt-2 border-t font-semibold">
                <span>{t("资产合计（已知）")}</span>
                <span className="tabular-nums">RM {fmtMoney(balanceSheet.netReceivable)}</span>
              </div>
            </div>
            {/* 负债 */}
            <div className="space-y-2">
              <h4 className="text-xs font-medium text-gray-400">{t("负债")}</h4>
              <div className="flex justify-between text-sm">
                <span className="text-slate-600">{t("应付薪资（当月未发）")}</span>
                <span className="font-medium tabular-nums">RM {fmtMoney(balanceSheet.payableSalary)}</span>
              </div>
              <div className="flex justify-between text-sm">
                <span className="text-slate-600">{t("待抵扣余额（家长多付）")}</span>
                <span className="font-medium tabular-nums">RM {fmtMoney(balanceSheet.creditPayable)}</span>
              </div>
              <div className="flex justify-between text-sm">
                <span className="text-slate-600">{t("应付供应商")}</span>
                <span className="text-slate-400 text-xs">{t("暂无记录")}</span>
              </div>
              <div className="flex justify-between text-sm pt-2 border-t font-semibold">
                <span>{t("负债合计")}</span>
                <span className="tabular-nums">RM {fmtMoney(balanceSheet.payableSalary + balanceSheet.creditPayable)}</span>
              </div>
            </div>
            {/* 权益 / 损益 */}
            <div className="space-y-2">
              <h4 className="text-xs font-medium text-gray-400">{t("累计损益")}</h4>
              <div className="flex justify-between text-sm">
                <span className="text-slate-600">{t("累计收入（实收）")}</span>
                <span className="font-medium tabular-nums">RM {fmtMoney(balanceSheet.income)}</span>
              </div>
              <div className="flex justify-between text-sm">
                <span className="text-slate-600">{t("累计成本（支出 + 薪资）")}</span>
                <span className="font-medium tabular-nums">RM {fmtMoney(balanceSheet.cost)}</span>
              </div>
              <div className={`flex justify-between text-sm pt-2 border-t font-semibold ${balanceSheet.profit < 0 ? 'text-amber-600' : 'text-gray-900'}`}>
                <span>{t("累计利润")}</span>
                <span className="tabular-nums">RM {fmtMoney(balanceSheet.profit)}</span>
              </div>
            </div>
          </div>
        </CardContent>
      </Card>
    </div>
  )
}
