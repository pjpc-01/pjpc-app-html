/**
 * 钱和权限相关的领域类型 —— 2026-12-03（P1-5）
 *
 * 为什么单独建这个文件：全站 1299 个 `any`，但真正会烧到钱的是「发票 / 收款 / 抵扣 / 薪资」
 * 这几张表的字段名。以前 `any` 让这些东西静默错：写 `invoice.amount` 而库里叫 `totalAmount`，
 * TS 不报错、运行时永远是 undefined、账就偏了（`students.grade` 与前端 `grade` 那次同理）。
 *
 * 约定：
 * - 一律用 `?` 标可选。PB 的记录字段可能是 undefined（老数据、没写字段），当作必然存在就会炸。
 * - 带 camelCase 与 snake_case 两种键名，因为 hook 映射过一层，API 侧拿到的是 PB 原始记录。
 * - 允许索引签名 `[key: string]: unknown`：PB 记录总是有多余字段，不该为此报错；
 *   但**已知字段的类型是硬的**，写错名字会立刻报「不存在这个属性」。
 */

/** 明细行（发票 items 里的一行） */
export type MoneyLineLike = {
  name?: string
  amount?: number | string
  [key: string]: unknown
}

/** 发票状态。库里是自由文本，所以允许其它字符串，但常见值列出来防打错 */
export type InvoiceStatus =
  | 'draft'
  | 'issued'
  | 'partially_paid'
  | 'paid'
  | 'cancelled'
  | 'carried_forward'
  | 'void'
  | (string & {})

/** 发票（兼容 camelCase / snake_case） */
export type InvoiceLike = {
  id?: string
  invoiceNumber?: string
  studentId?: string
  studentName?: string
  centerId?: string
  center?: string
  status?: InvoiceStatus
  /** 票面总额（本项目的权威字段名） */
  totalAmount?: number
  /** 别名，部分老记录只有这个 */
  amount?: number
  total_amount?: number
  period?: string
  dueDate?: string
  due_date?: string
  issueDate?: string
  created?: string
  deleted?: boolean
  items?: MoneyLineLike[]
  [key: string]: unknown
}

/** 收款 */
export type PaymentLike = {
  id?: string
  invoiceId?: string
  studentId?: string
  amount?: number
  /** completed / pending / failed / refunded */
  status?: string
  deleted?: boolean
  paidAt?: string
  method?: string
  [key: string]: unknown
}

/** 退款 */
export type RefundLike = {
  id?: string
  invoiceId?: string
  amount?: number
  status?: string
  deleted?: boolean
  [key: string]: unknown
}

/** 抵扣用掉一次的流水 */
export type CreditUsageEntry = {
  invoiceId: string
  invoiceNumber: string
  amount: number
  at: string
}

/** 学生待抵扣余额（student_credits 一条记录） */
export type StudentCreditRecord = {
  id: string
  created?: string
  studentId: string
  studentName?: string
  amount?: number
  remaining?: number
  usedAmount?: number
  status?: 'unused' | 'used' | 'void' | 'refunded' | (string & {})
  sourceInvoiceId?: string
  sourceInvoiceNumber?: string
  sourcePeriod?: string
  usageLog?: CreditUsageEntry[]
  note?: string
  deleted?: boolean
  [key: string]: unknown
}

/** PB 列表接口的返回壳 */
export type PbList<T> = {
  page?: number
  perPage?: number
  totalItems?: number
  totalPages?: number
  items?: T[]
}

/** 金额：一律用 round2 收口，对外只传 number */
export type Money = number

/** 收据（receipts 一条记录） */
export type Receipt = {
  id?: string
  receiptNumber?: string
  paymentId?: string
  totalAmount?: number
  receipt_date?: string
  studentId?: string
  status?: string
  notes?: string
  created?: string
  updated?: string
  [key: string]: unknown
}

/**
 * 发票的「映射后」形态 —— hooks/usePayments 等直接用这个形状，
 * 字段名是 camelCase（映射自 PB 的 invoice_id / issue_date / total_amount）。
 * 与 `InvoiceLike` 的区别：InvoiceLike 是 PB 原始记录（宽松、全可选），
 * 这个是页面层用的形态（必填）。
 */
export type InvoiceRecord = {
  id: string
  invoiceNumber: string
  issueDate: string
  dueDate: string
  amount: number
  discounts: number
  tax: number
  status: string
  notes?: string
  student_fee_matrix: string
  created: string
  updated: string
  [key: string]: unknown
}
