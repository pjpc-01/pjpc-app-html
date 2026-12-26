"use client"

import { useState } from "react"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Badge } from "@/components/ui/badge"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { DollarSign, CreditCard, FileText, TrendingUp, AlertCircle, Loader2, Wallet } from "lucide-react"
import { useFinancialStats } from "@/hooks/useFinancialStats"
import { useCenterScope } from "@/hooks/useCenterScope"
import { UNASSIGNED_CENTER } from "@/lib/center-scope"
import UtilityBillsCard from "./UtilityBillsCard"
import { useLanguage } from "@/contexts/language-context"

export default function FinanceOverview() {
  const { t } = useLanguage()
  // 分行筛选：全部 / 各分行 / 未分配
  const [centerFilter, setCenterFilter] = useState("all")
  const centerScope = useCenterScope()
  const { stats: financialStats, loading: financialLoading, error: financialError } = useFinancialStats(centerFilter)

  return (
    <div className="space-y-6">
      {/* Error Alert */}
      {financialError && (
        <Alert variant="destructive">
          <AlertCircle className="h-4 w-4" />
          <AlertDescription>{financialError}</AlertDescription>
        </Alert>
      )}

      {/* 分行筛选 */}
      <div className="w-56">
        <Label className="text-xs text-gray-500">{t("分行")}</Label>
        <Select value={centerFilter} onValueChange={setCenterFilter}>
          <SelectTrigger className="h-9">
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

      {/* Stats Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-6 mb-6">
        <Card className="hover:shadow-md transition-shadow">
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">{t("月收入")}</CardTitle>
            <DollarSign className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            {financialLoading ? (
              <div className="flex items-center">
                <Loader2 className="h-4 w-4 animate-spin mr-2" />
                <span className="text-sm text-gray-500">{t('teacher.loading')}</span>
              </div>
            ) : (
              <>
                <div className="whitespace-nowrap text-xl font-bold xl:text-2xl">RM {Number(financialStats.monthlyRevenue || 0).toLocaleString('en-MY', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</div>
                <p className="text-xs text-muted-foreground">{t("本月实时收入")}</p>
              </>
            )}
          </CardContent>
        </Card>

        <Card className="hover:shadow-md transition-shadow">
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">{t("待处理支付")}</CardTitle>
            <FileText className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            {financialLoading ? (
              <div className="flex items-center">
                <Loader2 className="h-4 w-4 animate-spin mr-2" />
                <span className="text-sm text-gray-500">{t('teacher.loading')}</span>
              </div>
            ) : (
              <>
                <div className="text-2xl font-bold">{financialStats.pendingPayments}</div>
                <p className="text-xs text-muted-foreground">{t("待处理支付数量")}</p>
              </>
            )}
          </CardContent>
        </Card>

        <Card className="hover:shadow-md transition-shadow">
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">{t("逾期支付")}</CardTitle>
            <CreditCard className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            {financialLoading ? (
              <div className="flex items-center">
                <Loader2 className="h-4 w-4 animate-spin mr-2" />
                <span className="text-sm text-gray-500">{t('teacher.loading')}</span>
              </div>
            ) : (
              <>
                <div className="text-2xl font-bold text-red-600">{financialStats.overduePayments}</div>
                <p className="text-xs text-muted-foreground">{t("逾期支付数量")}</p>
              </>
            )}
          </CardContent>
        </Card>

        <Card className="hover:shadow-md transition-shadow">
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">{t('finance.total_income')}</CardTitle>
            <TrendingUp className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            {financialLoading ? (
              <div className="flex items-center">
                <Loader2 className="h-4 w-4 animate-spin mr-2" />
                <span className="text-sm text-gray-500">{t('teacher.loading')}</span>
              </div>
            ) : (
              <>
                <div className="whitespace-nowrap text-xl font-bold xl:text-2xl">RM {Number(financialStats.totalRevenue || 0).toLocaleString('en-MY', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</div>
                <p className="text-xs text-muted-foreground">{t("累计总收入")}</p>
              </>
            )}
          </CardContent>
        </Card>

        <Card className="hover:shadow-md transition-shadow">
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">{t("本月净利润")}</CardTitle>
            <Wallet className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            {financialLoading ? (
              <div className="flex items-center">
                <Loader2 className="h-4 w-4 animate-spin mr-2" />
                <span className="text-sm text-gray-500">{t('teacher.loading')}</span>
              </div>
            ) : (
              <>
                <div className={`whitespace-nowrap text-xl font-bold xl:text-2xl ${financialStats.netProfit >= 0 ? 'text-green-600' : 'text-red-600'}`}>
                  RM {Number(financialStats.netProfit || 0).toLocaleString('en-MY', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                </div>
                <p className="text-xs text-muted-foreground">{t("收入 - 支出")}</p>
              </>
            )}
          </CardContent>
        </Card>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Card>
          <CardHeader>
            <CardTitle>{t("最近交易")}</CardTitle>
          </CardHeader>
          <CardContent>
            {financialLoading ? (
              <div className="flex items-center justify-center py-8">
                <Loader2 className="h-6 w-6 animate-spin mr-2" />
                <span>{t("加载交易数据...")}</span>
              </div>
            ) : financialStats.recentTransactions.length > 0 ? (
              <div className="space-y-3">
                {financialStats.recentTransactions.slice(0, 5).map((transaction) => (
                  <div key={transaction.id} className="flex justify-between items-center p-2 rounded-lg hover:bg-gray-50">
                    <div className="flex-1">
                      <div className="text-sm font-medium">{transaction.description}</div>
                      <div className="text-xs text-gray-500">{transaction.studentName}</div>
                    </div>
                    <div className="text-right">
                      <div className={`text-sm font-medium ${
                        transaction.type === 'refund' ? 'text-red-600' : 'text-green-600'
                      }`}>
                        {transaction.type === 'refund' ? '-' : '+'}RM {Number(transaction.amount || 0).toLocaleString('en-MY', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                      </div>
                      <div className="text-xs text-gray-500">{transaction.paymentMethod}</div>
                    </div>
                    {transaction.status !== 'completed' && (
                      <Badge
                        variant={transaction.status === 'pending' ? 'secondary' : 'destructive'}
                        className="ml-2"
                      >
                        {transaction.status === 'pending' ? '处理中' : '失败'}
                      </Badge>
                    )}
                  </div>
                ))}
              </div>
            ) : (
              <div className="text-center py-8 text-gray-500">
                <CreditCard className="h-8 w-8 mx-auto mb-2 text-gray-400" />
                <p>{t("暂无交易记录")}</p>
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>{t("月度收入趋势")}</CardTitle>
          </CardHeader>
          <CardContent>
            {financialLoading ? (
              <div className="flex items-center justify-center py-8">
                <Loader2 className="h-6 w-6 animate-spin mr-2" />
                <span>{t("加载趋势数据...")}</span>
              </div>
            ) : (
              <div className="space-y-3">
                {Object.entries(financialStats.revenueByMonth)
                  .sort(([a], [b]) => a.localeCompare(b))
                  .slice(-6)
                  .map(([month, revenue]) => (
                    <div key={month} className="flex items-center justify-between gap-3">
                      <span className="text-sm text-slate-600">{month}</span>
                      <span className="font-mono text-sm text-slate-900">RM {Number(revenue || 0).toLocaleString('en-MY', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
                    </div>
                  ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      <div className="mt-6">
        <UtilityBillsCard />
      </div>
    </div>
  )
}