"use client"

import { useState, useEffect } from "react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger, DialogFooter } from "@/components/ui/dialog"
import { Badge } from "@/components/ui/badge"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { toast } from "sonner"
import { Plus, Pencil, Trash2 } from "lucide-react"
import { useLanguage } from "@/contexts/language-context"

const BUDGET_CATEGORIES = [
  "Rent", "Utilities", "Salary", "Supplies", "Food",
  "Transport", "Marketing", "Maintenance", "Other"
]

const CATEGORY_LABELS: Record<string, string> = {
  Rent: "租金", Utilities: "水电", Salary: "薪资", Supplies: "文具教材",
  Food: "餐饮", Transport: "交通", Marketing: "推广", Maintenance: "维修", Other: "其他"
}


interface Budget {
  id: string
  category: string
  month: number
  year: number
  budgetAmount: number
  spent: number
  variance: number
  percentage: number
  notes?: string
  status?: string
}

interface BudgetSummary {
  totalBudget: number
  totalSpent: number
  variance: number
}

export default function BudgetManagement() {
  const { t } = useLanguage()
  const now = new Date()
  const [month, setMonth] = useState(now.getMonth() + 1)
  const [year, setYear] = useState(now.getFullYear())
  const [budgets, setBudgets] = useState<Budget[]>([])
  const [summary, setSummary] = useState<BudgetSummary>({ totalBudget: 0, totalSpent: 0, variance: 0 })
  const [loading, setLoading] = useState(true)
  const [showAdd, setShowAdd] = useState(false)
  const [editingId, setEditingId] = useState<string | null>(null)

  const [formData, setFormData] = useState({
    category: "",
    budgetAmount: "",
    notes: ""
  })

  const fetchBudgets = async () => {
    setLoading(true)
    try {
      const res = await fetch(`/api/finance/budgets?month=${month}&year=${year}`)
      const data = await res.json()
      if (data.success) {
        setBudgets(data.data?.budgets || [])
        setSummary(data.data?.summary || { totalBudget: 0, totalSpent: 0, variance: 0 })
      }
    } catch (err) {
      console.error("Failed to fetch budgets:", err)
    }
    setLoading(false)
  }

  useEffect(() => { fetchBudgets() }, [month, year])

  const resetForm = () => {
    setFormData({ category: "", budgetAmount: "", notes: "" })
    setEditingId(null)
  }

  const handleSave = async () => {
    if (!formData.category || !formData.budgetAmount) {
      toast.error(t("请填写类别和预算金额"))
      return
    }

    const payload = {
      category: formData.category,
      month,
      year,
      budgetAmount: Number(formData.budgetAmount),
      notes: formData.notes || undefined,
      status: "active"
    }

    try {
      let res
      if (editingId) {
        res = await fetch(`/api/finance/budgets?id=${editingId}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload)
        })
      } else {
        res = await fetch("/api/finance/budgets", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload)
        })
      }
      const data = await res.json()
      if (data.success) {
        toast.success(editingId ? "预算已更新" : "预算已创建")
        setShowAdd(false)
        resetForm()
        fetchBudgets()
      } else {
        toast.error(data.error || "保存失败")
      }
    } catch (err: any) {
      toast.error(err.message || "保存失败")
    }
  }

  const handleDelete = async (id: string) => {
    if (!confirm(t("确定删除此预算？"))) return
    try {
      const res = await fetch(`/api/finance/budgets?id=${id}`, { method: "DELETE" })
      const data = await res.json()
      if (data.success) {
        toast.success(t("已删除"))
        fetchBudgets()
      }
    } catch (err: any) {
      toast.error(err.message || "删除失败")
    }
  }

  const handleEdit = (budget: Budget) => {
    setFormData({
      category: budget.category,
      budgetAmount: String(budget.budgetAmount),
      notes: budget.notes || ""
    })
    setEditingId(budget.id)
    setShowAdd(true)
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <Select value={String(month)} onValueChange={v => setMonth(Number(v))}>
            <SelectTrigger className="w-28"><SelectValue /></SelectTrigger>
            <SelectContent>
              {Array.from({ length: 12 }, (_, i) => (
                <SelectItem key={i + 1} value={String(i + 1)}>{i + 1}{t("月")}</SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select value={String(year)} onValueChange={v => setYear(Number(v))}>
            <SelectTrigger className="w-24"><SelectValue /></SelectTrigger>
            <SelectContent>
              {[2025, 2026, 2027].map(y => (
                <SelectItem key={y} value={String(y)}>{y}{t("年")}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <Dialog open={showAdd} onOpenChange={v => { setShowAdd(v); if (!v) resetForm() }}>
          <DialogTrigger asChild>
            <Button size="sm"><Plus className="h-4 w-4 mr-1" />{t("设置预算")}</Button>
          </DialogTrigger>
          <DialogContent>
            <DialogHeader><DialogTitle>{editingId ? "编辑预算" : "设置预算"}</DialogTitle></DialogHeader>
            <div className="space-y-3">
              <div>
                <Label>{t("类别 *")}</Label>
                <Select value={formData.category} onValueChange={v => setFormData(p => ({...p, category: v}))}>
                  <SelectTrigger><SelectValue placeholder={t("选择费用类别")} /></SelectTrigger>
                  <SelectContent>
                    {BUDGET_CATEGORIES.map(c => (
                      <SelectItem key={c} value={c}>{CATEGORY_LABELS[c] || c}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label>{t("预算金额 (RM) *")}</Label>
                <Input type="number" step="0.01" value={formData.budgetAmount} onChange={e => setFormData(p => ({...p, budgetAmount: e.target.value}))} placeholder="0.00" />
              </div>
              <div>
                <Label>{t('teacher.notes')}</Label>
                <Input value={formData.notes} onChange={e => setFormData(p => ({...p, notes: e.target.value}))} placeholder={t("预算说明")} />
              </div>
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={() => { setShowAdd(false); resetForm() }}>{t('report.cancel')}</Button>
              <Button onClick={handleSave}>{t('report.save')}</Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </div>

      {/* Summary */}
      <div className="grid grid-cols-3 rounded-lg border divide-x divide-gray-200">
        <div className="px-4 py-3">
          <p className="text-xs text-gray-500">{t("预算总额")}</p>
          <p className="mt-1 text-lg font-semibold tabular-nums text-gray-900 whitespace-nowrap">RM {summary.totalBudget.toFixed(2)}</p>
        </div>
        <div className="px-4 py-3">
          <p className="text-xs text-gray-500">{t("实际支出")}</p>
          <p className="mt-1 text-lg font-semibold tabular-nums text-gray-900 whitespace-nowrap">RM {summary.totalSpent.toFixed(2)}</p>
        </div>
        <div className="px-4 py-3">
          <p className="text-xs text-gray-500">{t("结余")}</p>
          <p className={`mt-1 text-lg font-semibold tabular-nums whitespace-nowrap ${summary.variance < 0 ? "text-red-600" : "text-gray-900"}`}>RM {summary.variance.toFixed(2)}</p>
        </div>
      </div>

      {/* Budget vs Actual Table */}
      {loading ? (
        <div className="rounded-lg border divide-y divide-gray-100">
          {[0, 1, 2].map(i => (
            <div key={i} className="flex items-center gap-4 px-4 py-3">
              <div className="h-4 w-20 rounded bg-gray-100 animate-pulse" />
              <div className="h-4 w-16 rounded bg-gray-100 animate-pulse" />
              <div className="h-4 w-16 rounded bg-gray-100 animate-pulse" />
              <div className="h-2 flex-1 rounded bg-gray-100 animate-pulse" />
            </div>
          ))}
        </div>
      ) : budgets.length === 0 ? (
        <div className="rounded-lg border px-4 py-8 text-center text-sm text-gray-500">
          {t("暂无预算数据")}
        </div>
      ) : (
        <div className="rounded-lg border overflow-hidden">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t("费用类别")}</TableHead>
                <TableHead className="text-right whitespace-nowrap">{t("预算 (RM)")}</TableHead>
                <TableHead className="text-right whitespace-nowrap">{t("实际 (RM)")}</TableHead>
                <TableHead className="text-right whitespace-nowrap">{t("差异 (RM)")}</TableHead>
                <TableHead className="whitespace-nowrap">{t("使用率")}</TableHead>
                <TableHead className="text-center">{t('teacher.status')}</TableHead>
                <TableHead className="text-right">{t('teacher.actions')}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {budgets.map(b => {
                const spent = b.spent || 0
                const budgetAmt = b.budgetAmount || 0
                const percentage = budgetAmt > 0 ? (spent / budgetAmt) * 100 : 0
                const variance = budgetAmt - spent
                const isOver = percentage > 100
                const isWarning = percentage >= 80 && percentage <= 100
                return (
                  <TableRow key={b.id}>
                    <TableCell className="text-gray-900">
                      {CATEGORY_LABELS[b.category] || b.category}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">RM {b.budgetAmount.toFixed(2)}</TableCell>
                    <TableCell className="text-right tabular-nums">RM {b.spent.toFixed(2)}</TableCell>
                    <TableCell className={`text-right tabular-nums whitespace-nowrap ${variance < 0 ? "text-red-600" : "text-gray-900"}`}>
                      {variance >= 0 ? "+" : ""}RM {variance.toFixed(2)}
                    </TableCell>
                    <TableCell className="w-40">
                      <div className="flex items-center gap-2">
                        <div className="flex-1 h-1.5 bg-gray-100 rounded-full overflow-hidden">
                          <div
                            className="h-full rounded-full bg-gray-800 transition-all"
                            style={{ width: `${Math.min(percentage, 100)}%` }}
                          />
                        </div>
                        <span className={`w-9 text-right text-xs tabular-nums ${isOver ? "text-red-600" : "text-gray-500"}`}>
                          {percentage.toFixed(0)}%
                        </span>
                      </div>
                    </TableCell>
                    <TableCell className="text-center whitespace-nowrap">
                      {isOver ? (
                        <Badge variant="destructive" className="text-xs">{t("超支")}</Badge>
                      ) : isWarning ? (
                        <Badge variant="secondary" className="text-xs bg-amber-100 text-amber-800">{t("接近上限")}</Badge>
                      ) : (
                        <span className="text-xs text-gray-400">{t('common.normal')}</span>
                      )}
                    </TableCell>
                    <TableCell className="text-right">
                      <div className="flex justify-end gap-1">
                        <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => handleEdit(b)}>
                          <Pencil className="h-3 w-3" />
                        </Button>
                        <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => handleDelete(b.id)}>
                          <Trash2 className="h-3 w-3 text-gray-400" />
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                )
              })}
            </TableBody>
          </Table>
        </div>
      )}

    </div>
  )
}
