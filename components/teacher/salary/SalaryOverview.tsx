"use client"

/**
 * 薪资页顶部：紧凑汇总 + 薪资参数（收进弹窗，不占页面高度）。
 * 原来五张彩色 KPI 卡 + 常驻的设置表单占掉第一屏，2026-12-29 按 UI-UNSLOP 清单收紧。
 */
import { useState } from "react"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Button } from "@/components/ui/button"
import { useLanguage } from "@/contexts/language-context"
import { Settings } from "lucide-react"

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
  const [ratesOpen, setRatesOpen] = useState(false)

  const stat = (label: string, value: string) => (
    <div className="min-w-0">
      <div className="text-[11px] text-neutral-400">{label}</div>
      <div className="mt-0.5 truncate text-[15px] font-semibold tabular-nums text-neutral-900">{value}</div>
    </div>
  )

  return (
    <>
      <div className="rounded-md border border-neutral-200 bg-white p-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="text-[11px] text-neutral-400">{t("本月应发薪资（按结构）")}</div>
            <div className="mt-0.5 text-2xl font-bold tabular-nums text-neutral-900">
              {monthlyExpected.loading ? t("计算中...") : formatCurrency(monthlyExpected.total)}
            </div>
            <div className="mt-0.5 text-[10.5px] text-neutral-400">
              {t("月薪")} {monthlyExpected.monthlyCount} {t("人")} {formatCurrency(monthlyExpected.monthly)} {t("· 时薪")} {monthlyExpected.hourlyCount} {t("人")} {formatCurrency(monthlyExpected.hourly)}
            </div>
          </div>
          <Button variant="outline" size="sm" onClick={() => setRatesOpen(true)}>
            <Settings className="mr-1.5 h-3.5 w-3.5" />
            {t("薪资参数")}
          </Button>
        </div>

        <div className="mt-4 grid grid-cols-2 gap-3 border-t border-neutral-100 pt-3 md:grid-cols-4">
          {stat(t("总薪资支出"), formatCurrency(stats.totalGrossSalary))}
          {stat(t("净薪资支出"), formatCurrency(stats.totalNetSalary))}
          {stat(t("平均薪资"), formatCurrency(stats.averageSalary))}
          {stat(t("薪资记录数"), String(stats.recordCount))}
        </div>
      </div>

      <Dialog open={ratesOpen} onOpenChange={setRatesOpen}>
        <DialogContent className="max-h-[90dvh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{t("薪资参数设置")}</DialogTitle>
            <DialogDescription>{t("设置 EPF、SOCSO、EIS、所得税等默认扣款比率，新建薪资结构时自动应用")}</DialogDescription>
          </DialogHeader>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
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
              <p className="mt-1 text-xs text-neutral-500">{t("雇员公积金")}</p>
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
              <p className="mt-1 text-xs text-neutral-500">{t("每月预扣税（0=不扣）")}</p>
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
              <p className="mt-1 text-xs text-neutral-500">{t("雇主公积金")}</p>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </>
  )
}
