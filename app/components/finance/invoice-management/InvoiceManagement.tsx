"use client"
import { localDateKey } from '@/lib/date-utils'
import { isInvoiceOverdue } from '@/lib/invoice-status'

import { useState, useMemo, useEffect } from "react"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { Checkbox } from "@/components/ui/checkbox"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { useLanguage } from "@/contexts/language-context"
import { FileText, Plus, Download, Printer, Send, CheckCircle, AlertCircle, Eye, Edit, Settings, Loader2, Zap, BarChart3, Calendar, Percent } from "lucide-react"
import { useInvoices } from "@/hooks/useInvoices"
import { downloadInvoicePDF, printInvoicePDF, generateInvoiceHTML, generateInvoicePDF } from "@/lib/pdf-generator"
import { useStudents } from "@/hooks/useStudents"
import { useStudentFees } from "@/hooks/useStudentFees"
import { useFees } from "@/hooks/useFees"
import { useReceipts } from "@/hooks/useReceipts"
import { usePayments } from "@/hooks/usePayments"
import { InvoiceCreateDialog } from "./InvoiceCreateDialog"
import { InvoiceList } from "./InvoiceList"
import { InvoiceByStudent } from "./InvoiceByStudent"
import InvoiceSettingsManager, { type InvoiceSettingsPreset } from "./InvoiceSettingsManager"
import { getStatusBadge, defaultInvoiceDates } from "@/lib/utils"
import { sumLines, applyItemDiscounts, discountValueOf } from "@/lib/finance-calc"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"

// Types
const getInvoiceStatusBadge = (status: string) => {
  const statusMap = {
    draft: { variant: "outline" as const, text: "草稿" },
    issued: { variant: "default" as const, text: "已开具" },
    sent: { variant: "secondary" as const, text: "已发送" },
    pending: { variant: "secondary" as const, text: "待付款" },
    overdue: { variant: "destructive" as const, text: "逾期" },
    paid: { variant: "default" as const, text: "已付款" },
    cancelled: { variant: "destructive" as const, text: "已取消" }
  }
  
  const statusInfo = statusMap[status as keyof typeof statusMap] || { variant: "outline" as const, text: status }
  return <Badge variant={statusInfo.variant}>{statusInfo.text}</Badge>
}

/** 发票归属月：账期优先，没填才用开票日 —— 与财务报表口径一致 */
const invoiceMonthOf = (i: any): string => {
  const p = String(i?.period || '')
  if (/^\d{4}-\d{2}/.test(p)) return p.slice(0, 7)
  return String(i?.issueDate || i?.created || '').slice(0, 7)
}

export default function InvoiceManagement() {
  const { t } = useLanguage()
  const {
    invoices,
    filters: invoiceFilters,
    setFilters: setInvoiceFilters,
    createInvoice,
    updateInvoice,
    deleteInvoice,
    updateInvoiceStatus,
    getFilteredInvoices,
    generateInvoiceFromStudentFees,
    generateInvoicesForAllStudents,
    generateMonthlyInvoices,
    checkOverdueInvoices,
    getInvoiceStatistics,
    generateInvoiceNumber,
    refetch: fetchInvoices
  } = useInvoices()

  // Data hooks
  const { students } = useStudents()
  const { calculateStudentTotal, isAssigned, getStudentFeeLines } = useStudentFees()
  const { fees } = useFees()
  const { createReceipt } = useReceipts()
  const { payments } = usePayments()

  // State
  const [isCreateInvoiceDialogOpen, setIsCreateInvoiceDialogOpen] = useState(false)

  // Center filter (全部/PU1中学/BATU14小学) - 参照积分榜 tab
  const [centerFilter, setCenterFilter] = useState("all")
  // 账期筛选：一打开只看当月（老板 2026-11-04：全库总额没用，要看当月或指定月份）
  const [periodFilter, setPeriodFilter] = useState<string>(() => {
    const d = new Date()
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
  })
  const [summaryYear, setSummaryYear] = useState(() => new Date().getFullYear())

  const [isInvoiceDetailDialogOpen, setIsInvoiceDetailDialogOpen] = useState(false)
  const [isSettingsDialogOpen, setIsSettingsDialogOpen] = useState(false)
  const [settingsTab, setSettingsTab] = useState<'school-settings' | 'message-formats'>('school-settings')
  const [selectedInvoice, setSelectedInvoice] = useState<any>(null)
  const [isSendMessageDialogOpen, setIsSendMessageDialogOpen] = useState(false)
  const [sendMethod, setSendMethod] = useState<'whatsapp' | 'email'>('whatsapp')
  const [messageContent, setMessageContent] = useState('')
  const [isSending, setIsSending] = useState(false)
  const [isAutoGenerating, setIsAutoGenerating] = useState(false)
  // 自动开票：先看「会开哪几张」，勾选后再开 —— 院长要求「只开选中学生、0 元不开票」
  const [planOpen, setPlanOpen] = useState(false)
  const [plan, setPlan] = useState<{ period: string; planned: any[]; skipped: any[] } | null>(null)
  const [planSelected, setPlanSelected] = useState<Set<string>>(new Set())
  const [isPlanning, setIsPlanning] = useState(false)
  const [isReapplying, setIsReapplying] = useState(false)
  // 视图：列表 / 按学生（已开具·已发送 看板）
  const [invoiceView, setInvoiceView] = useState<'list' | 'student'>('list')

  // Settings state - load from PB on mount
  const [pdfOptions, setPdfOptions] = useState<InvoiceSettingsPreset>({
    id: "default", name: "默认设置", schoolName: "", schoolNameEn: "",
    schoolLogo: "", schoolAddress: "", schoolPhone: "", schoolEmail: "", schoolWebsite: "",
    taxNumber: "", bankName: "", bankAccount: "", bankHolder: "",
    primaryColor: "#1e40af", secondaryColor: "#3b82f6", accentColor: "#f59e0b",
    footerText: "", paymentTerms: "", receiptNote: "", latePaymentRule: "",
    isDefault: true, createdAt: "", updatedAt: ""
  })

  // Load settings from PB on mount - load ALL presets for center-based resolution
  const [allInvoicePresets, setAllInvoicePresets] = useState<InvoiceSettingsPreset[]>([])
  const [centerPresetMap, setCenterPresetMap] = useState<Record<string, string>>({})

  useEffect(() => {
    const loadFromPB = async () => {
      try {
        const [invRes, cpRes] = await Promise.all([
          fetch('/api/pocketbase-proxy/api/collections/invoice_settings/records?perPage=50&sort=-created'),
          fetch('/api/center-presets'),
        ])
        
        // Load all invoice presets
        if (invRes.ok) {
          const data = await invRes.json()
          const items = (data.items || []).map((r: any) => ({
            id: r.id, name: r.name || '', schoolName: r.schoolName || '', schoolNameEn: r.schoolNameEn || '',
            schoolLogo: r.schoolLogo || '', schoolAddress: r.schoolAddress || '', schoolPhone: r.schoolPhone || '',
            schoolEmail: r.schoolEmail || '', schoolWebsite: r.schoolWebsite || '',
            taxNumber: r.taxNumber || '', bankName: r.bankName || '', bankAccount: r.bankAccount || '', bankHolder: r.bankHolder || '',
            primaryColor: r.primaryColor || '#1e40af', secondaryColor: r.secondaryColor || '#3b82f6', accentColor: r.accentColor || '#f59e0b',
            footerText: r.footerText || '', paymentTerms: r.paymentTerms || '', receiptNote: r.receiptNote || '',
            latePaymentRule: r.latePaymentRule || '', isDefault: r.isDefault || false,
            createdAt: r.created || '', updatedAt: r.updated || '',
          } as InvoiceSettingsPreset))
          setAllInvoicePresets(items)
          
          // Set default preset as initial pdfOptions
          const defaultPreset = items.find((p: any) => p.isDefault) || items[0]
          if (defaultPreset) {
            setPdfOptions(defaultPreset)
            localStorage.setItem('pjpc_invoice_settings_active', JSON.stringify(defaultPreset))
          }
        }
        
        // Load center_presets mapping from API
        if (cpRes.ok) {
          const cpData = await cpRes.json()
          const map: Record<string, string> = {}
          const presetsData = cpData.data || {}
          for (const [centerId, preset] of Object.entries(presetsData)) {
            if ((preset as any).invoice_settings_id) {
              map[centerId] = (preset as any).invoice_settings_id
            }
          }
          setCenterPresetMap(map)
        }
      } catch (e) {
        console.error('Failed to load invoice settings from PB:', e)
      }
    }
    loadFromPB()
  }, [])

  // Get the correct preset for a given center ID
  const getPresetForCenter = (centerId: string): InvoiceSettingsPreset => {
    const presetId = centerPresetMap[centerId]
    if (presetId) {
      const preset = allInvoicePresets.find(p => p.id === presetId)
      if (preset) return preset
    }
    return pdfOptions // fallback to default
  }

  // Get the correct preset for a given invoice (based on student's center)
  const getPresetForInvoice = (invoice: any): InvoiceSettingsPreset => {
    const student = students.find((s: any) => s.id === invoice.studentId)
    const centerId = student?.center || ''
    if (centerId) {
      const preset = getPresetForCenter(centerId)
      if (preset.id !== pdfOptions.id) return preset
    }
    return pdfOptions
  }

  // Sync active settings to localStorage (for fast initial load)
  useEffect(() => {
    if (typeof window !== 'undefined' && pdfOptions.schoolName) {
      localStorage.setItem('pjpc_invoice_settings_active', JSON.stringify(pdfOptions))
    }
  }, [pdfOptions])

  // Message format templates
  const [messageFormats, setMessageFormats] = useState({
    whatsapp: {
      subject: "发票通知",
      template: `亲爱的家长，

以下是 {{studentName}} 的学费发票：

📋 发票号: {{invoiceNumber}}
💰 金额: RM {{totalAmount}}
📅 到期日: {{dueDate}}

{{customMessage}}

请通过以下方式付款：
银行: Maybank | 账户: (请联系中心获取)

谢谢！
Prospek Cemerlang`,
      variables: ["invoiceNumber", "studentName", "totalAmount", "dueDate", "customMessage"]
    },
    email: {
      subject: "发票通知 - {{invoiceNumber}}",
      template: `尊敬的家长：

以下是 {{studentName}}（{{studentGrade}}）的学费发票：

发票详情：
- 发票号码: {{invoiceNumber}}
- 金额: RM {{totalAmount}}
- 开具日期: {{issueDate}}
- 到期日期: {{dueDate}}

费用明细：
{{#each items}}
- {{name}}: RM {{amount}}
{{/each}}
{{#if tax}}
税费: RM {{tax}}
{{/if}}
{{#if discount}}
折扣: RM {{discount}}
{{/if}}
总计: RM {{totalAmount}}

{{customMessage}}

如有任何问题，请联系中心。
谢谢！

Prospek Cemerlang`,
      variables: ["invoiceNumber", "studentName", "studentGrade", "totalAmount", "issueDate", "dueDate", "items", "tax", "discount", "customMessage"]
    }
  })

  // Computed values
  const activeFees = fees.filter(fee => fee.status === 'active')
  const availableStudents = students.filter(student => student.status !== 'graduated')

  const studentsWithAmounts = useMemo(() => {
    return availableStudents.map(student => ({
      ...student,
      amount: calculateStudentTotal(student.id)
    }))
  }, [availableStudents, calculateStudentTotal, activeFees])

  // Center-filtered invoices: invoice.studentId → student.center (code: PU1/BATU14)
  const periodOptions = useMemo(() => {
    const set = new Set<string>()
    invoices.forEach((inv: any) => {
      const ym = invoiceMonthOf(inv)
      if (/^\d{4}-\d{2}$/.test(ym)) set.add(ym)
    })
    return Array.from(set).sort().reverse()
  }, [invoices])

  const centerFilteredInvoices = useMemo(() => {
    let base = getFilteredInvoices()
    if (centerFilter && centerFilter !== "all") {
      const centerMap = new Map(students.map((s: any) => [s.id, s.center]))
      base = base.filter(inv => centerMap.get(inv.studentId) === centerFilter)
    }
    if (periodFilter !== 'all') base = base.filter(inv => invoiceMonthOf(inv) === periodFilter)
    return base
  }, [getFilteredInvoices, students, centerFilter, periodFilter])

  // Event handlers
  const handleDownloadInvoice = async (invoice: any) => {
    try {
      console.log('📄 PDF Download - invoice:', { id: invoice.id, studentName: invoice.studentName, itemsCount: invoice.items?.length, items: invoice.items, totalAmount: invoice.totalAmount })
      console.log('📄 PDF Download - pdfOptions:', { schoolName: pdfOptions.schoolName, primaryColor: pdfOptions.primaryColor, bankName: pdfOptions.bankName })
      await downloadInvoicePDF(invoice, getPresetForInvoice(invoice))
    } catch (error) {
      console.error('Failed to download invoice:', error)
    }
  }

  const handlePrintInvoice = async (invoice: any) => {
    try {
      await printInvoicePDF(invoice, getPresetForInvoice(invoice))
    } catch (error) {
      console.error('Failed to print invoice:', error)
    }
  }

  const handleSendInvoice = (invoice: any) => {
    setSelectedInvoice(invoice)
    setIsSendMessageDialogOpen(true)
  }

  const handleSendWhatsApp = async (invoice: any) => {
    try {
      setIsSending(true)
      
      // Get student phone number
      const student = students.find(s => s.id === invoice.studentId)
      const phoneNumber = student?.mother_phone || student?.father_phone || student?.emergencyContact || student?.parentPhone || ''
      
      if (!phoneNumber) {
        throw new Error('无法找到学生或家长的电话号码')
      }

      const formattedPhone = phoneNumber.replace(/\s+/g, '').replace(/^0/, '60').replace(/^\+/, '')
      
      // 1. Generate PDF blob
      const pdfBlob = await generateInvoicePDF(invoice, getPresetForInvoice(invoice))
      const pdfFile = new File([pdfBlob], `Invoice_${invoice.invoiceNumber}.pdf`, { type: 'application/pdf' })
      
      // 2. Build message
      const templateData = {
        invoiceNumber: invoice.invoiceNumber,
        studentName: invoice.studentName || invoice.student || '',
        studentNumber: invoice.studentNumber || '',
        totalAmount: invoice.totalAmount?.toLocaleString(),
        dueDate: new Date(invoice.dueDate).toLocaleDateString('zh-CN'),
        customMessage: messageContent || '请及时处理付款，如有疑问请联系我们。'
      }
      
      const message = messageFormats.whatsapp.template
        .replace(/\{\{invoiceNumber\}\}/g, templateData.invoiceNumber)
        .replace(/\{\{studentName\}\}/g, templateData.studentName)
        .replace(/\{\{totalAmount\}\}/g, templateData.totalAmount)
        .replace(/\{\{dueDate\}\}/g, templateData.dueDate)
        .replace(/\{\{customMessage\}\}/g, templateData.customMessage)

      // 3. Try WhatsApp Cloud API first (one-click, sends PDF directly)
      try {
        // Upload PDF to get a public URL
        const uploadForm = new FormData()
        uploadForm.append('pdf', pdfBlob, `Invoice_${invoice.invoiceNumber}.pdf`)
        uploadForm.append('invoiceNumber', invoice.invoiceNumber)
        const uploadRes = await fetch('/api/invoice/pdf', { method: 'POST', body: uploadForm })
        const uploadJson = await uploadRes.json()

        if (uploadJson.success) {
          const pdfUrl = window.location.origin + uploadJson.url
          const cloudRes = await fetch('/api/invoice/whatsapp', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ to: formattedPhone, pdfUrl, invoiceNumber: invoice.invoiceNumber })
          })
          const cloudJson = await cloudRes.json()
          if (cloudJson.success) {
            updateInvoiceStatus(invoice.id, 'issued')
            setIsSendMessageDialogOpen(false)
            setMessageContent('')
            return
          }
          // Cloud API failed or not configured — fall through to fallback
        }
      } catch (e) {
        // Upload or Cloud API failed — fall through
      }

      // 4. Fallback: Web Share API (mobile)
      if (navigator.share && navigator.canShare && navigator.canShare({ files: [pdfFile] })) {
        try {
          await navigator.share({
            files: [pdfFile],
            title: `发票 ${invoice.invoiceNumber}`,
          })
          updateInvoiceStatus(invoice.id, 'issued')
          setIsSendMessageDialogOpen(false)
          setMessageContent('')
          return
        } catch (e) {
          // cancelled
        }
      }

      // 5. Last fallback: download PDF + open WhatsApp
      const url = URL.createObjectURL(pdfBlob)
      const a = document.createElement('a')
      a.href = url
      a.download = `Invoice_${invoice.invoiceNumber}.pdf`
      document.body.appendChild(a)
      a.click()
      document.body.removeChild(a)
      setTimeout(() => URL.revokeObjectURL(url), 5000)

      const encodedMessage = encodeURIComponent('📎 请贴上刚下载的发票PDF文件')
      window.open(`https://wa.me/${formattedPhone}?text=${encodedMessage}`, '_blank')
      
      updateInvoiceStatus(invoice.id, 'issued')
      setIsSendMessageDialogOpen(false)
      setMessageContent('')
      
    } catch (error) {
      console.error('Failed to send WhatsApp message:', error)
      alert('发送WhatsApp消息失败: ' + (error as Error).message)
    } finally {
      setIsSending(false)
    }
  }

  const handleSendEmail = async (invoice: any) => {
    try {
      setIsSending(true)
      
      const student = students.find(s => s.id === invoice.studentId)
      const email = student?.email || ''
      
      if (!email) {
        throw new Error('无法找到学生或家长的邮箱地址')
      }

      // 1. Generate PDF blob
      const pdfBlob = await generateInvoicePDF(invoice, getPresetForInvoice(invoice))

      // 2. Build email body
      const templateData = {
        invoiceNumber: invoice.invoiceNumber,
        studentName: invoice.studentName || invoice.student || '',
        studentNumber: invoice.studentNumber || '',
        studentGrade: invoice.studentGrade || invoice.grade || '未指定',
        totalAmount: invoice.totalAmount?.toLocaleString(),
        issueDate: new Date(invoice.issueDate).toLocaleDateString('zh-CN'),
        dueDate: new Date(invoice.dueDate).toLocaleDateString('zh-CN'),
        items: invoice.items && invoice.items.length > 0 
          ? invoice.items.map((item: any) => `- ${item.name}: RM ${(item.amount || 0).toLocaleString()}`).join('\n')
          : `- 学生费用: RM ${(invoice.totalAmount || 0)?.toLocaleString()}`,
        tax: invoice.tax && invoice.tax > 0 ? `税费: RM ${invoice.tax.toLocaleString()}` : '',
        discount: invoice.discount && invoice.discount > 0 ? `折扣: RM ${invoice.discount.toLocaleString()}` : '',
        customMessage: messageContent || '请及时处理付款，如有疑问请联系我们。',
      }
      
      const subject = messageFormats.email.subject
        .replace(/\{\{invoiceNumber\}\}/g, templateData.invoiceNumber)
      
      const body = messageFormats.email.template
        .replace(/\{\{invoiceNumber\}\}/g, templateData.invoiceNumber)
        .replace(/\{\{studentName\}\}/g, templateData.studentName)
        .replace(/\{\{studentGrade\}\}/g, templateData.studentGrade)
        .replace(/\{\{totalAmount\}\}/g, templateData.totalAmount)
        .replace(/\{\{issueDate\}\}/g, templateData.issueDate)
        .replace(/\{\{dueDate\}\}/g, templateData.dueDate)
        .replace(/\{\{items\}\}/g, templateData.items)
        .replace(/\{\{tax\}\}/g, templateData.tax)
        .replace(/\{\{discount\}\}/g, templateData.discount)
        .replace(/\{\{customMessage\}\}/g, templateData.customMessage)

      // 3. Send email with PDF attachment via server
      const emailFormData = new FormData()
      emailFormData.append('pdf', pdfBlob, `Invoice_${invoice.invoiceNumber}.pdf`)
      emailFormData.append('to', email)
      emailFormData.append('subject', subject)
      emailFormData.append('body', body)
      emailFormData.append('invoiceNumber', invoice.invoiceNumber)

      const res = await fetch('/api/invoice/email', { method: 'POST', body: emailFormData })
      const result = await res.json()

      if (!res.ok) {
        if (result.fallback) {
          // SMTP not configured — fall back to mailto
          const mailtoUrl = `mailto:${email}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body + '\n\n（请手动附上发票PDF）')}`
          window.open(mailtoUrl, '_blank')
        } else {
          throw new Error(result.error || '发送失败')
        }
      }
      
      updateInvoiceStatus(invoice.id, 'issued')
      setIsSendMessageDialogOpen(false)
      setMessageContent('')
      
    } catch (error) {
      console.error('Failed to send email:', error)
      alert('发送邮件失败: ' + (error as Error).message)
    } finally {
      setIsSending(false)
    }
  }

  const handleSendMessage = async () => {
    if (!selectedInvoice) return
    
    if (sendMethod === 'whatsapp') {
      await handleSendWhatsApp(selectedInvoice)
    } else {
      await handleSendEmail(selectedInvoice)
    }
  }

  const handleDirectCreate = async (student: any, dueDate: string, notes: string, period?: string, discounts?: any) => {
    // 用学生自己的费用明细（带份数）。以前用全局价目表单价，数量被当成 1 → 71 变 13。
    const studentLines = getStudentFeeLines(student.id)
    const feeLines = studentLines.length > 0
      ? studentLines
      : activeFees.filter(fee => isAssigned(student.id, fee.id)).map(fee => ({ name: fee.name, amount: fee.amount }))

    // 分项折扣：每个项目各自的折扣 → 展开成「原价行 + 折扣负数行」
    const invoiceItems: any[] = applyItemDiscounts(feeLines, discounts?.items)

    // 整单折扣：勾选了才打；这里填了数就用这里的，没填就沿用学生费用里设定的
    let discount = 0
    let discountType: 'amount' | 'percent' = 'amount'
    const overallDisabled = discounts?.overall?.enabled === false
    const overallGiven = Number(discounts?.overall?.value) > 0
    if (!overallDisabled && !overallGiven) {
      try {
        const r = await fetch(`/api/pocketbase-proxy/api/collections/student_fees/records?filter=(student_id='${student.id}')&perPage=1`)
        if (r.ok) {
          const data = await r.json()
          if (data.items?.length > 0) {
            discount = data.items[0].discount || 0
            discountType = data.items[0].discount_type || 'amount'
          }
        }
      } catch {}
    } else if (overallGiven) {
      discount = Number(discounts.overall.value)
      discountType = discounts.overall.type || 'amount'
    }

    if (!overallDisabled && discount > 0) {
      // 整单折扣作用在「分项折后」的金额上，不重复打折
      const baseAmount = sumLines(invoiceItems)
      const actualDiscount = discountValueOf(baseAmount, discount, discountType)
      if (actualDiscount > 0) {
        invoiceItems.push({
          name: discountType === 'percent' ? `整单折扣 (${discount}%)` : '整单折扣',
          amount: -actualDiscount,
        })
      }
    }

    // 明细名补 (×N)：票面上要能看出「餐点 RM8 ×2 = 16」，不然院长只看到一个 16
    const displayItems = invoiceItems.map((it: any) =>
      Number(it?.quantity) > 1 && !/\(×\d+\)\s*$/.test(String(it?.name || ''))
        ? { ...it, name: `${it.name} (×${it.quantity})` }
        : it,
    )

    const totalAmount = sumLines(invoiceItems)
    const discountTotal = Math.abs(sumLines(invoiceItems) - sumLines(feeLines))
    
    createInvoice({
      studentName: student.name || student.student_name,
      studentId: student.id,
      studentGrade: student.grade || student.standard,
      studentNumber: student.student_id,
      items: displayItems.length > 0 ? displayItems : [{ name: "学生费用", amount: totalAmount || 0 }],
      status: "issued" as const,
      issueDate: defaultInvoiceDates().issueDate,
      dueDate: dueDate,
      notes: notes || '',
      period: period || undefined,
      totalAmount: totalAmount || 0,
      discount: discountTotal > 0 ? discountTotal : undefined,
      discountType: discountTotal > 0 ? 'amount' : undefined,
    } as any)
  }

  // ── Auto-generate invoices for students with unpaid fees ──
  const handleAutoGenerate = async () => {
    setIsPlanning(true)
    try {
      const res = await fetch('/api/billing/auto-generate', { method: 'GET' })
      const data = await res.json().catch(() => null)
      if (!res.ok || !data?.success) throw new Error(data?.error || `请求失败 (${res.status})`)
      const planned: any[] = data.planned || []
      if (planned.length === 0) {
        const reasons = [...new Set((data.skippedList || []).map((s: any) => s.reason))].filter(Boolean).slice(0, 4).join('、')
        alert(`${data.period}：${t("没有需要开票的学生")}${reasons ? '\n' + t("跳过原因：") + reasons : ''}`)
        return
      }
      setPlan({ period: data.period, planned, skipped: data.skippedList || [] })
      setPlanSelected(new Set(planned.map((p: any) => p.studentId)))
      setPlanOpen(true)
    } catch (error) {
      alert(t("预览失败：") + (error as Error).message)
    } finally {
      setIsPlanning(false)
    }
  }

  const confirmAutoGenerate = async () => {
    if (!plan || planSelected.size === 0) return
    setIsAutoGenerating(true)
    try {
      const res = await fetch('/api/billing/auto-generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ studentIds: [...planSelected], period: plan.period }),
      })
      const result = await res.json().catch(() => null)
      if (!res.ok || !result?.success) throw new Error(result?.error || `请求失败 (${res.status})`)
      alert(`${t("已开")} ${result.count || 0} ${t("张")}（${result.period}）` +
        ((result.skippedList || []).length ? `\n${t("跳过")} ${result.skippedList.length}` : ''))
      setPlanOpen(false)
      await fetchInvoices()
    } catch (error) {
      alert(t("开票失败：") + (error as Error).message)
    } finally {
      setIsAutoGenerating(false)
    }
  }

  // 把「学生费用」里的月折扣重算进已开的未缴清发票
  // （学生费用改折扣只写 student_fees，发票不会自己变 → 用户 2026-10-26 又踩到）
  const handleReapplyDiscounts = async () => {
    setIsReapplying(true)
    try {
      const dry = await fetch('/api/billing/reapply-discounts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ dryRun: true }),
      }).then(r => r.json())
      if (!dry.success) { alert(t("重算折扣失败：") + (dry.error || '')); return }
      if (!dry.count) { alert(t("所有未缴清发票的折扣都已经是对的")); return }
      const lines = (dry.plan || []).slice(0, 10)
        .map((p: any) => `${p.invoiceNumber} ${p.studentName || ''}  RM${p.oldTotal} → RM${p.newTotal}`)
        .join('\n')
      const ok = confirm(
        `${dry.count} ${t("张未缴清发票的折扣需要更新，总额变化 RM")}${dry.delta}\n\n${lines}` +
        (dry.count > 10 ? '\n…' : '') + `\n\n${t("要现在更新吗？")}`
      )
      if (!ok) return
      const res = await fetch('/api/billing/reapply-discounts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ dryRun: false }),
      }).then(r => r.json())
      if (!res.success) { alert(t("重算折扣失败：") + (res.error || '')); return }
      alert(`${t("已更新")} ${res.updated} ${t("张发票")}` +
        (res.failed?.length ? `，${t("失败")} ${res.failed.length}` : '') +
        `\n${t("总额变化 RM")}${res.delta}`)
      await fetchInvoices()
    } catch (e: any) {
      alert(t("重算折扣失败：") + (e?.message || ''))
    } finally {
      setIsReapplying(false)
    }
  }

  // Load saved message formats from localStorage on mount
  useEffect(() => {
    const savedMessageFormats = localStorage.getItem('invoiceMessageFormats')
    if (savedMessageFormats) {
      setMessageFormats(JSON.parse(savedMessageFormats))
    }
  }, [])

  // 金额统计：开票总额 / 已收金额 / 未收金额（排除草稿、已取消和已删除） - 随中心 tab 一起算
    const centerActiveInvoices = useMemo(() => centerFilteredInvoices.filter(inv => inv.status !== 'draft' && inv.status !== 'cancelled' && !inv.deleted), [centerFilteredInvoices])
  const centerTotalInvoiced = useMemo(() => centerActiveInvoices.reduce((sum, inv) => sum + (Number(inv.totalAmount) || 0), 0), [centerActiveInvoices])
  const centerTotalPaid = useMemo(() => {
    // 已收 = 实际收款（含部分付款），不是「已缴清发票的票面额」——
    // 后者会漏掉部分付款发票上已经收到的钱（曾导致本页未收金额比报表多 RM 952）
    const ids = new Set(centerActiveInvoices.map(i => i.id))
    let sum = 0
    payments.forEach(p => {
      if (p.status === 'completed' && ids.has(p.invoiceId)) sum += (Number(p.amount) || 0)
    })
    return sum
  }, [centerActiveInvoices, payments])
  const centerTotalUnpaid = Math.max(centerTotalInvoiced - centerTotalPaid, 0)

  // 发票归属月：账期(period)优先，没填才用开票日 —— 与财务报表口径一致
  const invMonthOf = (i: any): string => {
    const p = String(i?.period || '')
    if (/^\d{4}-\d{2}/.test(p)) return p.slice(0, 7)
    return String(i?.issueDate || i?.created || '').slice(0, 7)
  }

  // 每月统计:开票(按发票月份) / 已收(按收款月份) / 未收(该月发票未收合计)
  const paidByInvoice = useMemo(() => {
    const map = new Map<string, number>()
    payments.forEach(p => {
      if (p.status === 'completed') map.set(p.invoiceId, (map.get(p.invoiceId) || 0) + (Number(p.amount) || 0))
    })
    return map
  }, [payments])

  const monthlySummary = useMemo(() => {
    const activeIds = new Set(centerActiveInvoices.map(i => i.id))
    const paidByMonth = new Map<string, number>()
    const invById = new Map(centerActiveInvoices.map(i => [i.id, i]))
    payments.forEach(p => {
      if (p.status !== 'completed' || !activeIds.has(p.invoiceId)) return
      const inv = invById.get(p.invoiceId)
      const ym = inv ? invMonthOf(inv) : (p.date || '').split(' ')[0].slice(0, 7)
      if (!/^\d{4}-\d{2}$/.test(ym)) return
      paidByMonth.set(ym, (paidByMonth.get(ym) || 0) + (Number(p.amount) || 0))
    })

    const rows: { ym: string; label: string; count: number; invoiced: number; collected: number; outstanding: number; rate: number }[] = []
    const totals = { count: 0, invoiced: 0, collected: 0, outstanding: 0 }
    for (let m = 1; m <= 12; m++) {
      const ym = `${summaryYear}-${String(m).padStart(2, '0')}`
      const invs = centerActiveInvoices.filter(i => invMonthOf(i) === ym)
      const invoiced = invs.reduce((s, i) => s + (Number(i.totalAmount) || 0), 0)
      const collected = paidByMonth.get(ym) || 0
      // 未收 = max(0, 应收 − 实收)，与 lib/invoice-status.ts 同一口径（别逐张 max(0) 求和：多收的零头会被丢掉）
      const outstanding = Math.max(0, invoiced - collected)
      if (invs.length === 0 && collected === 0) continue
      rows.push({
        ym,
        label: `${m} 月`,
        count: invs.length,
        invoiced,
        collected,
        outstanding,
        rate: invoiced > 0 ? Math.round(((invoiced - outstanding) / invoiced) * 100) : 0,
      })
      totals.count += invs.length
      totals.invoiced += invoiced
      totals.collected += collected
      totals.outstanding += outstanding
    }
    return { rows, totals }
  }, [centerActiveInvoices, payments, paidByInvoice, summaryYear])

  // 当月（当前系统月份）: 开票 / 已收 / 未收 —— 顶部卡片用
  const currentMonthSummary = useMemo(() => {
    const now = new Date()
    const ym = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`
    const activeIds = new Set(centerActiveInvoices.map(i => i.id))
    let collected = 0
    const invById2 = new Map(centerActiveInvoices.map(i => [i.id, i]))
    payments.forEach(p => {
      if (p.status !== 'completed' || !activeIds.has(p.invoiceId)) return
      const inv = invById2.get(p.invoiceId)
      const payYm = inv ? invMonthOf(inv) : (p.date || '').split(' ')[0].slice(0, 7)
      if (payYm === ym) collected += Number(p.amount) || 0
    })
    const invs = centerActiveInvoices.filter(i => invMonthOf(i) === ym)
    const invoiced = invs.reduce((s, i) => s + (Number(i.totalAmount) || 0), 0)
    const outstanding = Math.max(0, invoiced - collected)
    return { ym, label: `${now.getFullYear()} 年 ${now.getMonth() + 1} 月`, invoiced, collected, outstanding, count: invs.length }
  }, [centerActiveInvoices, payments, paidByInvoice])

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex justify-between items-center">
        <div>
          <h1 className="text-3xl font-bold">{t('finance.invoice_management')}</h1>
          <p className="text-gray-600">{t("管理学校发票和付款状态")}</p>
        </div>
        
        <div className="flex flex-wrap gap-2">
          <Button
            variant="outline"
            onClick={() => setIsSettingsDialogOpen(true)}
          >
            <Settings className="h-4 w-4 mr-2" />
            {t("设置")}
          </Button>
          
          <Button
            variant="secondary"
            onClick={handleAutoGenerate}
            disabled={isAutoGenerating || isPlanning}
          >
            {isAutoGenerating || isPlanning ? (
              <Loader2 className="h-4 w-4 mr-2 animate-spin" />
            ) : (
              <Zap className="h-4 w-4 mr-2" />
            )}
            {t("自动生成")}
          </Button>
          
          <Button
            variant="outline"
            onClick={handleReapplyDiscounts}
            disabled={isReapplying}
            title={t("把学生费用里的月折扣重算进未缴清的发票")}
          >
            {isReapplying ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <Percent className="h-4 w-4 mr-2" />}
            {t("重算折扣")}
          </Button>

          <Button onClick={() => setIsCreateInvoiceDialogOpen(true)}>
            <Plus className="h-4 w-4 mr-2" />
            {t("创建发票")}
          </Button>
        </div>
      </div>

      {/* Center tabs (参照积分榜: 全部/PU1中学/BATU14小学) */}
      <div className="flex items-center gap-2 flex-wrap mb-4">
        <Button
          size="sm"
          variant={centerFilter === "all" ? "default" : "outline"}
          onClick={() => setCenterFilter("all")}
          className="h-8"
        >
          {t("全部")}
        </Button>
        <Button
          size="sm"
          variant={centerFilter === "PU1" ? "default" : "outline"}
          onClick={() => setCenterFilter("PU1")}
          className="h-8"
        >
          {t("中学（PU1）")}
        </Button>
        <Button
          size="sm"
          variant={centerFilter === "BATU14" ? "default" : "outline"}
          onClick={() => setCenterFilter("BATU14")}
          className="h-8"
        >
          {t("小学（BATU14）")}
        </Button>

        <div className="ml-auto flex items-center gap-2">
          <span className="text-sm text-gray-500">{t("账期")}</span>
          <Select value={periodFilter} onValueChange={setPeriodFilter}>
            <SelectTrigger className="h-8 w-40">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">{t("全部账期")}</SelectItem>
              {periodOptions.map(ym => (
                <SelectItem key={ym} value={ym}>{ym}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      {/* Statistics - 随中心 tab + 账期一起计算，只看当前选中的那一期 */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
        <Card>
          <CardContent className="p-4">
            <div className="flex items-center gap-2">
              <FileText className="h-5 w-5 text-blue-600" />
              <div>
                <p className="text-sm text-gray-600">{t("发票数")}</p>
                <p className="text-2xl font-bold">{centerFilteredInvoices.length}</p>
              </div>
            </div>
          </CardContent>
        </Card>
        
        <Card>
          <CardContent className="p-4">
            <div className="flex items-center gap-2">
              <CheckCircle className="h-5 w-5 text-green-600" />
              <div>
                <p className="text-sm text-gray-600">{t('student.paid')}</p>
                <p className="text-2xl font-bold">
                  {centerFilteredInvoices.filter(inv => inv.status === 'paid').length}
                </p>
              </div>
            </div>
          </CardContent>
        </Card>
        
        <Card>
          <CardContent className="p-4">
            <div className="flex items-center gap-2">
              <AlertCircle className="h-5 w-5 text-yellow-600" />
              <div>
                <p className="text-sm text-gray-600">{t('student.pending_payment')}</p>
                <p className="text-2xl font-bold">
                  {centerFilteredInvoices.filter(inv => inv.status === 'issued' || inv.status === 'partially_paid').length}
                </p>
              </div>
            </div>
          </CardContent>
        </Card>
        
        <Card>
          <CardContent className="p-4">
            <div className="flex items-center gap-2">
              <AlertCircle className="h-5 w-5 text-red-600" />
              <div>
                <p className="text-sm text-gray-600">{t('student.overdue')}</p>
                <p className="text-2xl font-bold">
                  {centerFilteredInvoices.filter(inv => isInvoiceOverdue(inv)).length}
                </p>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* 金额统计：开票总额 / 已收 / 未收 / 本月未收 - 随中心 tab 一起算 */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        <Card>
          <CardContent className="p-4">
            <div className="flex items-center gap-2">
              <FileText className="h-5 w-5 text-blue-600" />
              <div>
                <p className="text-sm text-gray-600">{t("开票总额 (RM)")}</p>
                <p className="text-2xl font-bold text-blue-700">RM {centerTotalInvoiced.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</p>
              </div>
            </div>
          </CardContent>
        </Card>
        
        <Card>
          <CardContent className="p-4">
            <div className="flex items-center gap-2">
              <CheckCircle className="h-5 w-5 text-green-600" />
              <div>
                <p className="text-sm text-gray-600">{t("已收金额 (RM)")}</p>
                <p className="text-2xl font-bold text-green-700">RM {centerTotalPaid.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</p>
              </div>
            </div>
          </CardContent>
        </Card>
        
        <Card>
          <CardContent className="p-4">
            <div className="flex items-center gap-2">
              <AlertCircle className="h-5 w-5 text-red-600" />
              <div>
                <p className="text-sm text-gray-600">{t("未收金额 (RM)")}</p>
                <p className="text-2xl font-bold text-red-700">RM {centerTotalUnpaid.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</p>
              </div>
            </div>
          </CardContent>
        </Card>

      </div>

      {/* 视图切换：列表 / 按学生看板 */}
      <div className="flex flex-wrap items-center gap-2 mb-3">
        <Button size="sm" variant={invoiceView === 'list' ? 'default' : 'outline'} onClick={() => setInvoiceView('list')}>
          {t("列表")}
        </Button>
        <Button size="sm" variant={invoiceView === 'student' ? 'default' : 'outline'} onClick={() => setInvoiceView('student')}>
          {t("按学生")}
        </Button>
        {invoiceView === 'student' && (
          <span className="text-xs text-gray-400">{t("一行一个学生 · 右栏看本月开设状态 · 点「查看」标记已发送")}</span>
        )}
      </div>

      {invoiceView === 'student' ? (
        <InvoiceByStudent
          invoices={centerFilteredInvoices}
          students={students}
          onMarkSent={async (id, sent) => {
            await updateInvoice(id, {
              sent,
              sent_at: sent ? localDateKey() : '',
            } as any)
          }}
          onViewInvoice={(inv) => {
            setSelectedInvoice(inv)
            setIsInvoiceDetailDialogOpen(true)
          }}
        />
      ) : (
      /* Invoice List */
      <InvoiceList
        invoices={centerFilteredInvoices}
        filters={invoiceFilters}
        setFilters={setInvoiceFilters}
        onDownload={handleDownloadInvoice}
        onPrint={handlePrintInvoice}
        onSend={handleSendInvoice}
        onView={(invoice) => {
          setSelectedInvoice(invoice)
          setIsInvoiceDetailDialogOpen(true)
        }}
        onDelete={(invoice) => {
          deleteInvoice(invoice.id)
        }}
        payments={payments}
      />
      )}

      {/* Dialogs */}
      <InvoiceCreateDialog
        isOpen={isCreateInvoiceDialogOpen}
        onOpenChange={setIsCreateInvoiceDialogOpen}
        students={studentsWithAmounts}
        activeFees={activeFees}
        isFeeAssigned={isAssigned}
        getFeeLines={getStudentFeeLines}
        calculateStudentTotal={calculateStudentTotal}
        onDirectCreate={handleDirectCreate}
        onBulkCreate={(selectedGrades, formData) => {
          const target = studentsWithAmounts.filter((s: any) => 
            selectedGrades.length === 0 || selectedGrades.includes(s.standard)
          )
          const discounts = formData?.discounts
          target.forEach((student: any) => {
            const studentLines = getStudentFeeLines(student.id)
            const feeLines = studentLines.length > 0
              ? studentLines
              : activeFees.filter(fee => isAssigned(student.id, fee.id)).map(fee => ({ name: fee.name, amount: fee.amount }))
            // 批量开票也走同一套折扣：分项先展开，整单再作用在分项折后金额上
            const invoiceItems = applyItemDiscounts(feeLines, discounts?.items)
            let discountTotal = Math.abs(sumLines(invoiceItems) - sumLines(feeLines))
            if (discounts?.overall?.enabled !== false && Number(discounts?.overall?.value) > 0) {
              const base = sumLines(invoiceItems)
              const d = discountValueOf(base, discounts.overall.value, discounts.overall.type || 'amount')
              if (d > 0) {
                invoiceItems.push({
                  name: discounts.overall.type === 'percent' ? `整单折扣 (${discounts.overall.value}%)` : '整单折扣',
                  amount: -d,
                })
                discountTotal += d
              }
            }
            const displayItems = invoiceItems.map((it: any) =>
              Number(it?.quantity) > 1 && !/\(×\d+\)\s*$/.test(String(it?.name || ''))
                ? { ...it, name: `${it.name} (×${it.quantity})` }
                : it,
            )
            const totalAmount = sumLines(invoiceItems)
            
            createInvoice({
              studentName: student.name || student.student_name,
              studentId: student.id,
              studentGrade: student.grade || student.standard,
              items: invoiceItems.length > 0 ? invoiceItems : [{ name: "学生费用", amount: totalAmount || 0 }],
              status: "issued",
              issueDate: defaultInvoiceDates().issueDate,
              dueDate: formData.dueDate || defaultInvoiceDates().dueDate,
              notes: formData.notes || '',
              period: formData.period || undefined,
              totalAmount: totalAmount || 0,
              discount: discountTotal > 0 ? discountTotal : undefined,
              discountType: discountTotal > 0 ? 'amount' : undefined,
            } as any)
          })
          setIsCreateInvoiceDialogOpen(false)
        }}
      />



      {/* Settings Dialog */}
      <Dialog open={isSettingsDialogOpen} onOpenChange={setIsSettingsDialogOpen}>
        <DialogContent className="max-w-6xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Settings className="h-5 w-5" />
              {t("发票设置")}
            </DialogTitle>
            <DialogDescription>{t("管理发票模板和消息格式")}</DialogDescription>
          </DialogHeader>
          
          <Tabs value={settingsTab} onValueChange={(value) => setSettingsTab(value as 'school-settings' | 'message-formats')}>
            <TabsList className="grid w-full grid-cols-2">
              <TabsTrigger value="school-settings">{t("学校设置")}</TabsTrigger>
              <TabsTrigger value="message-formats">{t("消息格式")}</TabsTrigger>
            </TabsList>
            
            <TabsContent value="school-settings" className="space-y-4">
              <InvoiceSettingsManager 
                onSettingsChange={setPdfOptions}
              />
            </TabsContent>
            
            <TabsContent value="message-formats" className="space-y-6">
              <div className="space-y-6">
                {/* WhatsApp Message Format */}
                <Card>
                  <CardHeader>
                    <CardTitle className="flex items-center gap-2">
                      <div className="text-2xl">📱</div>
                      {t("WhatsApp 消息格式")}
                    </CardTitle>
                    <CardDescription>{t("自定义发送到WhatsApp的消息格式")}</CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    <div>
                      <Label htmlFor="whatsappSubject">{t("消息主题")}</Label>
                      <Input
                        id="whatsappSubject"
                        value={messageFormats.whatsapp.subject}
                        onChange={(e) => setMessageFormats(prev => ({
                          ...prev,
                          whatsapp: { ...prev.whatsapp, subject: e.target.value }
                        }))}
                        placeholder={t("输入消息主题...")}
                      />
                    </div>
                    <div>
                      <Label htmlFor="whatsappTemplate">{t("消息模板")}</Label>
                      <Textarea
                        id="whatsappTemplate"
                        value={messageFormats.whatsapp.template}
                        onChange={(e) => setMessageFormats(prev => ({
                          ...prev,
                          whatsapp: { ...prev.whatsapp, template: e.target.value }
                        }))}
                        placeholder={t("输入消息模板...")}
                        rows={12}
                      />
                      <p className="text-xs text-gray-600 mt-1">
                        {t("可用变量:")} {'{{invoiceNumber}}'}, {'{{studentName}}'}, {'{{totalAmount}}'}, {'{{dueDate}}'}, {'{{customMessage}}'}
                      </p>
                    </div>
                  </CardContent>
                </Card>

                {/* Email Message Format */}
                <Card>
                  <CardHeader>
                    <CardTitle className="flex items-center gap-2">
                      <div className="text-2xl">📧</div>
                      {t("电子邮件格式")}
                    </CardTitle>
                    <CardDescription>{t("自定义发送到电子邮件的消息格式")}</CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    <div>
                      <Label htmlFor="emailSubject">{t("邮件主题")}</Label>
                      <Input
                        id="emailSubject"
                        value={messageFormats.email.subject}
                        onChange={(e) => setMessageFormats(prev => ({
                          ...prev,
                          email: { ...prev.email, subject: e.target.value }
                        }))}
                        placeholder={t("输入邮件主题...")}
                      />
                    </div>
                    <div>
                      <Label htmlFor="emailTemplate">{t("邮件模板")}</Label>
                      <Textarea
                        id="emailTemplate"
                        value={messageFormats.email.template}
                        onChange={(e) => setMessageFormats(prev => ({
                          ...prev,
                          email: { ...prev.email, template: e.target.value }
                        }))}
                        placeholder={t("输入邮件模板...")}
                        rows={16}
                      />
                      <p className="text-xs text-gray-600 mt-1">
                        {t("可用变量:")} {'{{invoiceNumber}}'}, {'{{studentName}}'}, {'{{studentGrade}}'}, {'{{totalAmount}}'}, {'{{issueDate}}'}, {'{{dueDate}}'}, {'{{items}}'}, {'{{tax}}'}, {'{{discount}}'}, {'{{customMessage}}'}
                      </p>
                    </div>
                  </CardContent>
                </Card>

                {/* Save Button */}
                <div className="flex justify-end">
                  <Button onClick={() => {
                    // Save message formats to localStorage or backend
                    localStorage.setItem('invoiceMessageFormats', JSON.stringify(messageFormats))
                    alert(t("消息格式已保存！"))
                  }}>
                    {t("保存设置")}
                  </Button>
                </div>
              </div>
            </TabsContent>
          </Tabs>
        </DialogContent>
      </Dialog>

      {/* Invoice Details Dialog */}
      <Dialog open={isInvoiceDetailDialogOpen} onOpenChange={setIsInvoiceDetailDialogOpen}>
        <DialogContent className="max-w-4xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <FileText className="h-5 w-5" />
              {t("发票详情 -")} {selectedInvoice?.invoiceNumber}
            </DialogTitle>
            <DialogDescription>{t("查看发票的详细信息")}</DialogDescription>
          </DialogHeader>
          
          {selectedInvoice && (
            <div className="space-y-4">
              {/* PDF Preview iframe */}
              <div className="w-full border rounded-lg overflow-hidden bg-white">
                <iframe
                  srcDoc={generateInvoiceHTML(selectedInvoice, getPresetForInvoice(selectedInvoice))}
                  className="w-full border-0"
                  style={{ height: '70vh', minHeight: '500px' }}
                  title={t("发票预览")}
                />
              </div>

              {/* Action Buttons */}
              <div className="flex justify-end gap-2 pt-2">
                <Button
                  variant="outline"
                  onClick={() => handleDownloadInvoice(selectedInvoice)}
                >
                  <Download className="h-4 w-4 mr-2" />
                  {t("下载PDF")}
                </Button>
                <Button
                  variant="outline"
                  onClick={() => handlePrintInvoice(selectedInvoice)}
                >
                  <Printer className="h-4 w-4 mr-2" />
                  {t("打印")}
                </Button>
                <Button
                  variant="outline"
                  onClick={() => handleSendInvoice(selectedInvoice)}
                >
                  <Send className="h-4 w-4 mr-2" />
                  {t("发送")}
                </Button>
                <Button onClick={() => setIsInvoiceDetailDialogOpen(false)}>
                  {t("关闭")}
                </Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* Send Message Dialog */}
      <Dialog open={isSendMessageDialogOpen} onOpenChange={setIsSendMessageDialogOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Send className="h-5 w-5" />
              {t("发送发票通知")}
            </DialogTitle>
            <DialogDescription>
              {t("选择发送方式发送发票给")} {selectedInvoice?.student} {t("的家长")}
            </DialogDescription>
          </DialogHeader>
          
          {selectedInvoice && (
            <div className="space-y-6">
              {/* Send Method Selection */}
              <div className="space-y-4">
                <div>
                  <Label className="text-base font-medium">{t("选择发送方式")}</Label>
                  <div className="grid grid-cols-2 gap-4 mt-4">
                    <Card 
                      className={`cursor-pointer border-2 transition-all hover:shadow-lg ${
                        sendMethod === 'whatsapp' 
                          ? 'border-green-500 bg-green-50' 
                          : 'border-gray-200 hover:border-green-300'
                      }`}
                      onClick={() => setSendMethod('whatsapp')}
                    >
                      <CardContent className="p-6 text-center">
                        <div className="text-4xl mb-3">📱</div>
                        <p className="font-semibold text-lg">WhatsApp</p>
                        <p className="text-sm text-gray-600 mt-1">{t("发送到手机")}</p>
                      </CardContent>
                    </Card>
                    
                    <Card 
                      className={`cursor-pointer border-2 transition-all hover:shadow-lg ${
                        sendMethod === 'email' 
                          ? 'border-blue-500 bg-blue-50' 
                          : 'border-gray-200 hover:border-blue-300'
                      }`}
                      onClick={() => setSendMethod('email')}
                    >
                      <CardContent className="p-6 text-center">
                        <div className="text-4xl mb-3">📧</div>
                        <p className="font-semibold text-lg">{t("电子邮件")}</p>
                        <p className="text-sm text-gray-600 mt-1">{t("发送到邮箱")}</p>
                      </CardContent>
                    </Card>
                  </div>
                </div>

                {/* Contact Information */}
                <div className="bg-gray-50 p-4 rounded-lg">
                  <h3 className="font-semibold mb-2">{t("联系信息")}</h3>
                  {sendMethod === 'whatsapp' ? (
                    <div className="space-y-1">
                      <p className="text-sm">
                        <span className="font-medium">{t("电话号码:")}</span> 
                        {(() => {
                          const student = students.find(s => s.id === selectedInvoice.studentId)
                          const phoneNumber = student?.parentName || '未提供'
                          return ` ${phoneNumber}`
                        })()}
                      </p>
                    </div>
                  ) : (
                    <div className="space-y-1">
                      <p className="text-sm">
                        <span className="font-medium">{t("邮箱地址:")}</span> 
                        {(() => {
                          const student = students.find(s => s.id === selectedInvoice.studentId)
                          const email = student?.email || '未提供'
                          return ` ${email}`
                        })()}
                      </p>
                    </div>
                  )}
                </div>
              </div>

              {/* Action Buttons */}
              <div className="flex justify-end gap-2 pt-4 border-t">
                <Button 
                  variant="outline" 
                  onClick={() => {
                    setIsSendMessageDialogOpen(false)
                    setMessageContent('')
                  }}
                  disabled={isSending}
                >
                  {t("取消")}
                </Button>
                <Button 
                  onClick={handleSendMessage}
                  disabled={isSending}
                >
                  {isSending ? (
                    <>
                      <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                      {t("发送中...")}
                    </>
                  ) : (
                    <>
                      <Send className="h-4 w-4 mr-2" />
                      {t("发送")} {sendMethod === 'whatsapp' ? 'WhatsApp' : '邮件'}
                    </>
                  )}
                </Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* 自动开票预览：只开勾选的学生，0 元不开票 */}
      <Dialog open={planOpen} onOpenChange={setPlanOpen}>
        <DialogContent className="max-w-2xl max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Zap className="h-5 w-5" />{t("自动开票预览")} · {plan?.period}
            </DialogTitle>
            <DialogDescription>{t("只开勾选的学生，0 元不开票")}</DialogDescription>
          </DialogHeader>

          <div className="flex items-center justify-between text-xs text-gray-500">
            <span>
              {plan?.planned.length || 0} {t("位")} · RM {(plan?.planned || [])
                .filter((x: any) => planSelected.has(x.studentId))
                .reduce((s: number, x: any) => s + Number(x.totalAmount || 0), 0).toFixed(2)}
            </span>
            <div className="flex gap-3">
              <button type="button" className="text-blue-600" onClick={() => setPlanSelected(new Set((plan?.planned || []).map((x: any) => x.studentId)))}>
                {t("全选")}
              </button>
              <button type="button" className="text-gray-500" onClick={() => setPlanSelected(new Set())}>
                {t("全不选")}
              </button>
            </div>
          </div>

          <div className="max-h-[45vh] divide-y divide-gray-100 overflow-y-auto rounded-md border">
            {(plan?.planned || []).map((row: any) => (
              <label key={row.studentId} className="flex cursor-pointer items-center gap-2 px-3 py-2">
                <Checkbox
                  checked={planSelected.has(row.studentId)}
                  onCheckedChange={(v: any) => {
                    setPlanSelected(prev => {
                      const next = new Set(prev)
                      if (v) next.add(row.studentId); else next.delete(row.studentId)
                      return next
                    })
                  }}
                />
                <span className="min-w-0 flex-1 truncate text-sm">
                  {row.studentName}
                  <span className="ml-1 text-xs text-gray-400">{row.studentNumber || '-'}</span>
                  {row.carryForward ? (
                    <span className="ml-1 text-[10px] text-amber-600">{t("含结转")}</span>
                  ) : null}
                </span>
                <span className="shrink-0 text-sm font-semibold text-green-600">RM {Number(row.totalAmount || 0).toFixed(2)}</span>
              </label>
            ))}
          </div>

          {(plan?.skipped || []).length > 0 && (
            <p className="text-xs text-gray-500">
              {t("跳过")} {plan!.skipped.length} {t("个")}
              {[...new Set(plan!.skipped.map((s: any) => s.reason))].filter(Boolean).slice(0, 3).join('、')}
            </p>
          )}

          <div className="flex justify-end gap-2 pt-1">
            <Button variant="outline" onClick={() => setPlanOpen(false)}>{t("取消")}</Button>
            <Button onClick={confirmAutoGenerate} disabled={isAutoGenerating || planSelected.size === 0}>
              {isAutoGenerating ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Zap className="mr-2 h-4 w-4" />}
              {t("开票")} {planSelected.size}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  )
} 