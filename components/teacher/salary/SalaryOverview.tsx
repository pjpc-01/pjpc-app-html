"use client"

/**
 * 薪资页顶部：五张统计卡 + 全局薪资参数（EPF / PCB / 雇主 EPF）。
 *
 * 从 TeacherSalaryManagement（当时 2569 行、40 个 useState）里拆出来的第一块。
 * 这一块是纯展示 + 一处写回（updateGlobalRates 仍由父组件实现），
 * 拆出来不改变任何行为，只是把顶部这段 JSX 从大文件里挪走。
 */
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { useLanguage } from "@/contexts/language-context"
import { Calendar, Calculator, DollarSign, FileText, Settings, TrendingUp } from "lucide-react"

export interface SalaryRates {
  epf: number
  socso: number
  eis: number
  tax: number
  epf_employer: number
  socso_employer: number
  eis_employer: number
}

export interface MonthlyExpected {
  loading: boolean
  total: number
  monthlyCount: number
  monthly: number
  hourlyCount: number
  hourly: number
}

export interface SalaryStats {
  totalGrossSalary: number
  totalNetSalary: number
  averageSalary: number
  recordCount: number
}

const formatCurrency = (amount: number) =>
  `RM ${(amount || 0).toLocaleString('en-MY', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`

interface Props {
  monthlyExpected: MonthlyExpected
  stats: SalaryStats
  globalRates: SalaryRates
  updateGlobalRates: (updates: Partial<SalaryRates>) => void | Promise<void>
}

export default function SalaryOverview({ monthlyExpected, stats, globalRates, updateGlobalRates }: Props) {
  const { t } = useLanguage()

  return (
    <>
      {/* 统计卡片 */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-4">
        {/* 本月（当前月）应发薪资 —— 按薪资结构总额计算 */}
        <Card className="border-blue-200 bg-blue-50/40">
          <CardContent className="p-6">
            <div className="flex items-center">
              <Calendar className="h-8 w-8 text-blue-600" />
              <div className="ml-4 min-w-0">
                <p className="text-sm font-medium text-gray-600">{t("本月应发薪资（按结构）")}</p>
                <p className="text-2xl font-bold text-blue-700">
                  {monthlyExpected.loading ? '计算中...' : formatCurrency(monthlyExpected.total)}
                </p>
                <p className="text-[11px] text-gray-500 mt-0.5">
                  {t("月薪")} {monthlyExpected.monthlyCount} {t("人")} {formatCurrency(monthlyExpected.monthly)} {t("· 时薪")} {monthlyExpected.hourlyCount} {t("人")} {formatCurrency(monthlyExpected.hourly)}
                </p>
              </div>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-6">
            <div className="flex items-center">
              <DollarSign className="h-8 w-8 text-green-600" />
              <div className="ml-4">
                <p className="text-sm font-medium text-gray-600">{t("总薪资支出")}</p>
                <p className="text-2xl font-bold text-gray-900">{formatCurrency(stats.totalGrossSalary)}</p>
              </div>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-6">
            <div className="flex items-center">
              <Calculator className="h-8 w-8 text-blue-600" />
              <div className="ml-4">
                <p className="text-sm font-medium text-gray-600">{t("净薪资支出")}</p>
                <p className="text-2xl font-bold text-gray-900">{formatCurrency(stats.totalNetSalary)}</p>
              </div>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-6">
            <div className="flex items-center">
              <TrendingUp className="h-8 w-8 text-purple-600" />
              <div className="ml-4">
                <p className="text-sm font-medium text-gray-600">{t("平均薪资")}</p>
                <p className="text-2xl font-bold text-gray-900">{formatCurrency(stats.averageSalary)}</p>
              </div>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-6">
            <div className="flex items-center">
              <FileText className="h-8 w-8 text-orange-600" />
              <div className="ml-4">
                <p className="text-sm font-medium text-gray-600">{t("薪资记录数")}</p>
                <p className="text-2xl font-bold text-gray-900">{stats.recordCount}</p>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* 全局薪资参数设置 */}
      <Card className="mb-6 border-blue-200 bg-blue-50/30">
        <CardHeader className="pb-2">
          <CardTitle className="text-base flex items-center gap-2">
            <Settings className="h-4 w-4" />
            {t("薪资参数设置")}
          </CardTitle>
          <CardDescription>{t("设置 EPF、SOCSO、EIS、所得税等默认扣款比率，新建薪资结构时自动应用")}</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            <div>
              <Label htmlFor="global_epf">{t("EPF 雇员比率 (%)")}</Label>
              <Input
                id="global_epf"
                type="number"
                step="0.1"
                min="0"
                max="100"
                value={(globalRates.epf * 100).toFixed(1)}
                onChange={(e) => updateGlobalRates({ epf: (parseFloat(e.target.value) || 0) / 100 })}
                className="bg-white"
              />
              <p className="text-xs text-gray-500 mt-1">{t("雇员公积金")}</p>
            </div>
            <div>
              <Label htmlFor="global_tax">{t("PCB 税率 (%)")}</Label>
              <Input
                id="global_tax"
                type="number"
                step="0.1"
                min="0"
                max="100"
                value={(globalRates.tax * 100).toFixed(1)}
                onChange={(e) => updateGlobalRates({ tax: (parseFloat(e.target.value) || 0) / 100 })}
                className="bg-white"
              />
              <p className="text-xs text-gray-500 mt-1">{t("每月预扣税（0=不扣）")}</p>
            </div>
            <div>
              <Label htmlFor="global_epf_employer">{t("EPF 雇主比率 (%)")}</Label>
              <Input
                id="global_epf_employer"
                type="number"
                step="0.1"
                min="0"
                max="100"
                value={(globalRates.epf_employer * 100).toFixed(1)}
                onChange={(e) => updateGlobalRates({ epf_employer: (parseFloat(e.target.value) || 0) / 100 })}
                className="bg-white"
              />
              <p className="text-xs text-gray-500 mt-1">{t("雇主公积金")}</p>
            </div>
          </div>
        </CardContent>
      </Card>
    </>
  )
}
