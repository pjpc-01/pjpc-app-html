"use client"

import { Card, CardContent } from "@/components/ui/card"
import { sumLines, subtotalOf, discountValueOf } from "@/lib/finance-calc"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Switch } from "@/components/ui/switch"
import { Avatar, AvatarFallback } from "@/components/ui/avatar"
import {
  ChevronDown, ChevronRight, FileText, CheckCircle,
  GraduationCap, MapPin, Phone, Mail, CreditCard,
  Package, CalendarDays, Utensils, Bus, FolderOpen, BookOpen, School,
  ClipboardList, Receipt, Banknote, ScrollText, Library, User, Loader2
} from "lucide-react"
import { createElement, type ComponentType, useState, useEffect, useRef } from "react"
import { Fee } from "@/types/fees"
import { Student } from "@/hooks/useStudents"
import type { StudentAdjustment } from "@/hooks/useStudentFees"
import { useLanguage } from "@/contexts/language-context";
import { pbEsc } from '@/lib/pb-filter'

const ICON_MAP: Record<string, ComponentType<{ className?: string }>> = {
  GraduationCap, BookOpen, Package, CalendarDays, Utensils, Bus,
  ClipboardList, Receipt, Banknote, ScrollText, School, Library, FolderOpen,
}

const renderCategoryIcon = (iconName: string | undefined, className = "h-3.5 w-3.5") => {
  const Icon = iconName ? ICON_MAP[iconName] : undefined
  return Icon ? createElement(Icon, { className }) : <FolderOpen className={className} />
}

interface FeeCardProps {
  student: Student
  activeFees: Fee[]
  groupedFees: Record<string, Fee[]>
  studentTotal: number
  onCreateInvoice: (studentId: string) => void
  editMode: boolean
  isAssigned: (studentId: string, feeId: string) => boolean
  assignFeeToStudent: (studentId: string, feeId: string) => void
  removeFeeFromStudent: (studentId: string, feeId: string) => void
  hasInvoiceThisMonth: (studentId: string) => boolean
  /** 这张卡正在开票 → 按钮显示「开票中…」并禁点 */
  creating?: boolean
  getLocalAdjustment: (studentId: string) => StudentAdjustment
  setLocalDiscount: (studentId: string, discount: number, discount_type?: 'amount' | 'percent') => void
  toggleLocalSixMonthFeeId: (studentId: string, feeId: string) => void
  setLocalSixMonthPayRate: (studentId: string, rate: number) => void
  setLocalSixMonthPayRateType: (studentId: string, rateType: 'amount' | 'percent') => void
  onRefreshFees?: () => Promise<void>
}

export const FeeCard = ({
  student, activeFees, groupedFees, studentTotal,
  onCreateInvoice, editMode, isAssigned,
  assignFeeToStudent, removeFeeFromStudent,  hasInvoiceThisMonth,
  creating,
  getLocalAdjustment, setLocalDiscount, toggleLocalSixMonthFeeId, setLocalSixMonthPayRate, setLocalSixMonthPayRateType, onRefreshFees,
 }: FeeCardProps) => {
  const { t } = useLanguage();
  const studentId = student.id
  const [expanded, setExpanded] = useState(false)
  const [localEditMode, setLocalEditMode] = useState(false)
  const [collapsedCategories, setCollapsedCategories] = useState<Set<string>>(new Set(Object.keys(groupedFees)))
  const [showInvoiceConfirm, setShowInvoiceConfirm] = useState(false)
  const [dayQuantities, setDayQuantities] = useState<Record<string, number>>({})
  const [savingQty, setSavingQty] = useState<Set<string>>(new Set())
  // 改了但还没保存的天数（批量保存用）
  const [dirtyDays, setDirtyDays] = useState<Set<string>>(new Set())

  // Load quantities for daily-type fees from PB (only on mount)
  const loadedRef = useRef(false)
  useEffect(() => {
    if (loadedRef.current) return
    loadedRef.current = true
    fetch(`/api/pocketbase-proxy/api/collections/student_fees/records?perPage=1&filter=(student_id="${pbEsc(studentId)}")`, { cache: 'no-store' })
      .then(r => r.json()).then(d => {
        if (d.items?.[0]?.fee_items) {
          const items = typeof d.items[0].fee_items === 'string' ? JSON.parse(d.items[0].fee_items) : d.items[0].fee_items
          const qty: Record<string, number> = {}
          items.forEach((fi: any) => { if (fi.active) qty[fi.id] = fi.quantity || 1 })
          setDayQuantities(prev => {
            // Only merge: keep any locally-set quantities that differ from PB
            const merged = { ...qty, ...prev }
            return merged
          })
        }
      }).catch(() => {})
  }, [studentId])

  const updateDayQuantity = async (feeId: string, qty: number) => {
    const newQty = Math.max(1, qty)
    setDayQuantities(prev => ({ ...prev, [feeId]: newQty }))
    setSavingQty(prev => new Set(prev).add(feeId))
    try {
      const r = await fetch(`/api/pocketbase-proxy/api/collections/student_fees/records?perPage=1&filter=(student_id="${pbEsc(studentId)}")`, { cache: 'no-store' })
      const d = await r.json()
      // 本卡片上其它按天计费项目的天数（本地状态优先）
      const qtyOf = (id: string) => (id === feeId ? newQty : (dayQuantities[id] || 1))
      if (d.items?.[0]) {
        let items = typeof d.items[0].fee_items === 'string' ? JSON.parse(d.items[0].fee_items) : d.items[0].fee_items
        items = items.map((fi: any) => fi.id === feeId ? { ...fi, quantity: newQty } : fi)
        // 改天数必须同步 totalAmount：以前只写 fee_items，快照留在旧金额，
        // 财务体检（Σ 单价×份数 = totalAmount）第二天就报「合计不对」。
        const rec = d.items[0]
        const activeLines = items
          .filter((fi: any) => fi.active !== false)
          .map((fi: any) => ({ name: fi.name, amount: (Number(fi.amount) || 0) * (Number(fi.quantity) || 1) }))
        const dbDisc = Number(rec.discount || 0)
        const dbDiscType = (rec.discount_type || 'amount') as 'amount' | 'percent'
        const newTotal = Math.max(0, sumLines(activeLines) - discountValueOf(subtotalOf(activeLines), dbDisc, dbDiscType))
        await fetch(`/api/pocketbase-proxy/api/collections/student_fees/records/${rec.id}`, {
          method: 'PATCH', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ fee_items: JSON.stringify(items), totalAmount: newTotal }),
        })
      } else {
        // ⚠️ 原来这里什么都不做（学生还没有费用记录时，改天数静默失效，
        //    用户必须先"保存"一次才能加天数）。改为直接建记录，让天数立即生效。
        const assignedFees = activeFees.filter((f: Fee) => isAssigned(studentId, f.id))
        const list = assignedFees.some((f: Fee) => f.id === feeId)
          ? assignedFees
          : [...assignedFees, activeFees.find((f: Fee) => f.id === feeId)!].filter(Boolean)
        const items = list.map((f: Fee) => ({
          id: f.id, name: f.name, amount: f.amount,
          quantity: f.type === 'daily' ? qtyOf(f.id) : 1,
          active: true,
        }))
        // 金额走全站唯一算法，别在这里自己乘一遍
        const lines = items.map((i: any) => ({ id: i.id, name: i.name, amount: (i.amount || 0) * (i.quantity || 1) }))
        const adj = getLocalAdjustment(studentId)
        const disc = adj?.discount || 0
        const total = Math.max(0, sumLines(lines) - discountValueOf(subtotalOf(lines), disc, adj?.discount_type || 'amount'))
        await fetch(`/api/pocketbase-proxy/api/collections/student_fees/records`, {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            students: studentId, student_id: studentId,
            fee_items: JSON.stringify(items), totalAmount: total,
            status: 'pending', assigned_at: new Date().toISOString(),
            discount: disc, discount_type: adj?.discount_type || 'amount',
            six_month_fee_ids: adj?.six_month_fee_ids || [],
            six_month_pay: (adj?.six_month_fee_ids || []).length > 0,
            six_month_pay_rate: adj?.six_month_pay_rate || 0,
            six_month_pay_rate_type: adj?.six_month_pay_rate_type || 'percent',
          }),
        })
      }
      // Refresh global student-fees state so getStudentAmount / invoice totals
      // pick up the new quantity immediately (otherwise stays at old 1).
      await onRefreshFees?.()
    } catch (e) {
      // 不吞错误：至少留下痕迹（原来 catch {} 让所有失败无声无息）
      console.error('[FeeCard] 保存天数失败:', feeId, e)
    } finally {
      setSavingQty(prev => { const s = new Set(prev); s.delete(feeId); return s })
    }
  }


  const adjustment = getLocalAdjustment?.(studentId) || { discount: 0, discount_type: 'amount' as const, six_month_fee_ids: [] as string[], six_month_pay_rate: 0, six_month_pay_rate_type: 'percent' as const }
  const initial = (student.student_name || "?")[0]
  const guardian = student.father_name || student.mother_name || student.parentName || "-"
  const guardianPhone = student.father_phone || student.mother_phone || student.parentPhone || "-"
  const hasInvoice = hasInvoiceThisMonth?.(studentId)

  const toggleCategory = (cat: string) => {
    setCollapsedCategories(prev => {
      const next = new Set(prev)
      next.has(cat) ? next.delete(cat) : next.add(cat)
      return next
    })
  }

  // ⚡ 改完自动保存（防抖 800ms）—— 不再要求用户手动按「保存天数」。
  //    原来的病根：用户调完天数、没注意到要按按钮 → 以为「存不了」，
  //    一刷新又回到 1 天。改成自动存，这条路直接消失。
  const daySaveTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const latestDayQty = useRef(dayQuantities)
  latestDayQty.current = dayQuantities
  const updateDayQuantityRef = useRef(updateDayQuantity)
  updateDayQuantityRef.current = updateDayQuantity
  useEffect(() => {
    if (dirtyDays.size === 0) return
    if (daySaveTimer.current) clearTimeout(daySaveTimer.current)
    daySaveTimer.current = setTimeout(() => {
      const ids = Array.from(dirtyDays)
      setDirtyDays(new Set())
      ids.forEach(id => { void updateDayQuantityRef.current(id, latestDayQty.current[id] || 1) })
    }, 800)
    return () => { if (daySaveTimer.current) clearTimeout(daySaveTimer.current) }
  }, [dirtyDays])

  // 批量保存所有改过的天数（手动兜底；正常情况下已由上面的自动保存处理）
  const saveAllDays = async () => {
    const ids = Array.from(dirtyDays)
    if (ids.length === 0) return
    setDirtyDays(new Set())
    for (const id of ids) {
      await updateDayQuantity(id, dayQuantities[id] || 1)
    }
  }

  const assignedCount = activeFees.filter(f => isAssigned?.(studentId, f.id)).length

  // Local total that includes dayQuantities (bypasses stale PB cache)
  const localTotal = activeFees
    .filter(f => isAssigned?.(studentId, f.id))
    .reduce((s, f) => {
      const qty = f.type === 'daily' ? (dayQuantities[f.id] || 1) : 1
      return s + (f.amount * qty)
    }, 0)

  return (
    <Card className="overflow-hidden border border-slate-200 hover:shadow-md transition-shadow duration-200">
      {/* ── Card Header ── */}
      <div className="px-4 pt-4 pb-2">
        <div className="flex items-start gap-3">
          <Avatar className="h-10 w-10 shrink-0 bg-gradient-to-br from-amber-400 to-amber-600">
            <AvatarFallback className="text-white font-bold">{initial}</AvatarFallback>
          </Avatar>
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h3 className="font-semibold text-sm text-slate-900 truncate">{student.student_name}</h3>
              {hasInvoice ? (
                <Badge className="bg-emerald-500 hover:bg-emerald-600 text-white text-[10px] px-1.5 py-0 h-4">{t("已开单")}</Badge>
              ) : (
                <Badge variant="outline" className="text-[10px] px-1.5 py-0 h-4 border-blue-200 text-blue-600">{t("待开单")}</Badge>
              )}
            </div>
            <p className="text-xs text-slate-400 mt-0.5">{student.student_id}</p>
          </div>
        </div>

        {/* Detail row */}
        <div className="grid grid-cols-2 gap-x-3 gap-y-1 mt-3 text-xs text-slate-500">
          <div className="flex items-center gap-1">
            <GraduationCap className="h-3 w-3 text-slate-400 shrink-0" />
            <span className="truncate">{student.standard || "-"}</span>
          </div>
          <div className="flex items-center gap-1">
            <MapPin className="h-3 w-3 text-slate-400 shrink-0" />
            <span className="truncate">{student.center || "-"}</span>
          </div>
          <div className="flex items-center gap-1">
            <User className="h-3 w-3 text-slate-400 shrink-0" />
            <span className="truncate">{guardian}</span>
          </div>
          <div className="flex items-center gap-1">
            <Phone className="h-3 w-3 text-slate-400 shrink-0" />
            <span className="truncate">{guardianPhone}</span>
          </div>
        </div>
      </div>

      {/* ── Fee total & actions ── */}
      <div className="px-4 py-3 bg-slate-50/80 border-t border-b flex items-center justify-between">
        <div className="flex items-center gap-2">
          <CreditCard className="h-4 w-4 text-emerald-500" />
          <span className="text-lg font-bold text-emerald-600">RM {localTotal}</span>
          {localTotal > 0 && (
            <span className="text-xs text-slate-400">({assignedCount}{t("项)")}</span>
          )}
        </div>
        <div className="flex items-center gap-1">
          <Button
            variant="outline" size="sm" className="h-7 text-xs"
            disabled={localTotal === 0 || hasInvoice || creating}
            onClick={(e) => { e.stopPropagation(); onCreateInvoice?.(studentId) }}
          >
            {creating ? <Loader2 className="h-3 w-3 mr-1 animate-spin" /> : <FileText className="h-3 w-3 mr-1" />}
            {creating ? t("开票中…") : t("开单")}
          </Button>
          <Button
            variant="ghost" size="sm" className="h-7 w-7 p-0"
            onClick={() => setExpanded(!expanded)}
          >
            {expanded ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
          </Button>
        </div>
      </div>

      {/* ── Expanded: fee items + adjustments ── */}
      {expanded && (
        <CardContent className="p-0">
          {/* Discount panel */}
          {(editMode || localEditMode) && (
            <div className="px-4 py-3 bg-blue-50/50 border-b space-y-2">
              <p className="text-xs font-semibold text-blue-700">{t("费用调整")}</p>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <Label className="text-[10px] text-slate-500">
                    {t("月折扣(")}{adjustment.discount_type === 'percent' ? '%' : 'RM'})
                  </Label>
                  <div className="flex gap-1">
                    <Input
                      type="number" min="0" max={adjustment.discount_type === 'percent' ? "100" : undefined} step="1"
                      value={adjustment.discount || 0}
                      onChange={(e) => {
                        const val = parseFloat(e.target.value) || 0
                        // 百分比折扣限 0–100：填 110 会算出负票面，界面兜底成 0，
                        // 票面变 0 而配置里躺着 110%，下个月又按这个比例算一次（2026-12 实测中过）
                        setLocalDiscount?.(studentId, adjustment.discount_type === 'percent' ? Math.min(100, Math.max(0, val)) : val)
                      }}
                      className="h-7 text-xs flex-1"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        const newType = adjustment.discount_type === 'percent' ? 'amount' : 'percent'
                        setLocalDiscount?.(studentId, adjustment.discount || 0, newType)
                      }}
                      className={`h-7 w-7 rounded text-[10px] font-bold shrink-0 border ${
                        adjustment.discount_type === 'percent'
                          ? 'bg-purple-100 text-purple-700 border-purple-300'
                          : 'bg-white text-slate-500 border-slate-200 hover:bg-slate-50'
                      }`}
                    >
                      {adjustment.discount_type === 'percent' ? '%' : 'RM'}
                    </button>
                  </div>
                </div>
                <div>
                  <Label className="text-[10px] text-slate-500">
                    {t("预付折扣(")}{adjustment.six_month_pay_rate_type === 'percent' ? '%' : 'RM'})
                  </Label>
                  <div className="flex gap-1">
                    <Input
                      type="number" min="0" max={adjustment.six_month_pay_rate_type === 'percent' ? "100" : undefined} step="1"
                      value={adjustment.six_month_pay_rate_type === 'percent' ? ((adjustment.six_month_pay_rate || 0) * 100).toFixed(0) : (adjustment.six_month_pay_rate || 0).toFixed(0)}
                      onChange={(e) => {
                        const val = parseFloat(e.target.value) || 0
                        if (adjustment.six_month_pay_rate_type === 'percent') {
                          setLocalSixMonthPayRate?.(studentId, Math.min(100, Math.max(0, val)) / 100)
                        } else {
                          setLocalSixMonthPayRate?.(studentId, Math.max(0, val))
                        }
                      }}
                      disabled={!adjustment.six_month_fee_ids?.length}
                      className="h-7 text-xs flex-1"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        const newType = adjustment.six_month_pay_rate_type === 'percent' ? 'amount' : 'percent'
                        setLocalSixMonthPayRateType?.(studentId, newType)
                      }}
                      className={`h-7 w-7 rounded text-[10px] font-bold shrink-0 border ${
                        adjustment.six_month_pay_rate_type === 'percent'
                          ? 'bg-purple-100 text-purple-700 border-purple-300'
                          : 'bg-white text-slate-500 border-slate-200 hover:bg-slate-50'
                      }`}
                    >
                      {adjustment.six_month_pay_rate_type === 'percent' ? '%' : 'RM'}
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Fee items by category */}
          <div className="divide-y">
            {Object.entries(groupedFees).map(([cat, fees]) => {
              const isCollapsed = collapsedCategories.has(cat)
              const catAssigned = fees.filter(f => isAssigned?.(studentId, f.id)).length
              const catAmount = fees.filter(f => isAssigned?.(studentId, f.id)).reduce((s, f) => {
                const qty = f.type === 'daily' ? (dayQuantities[f.id] || 1) : 1
                return s + (f.amount * qty)
              }, 0)
              return (
                <div key={cat} className="px-4 py-2">
                  <button
                    className="flex items-center justify-between w-full cursor-pointer hover:text-slate-900 text-slate-500"
                    onClick={() => toggleCategory(cat)}
                  >
                    <div className="flex items-center gap-1.5">
                      {isCollapsed ? <ChevronRight className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
                      {renderCategoryIcon(fees.find(f => f.icon)?.icon, "h-3 w-3")}
                      <span className="text-[11px] font-semibold uppercase">{cat}</span>
                    </div>
                    <span className="text-[11px]">{catAssigned}/{fees.length} · {catAmount > 0 ? `RM${catAmount}` : ''}</span>
                  </button>
                  {!isCollapsed && (
                    <div className="mt-1 space-y-0.5">
                      {fees.map(fee => {
                        const assigned = isAssigned?.(studentId, fee.id)
                        return (
                          <div
                            key={fee.id}
                            className={`flex items-center justify-between py-1 px-1.5 rounded text-xs cursor-pointer ${
                              assigned ? "bg-amber-50" : ""
                            } ${(editMode || localEditMode) ? "hover:bg-slate-100" : ""}`}
                            onClick={() => {
                              if (editMode || localEditMode) {
                                assigned
                                  ? removeFeeFromStudent?.(studentId, fee.id)
                                  : assignFeeToStudent?.(studentId, fee.id)
                              }
                            }}
                          >
                            <span className="truncate">{fee.name}</span>
                            <div className="flex items-center gap-2 shrink-0">
                              {(editMode || localEditMode) && assigned && (
                                <button
                                  onClick={(e) => { e.stopPropagation(); toggleLocalSixMonthFeeId?.(studentId, fee.id) }}
                                  className={`text-[10px] px-1 py-0.5 rounded border ${
                                    adjustment.six_month_fee_ids?.includes(fee.id)
                                      ? 'bg-amber-100 border-amber-400 text-amber-700'
                                      : 'border-slate-200 text-slate-400'
                                  }`}
                                >{t("6月")}</button>
                              )}
                              {(editMode || localEditMode) && fee.type === 'daily' && assigned ? (
                                <span className="flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
                                  {/* ⚠️ 原来只有一个 40×20 的输入框，上下箭头小到点不中（用户反馈「按不到」）→ 改成加/减按钮 + 加大输入框 */}
                                  <button
                                    type="button"
                                    disabled={savingQty.has(fee.id) || (dayQuantities[fee.id] || 1) <= 1}
                                    onClick={() => {
                                      const v = Math.max(1, (dayQuantities[fee.id] || 1) - 1)
                                      setDayQuantities(prev => ({ ...prev, [fee.id]: v }))
                                      setDirtyDays(prev => new Set(prev).add(fee.id))
                                    }}
                                    className="w-6 h-6 shrink-0 rounded border border-slate-300 text-slate-600 leading-none hover:bg-slate-100 disabled:opacity-40"
                                  >−</button>
                                  <input
                                    type="number" min={1} step={1} inputMode="numeric"
                                    value={dayQuantities[fee.id] || 1}
                                    onChange={(e) => {
                                      setDayQuantities(prev => ({ ...prev, [fee.id]: Math.max(1, parseInt(e.target.value) || 1) }))
                                      setDirtyDays(prev => new Set(prev).add(fee.id))
                                    }}
                                    onBlur={(e) => {
                                      const v = Math.max(1, parseInt(e.target.value) || 1)
                                      // 只记本地 + 标记未保存，等按「保存天数」一次性提交
                                      setDayQuantities(prev => ({ ...prev, [fee.id]: v }))
                                      setDirtyDays(prev => new Set(prev).add(fee.id))
                                    }}
                                    disabled={savingQty.has(fee.id)}
                                    className="w-12 h-6 text-xs text-center border border-slate-300 rounded tabular-nums"
                                  />
                                  <button
                                    type="button"
                                    disabled={savingQty.has(fee.id)}
                                    onClick={() => {
                                      const v = (dayQuantities[fee.id] || 1) + 1
                                      setDayQuantities(prev => ({ ...prev, [fee.id]: v }))
                                      setDirtyDays(prev => new Set(prev).add(fee.id))
                                    }}
                                    className="w-6 h-6 shrink-0 rounded border border-slate-300 text-slate-600 leading-none hover:bg-slate-100 disabled:opacity-40"
                                  >+</button>
                                  <span className="text-[10px] text-slate-400">{t("天")}</span>
                                </span>
                              ) : null}
                              <span className="text-slate-400">
                                RM{fee.type === 'daily' ? fee.amount * (dayQuantities[fee.id] || 1) : fee.amount}
                              </span>
                              <span className={`w-3.5 h-3.5 rounded border flex items-center justify-center ${
                                assigned ? "bg-amber-500 border-amber-500 text-white" : "border-slate-300"
                              }`}>
                                {assigned && <CheckCircle className="h-2.5 w-2.5" />}
                              </span>
                            </div>
                          </div>
                        )
                      })}
                    </div>
                  )}
                </div>
              )
            })}
            {dirtyDays.size > 0 && (
              <div className="px-4 py-2 border-t bg-amber-50/50 flex items-center justify-between gap-2">
                <span className="text-[11px] text-amber-700">{t("有")} {dirtyDays.size} {t("项天数未保存")}</span>
                <Button size="sm" onClick={saveAllDays} disabled={savingQty.size > 0} className="h-7 text-xs">
                  {savingQty.size > 0 ? t("保存中…") : `${t("保存天数")} (${dirtyDays.size})`}
                </Button>
              </div>
            )}
          </div>
        </CardContent>
      )}
    </Card>
  )
}
