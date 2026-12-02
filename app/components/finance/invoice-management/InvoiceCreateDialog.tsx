"use client"

import { sumLines, applyItemDiscounts, discountValueOf, type ItemDiscountRule } from '@/lib/finance-calc'
import { useState, useMemo, useEffect } from "react"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Checkbox } from "@/components/ui/checkbox"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { formatGrade, defaultInvoiceDates } from "@/lib/utils"
import { gradeRank } from "@/lib/grades"
import { useLanguage } from "@/contexts/language-context"
import { fetchSecureData } from "@/lib/secure-api-client"
import { FileText, Users, AlertCircle, Loader2 } from "lucide-react"

interface InvoiceCreateDialogProps {
  isOpen: boolean
  onOpenChange: (open: boolean) => void
  students: any[]
  activeFees: any[]
  isFeeAssigned: (studentId: string, feeId: string) => boolean
  calculateStudentTotal: (studentId: string) => number
  /** 按学生取带份数的明细行（优先用它，价目表单价没有份数） */
  getFeeLines?: (studentId: string) => Array<{ name: string; amount: number; unitPrice?: number; quantity?: number }>
  onDirectCreate: (student: any, dueDate: string, notes: string, period: string, discounts?: CreateDiscounts) => void
  onBulkCreate: (selectedGrades: string[], formData: any) => void
}

/** 开票时用的折扣：每项单独一条 + 整单一条（整单默认沿用学生费用里设定的） */
export interface CreateDiscounts {
  /** 按项目名存的单项折扣，留空的不传 */
  items: Record<string, ItemDiscountRule>
  /** 整单折扣：enabled=false 表示这次不打整单折扣 */
  overall: { enabled: boolean; value?: number | string; type?: 'amount' | 'percent' }
}

export function InvoiceCreateDialog({
  isOpen,
  onOpenChange,
  students,
  activeFees,
  isFeeAssigned,
  calculateStudentTotal,
  getFeeLines,
  onDirectCreate,
  onBulkCreate,
}: InvoiceCreateDialogProps) {
  const { t } = useLanguage()
  const [selectedGrades, setSelectedGrades] = useState<string[]>([])
  const [selectedStudents, setSelectedStudents] = useState<string[]>([])
  const [dueDate, setDueDate] = useState(() => defaultInvoiceDates().dueDate)
  const [notes, setNotes] = useState("")
  // 账期 = 这张票属于哪个月（学费月份），默认本月；用本地时区取年月，避免 UTC 偏移
  const [period, setPeriod] = useState(() => {
    const n = new Date()
    return `${n.getFullYear()}-${String(n.getMonth() + 1).padStart(2, "0")}`
  })
  // ── 折扣：每项一条 + 整单一条 ──
  // 单项折扣按项目名存；整单折扣默认开启（沿用学生费用里设定的），取消勾选就是这次不打。
  const [itemDiscounts, setItemDiscounts] = useState<Record<string, { value: string; type: 'amount' | 'percent' }>>({})
  const [overallEnabled, setOverallEnabled] = useState(true)
  const [overallValue, setOverallValue] = useState("")
  const [overallType, setOverallType] = useState<'amount' | 'percent'>('amount')

  const setItemDiscount = (name: string, patch: Partial<{ value: string; type: 'amount' | 'percent' }>) => {
    setItemDiscounts(prev => {
      const cur = prev[name] || { value: "", type: 'amount' as const }
      const next = { ...cur, ...patch }
      return { ...prev, [name]: next }
    })
  }

  // 只把填了数的项目带上；0 或空 = 这一项不打折
  const activeItemRules = useMemo(() => {
    const out: Record<string, ItemDiscountRule> = {}
    for (const [name, d] of Object.entries(itemDiscounts)) {
      if (Number(d.value) > 0) out[name] = { value: Number(d.value), type: d.type }
    }
    return out
  }, [itemDiscounts])
  
  const availableGrades = [...new Set(students.map((s: any) => s.standard))]
    .sort((a: any, b: any) => gradeRank(a) - gradeRank(b))

  const filteredStudents = students.filter(
    (s: any) => selectedGrades.length === 0 || selectedGrades.includes(s.standard)
  )

  const selectedStudentObjects = students.filter((s: any) => 
    selectedStudents.includes(s.id || s.id?.toString())
  )

  // Calculate fee breakdown for preview using parent's loaded hooks
  const feePreview = useMemo(() => {
    if (selectedStudents.length === 0) return null
    const firstStudent = selectedStudentObjects[0]
    if (!firstStudent) return null
    const studentId = firstStudent.id
    // 优先用学生自己的费用明细（带份数）——餐点 2 份 ×8、迟接 11 次 ×5 要算成 16 和 55
    const own = getFeeLines?.(studentId) || []
    const items = own.length > 0
      ? own.map(l => ({ name: l.name, amount: l.amount, unitPrice: l.unitPrice, quantity: l.quantity }))
      : activeFees.filter(fee => isFeeAssigned(studentId, fee.id)).map(fee => ({ name: fee.name, amount: fee.amount }))
    const lines = applyItemDiscounts(items, activeItemRules)   // 单项折扣展开成负数行
    const itemDiscTotal = sumLines(lines) - sumLines(items)     // 负数
    const afterItems = sumLines(lines)
    const overallDisc = overallEnabled && Number(overallValue) > 0
      ? discountValueOf(afterItems, overallValue, overallType)
      : 0
    const total = sumLines(lines) - overallDisc
    return { items, lines, total, itemDiscTotal, overallDisc, studentName: firstStudent.name || firstStudent.student_name }
  }, [selectedStudents, activeFees, isFeeAssigned, getFeeLines, selectedStudentObjects, activeItemRules, overallEnabled, overallValue, overallType])

  const handleGradeToggle = (grade: string) => {
    setSelectedGrades(prev => 
      prev.includes(grade) ? prev.filter(g => g !== grade) : [...prev, grade]
    )
    setSelectedStudents([])
  }

  const handleStudentToggle = (studentId: string) => {
    setSelectedStudents(prev => 
      prev.includes(studentId) ? prev.filter(id => id !== studentId) : [...prev, studentId]
    )
    setConfirmedDuplicates(false)
  }

  // ── 同学生同账期重复开票检查 ──────────────────────────────
  // 背景：2026-12 杜晨曦、陈芯妤各被开了两张同月票（11-27 那批还在，12-01 又开了一张），
  // 因为界面上完全看不出「这个学生这个月已经有票了」。做过一次就得拦一次。
  const [existing, setExisting] = useState<Array<{ id: string; invoiceNumber: string; studentId: string; totalAmount: number; status: string; sent?: number }>>([])
  const [checkingExisting, setCheckingExisting] = useState(false)
  const [confirmedDuplicates, setConfirmedDuplicates] = useState(false)

  useEffect(() => {
    if (!isOpen || selectedStudents.length === 0 || !period) { setExisting([]); return }
    let alive = true
    setCheckingExisting(true)
    const ids = selectedStudents.map(id => `studentId="${id}"`).join(' || ')
    fetchSecureData<any[]>('invoices', {
      fullList: true,
      filter: `period="${period}" && deleted!=true && status!="cancelled" && (${ids})`,
    })
      .then(rows => { if (alive) setExisting(Array.isArray(rows) ? rows : []) })
      .catch(() => { if (alive) setExisting([]) })
      .finally(() => { if (alive) setCheckingExisting(false) })
    return () => { alive = false }
  }, [isOpen, selectedStudents, period])

  // 每个学生已有几张（用于列表里标红点）
  const existingByStudent = useMemo(() => {
    const m: Record<string, number> = {}
    for (const inv of existing) m[inv.studentId] = (m[inv.studentId] || 0) + 1
    return m
  }, [existing])

  const dupStudents = Object.keys(existingByStudent)
  const hasDuplicates = dupStudents.length > 0

  const studentNameOf = (id: string) => {
    const s = students.find((x: any) => x.id === id)
    return s?.name || s?.student_name || id
  }

  const statusLabel = (st: string) => {
    if (st === 'paid') return t('已付款')
    if (st === 'partially_paid') return t('部分付款')
    if (st === 'carried_forward') return t('已结转')
    return t('未缴')
  }

  const handleCreate = () => {
    if (selectedStudents.length === 0 || !dueDate) return
    // 已有同账期发票 → 第一下只翻成「确认」，第二下才真的开
    if (hasDuplicates && !confirmedDuplicates) {
      setConfirmedDuplicates(true)
      return
    }
    const discounts: CreateDiscounts = {
      items: activeItemRules,
      overall: {
        enabled: overallEnabled,
        value: Number(overallValue) > 0 ? Number(overallValue) : undefined,
        type: overallType,
      },
    }
    
    if (selectedStudents.length === 1) {
      const student = selectedStudentObjects[0]
      if (student) {
        onDirectCreate(student, dueDate, notes, period, discounts)
      }
    } else {
      const grades = [...new Set(selectedStudentObjects.map((s: any) => s.grade || s.standard))]
      onBulkCreate(grades, { dueDate, notes: notes || '', period, discounts })
    }
    
    onOpenChange(false)
    setSelectedStudents([])
    setSelectedGrades([])
    setDueDate(defaultInvoiceDates().dueDate)
    setNotes("")
    setItemDiscounts({})
    setOverallValue("")
    setOverallEnabled(true)
    setOverallType('amount')
  }

  const allFilteredSelected = filteredStudents.length > 0 && 
    selectedStudents.length === filteredStudents.length

  return (
    <Dialog open={isOpen} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-4xl max-h-[85vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <FileText className="h-5 w-5" />
            {t("创建发票")}
          </DialogTitle>
          <DialogDescription>{t("选择学生并确认费用明细后创建发票")}</DialogDescription>
        </DialogHeader>
        
        <div className="space-y-4">
          {/* Grade Filter */}
          <div>
            <Label className="text-sm font-medium mb-2 block">{t("选择年级")}</Label>
            <div className="flex flex-wrap gap-2">
              {availableGrades.map(grade => (
                <Badge
                  key={grade}
                  variant={selectedGrades.includes(grade) ? "default" : "outline"}
                  className="cursor-pointer select-none"
                  onClick={() => handleGradeToggle(grade)}
                >
                  {grade}
                </Badge>
              ))}
            </div>
          </div>

          {/* Student Selection */}
          <div>
            <div className="flex items-center justify-between mb-2">
              <Label className="text-sm font-medium">{t('common.select_student')}</Label>
              <span className="text-xs text-muted-foreground">
                {selectedGrades.length > 0 
                  ? `${selectedGrades.length} 年级 · ${filteredStudents.length} 人`
                  : `全部 · ${filteredStudents.length} 人`
                }
              </span>
            </div>
            <div className="max-h-52 overflow-y-auto border rounded-md">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="w-10">
                      <Checkbox 
                        checked={allFilteredSelected}
                        onCheckedChange={(checked) => {
                          if (checked) {
                            setSelectedStudents(filteredStudents.map((s: any) => s.id?.toString()))
                          } else {
                            setSelectedStudents([])
                          }
                        }}
                      />
                    </TableHead>
                    <TableHead>{t('student.student_name')}</TableHead>
                    <TableHead className="w-20">{t('student.grade')}</TableHead>
                    <TableHead className="w-28 text-right">{t("应缴费")}</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredStudents.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={4} className="text-center text-sm text-muted-foreground py-8">
                        {t("暂无学生数据")}
                      </TableCell>
                    </TableRow>
                  ) : (
                    filteredStudents.map((student: any) => {
                      const sid = student.id?.toString()
                      const amount = calculateStudentTotal(student.id)
                      return (
                        <TableRow 
                          key={sid}
                          className={`cursor-pointer ${selectedStudents.includes(sid) ? 'bg-primary/5' : ''}`}
                          onClick={() => handleStudentToggle(sid)}
                        >
                          <TableCell onClick={(e) => e.stopPropagation()}>
                            <Checkbox 
                              checked={selectedStudents.includes(sid)}
                              onCheckedChange={() => handleStudentToggle(sid)}
                            />
                          </TableCell>
                          <TableCell className="font-medium">
                            {student.name || student.student_name}
                            {amount === 0 && (
                              <span className="ml-2 text-xs text-amber-600">
                                <AlertCircle className="h-3 w-3 inline" /> {t("未分配")}
                              </span>
                            )}
                            {existingByStudent[sid] > 0 && (
                              <span className="ml-2 text-[10px] px-1.5 py-0.5 rounded bg-red-100 text-red-700">
                                {period} {t("已有票")}{existingByStudent[sid] > 1 ? ` ${existingByStudent[sid]}` : ''}
                              </span>
                            )}
                          </TableCell>
                          <TableCell className="text-sm text-muted-foreground">{formatGrade(student.standard || student.grade)}</TableCell>
                          <TableCell className={`text-right font-semibold ${amount > 0 ? 'text-green-600' : 'text-muted-foreground'}`}>
                            RM {amount.toFixed(2)}
                          </TableCell>
                        </TableRow>
                      )
                    })
                  )}
                </TableBody>
              </Table>
            </div>
          </div>

          {/* Fee Preview */}
          {feePreview && feePreview.items.length > 0 && (
            <div className="bg-muted/50 rounded-lg p-4 border">
              <div className="flex items-center gap-2 mb-3">
                <FileText className="h-4 w-4 text-primary" />
                <span className="text-sm font-semibold">
                  {t("费用明细预览")}
                  {selectedStudents.length === 1 && ` — ${feePreview.studentName}`}
                  {selectedStudents.length > 1 && ` (${selectedStudents.length} 位学生)`}
                </span>
              </div>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="w-8">#</TableHead>
                    <TableHead>{t("费用项目")}</TableHead>
                    <TableHead className="w-24 text-right">{t("金额 (RM)")}</TableHead>
                    <TableHead className="w-24">{t("折扣")}</TableHead>
                    <TableHead className="w-16">{t("类型")}</TableHead>
                    <TableHead className="w-24 text-right">{t("折后")}</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {feePreview.items.map((item, idx) => {
                    const d = itemDiscounts[item.name] || { value: "", type: 'amount' as const }
                    const disc = discountValueOf(item.amount, d.value, d.type)
                    return (
                      <TableRow key={idx}>
                        <TableCell className="text-xs text-muted-foreground">{idx + 1}</TableCell>
                        <TableCell className="text-sm">
                          {item.name}
                          {Number((item as any).quantity) > 1 ? (
                            <span className="ml-1 text-xs text-muted-foreground">
                              {t("（RM")}{Number((item as any).unitPrice || 0).toFixed(2)} × {Number((item as any).quantity)}{t("）")}
                            </span>
                          ) : null}
                        </TableCell>
                        <TableCell className="text-right font-medium">{item.amount.toFixed(2)}</TableCell>
                        <TableCell>
                          <Input
                            inputMode="decimal"
                            className="h-7 text-sm"
                            placeholder={t("不打折就留空")}
                            value={d.value}
                            onChange={e => setItemDiscount(item.name, { value: e.target.value })}
                          />
                        </TableCell>
                        <TableCell>
                          <select
                            className="h-7 w-full rounded-md border border-gray-300 bg-white px-1 text-xs text-gray-700"
                            value={d.type}
                            onChange={e => setItemDiscount(item.name, { type: e.target.value as 'amount' | 'percent' })}
                          >
                            <option value="amount">{t("元")}</option>
                            <option value="percent">%</option>
                          </select>
                        </TableCell>
                        <TableCell className="text-right text-sm text-gray-700">
                          {disc > 0 ? (item.amount - disc).toFixed(2) : "—"}
                        </TableCell>
                      </TableRow>
                    )
                  })}

                  {feePreview.itemDiscTotal < 0 && (
                    <TableRow>
                      <TableCell colSpan={5} className="text-right text-sm text-amber-700">{t("分项折扣合计")}</TableCell>
                      <TableCell className="text-right text-sm text-amber-700">{feePreview.itemDiscTotal.toFixed(2)}</TableCell>
                    </TableRow>
                  )}

                  {/* 整单折扣：勾选才打，可沿用学生费用设定，也可这里临时改 */}
                  <TableRow className="bg-muted/30">
                    <TableCell colSpan={2}>
                      <label className="flex items-center gap-2 cursor-pointer select-none">
                        <Checkbox checked={overallEnabled} onCheckedChange={(c) => setOverallEnabled(!!c)} />
                        <span className="text-sm font-medium">{t("整单折扣")}</span>
                      </label>
                    </TableCell>
                    <TableCell colSpan={2}>
                      <Input
                        inputMode="decimal"
                        className="h-7 text-sm"
                        disabled={!overallEnabled}
                        placeholder={overallEnabled ? t("留空=沿用学生费用设定") : t("本次不打整单折扣")}
                        value={overallValue}
                        onChange={e => setOverallValue(e.target.value)}
                      />
                    </TableCell>
                    <TableCell>
                      <select
                        className="h-7 w-full rounded-md border border-gray-300 bg-white px-1 text-xs text-gray-700 disabled:opacity-50"
                        disabled={!overallEnabled || Number(overallValue) <= 0}
                        value={overallType}
                        onChange={e => setOverallType(e.target.value as 'amount' | 'percent')}
                      >
                        <option value="amount">{t("元")}</option>
                        <option value="percent">%</option>
                      </select>
                    </TableCell>
                    <TableCell className="text-right text-sm text-amber-700">
                      {feePreview.overallDisc > 0 ? `-${feePreview.overallDisc.toFixed(2)}` : "—"}
                    </TableCell>
                  </TableRow>

                  <TableRow className="border-t-2">
                    <TableCell colSpan={5} className="text-right font-bold text-sm">{t('finance.total')}</TableCell>
                    <TableCell className="text-right font-bold text-green-600">
                      RM {feePreview.total.toFixed(2)}
                    </TableCell>
                  </TableRow>
                </TableBody>
              </Table>
            </div>
          )}

          {feePreview && feePreview.items.length === 0 && selectedStudents.length > 0 && (
            <div className="bg-amber-50 border border-amber-200 rounded-lg p-3 flex items-center gap-2">
              <AlertCircle className="h-4 w-4 text-amber-600" />
              <span className="text-sm text-amber-800">
                {t("所选学生尚未分配费用项目。请先在「收费管理」中为学生分配费用。")}
              </span>
            </div>
          )}

          {/* Invoice Details Form */}
          <div className="grid grid-cols-1 gap-3 pt-2 border-t">
            <div>
              <Label htmlFor="period">{t("账期（这张票属于哪个月）")}</Label>
              <Input
                id="period"
                type="month"
                value={period}
                onChange={(e) => { setPeriod(e.target.value); setConfirmedDuplicates(false) }}
                className="mt-1"
              />
              <p className="text-xs text-muted-foreground mt-1">
                {t("报表按账期算收入。例如 8 月的学费即使 9 月才开票，选 2026-08 就计入 8 月。")}
              </p>
            </div>
            <div>
              <Label htmlFor="dueDate">{t("到期日期 *")}</Label>
              <Input
                id="dueDate"
                type="date"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                className="mt-1"
              />
            </div>
            <div>
              <Label htmlFor="notes">{t('teacher.notes')}</Label>
              <Input
                id="notes"
                placeholder={t("发票备注（可选）")}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                className="mt-1"
              />
            </div>
          </div>

          {/* Selection Summary */}
          {selectedStudents.length > 0 && (
            <div className="bg-primary/5 p-3 rounded-lg flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Users className="h-4 w-4 text-primary" />
                <span className="text-sm text-primary font-medium">
                  {t("已选择")} {selectedStudents.length} {t("位学生")}
                  {selectedStudents.length === 1 && ` (${selectedStudentObjects[0]?.name || selectedStudentObjects[0]?.student_name})`}
                </span>
              </div>
              <span className="text-sm text-muted-foreground">
                {t("总计:")} <span className="font-bold text-green-600">
                  RM {selectedStudentObjects.reduce((sum: number, s: any) => sum + (calculateStudentTotal(s.id) || 0), 0).toFixed(2)}
                </span>
              </span>
            </div>
          )}

          {/* 同账期已有发票 —— 明确列出是哪一张，别让人凭感觉再开一张 */}
          {hasDuplicates && (
            <div className="bg-red-50 border border-red-300 rounded-lg p-3 space-y-2">
              <div className="flex items-start gap-2">
                <AlertCircle className="h-4 w-4 text-red-600 mt-0.5 shrink-0" />
                <div className="text-sm text-red-800">
                  <p className="font-semibold">
                    {dupStudents.length === 1
                      ? t("这位学生在这个账期已经有发票了")
                      : `${dupStudents.length} ${t("位学生在这个账期已经有发票了")}`}
                  </p>
                  <p className="text-xs mt-0.5">
                    {t("同一个学生同一个月开两张 = 家长收到两张票，对账时永远算成重复收费。要加费用请改原票的明细，不要另开一张。")}
                  </p>
                </div>
              </div>
              <div className="space-y-1">
                {existing.map((inv, i) => (
                  <div key={inv.id || i} className="flex items-center justify-between gap-2 bg-white rounded border border-red-200 px-2 py-1 text-xs">
                    <span className="truncate">
                      <span className="font-medium">{studentNameOf(inv.studentId)}</span>
                      <span className="text-slate-500"> · </span>
                      <span className="font-mono">{inv.invoiceNumber}</span>
                    </span>
                    <span className="shrink-0 flex items-center gap-2">
                      <span className="font-semibold">RM {Number(inv.totalAmount || 0).toFixed(2)}</span>
                      <span className={inv.status === 'paid' ? 'text-green-700' : inv.status === 'partially_paid' ? 'text-amber-700' : 'text-slate-600'}>
                        {statusLabel(inv.status)}
                      </span>
                      <span className="text-slate-400">{inv.sent ? t("已发出") : t("未发出")}</span>
                    </span>
                  </div>
                ))}
              </div>
              {confirmedDuplicates && (
                <p className="text-xs font-semibold text-red-700">
                  {t("再点一次下面的按钮就会真的开第二张。")}
                </p>
              )}
            </div>
          )}
          {checkingExisting && (
            <p className="text-xs text-slate-400">{t("正在查这个账期是否已有发票…")}</p>
          )}

          {/* Action Buttons */}
          <div className="flex justify-end gap-2 pt-2 border-t">
            <Button variant="outline" onClick={() => onOpenChange(false)}>
              {t("取消")}
            </Button>
            <Button 
              onClick={handleCreate}
              disabled={selectedStudents.length === 0 || !dueDate}
              variant={hasDuplicates && confirmedDuplicates ? "destructive" : "default"}
            >
              {hasDuplicates
                ? (confirmedDuplicates
                    ? `${t("确认再开一张")} (${selectedStudents.length})`
                    : `${t("已有发票，仍要开")}?`)
                : (selectedStudents.length <= 1 ? '创建发票' : `批量创建 (${selectedStudents.length})`)}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  )
}
