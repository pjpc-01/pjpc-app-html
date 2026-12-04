import { useState, useEffect, useCallback } from 'react'
import { fetchSecureData, createRecord, updateRecord, deleteRecord } from '@/lib/secure-api-client'
import { Invoice } from '@/lib/pocketbase-schema'
import { deriveInvoiceStatus } from '@/lib/invoice-status'

export interface Payment {
  id: string
  invoiceId: string
  amount: number
  date: string
  method: string
  status: 'pending' | 'completed' | 'failed' | 'refunded' | string
  notes?: string
  created?: string
  updated?: string
}

export interface PaymentFilters {
  status: string
  method: string
  dateRange: { start: string; end: string }
}

export const usePayments = () => {
  const [payments, setPayments] = useState<Payment[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [isMockMode, setIsMockMode] = useState(false)
  const [filters, setFilters] = useState<PaymentFilters>({
    status: '',
    method: '',
    dateRange: { start: '', end: '' }
  })

  const fetchPayments = useCallback(async () => {
    try {
      setLoading(true)
      setError(null)
      const data = await fetchSecureData<Payment[]>('payments', {
        fullList: true,
        sort: '-date',
        filter: 'deleted!=true'
      })
      setPayments(data || [])
      setIsMockMode(false)
    } catch (err) {
      console.warn('PocketBase unreachable, falling back to mock payments:', err)
      setIsMockMode(true)
      setError('Demo Mode: Server unreachable')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    fetchPayments()
  }, [fetchPayments])

  /**
   * 重算发票状态：以数据库里的实际付款为准，不再用「内存里的 payments + 本次金额」那种
   * 会漏算的算法（删一笔、改金额之后状态就会残留）。所有改动付款的地方都调它。
   */
  const resyncInvoiceStatus = useCallback(async (invoiceId: string) => {
    if (!invoiceId) return
    try {
      const [payRes, invRes] = await Promise.all([
        fetchSecureData<Payment[]>('payments', { fullList: true, filter: `invoiceId='${invoiceId}' && deleted!=true` }),
        // ⚠️ 必须 fullList：fetchSecureData 不传 fullList 时返回的是 PB 的
        //    { items, totalItems } 包装对象，不是数组。以前这里写 `invRes[0]` 拿到的
        //    永远是 undefined → 函数直接 return，发票状态从来没被重算过
        //    （2026-12 查出 21 张钱收满了还挂 issued 就是这个原因）。
        fetchSecureData<any[]>('invoices', { fullList: true, filter: `id='${invoiceId}'` }),
      ])
      if (!Array.isArray(invRes)) return
      const inv = invRes[0]
      if (!inv) return
      const paid = (payRes || [])
        .filter(p => p.status !== 'failed' && p.status !== 'refunded')
        .reduce((s, p) => s + (Number(p.amount) || 0), 0)
      const face = Number(inv.totalAmount || 0)
      // 状态怎么算只有一处：lib/invoice-status.deriveInvoiceStatus
      // （PB hook 是它的镜像，两边要一起改）
      const status = deriveInvoiceStatus({ face, paid, current: String(inv.status || '') })
      if (status !== inv.status) await updateRecord('invoices', invoiceId, { status })

      // 多收的钱要有落点：超出票面部分记成 student_credits（下期自动抵扣）
      // 幂等，服务端负责；失败不影响收款本身
      fetch('/api/finance/overpay-credit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ invoiceId }),
      }).catch(() => {})
    } catch (err) {
      console.warn('[payments] 发票状态重算失败', err)
    }
  }, [])

  const createPayment = useCallback(async (paymentData: Omit<Payment, 'id'>, invoice?: Invoice) => {
    try {
      // 1. Create the payment record
      const result = await createRecord('payments', paymentData) as Payment
      setPayments(prev => [result, ...prev])

      // 2. 发票状态统一由 resyncInvoiceStatus 重算（别在这里再写一套算法）
      if (invoice) await resyncInvoiceStatus(invoice.id)

      return result
    } catch (err) {
      throw err
    }
  }, [resyncInvoiceStatus])

  const updatePayment = useCallback(async (paymentId: string, updates: Partial<Payment>) => {
    try {
      const result = await updateRecord('payments', paymentId, updates)
      setPayments(prev => prev.map(payment => 
        payment.id === paymentId ? { ...payment, ...updates } : payment
      ))
      const target = payments.find(p => p.id === paymentId)
      if (target?.invoiceId) await resyncInvoiceStatus(target.invoiceId)
      return result
    } catch (err) {
      throw err
    }
  }, [payments, resyncInvoiceStatus])

  const deletePayment = useCallback(async (paymentId: string) => {
    try {
      const target = payments.find(p => p.id === paymentId)
      // 删付款必须连带删掉它开出的收据，否则收据变孤儿（库里已有一张 RCP-2026-239 就是这样）
      try {
        const recs = await fetchSecureData<any[]>('receipts', { fullList: true, filter: `paymentId='${paymentId}' && deleted!=true` })
        for (const r of recs || []) await deleteRecord('receipts', r.id)
      } catch (err) {
        console.warn('[payments] 连带删除收据失败', err)
      }
      await deleteRecord('payments', paymentId)
      setPayments(prev => prev.filter(payment => payment.id !== paymentId))
      // 删完钱少了，发票状态要跟着回落（paid → partially_paid / issued）
      if (target?.invoiceId) await resyncInvoiceStatus(target.invoiceId)
    } catch (err) {
      throw err
    }
  }, [payments, resyncInvoiceStatus])

  const getFilteredPayments = useCallback(() => {
    return payments.filter(payment => {
      const matchesStatus = !filters.status || payment.status === filters.status
      const matchesMethod = !filters.method || payment.method === filters.method
      
      let matchesDateRange = true
      if (filters.dateRange.start && filters.dateRange.end) {
        const paymentDate = new Date(payment.date)
        const startDate = new Date(filters.dateRange.start)
        const endDate = new Date(filters.dateRange.end)
        matchesDateRange = paymentDate >= startDate && paymentDate <= endDate
      }
      
      return matchesStatus && matchesMethod && matchesDateRange
    })
  }, [payments, filters])

  const getPaymentsByInvoice = useCallback((invoiceId: string): Payment[] => {
    return payments.filter(payment => payment.invoiceId === invoiceId)
  }, [payments])

  const getPaymentStatistics = useCallback(() => {
    const total = payments.length
    const completed = payments.filter(p => p.status === 'completed').length
    const pending = payments.filter(p => p.status === 'pending').length
    const failed = payments.filter(p => p.status === 'failed').length
    const refunded = payments.filter(p => p.status === 'refunded').length
    
    const totalAmount = payments.reduce((sum, p) => sum + p.amount, 0)
    const completedAmount = payments
      .filter(p => p.status === 'completed')
      .reduce((sum, p) => sum + p.amount, 0)
    
    const byMethod = payments.reduce((acc, payment) => {
      acc[payment.method] = (acc[payment.method] || 0) + 1
      return acc
    }, {} as Record<string, number>)
    
    return {
      total,
      completed,
      pending,
      failed,
      refunded,
      totalAmount,
      completedAmount,
      byMethod
    }
  }, [payments])

  return {
    payments,
    loading,
    error,
    isMockMode,
    filters,
    setFilters,
    createPayment,
    updatePayment,
    deletePayment,
    resyncInvoiceStatus,
    getFilteredPayments,
    getPaymentsByInvoice,
    getPaymentStatistics,
    refetch: fetchPayments
  }
}
