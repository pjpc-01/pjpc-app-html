"use client"
import { localDateKey } from '@/lib/date-utils'

import React, { useState, useRef, useEffect } from "react"
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { 
  Table, 
  TableBody, 
  TableCell, 
  TableHead, 
  TableHeader, 
  TableRow 
} from "@/components/ui/table"
import { useLanguage } from "@/contexts/language-context"
import { 
  Dialog, 
  DialogContent, 
  DialogHeader, 
  DialogTitle, 
  DialogTrigger, 
  DialogDescription
} from "@/components/ui/dialog"
import { 
  Select, 
  SelectContent, 
  SelectItem, 
  SelectTrigger, 
  SelectValue 
} from "@/components/ui/select"
import { 
  Plus, 
  Trash2, 
  Download, 
  Calendar as CalendarIcon, 
  Tag,
  CreditCard,
  FileText,
  DollarSign,
  Paperclip,
  Loader2,
  Eye,
  X,
  Briefcase,
  Building,
  Zap,
  Megaphone,
  Pen,
  Wrench,
  MoreHorizontal,
  Tags
} from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { useExpenses } from "@/hooks/useExpenses"
import { useSearchParams } from "next/navigation"
import { useCenters } from "@/hooks/useCenters"
import { formatDate, toLocalMonthKey } from "@/lib/utils"
import UtilityBillsCard from "./UtilityBillsCard"
import BankStatementsCard from "./BankStatementsCard"
import { useExpenseCategories } from "@/hooks/useExpenseCategories"
import ExpenseCategoryManager from "./shared/ExpenseCategoryManager"


// 类别名称/颜色/排序改为从 PB 集合 expense_categories 读（见 useExpenseCategories）
// 这里只保留图标映射（自定义类别用默认图标）
const CATEGORY_ICONS: Record<string, any> = {
  salary: Briefcase, rent: Building, utilities: Zap, marketing: Megaphone,
  stationery: Pen, maintenance: Wrench, misc: MoreHorizontal,
}
const iconFor = (key: string) => CATEGORY_ICONS[key] || Tags

export default function ExpenseManagement() {
  const { t } = useLanguage()
  const searchParams = useSearchParams()
  const centerParam = searchParams.get("center")
  const { centers } = useCenters()
  // 自定义支出类别（PB: expense_categories）
  const cat = useExpenseCategories()
  const [isCategoryManagerOpen, setIsCategoryManagerOpen] = useState(false)
  
  const { 
    expenses, 
    loading, 
    error, 
    createExpense, 
    createExpenseWithReceipt,
    deleteExpense,
    clearExpenseReceipt
  } = useExpenses()
  
  const [isAddDialogOpen, setIsAddDialogOpen] = useState(false)
  const [receiptFile, setReceiptFile] = useState<File | null>(null)
  const [receiptPreview, setReceiptPreview] = useState<string | null>(null)
  const [ocrBusy, setOcrBusy] = useState(false)
  const [ocrMsg, setOcrMsg] = useState("")
  const [ocrOk, setOcrOk] = useState(false)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const ocrSeq = useRef(0)
  const [newExpense, setNewExpense] = useState({
    date: localDateKey(),
    category: "",
    description: "",
    amount: "",
    method: "Bank Transfer",
    centerId: ""
  })
  // 分摊：同一张收据平分（或自定义）给 B14 和 PU1 两个分行
  const [splitMode, setSplitMode] = useState(false)
  const [splitB14, setSplitB14] = useState("")
  const [splitPu1, setSplitPu1] = useState("")
  const [centerFilter, setCenterFilter] = useState(centerParam || "all")

  const b14Center = centers.find((c: any) => c.code === "BATU14")
  const pu1Center = centers.find((c: any) => c.code === "PU1")
  const totalNum = parseFloat(newExpense.amount)
  const round2 = (n: number) => Math.round(n * 100) / 100
  const fillHalves = (amountStr: string) => {
    const total = parseFloat(amountStr)
    if (isNaN(total) || total <= 0) { setSplitB14(""); setSplitPu1(""); return }
    const a = round2(total / 2)
    setSplitB14(a.toFixed(2))
    setSplitPu1(round2(total - a).toFixed(2))
  }
  const handleAmountChange = (v: string) => {
    setNewExpense((p) => ({ ...p, amount: v }))
    if (splitMode) fillHalves(v)
  }
  const toggleSplit = (on: boolean) => {
    setSplitMode(on)
    if (on) fillHalves(newExpense.amount)
  }
  const handleSplitB14Change = (v: string) => {
    setSplitB14(v)
    const b = parseFloat(v)
    if (!isNaN(totalNum) && totalNum > 0 && !isNaN(b)) setSplitPu1(round2(Math.max(totalNum - b, 0)).toFixed(2))
  }
  const handleSplitPu1Change = (v: string) => {
    setSplitPu1(v)
    const p = parseFloat(v)
    if (!isNaN(totalNum) && totalNum > 0 && !isNaN(p)) setSplitB14(round2(Math.max(totalNum - p, 0)).toFixed(2))
  }
  const splitSumValid = splitMode && !!b14Center && !!pu1Center && !isNaN(totalNum) && totalNum > 0
    && !isNaN(parseFloat(splitB14)) && !isNaN(parseFloat(splitPu1))
    && Math.abs(parseFloat(splitB14) + parseFloat(splitPu1) - totalNum) <= 0.005

  useEffect(() => { if (centerParam) setCenterFilter(centerParam) }, [centerParam])

  const isFormValid = newExpense.category !== "" && newExpense.amount !== "" && newExpense.description.trim() !== ""
    && (splitMode ? splitSumValid : !!newExpense.centerId)

  const clearSplit = () => {
    setSplitMode(false)
    setSplitB14("")
    setSplitPu1("")
  }

  const handleAddExpense = async () => {
    try {
      if (splitMode) {
        if (!b14Center || !pu1Center) throw new Error("找不到 B14 / PU1 分行")
        const b14Amt = parseFloat(splitB14)
        const pu1Amt = parseFloat(splitPu1)
        if (isNaN(b14Amt) || isNaN(pu1Amt) || Math.abs(b14Amt + pu1Amt - totalNum) > 0.005) {
          throw new Error("两边分摊金额合计要等于总金额")
        }
        const group = `split-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
        const base = {
          date: newExpense.date,
          category: newExpense.category,
          description: newExpense.description,
          method: newExpense.method,
        }
        const created: any[] = []
        try {
          if (receiptFile) {
            created.push(await createExpenseWithReceipt({ ...base, amount: b14Amt, centerId: b14Center.id, split_group: group }, receiptFile))
            created.push(await createExpenseWithReceipt({ ...base, amount: pu1Amt, centerId: pu1Center.id, split_group: group }, receiptFile))
          } else {
            created.push(await createExpense({ ...base, amount: b14Amt, centerId: b14Center.id, split_group: group }))
            created.push(await createExpense({ ...base, amount: pu1Amt, centerId: pu1Center.id, split_group: group }))
          }
        } catch (e) {
          // 第二条失败就把第一条删掉，避免半边记录
          if (created.length === 1 && created[0]?.id) {
            try { await deleteExpense(created[0].id) } catch { /* ignore */ }
          }
          throw e
        }
      } else {
        if (receiptFile) {
          await createExpenseWithReceipt({
            date: newExpense.date,
            category: newExpense.category,
            description: newExpense.description,
            amount: parseFloat(newExpense.amount),
            method: newExpense.method,
            centerId: newExpense.centerId || undefined
          }, receiptFile)
        } else {
          await createExpense({
            date: newExpense.date,
            category: newExpense.category,
            description: newExpense.description,
            amount: parseFloat(newExpense.amount),
            method: newExpense.method,
            centerId: newExpense.centerId || undefined
          })
        }
      }
      setIsAddDialogOpen(false)
      receiptFileCleanup()
      clearSplit()
      setNewExpense({
        date: localDateKey(),
        category: "",
        description: "",
        amount: "",
        method: "Bank Transfer",
        centerId: ""
      })
    } catch (err) {
      alert(explainUploadError(err))
    }
  }

  /** 月结单里某笔交易 → 打开「添加支出」并预填（会计核对后再保存） */
  const expenseFromTx = (tx: { date: string; amount: number; description: string; category?: string }) => {
    const guessCat = tx.category ? cat.categories.find((c) => c.name === tx.category) : null
    receiptFileCleanup()
    setNewExpense({
      date: tx.date || localDateKey(),
      category: guessCat?.key || "",
      description: (tx.description || "").slice(0, 200),
      amount: Number(tx.amount) ? String(tx.amount) : "",
      method: "Bank Transfer",
      centerId: "",
    })
    setOcrMsg("")
    setOcrOk(false)
    clearSplit()
    setIsAddDialogOpen(true)
  }

  const receiptFileCleanup = () => {
    ocrSeq.current++ // 作废还在跑的 OCR（免得取消后结果又盖回表单）
    setOcrBusy(false)
    setReceiptFile(null)
    setOcrMsg("")
    setOcrOk(false)
    if (receiptPreview) {
      URL.revokeObjectURL(receiptPreview)
      setReceiptPreview(null)
    }
  }

  /** 清空表单（取消/重新打开时用，避免上一次的金额、说明、收据残留在下一次） */
  const resetExpenseForm = () => {
    receiptFileCleanup()
    clearSplit()
    setNewExpense({
      date: localDateKey(),
      category: "",
      description: "",
      amount: "",
      method: "Bank Transfer",
      centerId: ""
    })
    setOcrMsg("")
    setOcrOk(false)
  }

  // 收据附件限制（与 PB expenses.receipt 字段配置保持一致）
  const MAX_RECEIPT_MB = 20
  const MAX_RECEIPT_BYTES = MAX_RECEIPT_MB * 1024 * 1024
  const ALLOWED_RECEIPT_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf']

  /** 把后端/网络的原始错误翻成人话（原来不管什么原因都只说「请重试」，看不到真正原因） */
  const explainUploadError = (err: any) => {
    const msg = String(err?.message || err || '')
    if (msg.includes('validation_file_size_limit')) {
      const m = msg.match(/maximum allowed file size is (\d+) bytes/)
      const mb = m ? Math.round(Number(m[1]) / 1024 / 1024) : MAX_RECEIPT_MB
      return `收据文件太大（上限 ${mb}MB）。请压缩后再上传，或改用图片。`
    }
    if (msg.includes('validation_file_type') || msg.toLowerCase().includes('mime')) {
      return '收据文件格式不支持，请用 JPG / PNG / WebP / PDF。'
    }
    if (msg.includes('Failed to fetch') || msg.includes('NetworkError')) {
      return '上传失败：网络中断或文件过大导致连接中断，请重试。'
    }
    return `添加支出记录失败：${msg.slice(0, 200) || '未知错误'}`
  }

  /** 收据 OCR：上传后自动读 日期 / 金额 / 商家 / 类别，预填到表单（识别不准就手动改） */
  const runOcr = async (f: File) => {
    const seq = ++ocrSeq.current
    setOcrBusy(true)
    setOcrMsg("")
    setOcrOk(false)
    try {
      const fd = new FormData()
      fd.append("file", f)
      const r = await fetch("/api/finance/expenses/ocr", { method: "POST", body: fd })
      const d = await r.json().catch(() => ({}))
      if (seq !== ocrSeq.current) return
      if (!r.ok || !d?.success) throw new Error(String(d?.error || `HTTP ${r.status}`))
      const flds = d.fields || {}
      const guessCat = flds.category ? cat.categories.find((c) => c.name === String(flds.category)) : null
      setNewExpense((prev) => ({
        ...prev,
        ...(flds.date ? { date: String(flds.date) } : {}),
        ...(flds.amount ? { amount: String(flds.amount) } : {}),
        ...(flds.vendor && !prev.description.trim() ? { description: String(flds.vendor) } : {}),
        ...(guessCat && !prev.category ? { category: guessCat.key } : {}),
      }))
      const got = [flds.date, flds.amount, flds.vendor].filter(Boolean).length
      if (got === 0) {
        setOcrOk(false)
        setOcrMsg(t("没有认出内容，请手动填写"))
      } else {
        setOcrOk(true)
        setOcrMsg(t("已从收据读出，请核对"))
      }
    } catch {
      if (seq !== ocrSeq.current) return
      setOcrOk(false)
      setOcrMsg(t("识别失败，可手动填写"))
    } finally {
      if (seq === ocrSeq.current) setOcrBusy(false)
    }
  }

  const handleReceiptFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    // 选文件时就挡住，不用等提交才报错
    if (!ALLOWED_RECEIPT_TYPES.includes(file.type)) {
      alert(`不支持的格式：${file.type || '未知'}\n请使用 JPG / PNG / WebP / PDF。`)
      e.target.value = ''
      return
    }
    if (file.size > MAX_RECEIPT_BYTES) {
      alert(`文件太大：${(file.size / 1024 / 1024).toFixed(1)}MB，上限 ${MAX_RECEIPT_MB}MB。\n请压缩后再上传。`)
      e.target.value = ''
      return
    }
    setReceiptFile(file)
    // Create preview URL for images
    if (file.type.startsWith('image/')) {
      setReceiptPreview(URL.createObjectURL(file))
    } else {
      setReceiptPreview(null)
    }
    void runOcr(file)
  }

  // 凭证必须走 Next 代理：直连 127.0.0.1:8090 只有本机能开，用户在自己电脑上点就是空页
  const getReceiptUrl = (filename: string, recordId: string) => {
    return `/api/pocketbase-proxy/api/files/expenses/${recordId}/${encodeURIComponent(filename)}`
  }

  const handleDeleteExpense = async (id: string) => {
    if (confirm(t("确定要删除此支出记录吗？"))) {
      try {
        await deleteExpense(id)
      } catch (err) {
        alert(t("删除失败，请重试"))
      }
    }
  }

  const safeExpenses = Array.isArray(expenses) ? expenses : []

  // Month filter
  const [monthFilter, setMonthFilter] = useState("all")
  const [visibleCount, setVisibleCount] = useState(50)
  useEffect(() => { setVisibleCount(50) }, [monthFilter, centerFilter, centerParam])
  const currentMonth = toLocalMonthKey()
  const months = [...new Set(safeExpenses.map(e => (e.date || "").slice(0, 7)).filter(Boolean))].sort().reverse()

  const filteredExpenses = safeExpenses.filter(e => {
    // Month filter
    if (monthFilter !== "all" && !(e.date || "").startsWith(monthFilter)) return false
    // Center filter（B14 / PU1）
    if (centerFilter !== "all" && e.centerId !== centerFilter) return false
    return true
  })

  const filteredTotal = filteredExpenses.reduce((sum, e) => sum + (e.amount || 0), 0)
  const visibleExpenses = filteredExpenses.slice(0, visibleCount)

  // 2026-12-17 老板：总汇（总支出/笔数/最大单笔/分类汇总）要跟所选月份走，不是一直放全量
  const totalExpenses = filteredTotal

  // Category breakdown（跟着筛选后的月份算）
  const categoryTotals = filteredExpenses.reduce((acc, e) => {
    const cat = e.category || "misc"
    acc[cat] = (acc[cat] || 0) + (e.amount || 0)
    return acc
  }, {} as Record<string, number>)

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap justify-between items-end gap-2">
        <div className="flex flex-wrap items-center gap-3">
          <Select value={centerFilter} onValueChange={setCenterFilter}>
            <SelectTrigger className="w-32">
              <SelectValue placeholder={t("全部分行")} />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">{t("全部分行")}</SelectItem>
              {centers.map((c: any) => (
                <SelectItem key={c.id} value={c.id}>
                  {c.code === "BATU14" ? "B14" : c.code} · {c.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          {months.length > 0 && (
            <Select value={monthFilter} onValueChange={setMonthFilter}>
              <SelectTrigger className="w-36">
                <SelectValue placeholder={t("全部月份")} />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">{t("全部月份")}</SelectItem>
                {months.map(m => (
                  <SelectItem key={m} value={m}>{m}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
          <Button variant="outline" className="flex items-center gap-2" onClick={() => {
            const csv = "日期,类别,描述,分行,方式,金额\n" + filteredExpenses.map(e => {
              const catName = cat.labelOf(e.category)
              const center = centers.find(c => c.id === e.centerId)
              const centerName = center ? `${center.code}-${center.name}` : "-"
              return `"${e.date}","${catName}","${e.description}","${centerName}","${e.method}","${e.amount}"`
            }).join("\n")
            const blob = new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8" })
            const url = URL.createObjectURL(blob)
            const a = document.createElement("a")
            a.href = url; a.download = `expenses_${localDateKey()}.csv`
            a.click(); URL.revokeObjectURL(url)
          }}>
            <Download className="h-4 w-4" /> {t("导出账单")}
          </Button>
          <Button variant="outline" onClick={() => setIsCategoryManagerOpen(true)} className="flex items-center gap-2">
            <Tags className="h-4 w-4" /> {t("管理类别")}
          </Button>
          <Dialog open={isAddDialogOpen} onOpenChange={(v) => { setIsAddDialogOpen(v); if (!v) resetExpenseForm() }}>
            <DialogTrigger asChild>
              <Button onClick={resetExpenseForm} className="flex items-center gap-2 bg-red-600 hover:bg-red-700 text-white shadow-sm">
                <Plus className="h-4 w-4" /> {t("添加支出")}
              </Button>
            </DialogTrigger>
            <DialogContent className="max-w-2xl max-h-[90dvh] overflow-y-auto">
              <DialogHeader className="space-y-3">
                <div className="flex items-center gap-2">
                  <div className="p-2 bg-red-100 rounded-lg">
                    <Plus className="h-5 w-5 text-red-600" />
                  </div>
                  <DialogTitle className="text-xl">{t("新增支出记录")}</DialogTitle>
                </div>
                <DialogDescription>
                  {t("详细记录每一笔经营成本，确保财务报表准确无误。")}
                </DialogDescription>
              </DialogHeader>
              
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6 py-6">
                <div className="space-y-4">
                  <div className="space-y-2">
                    <Label className="text-sm font-semibold flex items-center gap-2">
                      <CalendarIcon className="h-3.5 w-3.5 text-muted-foreground" />
                      {t("支出日期")}
                    </Label>
                    <Input 
                      type="date" 
                      value={newExpense.date} 
                      onChange={(e) => setNewExpense({...newExpense, date: e.target.value})}
                    />
                  </div>
                  <div className="space-y-2">
                    <Label className="text-sm font-semibold flex items-center gap-2">
                      <Tag className="h-3.5 w-3.5 text-muted-foreground" />
                      {t("支出类别")}
                    </Label>
                    <Select 
                      value={newExpense.category} 
                      onValueChange={(v) => setNewExpense({...newExpense, category: v})}
                    >
                      <SelectTrigger>
                        <SelectValue placeholder={t("选择类别")} />
                      </SelectTrigger>
                      <SelectContent>
                        {cat.categories.map(c => (
                          <SelectItem key={c.id} value={c.key}>{c.name}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-2">
                    <Label className="text-sm font-semibold flex items-center gap-2">
                      <DollarSign className="h-3.5 w-3.5 text-muted-foreground" />
                      {t("金额 (RM)")}
                    </Label>
                    <div className="relative">
                      <span className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 text-xs">RM</span>
                      <Input 
                        type="number" 
                        step="0.01"
                        min="0"
                        inputMode="decimal"
                        className="pl-10 font-mono" 
                        placeholder="0.00" 
                        value={newExpense.amount} 
                        onChange={(e) => handleAmountChange(e.target.value)}
                      />
                    </div>
                  </div>
                </div>

                <div className="space-y-4">
                  <div className="space-y-2">
                    <Label className="text-sm font-semibold flex items-center gap-2">
                      <CreditCard className="h-3.5 w-3.5 text-muted-foreground" />
                      {t("支付方式")}
                    </Label>
                    <Select 
                      value={newExpense.method} 
                      onValueChange={(v) => setNewExpense({...newExpense, method: v})}
                    >
                      <SelectTrigger>
                        <SelectValue placeholder={t("选择支付方式")} />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="Bank Transfer">{t('finance.bank_transfer')}</SelectItem>
                        <SelectItem value="Cash">{t('finance.cash')}</SelectItem>
                        <SelectItem value="Credit Card">{t("信用卡")}</SelectItem>
                        <SelectItem value="Online Banking">{t("网银")}</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <Label className="text-sm font-semibold flex items-center gap-2">
                        <CreditCard className="h-3.5 w-3.5 text-muted-foreground" />
                        {t("所属分行")}
                      </Label>
                      <label className="flex items-center gap-1.5 text-xs text-slate-600 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={splitMode}
                          onChange={(e) => toggleSplit(e.target.checked)}
                          className="accent-indigo-600"
                        />
                        {t("两张分行分摊（平分）")}
                      </label>
                    </div>
                    {splitMode ? (
                      <div className="space-y-2">
                        <div className="grid grid-cols-2 gap-2">
                          <div className="space-y-1">
                            <Label className="text-[11px] text-slate-500">B14 {t("承担")} (RM)</Label>
                            <Input
                              type="number"
                              step="0.01"
                              min="0"
                              value={splitB14}
                              onChange={(e) => handleSplitB14Change(e.target.value)}
                              className="h-9 font-mono"
                            />
                          </div>
                          <div className="space-y-1">
                            <Label className="text-[11px] text-slate-500">PU1 {t("承担")} (RM)</Label>
                            <Input
                              type="number"
                              step="0.01"
                              min="0"
                              value={splitPu1}
                              onChange={(e) => handleSplitPu1Change(e.target.value)}
                              className="h-9 font-mono"
                            />
                          </div>
                        </div>
                        {!splitSumValid && (
                          <p className="text-[11px] text-amber-600">{t("两边合计要等于总金额")}</p>
                        )}
                        <p className="text-[11px] text-slate-400">{t("同一张收据，两个分行各承担一半；可自行改金额")}</p>
                      </div>
                    ) : (
                      <Select 
                        value={newExpense.centerId} 
                        onValueChange={(v) => setNewExpense({...newExpense, centerId: v})}
                      >
                        <SelectTrigger>
                          <SelectValue placeholder={t("选择分行")} />
                        </SelectTrigger>
                        <SelectContent>
                          {centers.map(c => (
                            <SelectItem key={c.id} value={c.id}>{c.code} - {c.name}</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    )}
                  </div>
                  <div className="space-y-2">
                    <Label className="text-sm font-semibold flex items-center gap-2">
                      <FileText className="h-3.5 w-3.5 text-muted-foreground" />
                      {t("支出描述")}
                    </Label>
                    <Textarea 
                      placeholder={t("例如: 6月办公室租金, 某某老师薪资")} 
                      value={newExpense.description} 
                      onChange={(e) => setNewExpense({...newExpense, description: e.target.value})}
                      className="resize-none"
                      rows={3}
                    />
                  </div>
                  {/* Receipt Upload */}
                  <div className="space-y-2">
                    <Label className="text-sm font-semibold flex items-center gap-2">
                      <Paperclip className="h-3.5 w-3.5 text-muted-foreground" />
                      {t("收据凭证（可选）")}
                    </Label>
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="image/jpeg,image/png,image/webp,application/pdf"
                      onChange={handleReceiptFileChange}
                      className="hidden"
                    />
                    {receiptPreview ? (
                      <div className="relative border rounded-lg overflow-hidden">
                        <img 
                          src={receiptPreview} 
                          alt={t("收据预览")} 
                          className="w-full h-32 object-cover"
                        />
                        <Button
                          variant="ghost"
                          size="icon"
                          className="absolute top-1 right-1 bg-black/50 hover:bg-black/70 text-white h-6 w-6 rounded-full"
                          onClick={() => {
                            receiptFileCleanup()
                            if (fileInputRef.current) fileInputRef.current.value = ''
                          }}
                        >
                          <X className="h-3 w-3" />
                        </Button>
                      </div>
                    ) : receiptFile ? (
                      <div className="flex items-center gap-2 p-2 border rounded-lg bg-slate-50">
                        <Paperclip className="h-4 w-4 text-slate-400" />
                        <span className="text-sm text-slate-600 truncate flex-1">{receiptFile.name}</span>
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-6 w-6"
                          onClick={() => {
                            setReceiptFile(null)
                            if (fileInputRef.current) fileInputRef.current.value = ''
                          }}
                        >
                          <X className="h-3 w-3" />
                        </Button>
                      </div>
                    ) : (
                      <Button
                        type="button"
                        variant="outline"
                        className="w-full h-24 border-dashed flex flex-col gap-2"
                        onClick={() => fileInputRef.current?.click()}
                      >
                        <Paperclip className="h-6 w-6 text-slate-400" />
                        <span className="text-sm text-slate-500">{t("点击上传收据照片或PDF")}</span>
                        <span className="text-[11px] text-slate-400">{t("支持 JPG / PNG / WebP / PDF，最大")} {MAX_RECEIPT_MB}MB</span>
                        <span className="text-[11px] text-emerald-600">{t("上传后自动识别（可再手动修改）")}</span>
                      </Button>
                    )}
                    {ocrBusy && (
                      <div className="flex items-center gap-1.5 text-xs text-slate-500">
                        <Loader2 className="h-3.5 w-3.5 animate-spin" /> {t("正在识别收据…")}
                      </div>
                    )}
                    {!ocrBusy && ocrMsg && (
                      <div className={"text-xs " + (ocrOk ? "text-emerald-600" : "text-amber-600")}>{ocrMsg}</div>
                    )}
                  </div>
                </div>
              </div>

              <div className="flex justify-end gap-3 pt-6 border-t">
                <Button variant="outline" onClick={() => { setIsAddDialogOpen(false); resetExpenseForm() }}>{t('report.cancel')}</Button>
                <Button 
                  onClick={handleAddExpense} 
                  disabled={!isFormValid}
                  className="bg-red-600 hover:bg-red-700 text-white px-8"
                >
                  {t("确认添加")}
                </Button>
              </div>
            </DialogContent>
          </Dialog>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <Card className="bg-red-50 border-red-100">
          <CardHeader className="pb-2">
            <CardDescription className="text-red-600 font-medium">
              {t('finance.total_expenses')}{monthFilter !== "all" ? ` · ${monthFilter}` : ` · ${t("全部月份")}`}
            </CardDescription>
            <CardTitle className="text-3xl font-bold text-red-900">RM {totalExpenses.toLocaleString()}</CardTitle>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardDescription className="text-slate-500 font-medium">{t("记录笔数")}</CardDescription>
            <CardTitle className="text-3xl font-bold text-slate-900">{filteredExpenses.length} {t("笔")}</CardTitle>
            {(() => {
              const n = filteredExpenses.filter(e => !e.receipt).length
              return n > 0 ? (
                <p className="text-xs text-red-600 mt-1 font-medium">{n} {t("笔缺收据凭证（报税要举证）")}</p>
              ) : (
                <p className="text-xs text-green-600 mt-1">{t("收据齐全 ✅")}</p>
              )
            })()}
          </CardHeader>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardDescription className="text-slate-500 font-medium">{t("最大单笔支出")}</CardDescription>
            <CardTitle className="text-3xl font-bold text-slate-900">
              RM {filteredExpenses.length > 0 ? Math.max(...filteredExpenses.map(e => e.amount || 0)).toLocaleString() : 0}
            </CardTitle>
          </CardHeader>
        </Card>
      </div>

      {/* Category Breakdown */}
      {Object.keys(categoryTotals).length > 0 && (
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base">{t("分类支出汇总")}</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-1 gap-x-8 gap-y-3 md:grid-cols-2">
              {Object.entries(categoryTotals).sort(([, a], [, b]) => b - a).map(([catKey, total]) => {
                const pct = totalExpenses > 0 ? (total / totalExpenses) * 100 : 0
                return (
                  <div key={catKey}>
                    <div className="flex items-baseline justify-between gap-3 text-xs">
                      <span className="truncate text-neutral-700">{cat.labelOf(catKey)}</span>
                      <span className="shrink-0 font-mono text-neutral-900">
                        RM {total.toLocaleString()}
                        <span className="ml-2 text-neutral-400">{pct.toFixed(1)}%</span>
                      </span>
                    </div>
                    <div className="mt-1.5 h-1 rounded-full bg-neutral-100">
                      <div className="h-1 rounded-full bg-neutral-800" style={{ width: `${pct}%` }} />
                    </div>
                  </div>
                )
              })}
            </div>
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader>
          <div className="flex justify-between items-center">
            <div>
              <CardTitle>{t("支出流水明细")}</CardTitle>
              <CardDescription>{t("所有已记录的经营支出明细")}</CardDescription>
            </div>
            <div className="flex items-center gap-2">
              {monthFilter !== "all" && (
                <Badge variant="secondary">RM {filteredTotal.toLocaleString()}</Badge>
              )}
            </div>
          </div>
        </CardHeader>
        <CardContent>
          {loading ? (
            <div className="text-center py-8 text-gray-500">{t('teacher.loading')}</div>
          ) : error ? (
            <div className="text-center py-8 text-red-500">{t("错误:")} {error}</div>
          ) : filteredExpenses.length === 0 ? (
            <div className="text-center py-8 text-gray-500">{t('finance.no_expense_records')}</div>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-[120px]">{t('finance.date')}</TableHead>
                  <TableHead className="w-[150px]">{t("类别")}</TableHead>
                  <TableHead>{t('finance.description')}</TableHead>
                  <TableHead className="w-[100px]">{t("分行")}</TableHead>
                  <TableHead className="w-[100px]">{t("方式")}</TableHead>
                  <TableHead className="w-[120px]">{t("凭证号")}</TableHead>
                  <TableHead className="w-[60px] text-center">{t("凭证")}</TableHead>
                  <TableHead className="text-right w-[120px]">{t('finance.amount')}</TableHead>
                  <TableHead className="text-center w-[80px]">{t('teacher.actions')}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {visibleExpenses.map((expense) => (
                  <TableRow key={expense.id} className="group">
                    <TableCell className="font-medium">
                      <div className="flex items-center gap-2">
                        <CalendarIcon className="h-3 w-3 text-slate-400" />
                        {formatDate(expense.date)}
                      </div>
                    </TableCell>
                    <TableCell>
                      <span className="inline-flex items-center gap-1.5 text-xs text-slate-600">
                        <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: cat.colorOf(expense.category) }} />
                        {cat.labelOf(expense.category)}
                      </span>
                    </TableCell>
                    <TableCell className="text-slate-600">{expense.description}</TableCell>
                    <TableCell className="text-slate-500 text-xs">
                      <div className="flex items-center gap-1">
                        <span>{(() => {
                          const center = centers.find(c => c.id === expense.centerId)
                          return center ? `${center.code === "BATU14" ? "B14" : center.code}-${center.name}` : "-"
                        })()}</span>
                        {(expense as any).split_group && (
                          <Badge variant="outline" className="text-[9px] px-1 py-0 font-normal text-indigo-600 border-indigo-200">
                            {t("分摊")}
                          </Badge>
                        )}
                      </div>
                    </TableCell>
                    <TableCell className="text-slate-500 text-xs">{expense.method}</TableCell>
                    <TableCell className="text-slate-500 font-mono text-xs">{(expense as any).voucher_no || "—"}</TableCell>
                    <TableCell className="text-center">
                      {expense.receipt ? (
                        <div className="inline-flex items-center gap-1">
                          <a 
                            href={getReceiptUrl(expense.receipt, expense.id)} 
                            target="_blank" 
                            rel="noopener noreferrer"
                            className="inline-flex items-center justify-center w-7 h-7 rounded-full bg-blue-50 hover:bg-blue-100 text-blue-600 transition-colors"
                            title={t("查看收据")}
                          >
                            <Eye className="h-3.5 w-3.5" />
                          </a>
                          <button
                            className="inline-flex items-center justify-center w-7 h-7 rounded-full bg-red-50 hover:bg-red-100 text-red-600 transition-colors"
                            title={t("删收据")}
                            onClick={async () => {
                              if (!confirm(t("确定删除这条支出的收据附件吗？"))) return
                              try { await clearExpenseReceipt(expense.id) } catch (e: any) { alert(String(e?.message || e)) }
                            }}
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      ) : (
                        <span className="inline-flex items-center rounded-full bg-red-50 text-red-600 border border-red-200 px-2 py-0.5 text-[10px] font-medium" title={t("没有收据附件，报税时无法举证")}>
                          {t("缺")}
                        </span>
                      )}
                    </TableCell>
                    <TableCell className="text-right font-bold text-red-600">
                      - RM {expense.amount.toLocaleString()}
                    </TableCell>
                    <TableCell className="text-center">
                      <Button 
                        variant="ghost" 
                        size="sm" 
                        onClick={() => handleDeleteExpense(expense.id)}
                        className="text-slate-400 hover:text-red-600 opacity-0 group-hover:opacity-100 transition-opacity"
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
          {filteredExpenses.length > visibleCount && (
            <div className="flex items-center justify-between gap-3 border-t px-4 py-3">
              <span className="text-xs text-slate-500">{t("已显示")} {visibleExpenses.length} / {filteredExpenses.length}</span>
              <Button size="sm" variant="outline" className="h-7 text-xs" onClick={() => setVisibleCount((v) => v + 50)}>
                {t("显示更多")}
              </Button>
            </div>
          )}
        </CardContent>
      </Card>

      <BankStatementsCard onUseTx={expenseFromTx} />
      <UtilityBillsCard />
      <ExpenseCategoryManager
        open={isCategoryManagerOpen}
        onOpenChange={setIsCategoryManagerOpen}
        categories={cat.categories}
        expenses={safeExpenses}
        onCreate={cat.create}
        onRename={cat.rename}
        onSetColor={cat.setColor}
        onRemove={cat.remove}
        onMove={cat.move}
      />

    </div>
  )
}
