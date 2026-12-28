"use client"
import { localDateKey } from '@/lib/date-utils'

import React, { useState, useEffect, useMemo } from "react"
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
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
  Search, 
  Receipt, 
  CreditCard, 
  ArrowRight, 
  Loader2,
  CheckCircle2,
  AlertCircle,
  Wallet,
  DollarSign,
  Undo2,
  TrendingUp,
  Trash2,
  XCircle,
  Settings
} from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Checkbox } from "@/components/ui/checkbox"
import { useSearchParams } from "next/navigation"
import { usePayments } from "@/hooks/usePayments"
import { useInvoices } from "@/hooks/useInvoices"
import { useReceipts } from "@/hooks/useReceipts"
import { useRefunds } from "@/hooks/useRefunds"
import { useStudents } from "@/hooks/useStudents"
import type { Refund } from "@/hooks/useRefunds"
import type { Payment } from "@/hooks/usePayments"
import { toast } from "sonner"
import {
  useReceiptTools, ReceiptActions, ReceiptDetailDialog,
  ReceiptSettingsDialog, ReceiptBinDialog,
} from "@/app/components/finance/shared/useReceiptTools"

const formatDate = (dateStr: string) => {
  if (!dateStr) return "-"
  try {
    const d = new Date(dateStr)
    if (isNaN(d.getTime())) return dateStr
    return d.toLocaleDateString("zh-CN", { year: "numeric", month: "2-digit", day: "2-digit" })
  } catch {
    return dateStr
  }
}

export default function PaymentManagement() {
  const { t } = useLanguage()
  const { invoices, loading: invoicesLoading } = useInvoices()
  const { payments, loading: paymentsLoading, createPayment, deletePayment, updatePayment, resyncInvoiceStatus, refetch } = usePayments()
  const { createReceipt, receipts } = useReceipts()
  const { refunds, createRefund, getTotalRefundedAmount } = useRefunds()
  
  const searchParams = useSearchParams()
  const centerFilter = searchParams.get("center")
  const { students } = useStudents()

  // ── 收据（付款的自动产物，1:1 绑定 paymentId）──
  const receiptTools = useReceiptTools({ students: students as any[], payments: payments as any[], invoices: invoices as any[] })
  const receiptByPayment = useMemo(() => {
    const m = new Map<string, any>()
    for (const r of (Array.isArray(receipts) ? receipts : []) as any[]) {
      if (r.deleted === true) continue
      if (r.paymentId) m.set(r.paymentId, r)
    }
    return m
  }, [receipts])
  // 月份：默认当月（老板 2026-11-04：全库总额多余，只看当月/指定月）
  const [payMonth, setPayMonth] = useState<string>(() => {
    const d = new Date()
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
  })

  const receiptStats = useMemo(() => {
    let live = (Array.isArray(receipts) ? receipts : []).filter((r: any) => r.deleted !== true)
    if (payMonth !== 'all') {
      live = live.filter((r: any) => String(r.receipt_date || r.created || '').slice(0, 7) === payMonth)
    }
    // 作废留档的收据（status='cancelled'，如 12-03 补记的 RCP-2026-379）不能算进总额
    const active = live.filter((r: any) => r.status !== 'cancelled')
    return {
      total: live.length,
      issued: active.filter((r: any) => r.status === 'issued').length,
      draft: active.filter((r: any) => r.status === 'draft').length,
      cancelled: live.length - active.length,
      totalAmount: active.reduce((sum: number, r: any) => sum + (Number(r.totalAmount) || 0), 0),
    }
  }, [receipts, payMonth])
  const [isReceiptSettingsOpen, setIsReceiptSettingsOpen] = useState(false)
  const [isReceiptBinOpen, setIsReceiptBinOpen] = useState(false)

  // 中心 tab（参照积分榜：全部/PU1中学/BATU14小学）— 用 code 过滤
  const [centerTab, setCenterTab] = useState("all")
  
  const [isPaymentDialogOpen, setIsPaymentDialogOpen] = useState(false)
  const [searchQuery, setSearchQuery] = useState("")
  // 选择发票下拉内的独立搜索（不干扰顶部搜索）
  const [invoiceSearch, setInvoiceSearch] = useState("")
  const [selectedInvoiceId, setSelectedInvoiceId] = useState("")
  const [paymentAmount, setPaymentAmount] = useState("")
  const [paymentMethod, setPaymentMethod] = useState("Bank Transfer")
  const [isSubmitting, setIsSubmitting] = useState(false)

  // Refund dialog state
  const [isRefundDialogOpen, setIsRefundDialogOpen] = useState(false)
  const [refundPayment, setRefundPayment] = useState<Payment | null>(null)
  const [refundAmount, setRefundAmount] = useState("")
  const [refundReason, setRefundReason] = useState("")
  const [refundMethod, setRefundMethod] = useState("bank_transfer")
  const [refundNotes, setRefundNotes] = useState("")
  const [isRefunding, setIsRefunding] = useState(false)

  // ── Batch delete state ──
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set())
  const [isBatchDeleteOpen, setIsBatchDeleteOpen] = useState(false)
  const [isBatchDeleting, setIsBatchDeleting] = useState(false)

  // Apply center filter to invoices (for the new payment dialog dropdown)
  const filteredInvoices = invoices.filter(inv => {
    // Exclude fully paid invoices
    if (inv.status === 'paid') return false
    if (centerFilter && centerFilter !== "all") {
      const student = students.find(s => s.id === inv.studentId)
      if (!student || student.centerId !== centerFilter) return false
    }
    return (
      inv.studentName.toLowerCase().includes(searchQuery.toLowerCase()) || 
      inv.invoiceNumber.toLowerCase().includes(searchQuery.toLowerCase())
    )
  })
  
  // 账期（月份）：一打开只看当月，需要看旧月份从下拉里选（老板 2026-11-04）
  const paymentMonths = useMemo(() => {
    const set = new Set<string>()
    payments.forEach((p: any) => {
      const ym = String(p.date || p.created || '').slice(0, 7)
      if (/^\d{4}-\d{2}$/.test(ym)) set.add(ym)
    })
    return Array.from(set).sort().reverse()
  }, [payments])

  // Center filter for payments: payment.invoiceId → invoice.studentId → student.centerId
  const filteredPayments = payments.filter(payment => {
    const invoice = invoices.find(inv => inv.id === payment.invoiceId)
    if (!invoice) return false
    // 搜索：学生姓名 / 发票号 / 凭证号 / 收据号（收据页原有按收据号搜索，合并后不能丢）
    const q = searchQuery.trim().toLowerCase()
    if (q) {
      const studentName = (invoice.studentName || '').toLowerCase()
      const invoiceNumber = (invoice.invoiceNumber || '').toLowerCase()
      const voucherNo = String((payment as any).voucher_no || '').toLowerCase()
      const receiptNo = String(receiptByPayment.get(payment.id)?.receiptNumber || '').toLowerCase()
      if (!studentName.includes(q) && !invoiceNumber.includes(q) && !voucherNo.includes(q) && !receiptNo.includes(q)) return false
    }
    // 月份过滤：按付款日期（没填才用建立时间）
    if (payMonth !== 'all' && String(payment.date || payment.created || '').slice(0, 7) !== payMonth) return false
    // 中心 tab 过滤（用 code：PU1/BATU14）
    if (centerTab && centerTab !== "all") {
      const student = students.find(s => s.id === invoice.studentId)
      if (!student || student.center !== centerTab) return false
    }
    // 兼容旧 URL center 参数（UUID 或 code）
    if (centerFilter && centerFilter !== "all") {
      const student = students.find(s => s.id === invoice.studentId)
      if (!student) return false
      if (student.centerId !== centerFilter && student.center !== centerFilter) return false
    }
    return true
  })

  // ── Batch delete computed values ──
  const allPaymentIds = filteredPayments.map(p => p.id)

  // ── Pagination ──
  const PAYMENT_PER_PAGE = 15
  const [paymentPage, setPaymentPage] = useState(1)
  useEffect(() => { setPaymentPage(1) }, [searchQuery, centerTab, centerFilter, payments.length])
  const totalPaymentPages = Math.max(1, Math.ceil(filteredPayments.length / PAYMENT_PER_PAGE))
  const paginatedPayments = filteredPayments.slice((paymentPage - 1) * PAYMENT_PER_PAGE, paymentPage * PAYMENT_PER_PAGE)
  const allSelected = allPaymentIds.length > 0 && selectedIds.size === allPaymentIds.length
  const someSelected = selectedIds.size > 0

  const toggleSelectAll = () => {
    if (allSelected) {
      setSelectedIds(new Set())
    } else {
      setSelectedIds(new Set(allPaymentIds))
    }
  }

  const toggleSelect = (id: string) => {
    setSelectedIds(prev => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  const clearSelection = () => setSelectedIds(new Set())

  const handleBatchDelete = async () => {
    setIsBatchDeleting(true)
    const ids = [...selectedIds]
    for (const id of ids) {
      try {
        await deletePayment(id)
      } catch {
        // continue on error
      }
    }
    setIsBatchDeleting(false)
    setIsBatchDeleteOpen(false)
    setSelectedIds(new Set())
    refetch()
    toast.success(`成功删除 ${ids.length} 条付款记录`)
  }
  
  const selectedInvoice = invoices.find(inv => inv.id === selectedInvoiceId)
  
  const calculatePaidAmount = (invoiceId: string) => {
    return payments
      .filter(p => p.invoiceId === invoiceId)
      .reduce((sum, p) => sum + p.amount, 0)
  }

  // Stats —— 全部跟着上面的月份/中心/搜索走，不再显示全库总额
  const filteredPaymentIds = useMemo(() => new Set(filteredPayments.map(p => p.id)), [filteredPayments])
  const totalRefundedAmount = refunds
    .filter((r: any) => !r.deleted && filteredPaymentIds.has(r.paymentId))
    .reduce((s: number, r: any) => s + (Number(r.amount) || 0), 0)
  const totalCollected = filteredPayments
    .filter(p => p.status === 'completed')
    .reduce((sum, p) => sum + p.amount, 0)

  const handleConfirmPayment = async () => {
    if (!selectedInvoice || !paymentAmount || parseFloat(paymentAmount) <= 0) return

    setIsSubmitting(true)
    try {
      const amount = parseFloat(paymentAmount)
      
      // 1. Create the Payment record
      const payment = await createPayment({
        invoiceId: selectedInvoiceId,
        amount: amount,
        method: paymentMethod,
        date: new Date().toISOString(),
        status: 'completed',
        notes: `Payment for invoice ${selectedInvoice.invoiceNumber}`
      }, selectedInvoice as any)

      // 2. Automatically generate the Receipt
      await createReceipt({
        paymentId: payment.id,
        studentId: selectedInvoice.studentId,
        totalAmount: amount,
        receipt_date: localDateKey(),
        status: 'issued',
        notes: `收据 - ${selectedInvoice.invoiceNumber}`
      })

      setIsPaymentDialogOpen(false)
      setSelectedInvoiceId("")
      setPaymentAmount("")
      toast.success(t("付款处理成功，收据已生成"))
    } catch (error) {
      console.error("Payment failed:", error)
      toast.error(t("付款处理失败，请重试"))
    } finally {
      setIsSubmitting(false)
    }
  }

  const handleRefund = async () => {
    if (!refundPayment || !refundAmount || parseFloat(refundAmount) <= 0 || !refundReason.trim()) {
      toast.error(t("请填写退款金额和原因"))
      return
    }

    setIsRefunding(true)
    try {
      const refundValue = parseFloat(refundAmount)
      await createRefund({
        paymentId: refundPayment.id,
        invoiceId: refundPayment.invoiceId,
        amount: refundValue,
        reason: refundReason,
        method: refundMethod,
        status: 'completed',
        notes: refundNotes || undefined,
      })

      // 退款要回写付款状态，否则这笔钱还算「已收」：全额退 → refunded，部分退 → 保留但发票状态重算
      if (refundValue >= Number(refundPayment.amount || 0) - 0.01) {
        await updatePayment(refundPayment.id, { status: 'refunded' })
      } else {
        await resyncInvoiceStatus(refundPayment.invoiceId)
      }

      toast.success(t("退款处理成功"))
      setIsRefundDialogOpen(false)
      setRefundPayment(null)
      setRefundAmount("")
      setRefundReason("")
      setRefundMethod("bank_transfer")
      setRefundNotes("")
    } catch (error) {
      console.error("Refund failed:", error)
      toast.error(t("退款处理失败，请重试"))
    } finally {
      setIsRefunding(false)
    }
  }

  const openRefundDialog = (payment: Payment) => {
    setRefundPayment(payment)
    setRefundAmount(String(payment.amount))
    setRefundReason("")
    setRefundMethod("bank_transfer")
    setRefundNotes("")
    setIsRefundDialogOpen(true)
  }

  // Auto-fill payment amount with remaining balance when invoice is selected
  useEffect(() => {
    if (selectedInvoice) {
      const remaining = selectedInvoice.totalAmount - calculatePaidAmount(selectedInvoiceId)
      if (remaining > 0) {
        setPaymentAmount(String(remaining))
      } else {
        // 收满了必须清空，否则会把上一张票的金额留在输入框里，
        // 手一快就多收一笔（多收会转成下期抵扣，但没必要制造）
        setPaymentAmount("")
      }
    }
  }, [selectedInvoiceId])

  const getStatusBadge = (status: string) => {
    switch (status) {
      case 'completed':
        return <span className="text-xs text-slate-600">{t('assignment.completed')}</span>
      case 'pending':
        return <Badge className="bg-yellow-500 hover:bg-yellow-600">{t('common.pending')}</Badge>
      case 'failed':
        return <Badge className="bg-red-500 hover:bg-red-600">{t('finance.failed')}</Badge>
      case 'refunded':
        return <Badge className="bg-purple-500 hover:bg-purple-600">{t("已退款")}</Badge>
      default:
        return <Badge variant="outline">{status}</Badge>
    }
  }

  // Check if a payment was partial (after this payment, invoice is still not fully paid)
  const isPaymentPartial = (payment: Payment) => {
    const inv = invoices.find(i => i.id === payment.invoiceId)
    if (!inv) return false
    const totalCompletedForInvoice = payments
      .filter(p => p.invoiceId === inv.id && p.status === 'completed')
      .reduce((sum, p) => sum + p.amount, 0)
    return totalCompletedForInvoice < inv.totalAmount
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        {/* Center tabs（参照积分榜：全部/PU1中学/BATU14小学） */}
        <div className="flex items-center gap-2 flex-wrap">
          <Button size="sm" variant={centerTab === "all" ? "default" : "outline"} onClick={() => setCenterTab("all")} className="h-8">
            {t("全部")}
          </Button>
          <Button size="sm" variant={centerTab === "PU1" ? "default" : "outline"} onClick={() => setCenterTab("PU1")} className="h-8">
            {t("中学（PU1）")}
          </Button>
          <Button size="sm" variant={centerTab === "BATU14" ? "default" : "outline"} onClick={() => setCenterTab("BATU14")} className="h-8">
            {t("小学（BATU14）")}
          </Button>
        </div>
        <Dialog open={isPaymentDialogOpen} onOpenChange={setIsPaymentDialogOpen}>
          <DialogTrigger asChild>
            <Button className="flex items-center gap-2 bg-blue-600 hover:bg-blue-700 text-white shadow-sm">
              <Plus className="h-4 w-4" /> {t("记录新付款")}
            </Button>
          </DialogTrigger>
          <DialogContent className="max-w-2xl overflow-hidden">
            <DialogHeader className="space-y-3">
              <div className="flex items-center gap-2">
                <div className="p-2 bg-blue-100 rounded-lg">
                  <Wallet className="h-5 w-5 text-blue-600" />
                </div>
                <DialogTitle className="text-xl">{t("处理付款记录")}</DialogTitle>
              </div>
              <DialogDescription>
                {t("请选择待缴费的发票并输入实付金额。系统将自动生成电子收据。")}
              </DialogDescription>
            </DialogHeader>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6 py-6">
              <div className="space-y-4">
                <div className="space-y-2">
                  <Label className="text-sm font-semibold flex items-center gap-2">
                    <Search className="h-3.5 w-3.5 text-muted-foreground" />
                    {t("选择发票")}
                  </Label>
                  <Select value={selectedInvoiceId} onValueChange={setSelectedInvoiceId}>
                    <SelectTrigger>
                      <SelectValue placeholder={t("请选择发票")} />
                    </SelectTrigger>
                    <SelectContent className="max-h-[300px]">
                      <div className="px-2 py-1.5 border-b mb-1">
                        <Input
                          className="h-7 text-xs"
                          placeholder={t("搜索学生姓名或发票号...")}
                          value={invoiceSearch}
                          autoFocus
                          onKeyDown={(e) => e.stopPropagation()}
                          onChange={(e) => setInvoiceSearch(e.target.value)}
                        />
                      </div>
                      {(invoiceSearch
                        ? filteredInvoices.filter(inv =>
                            inv.studentName.toLowerCase().includes(invoiceSearch.toLowerCase()) ||
                            inv.invoiceNumber.toLowerCase().includes(invoiceSearch.toLowerCase()))
                        : filteredInvoices
                      ).map(inv => (
                        <SelectItem key={inv.id} value={inv.id}>
                          {inv.studentName} - {inv.invoiceNumber}
                        </SelectItem>
                      ))}
                      {invoiceSearch && filteredInvoices.filter(inv =>
                        inv.studentName.toLowerCase().includes(invoiceSearch.toLowerCase()) ||
                        inv.invoiceNumber.toLowerCase().includes(invoiceSearch.toLowerCase())
                      ).length === 0 && (
                        <div className="py-4 text-center text-xs text-gray-400">{t("无匹配发票")}</div>
                      )}
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-2">
                  <Label className="text-sm font-semibold flex items-center gap-2">
                    <CreditCard className="h-3.5 w-3.5 text-muted-foreground" />
                    {t("支付方式")}
                  </Label>
                  <Select value={paymentMethod} onValueChange={setPaymentMethod}>
                    <SelectTrigger>
                      <SelectValue placeholder={t("选择支付方式")} />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="Bank Transfer">{t('finance.bank_transfer')}</SelectItem>
                      <SelectItem value="Cash">{t('finance.cash')}</SelectItem>
                      <SelectItem value="Online Banking">{t("网银")}</SelectItem>
                      <SelectItem value="TNG">{"Touch 'n Go eWallet"}</SelectItem>
                      <SelectItem value="DuitNow">DuitNow</SelectItem>
                      <SelectItem value="Credit Card">{t("信用卡")}</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>

              <div className="space-y-4 p-4 bg-slate-50 rounded-xl border border-slate-200">
                <div className="text-center mb-4">
                  <p className="text-xs text-slate-500 uppercase font-bold">{t("付款汇总")}</p>
                </div>
                <div className="space-y-3">
                  <div className="flex justify-between text-sm">
                    <span className="text-slate-600">{t("发票总额:")}</span>
                    <span className="font-mono font-medium">RM {selectedInvoice?.totalAmount.toLocaleString() || "0.00"}</span>
                  </div>
                  <div className="flex justify-between text-sm">
                    <span className="text-slate-600">{t("已支付金额:")}</span>
                    <span className="font-mono font-medium text-green-600">RM {calculatePaidAmount(selectedInvoiceId || "").toLocaleString()}</span>
                  </div>
                  <div className="border-t pt-3 flex justify-between text-base font-bold">
                    <span className="text-slate-900">{t("剩余待缴:")}</span>
                    <span className="font-mono text-blue-600">
                      RM {(selectedInvoice ? selectedInvoice.totalAmount - calculatePaidAmount(selectedInvoiceId) : 0).toLocaleString()}
                    </span>
                  </div>
                  {selectedInvoice && selectedInvoice.totalAmount - calculatePaidAmount(selectedInvoiceId) <= 0 && (
                    <div className="flex items-start gap-2 rounded-lg bg-amber-50 border border-amber-200 p-2">
                      <AlertCircle className="h-4 w-4 text-amber-600 mt-0.5 shrink-0" />
                      <p className="text-xs text-amber-800">
                        {t("这张票已经收满了，再收一笔会变成多收（自动转成下期抵扣）。如果不是家长真的多付，别在这里改金额。")}
                      </p>
                    </div>
                  )}
                </div>
              </div>
            </div>

            <div className="space-y-4 pt-4">
              <div className="space-y-2">
                <Label className="text-sm font-semibold flex items-center gap-2">
                  <DollarSign className="h-3.5 w-3.5 text-muted-foreground" />
                  {t("本次实付金额 (RM)")}
                </Label>
                <Input 
                  type="number" step="0.01" 
                  className="text-lg font-mono" 
                  placeholder="0.00" 
                  value={paymentAmount} 
                  onChange={(e) => setPaymentAmount(e.target.value)}
                />
              </div>

              <div className="flex justify-end gap-3 pt-6 border-t">
                <Button variant="outline" onClick={() => setIsPaymentDialogOpen(false)}>{t('report.cancel')}</Button>
                <Button 
                  onClick={handleConfirmPayment} 
                  disabled={isSubmitting || !selectedInvoiceId || !paymentAmount}
                  className="bg-blue-600 hover:bg-blue-700 text-white px-8 min-w-32"
                >
                  {isSubmitting ? (
                    <><Loader2 className="h-4 w-4 animate-spin mr-2" /> {t("处理中...")}</>
                  ) : (
                    "确认付款"
                  )}
                </Button>
              </div>
            </div>
          </DialogContent>
        </Dialog>
      </div>

      {/* 收据统计 + 收据设置/回收站 */}
      <div className="flex items-center justify-between">
        <p className="text-sm font-semibold text-slate-700 flex items-center gap-2">
          <Receipt className="h-4 w-4 text-blue-500" /> {t("收据")}
        </p>
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" className="h-8" onClick={() => setIsReceiptBinOpen(true)}>
            <Trash2 className="h-3.5 w-3.5 mr-1" /> {t("回收站")}
          </Button>
          <Button variant="outline" size="sm" className="h-8" onClick={() => setIsReceiptSettingsOpen(true)}>
            <Settings className="h-3.5 w-3.5 mr-1" /> {t("收据设置")}
          </Button>
        </div>
      </div>
      <div className="rounded-xl bg-white p-3 ring-1 ring-slate-200/70">
        <div className="mb-3 flex items-center justify-end gap-2">
          <span className="text-[11px] text-slate-500">{t("月份")}</span>
          <Select value={payMonth} onValueChange={setPayMonth}>
            <SelectTrigger className="h-8 w-32"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">{t("全部月份")}</SelectItem>
              {paymentMonths.map(ym => <SelectItem key={ym} value={ym}>{ym}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
        <div className="grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-4">
          <div>
            <div className="text-[11px] text-slate-500">{t("总收据数")}</div>
            <div className="text-lg font-semibold tabular-nums text-slate-900">{receiptStats.total}</div>
          </div>
          <div>
            <div className="text-[11px] text-slate-500">{t("已开具")}</div>
            <div className="text-lg font-semibold tabular-nums text-slate-900">{receiptStats.issued}</div>
          </div>
          <div>
            <div className="text-[11px] text-slate-500">{t("待处理")}</div>
            <div className={`text-lg font-semibold tabular-nums ${receiptStats.draft > 0 ? 'text-amber-600' : 'text-slate-900'}`}>{receiptStats.draft}</div>
          </div>
          <div>
            <div className="text-[11px] text-slate-500">{t("收据总额")}</div>
            <div className="text-lg font-semibold tabular-nums text-slate-900">RM {receiptStats.totalAmount.toLocaleString()}</div>
          </div>
        </div>
        <div className="mt-3 grid grid-cols-2 gap-x-4 gap-y-3 border-t border-slate-100 pt-3 md:grid-cols-3">
          <div>
            <div className="text-[11px] text-slate-500">{t("收款总额")}</div>
            <div className="text-lg font-semibold tabular-nums text-slate-900">RM {totalCollected.toLocaleString()}</div>
          </div>
          <div>
            <div className="text-[11px] text-slate-500">{t("总退款金额")}</div>
            <div className={`text-lg font-semibold tabular-nums ${totalRefundedAmount > 0 ? 'text-red-600' : 'text-slate-900'}`}>RM {totalRefundedAmount.toLocaleString()}</div>
          </div>
          <div>
            <div className="text-[11px] text-slate-500">{t("净收入")}</div>
            <div className="text-lg font-semibold tabular-nums text-slate-900">RM {(totalCollected - totalRefundedAmount).toLocaleString()}</div>
          </div>
        </div>
      </div>

      <Card>
        <CardHeader>
          <div className="flex justify-between items-center">
            <div>
              <CardTitle>{t("付款流水明细")}</CardTitle>
              <CardDescription>{t("所有学生缴费记录及状态")}</CardDescription>
            </div>
            <div className="relative w-64">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
              <Input 
                placeholder={t("搜索学生 / 发票号 / 收据号...")} 
                className="pl-9" 
                value={searchQuery} 
                onChange={(e) => setSearchQuery(e.target.value)}
              />
            </div>
          </div>
        </CardHeader>
        <CardContent>
          {selectedIds.size > 0 && (
            <div className="flex items-center justify-between mb-3 px-3 py-2 bg-red-50 border border-red-200 rounded-lg">
              <span className="text-sm text-red-700">{t("已选择")} <strong>{selectedIds.size}</strong> {t("条付款记录")}</span>
              <div className="flex items-center gap-2">
                <Button variant="ghost" size="sm" onClick={clearSelection}><XCircle className="h-4 w-4 mr-1" />{t('finance.clear_selection')}</Button>
                <Button variant="destructive" size="sm" onClick={() => setIsBatchDeleteOpen(true)}><Trash2 className="h-4 w-4 mr-1" />{t("删除选中(")}{selectedIds.size})</Button>
              </div>
            </div>
          )}
          {paymentsLoading ? (
            <div className="text-center py-12">
              <Loader2 className="h-8 w-8 animate-spin text-blue-500 mx-auto mb-4" />
              <p className="text-slate-500">{t("加载付款记录中...")}</p>
            </div>
          ) : filteredPayments.length === 0 ? (
            <div className="text-center py-12">
              <Receipt className="h-12 w-12 text-slate-300 mx-auto mb-4" />
              <p className="text-slate-500">{t('finance.no_payment_records')}</p>
            </div>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-10">
                    <Checkbox
                      checked={allSelected}
                      onCheckedChange={toggleSelectAll}
                      aria-label={t('teacher.select_all')}
                    />
                  </TableHead>
                  <TableHead className="whitespace-nowrap">{t('finance.date')}</TableHead>
                  <TableHead className="whitespace-nowrap">{t('common.student')}</TableHead>
                  <TableHead className="whitespace-nowrap">{t('finance.invoice_no')}</TableHead>
                  <TableHead>{t("凭证号")}</TableHead>
                  <TableHead className="text-center">{t("收据")}</TableHead>
                  <TableHead>{t("支付方式")}</TableHead>
                  <TableHead className="text-right">{t("实付金额")}</TableHead>
                  <TableHead className="whitespace-nowrap text-center">{t('teacher.status')}</TableHead>
                  <TableHead className="whitespace-nowrap text-center">{t('teacher.actions')}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {paginatedPayments.map((payment) => {
                  const inv = invoices.find(i => i.id === payment.invoiceId)
                  const partial = isPaymentPartial(payment)
                  return (
                    <TableRow key={payment.id} className={selectedIds.has(payment.id) ? "bg-red-50/50" : "group"}>
                      <TableCell>
                        <Checkbox
                          checked={selectedIds.has(payment.id)}
                          onCheckedChange={() => toggleSelect(payment.id)}
                          aria-label={`选择付款记录 ${inv?.studentName || ''}`}
                        />
                      </TableCell>
                      <TableCell className="whitespace-nowrap text-slate-600">{formatDate(payment.date)}</TableCell>
                      <TableCell className="max-w-[220px] truncate font-medium" title={inv?.studentName || "未知学生"}>{inv?.studentName || "未知学生"}</TableCell>
                      <TableCell className="whitespace-nowrap text-slate-500 font-mono text-xs">{inv?.invoiceNumber || "N/A"}</TableCell>
                      <TableCell className="whitespace-nowrap text-slate-500 font-mono text-xs">{(payment as any).voucher_no || "—"}</TableCell>
                      <TableCell className="text-center">
                        <ReceiptActions receipt={receiptByPayment.get(payment.id)} tools={receiptTools} />
                      </TableCell>
                      <TableCell>
                        <span className="whitespace-nowrap text-xs text-slate-500">{payment.method}</span>
                      </TableCell>
                      <TableCell className="whitespace-nowrap text-right font-semibold text-slate-900 tabular-nums">
                        RM {payment.amount.toLocaleString()}
                        {partial && payment.status === 'completed' && (
                          <span className="text-xs text-amber-500 ml-1 font-normal">{t("(部分)")}</span>
                        )}
                      </TableCell>
                      <TableCell className="whitespace-nowrap text-center">
                        {getStatusBadge(payment.status)}
                      </TableCell>
                      <TableCell className="text-center">
                        {payment.status === 'completed' && (
                          <Button
                            variant="ghost"
                            size="sm"
                            className="text-red-500 hover:text-red-700 hover:bg-red-50 opacity-0 group-hover:opacity-100 transition-opacity"
                            onClick={() => openRefundDialog(payment)}
                          >
                            <Undo2 className="h-3.5 w-3.5 mr-1" />
                            {t("退款")}
                          </Button>
                        )}
                      </TableCell>
                    </TableRow>
                  )
                })}
              </TableBody>
            </Table>
          )}

          {/* Payment Pagination */}
          {totalPaymentPages > 1 && (
            <div className="flex flex-wrap items-center justify-between gap-2 mt-4">
              <span className="text-sm text-gray-500">
                {t("共")} {filteredPayments.length} {t("条，每页")} {PAYMENT_PER_PAGE} {t("条")}
              </span>
              <div className="flex flex-wrap gap-1">
                <Button size="sm" variant="outline" disabled={paymentPage===1} onClick={() => setPaymentPage(p=>Math.max(1,p-1))}>{t("上一页")}</Button>
                {Array.from({length: totalPaymentPages}, (_,i)=>i+1).map(p=>(
                  <Button key={p} size="sm" variant={p===paymentPage?"default":"outline"} onClick={()=>setPaymentPage(p)} className="min-w-[32px] h-8">{p}</Button>
                ))}
                <Button size="sm" variant="outline" disabled={paymentPage===totalPaymentPages} onClick={() => setPaymentPage(p=>Math.min(totalPaymentPages,p+1))}>{t("下一页")}</Button>
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      {/* 收据弹窗（详情 / 设置 / 回收站） */}
      <ReceiptDetailDialog tools={receiptTools} />
      <ReceiptSettingsDialog open={isReceiptSettingsOpen} onOpenChange={setIsReceiptSettingsOpen} />
      <ReceiptBinDialog open={isReceiptBinOpen} onOpenChange={setIsReceiptBinOpen} tools={receiptTools} />

      {/* Batch Delete Confirmation Dialog */}
      <Dialog open={isBatchDeleteOpen} onOpenChange={setIsBatchDeleteOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-red-600">
              <Trash2 className="h-5 w-5" />
              {t("批量删除付款记录")}
            </DialogTitle>
            <DialogDescription />
            <div className="space-y-2 mt-2">
              <p className="text-sm">
                {t("确定要删除选中的")} <span className="font-bold text-red-600">{selectedIds.size}</span> {t("条付款记录吗？")}
              </p>
              <div className="bg-red-50 border border-red-200 rounded-md p-3 max-h-40 overflow-y-auto">
                <ul className="text-xs space-y-0.5">
                  {[...selectedIds].map(id => {
                    const payment = filteredPayments.find(p => p.id === id)
                    const inv = payment ? invoices.find(i => i.id === payment.invoiceId) : null
                    return payment ? (
                      <li key={id} className="text-red-700">
                        • {inv?.studentName || "未知学生"} — {payment.date.split('T')[0]} — RM {payment.amount.toLocaleString()}
                      </li>
                    ) : null
                  })}
                </ul>
              </div>
              <p className="text-xs text-red-500 mt-2">{t("⚠️ 此操作不可撤销！")}</p>
            </div>
          </DialogHeader>

          <div className="flex justify-end gap-2 pt-4">
            <Button
              variant="outline"
              onClick={() => setIsBatchDeleteOpen(false)}
              disabled={isBatchDeleting}
            >
              {t("取消")}
            </Button>
            <Button
              variant="destructive"
              onClick={handleBatchDelete}
              disabled={isBatchDeleting}
            >
              {isBatchDeleting ? (
                <>
                  <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                  {t("删除中...")}
                </>
              ) : (
                <>
                  <Trash2 className="h-4 w-4 mr-2" />
                  {t("删除")} {selectedIds.size} {t("条记录")}
                </>
              )}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Refund Dialog */}
      <Dialog open={isRefundDialogOpen} onOpenChange={setIsRefundDialogOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader className="space-y-3">
            <div className="flex items-center gap-2">
              <div className="p-2 bg-red-100 rounded-lg">
                <Undo2 className="h-5 w-5 text-red-600" />
              </div>
              <DialogTitle className="text-xl">{t("处理退款")}</DialogTitle>
            </div>
            <DialogDescription>
              {t("请填写退款信息。系统将记录退款并更新相关状态。")}
            </DialogDescription>
          </DialogHeader>

          {refundPayment && (
            <div className="space-y-4 py-4">
              <div className="p-3 bg-slate-50 rounded-lg border text-sm space-y-1">
                <div className="flex justify-between">
                  <span className="text-slate-500">{t("原始付款金额:")}</span>
                  <span className="font-medium">RM {refundPayment.amount.toLocaleString()}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">{t("支付方式:")}</span>
                  <span className="font-medium">{refundPayment.method}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">{t("付款日期:")}</span>
                  <span className="font-medium">{refundPayment.date.split('T')[0]}</span>
                </div>
              </div>

              <div className="space-y-2">
                <Label className="text-sm font-semibold">
                  {t("退款金额 (RM)")}
                </Label>
                <Input
                  type="number" step="0.01"
                  className="text-lg font-mono"
                  value={refundAmount}
                  onChange={(e) => setRefundAmount(e.target.value)}
                  max={refundPayment.amount}
                />
              </div>

              <div className="space-y-2">
                <Label className="text-sm font-semibold">
                  {t("退款原因")} <span className="text-red-500">*</span>
                </Label>
                <Input
                  placeholder={t("请输入退款原因")}
                  value={refundReason}
                  onChange={(e) => setRefundReason(e.target.value)}
                />
              </div>

              <div className="space-y-2">
                <Label className="text-sm font-semibold">{t("退款方式")}</Label>
                <Select value={refundMethod} onValueChange={setRefundMethod}>
                  <SelectTrigger>
                    <SelectValue placeholder={t("选择退款方式")} />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="bank_transfer">{t('finance.bank_transfer')}</SelectItem>
                    <SelectItem value="cash">{t('finance.cash')}</SelectItem>
                    <SelectItem value="credit_note">{t("信用凭证")}</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-2">
                <Label className="text-sm font-semibold">{t('teacher.notes')}</Label>
                <Input
                  placeholder={t("可选备注信息")}
                  value={refundNotes}
                  onChange={(e) => setRefundNotes(e.target.value)}
                />
              </div>

              <div className="flex justify-end gap-3 pt-4 border-t">
                <Button variant="outline" onClick={() => setIsRefundDialogOpen(false)}>{t('report.cancel')}</Button>
                <Button
                  onClick={handleRefund}
                  disabled={isRefunding || !refundAmount || parseFloat(refundAmount) <= 0 || !refundReason.trim()}
                  className="bg-red-600 hover:bg-red-700 text-white px-8 min-w-32"
                >
                  {isRefunding ? (
                    <><Loader2 className="h-4 w-4 animate-spin mr-2" /> {t("处理中...")}</>
                  ) : (
                    "确认退款"
                  )}
                </Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  )
}
