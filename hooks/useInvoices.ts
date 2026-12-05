import { isInvoiceOverdue } from '@/lib/invoice-status'
import { round2, sumLines } from '@/lib/finance-calc'
import { useCallback, useEffect, useRef, useState } from 'react'
import { fetchSecureData, createRecord, updateRecord, deleteRecord } from '@/lib/secure-api-client'
import { toLocalMonthKey, defaultInvoiceDates } from "@/lib/utils"
import { localDateKey } from '@/lib/date-utils'

export interface Invoice {
  id: string
  studentId: string
  studentName: string
  studentGrade: string
  issueDate: string
  dueDate: string
  status: 'issued' | 'paid' | 'overdue' | 'cancelled' | 'draft' | 'sent' | 'pending' | 'partially_paid'
  items: { name: string; amount: number }[]
  totalAmount: number
  notes: string
  invoiceNumber: string
  discount?: number
  discountType?: 'amount' | 'percent'
  latePaymentRule?: string
  studentNumber?: string // 学号 (human-readable student ID like "B1", "T2")
  /** 账期 YYYY-MM（票号跟着它走） */
  period?: string
  /** PB 里与 totalAmount 并存的金额字段，开票时必须一起写，否则自动开单的 amount 是 0 */
  amount?: number
  [key: string]: unknown // 其它附加字段（student / grade / receiptNumber …）
}

/**
 * 新建发票的入参。
 * 不能直接写成 `Omit<Invoice, 'id' | 'invoiceNumber'>` —— Invoice 带索引签名，
 * Omit/Pick 会把 string 索引整体搬过来，导致每个字段的类型都退化成 unknown（period 就读不出来）。
 */
export type NewInvoiceInput = {
  studentId: string
  studentName: string
  studentGrade?: string
  issueDate?: string
  dueDate?: string
  status?: Invoice['status']
  items?: { name: string; amount: number }[]
  totalAmount?: number
  notes?: string
  period?: string
  amount?: number
  [key: string]: unknown
}

export interface InvoiceFilters {
  status: string
  studentName: string
  search?: string
  grade?: string
  level?: string
}

export const useInvoices = () => {
  const [invoices, setInvoices] = useState<Invoice[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [filters, setFilters] = useState<InvoiceFilters>({
    status: '',
    studentName: ''
  })

  const fetchInvoices = useCallback(async () => {
    try {
      setLoading(true)
      setError(null)
      const data = await fetchSecureData<Invoice[]>('invoices', {
        fullList: true,
        sort: '-created',
        filter: 'deleted=false'
      })
      setInvoices(data || [])
    } catch (err) {
      console.error('Failed to fetch invoices:', err)
      setInvoices([])
      setError('无法加载发票数据，请检查网络连接')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    fetchInvoices()
  }, [fetchInvoices])

  // 本次会话内已分配的序号 —— 防止批量/并发开票时多个请求查到同一个"最小空号"
  const allocatedSeqRef = useRef<Set<number>>(new Set())

  const generateInvoiceNumber = useCallback(async (period?: string): Promise<string> => {
    const now = new Date()
    // 票号必须跟着「账期」走，不是跟着开票当天的月份走。
    // 提前一个月开下月学费时（10 月开 11 月的票），票号要是 INV-202611-xxx，
    // 否则账期 2026-11 配 INV-202610-xxx，对账时看不懂（用户 2026-11-03 提的）。
    const fromPeriod = /^(\d{4})-(\d{2})$/.exec(period || '')
    const yearMonth = fromPeriod
      ? `${fromPeriod[1]}${fromPeriod[2]}`
      : `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}`
    try {
      const prefix = `INV-${yearMonth}-`
      // perPage 拉大，避免当月发票超过 200 张时漏号
      const res = await fetch(`/api/pocketbase-proxy/api/collections/invoices/records?perPage=1000&filter=${encodeURIComponent(`invoiceNumber~'${prefix}'`)}`)
      const data = await res.json()
      // 拉取本月全部发票号码，解析序号，找最小未使用的空号（复用被删除/空缺的号码）
      const used = new Set<number>()
      ;(data?.items || []).forEach((inv: { invoiceNumber?: string }) => {
        const m = String(inv.invoiceNumber || '').match(/^INV-\d{6}-(\d+)$/)
        if (m) used.add(parseInt(m[1], 10))
      })
      // 关键：把本次会话已分配但可能尚未落库的号也算"已用"，避免并发拿到同一个号
      allocatedSeqRef.current.forEach((n: number) => used.add(n))
      let seq = 1
      while (used.has(seq)) seq++
      allocatedSeqRef.current.add(seq)
      return `${prefix}${String(seq).padStart(3, '0')}`
    } catch {
      return `INV-${yearMonth}-${String(Date.now() % 1000).padStart(3, '0')}`
    }
  }, [])

  const createInvoice = useCallback(async (invoiceData: NewInvoiceInput) => {
    // 票面金额与明细合计不一致时，不偷偷改金额（票面是收钱依据），而是在明细里补一条差额行，
    // 让家长能把明细加回票面。历史上出现过「明细 612、总计 622」这种偏差（学费矩阵那条路
    // 用卡片金额兜底，卡片口径与明细口径不同）。
    let items: { name: string; amount: number }[] = Array.isArray(invoiceData.items) ? [...invoiceData.items] : []
    const linesSum = sumLines(items)
    const face = Number(invoiceData.totalAmount || 0)
    if (items.length > 0 && face !== 0 && Math.abs(linesSum - face) > 0.01) {
      const gap = round2(face - linesSum)
      console.warn('[invoices] 票面与明细合计不一致，已补差额行：', { 明细: linesSum, 票面: face, 差额: gap, 学生: invoiceData.studentName })
      items = [...items, { name: gap > 0 ? '其他费用（未分项）' : '其他调整', amount: gap }]
      invoiceData = { ...invoiceData, items }
    }
    // 票号有数据库唯一约束；万一撞号（并发），自动换号重试，绝不静默写重复号
    let lastError: unknown = null
    for (let attempt = 0; attempt < 5; attempt++) {
      const invoiceNumber = await generateInvoiceNumber(invoiceData.period)
      try {
        const created = await createRecord('invoices', {
          ...invoiceData,
          // PB 的 amount 字段：与 totalAmount 保持一致（自动开单本来就会写，手动开单以前漏写 → 全库 50+ 张 amount=0）
          amount: invoiceData.amount ?? invoiceData.totalAmount,
          invoiceNumber
        })
        // 开票后自动抵上期多收：服务端串行抢占，抵不掉也不会让开票失败
        let result = created
        try {
          const cr = await fetch('/api/credits/apply', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ invoiceId: created.id }),
          }).then(r => r.json())
          if (cr?.success && Number(cr.applied) > 0 && cr.invoice) result = cr.invoice
        } catch (e) {
          console.warn('[credits] 自动抵扣失败（不影响开票）:', e)
        }
        setInvoices(prev => [...prev, result])
        return result
      } catch (e) {
        lastError = e
        const err = e as { message?: string; data?: { message?: string } } | null
        const msg = String(err?.message || err?.data?.message || e || '')
        if (/invoiceNumber|unique|2067|已被占用|validation/i.test(msg)) continue
        throw e
      }
    }
    throw lastError
  }, [generateInvoiceNumber])

  const updateInvoice = useCallback(async (invoiceId: string, updates: Partial<Invoice>) => {
    // 金额变了就同步 amount，别让两个字段打架
    if (updates.totalAmount !== undefined && updates.amount === undefined) {
      updates = { ...updates, amount: updates.totalAmount }
    }
    const result = await updateRecord('invoices', invoiceId, updates)
    setInvoices(prev => prev.map(invoice => 
      invoice.id === invoiceId ? { ...invoice, ...updates } : invoice
    ))
    return result
  }, [])

  // 级联：一张发票下的 payment + receipt 跟着一起进/出回收站
  // 用户要求：删的时候一起进回收站，恢复时一并恢复 —— 否则会出现"孤儿收款"（报表把没收到的钱算成收入）
  const cascadeInvoiceChildren = useCallback(async (invoiceId: string, deleted: boolean) => {
    try {
      const pays = await fetchSecureData<any>('payments', { fullList: true, filter: `invoiceId="${invoiceId}"` })
      for (const pay of pays || []) {
        await updateRecord('payments', pay.id, { deleted })
        const recs = await fetchSecureData<any>('receipts', { fullList: true, filter: `paymentId="${pay.id}"` })
        for (const rc of recs || []) await updateRecord('receipts', rc.id, { deleted })
      }
    } catch (e) {
      console.error('级联处理关联收款/收据失败:', e)
    }
  }, [])

  const deleteInvoice = useCallback(async (invoiceId: string) => {
    await updateRecord('invoices', invoiceId, { deleted: true })
    await cascadeInvoiceChildren(invoiceId, true)
    // 票作废了，它产生的多收余额必须一起封掉，否则「票没了钱还能抵」
    try {
      await fetch('/api/credits/void', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sourceInvoiceId: invoiceId, reason: 'void' }),
      })
    } catch (e) {
      console.warn('[credits] 作废余额失败:', e)
    }
    setInvoices(prev => prev.filter(invoice => invoice.id !== invoiceId))
  }, [cascadeInvoiceChildren])

  const restoreInvoice = useCallback(async (invoiceId: string) => {
    await updateRecord('invoices', invoiceId, { deleted: false })
    await cascadeInvoiceChildren(invoiceId, false)
    // 恢复发票 → 把封掉的余额放回来，不然删了又恢复会让家长的钱凭空消失
    try {
      await fetch('/api/credits/void', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sourceInvoiceId: invoiceId, reason: 'restore' }),
      })
    } catch (e) {
      console.warn('[credits] 恢复余额失败:', e)
    }
  }, [cascadeInvoiceChildren])

  const permanentDeleteInvoice = useCallback(async (invoiceId: string) => {
    // 永久删除：连带收款/收据一起物理删掉
    try {
      const pays = await fetchSecureData<any>('payments', { fullList: true, filter: `invoiceId="${invoiceId}"` })
      for (const pay of pays || []) {
        const recs = await fetchSecureData<any>('receipts', { fullList: true, filter: `paymentId="${pay.id}"` })
        for (const rc of recs || []) await deleteRecord('receipts', rc.id)
        await deleteRecord('payments', pay.id)
      }
    } catch (e) {
      console.error('永久删除关联收款/收据失败:', e)
    }
    await deleteRecord('invoices', invoiceId)
  }, [])

  const updateInvoiceStatus = useCallback(async (invoiceId: string, status: Invoice['status']) => {
    await updateInvoice(invoiceId, { status })
  }, [updateInvoice])

  // F-16：真把票发给家长之后要落库 —— 以前只把状态改成 issued，
  // 全库 sent=true 一直是 0 张，等于「发没发过」系统完全不知道。
  // 落 sent/sent_at 之后，库层守卫也会跟着把这张票的票号金额锁死（发出去就不能改）。
  const markInvoiceSent = useCallback(async (invoiceId: string) => {
    const today = new Date(Date.now() + 8 * 3600 * 1000).toISOString().slice(0, 10)
    await updateInvoice(invoiceId, { status: 'issued', sent: true, sent_at: today } as any)
  }, [updateInvoice])

  const getFilteredInvoices = useCallback(() => {
    return invoices.filter(invoice => {
      // 排除已删除发票（软删除）
      if (invoice.deleted) return false
      // Status filter: "all" = no filter, "paid" = status === 'paid', "unpaid" = issued/overdue
      const matchesStatus = !filters.status || filters.status === 'all' || (
        filters.status === 'paid' ? invoice.status === 'paid'
        : filters.status === 'unpaid' ? (invoice.status === 'issued' || invoice.status === 'overdue' || invoice.status === 'draft' || invoice.status === 'pending' || invoice.status === 'partially_paid')
        : invoice.status === filters.status
      )

      // Search filter: match invoiceNumber or studentName
      const query = (filters.search || '').toLowerCase()
      const matchesSearch = !query || 
        (invoice.invoiceNumber && invoice.invoiceNumber.toLowerCase().includes(query)) ||
        (invoice.studentName && invoice.studentName.toLowerCase().includes(query)) ||
        (typeof invoice.student === 'string' && invoice.student.toLowerCase().includes(query))

      // Legacy studentName filter (fallback)
      const matchesStudent = !filters.studentName || 
        invoice.studentName.toLowerCase().includes(filters.studentName.toLowerCase())

      return matchesStatus && matchesSearch && matchesStudent
    })
  }, [invoices, filters])

  const generateInvoiceFromStudentFees = useCallback(async (
    studentId: string, 
    studentName: string, 
    studentGrade: string, 
    items: { name: string; amount: number }[],
    month?: string,
    studentNumber?: string
  ) => {
    const { issueDate, dueDate } = defaultInvoiceDates()
    
    // 金额单源：lib/finance-calc
    const totalAmount = sumLines(items)
    
    return createInvoice({
      studentId,
      studentName,
      studentGrade,
      studentNumber,
      totalAmount,
      items: items.length > 0 ? items : [{ name: '学生费用', amount: totalAmount }],
      status: 'issued',
      issueDate,
      dueDate,
      notes: month ? `${month}学费` : '学费'
    })
  }, [createInvoice])

  const generateInvoicesForAllStudents = useCallback(async (month?: string) => {
    console.warn('Bulk generation should be handled via server-side function.')
  }, [])

  const generateMonthlyInvoices = useCallback(async (targetMonth?: string) => {
    const month = targetMonth || toLocalMonthKey()
    await generateInvoicesForAllStudents(month)
  }, [generateInvoicesForAllStudents])

  const checkOverdueInvoices = useCallback(async () => {
    const today = localDateKey()
    const overdueInvoices = invoices.filter(invoice => 
      invoice.status === 'issued' && invoice.dueDate < today
    )
    
    for (const invoice of overdueInvoices) {
      await updateInvoiceStatus(invoice.id, 'overdue')
    }
  }, [invoices, updateInvoiceStatus])

  const getInvoiceStatistics = useCallback(() => {
    const total = invoices.length
    const paid = invoices.filter(inv => inv.status === 'paid').length
    const issued = invoices.filter(inv => inv.status === 'issued').length
    const overdue = invoices.filter(inv => isInvoiceOverdue(inv)).length
    const totalAmount = round2(invoices.reduce((sum, inv) => sum + (Number(inv.totalAmount) || 0), 0))
    const paidAmount = round2(invoices
      .filter(inv => inv.status === 'paid')
      .reduce((sum, inv) => sum + (Number(inv.totalAmount) || 0), 0))
    
    return {
      total,
      paid,
      issued,
      overdue,
      totalAmount,
      paidAmount,
      collectionRate: totalAmount > 0 ? round2((paidAmount / totalAmount) * 100) : 0
    }
  }, [invoices])

  return {
    invoices,
    loading,
    error,
    filters,
    setFilters,
    createInvoice,
    updateInvoice,
    deleteInvoice,
    restoreInvoice,
    permanentDeleteInvoice,
    updateInvoiceStatus,
    markInvoiceSent,
    getFilteredInvoices,
    generateInvoiceFromStudentFees,
    generateInvoicesForAllStudents,
    generateMonthlyInvoices,
    checkOverdueInvoices,
    getInvoiceStatistics,
    generateInvoiceNumber,
    refetch: fetchInvoices
  }
}
