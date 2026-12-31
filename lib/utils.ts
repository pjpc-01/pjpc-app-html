import { type ClassValue, clsx } from "clsx"
import { twMerge } from "tailwind-merge"

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

// Status badge utilities
export const getStatusBadge = (status: string) => {
  switch (status) {
    case 'approved':
    case 'active':
    case 'completed':
    case 'paid':
      return 'bg-green-100 text-green-800'
    case 'pending':
    case 'unpaid':
      return 'bg-yellow-100 text-yellow-800'
    case 'suspended':
    case 'overdue':
    case 'failed':
      return 'bg-red-100 text-red-800'
    case 'draft':
    case 'inactive':
      return 'bg-gray-100 text-gray-800'
    default:
      return 'bg-gray-100 text-gray-800'
  }
}

export const getStatusText = (status: string) => {
  switch (status) {
    case 'approved': return '已批准'
    case 'pending': return '待审核'
    case 'suspended': return '已暂停'
    case 'active': return '活跃'
    case 'inactive': return '非活跃'
    case 'completed': return '已完成'
    case 'paid': return '已支付'
    case 'unpaid': return '未支付'
    case 'overdue': return '逾期'
    case 'failed': return '失败'
    case 'draft': return '草稿'
    default: return '未知'
  }
}

// Date formatting utilities
export const formatDate = (date: any) => {
  if (!date) return '从未登录'
  try {
    // Handle PocketBase format: "2026-06-22 00:00:00.000Z"
    const dateStr = typeof date === 'string' ? date.replace(' ', 'T') : date
    const d = date.toDate ? new Date(date.toDate()) : new Date(dateStr)
    if (isNaN(d.getTime())) return typeof date === 'string' ? date : '-'
    return d.toLocaleDateString('zh-CN', {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit'
    })
  } catch {
    return typeof date === 'string' ? date : '-'
  }
}

// Error message utilities
export const getErrorMessage = (errorCode: string) => {
  switch (errorCode) {
    case 'auth/user-not-found':
      return '用户不存在'
    case 'auth/wrong-password':
      return '密码错误'
    case 'auth/email-already-in-use':
      return '邮箱已被使用'
    case 'auth/weak-password':
      return '密码强度不够'
    case 'auth/invalid-email':
      return '邮箱格式无效'
    case 'auth/too-many-requests':
      return '请求过于频繁，请稍后再试'
    case 'auth/network-request-failed':
      return '网络连接失败'
    default:
      return '操作失败，请重试'
  }
}

// File download utilities
export const downloadFile = (content: string, filename: string, type: string = 'text/html') => {
  const blob = new Blob([content], { type })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  document.body.removeChild(a)
  URL.revokeObjectURL(url)
}

// Template variable extraction
export const extractTemplateVariables = (htmlContent: string): string[] => {
  const variableRegex = /\{\{([^}]+)\}\}/g
  const variables = new Set<string>()
  let match

  while ((match = variableRegex.exec(htmlContent)) !== null) {
    variables.add(match[1].trim())
  }

  return Array.from(variables)
}

// Search utilities
export const filterBySearchTerm = <T extends Record<string, any>>(
  items: T[],
  searchTerm: string,
  searchFields: (keyof T)[]
) => {
  if (!searchTerm) return items
  
  const searchLower = searchTerm.toLowerCase()
  return items.filter(item =>
    searchFields.some(field => {
      const value = item[field]
      return value && String(value).toLowerCase().includes(searchLower)
    })
  )
}

// 性能监控工具
export class PerformanceMonitor {
  private static instance: PerformanceMonitor
  private metrics: Map<string, number[]> = new Map()

  static getInstance(): PerformanceMonitor {
    if (!PerformanceMonitor.instance) {
      PerformanceMonitor.instance = new PerformanceMonitor()
    }
    return PerformanceMonitor.instance
  }

  startTimer(label: string): () => void {
    const start = performance.now()
    return () => {
      const duration = performance.now() - start
      this.recordMetric(label, duration)
    }
  }

  recordMetric(label: string, value: number): void {
    if (!this.metrics.has(label)) {
      this.metrics.set(label, [])
    }
    this.metrics.get(label)!.push(value)
  }

  getAverageTime(label: string): number {
    const values = this.metrics.get(label)
    if (!values || values.length === 0) return 0
    return values.reduce((a, b) => a + b, 0) / values.length
  }

  getMetrics(): Record<string, { average: number; count: number; min: number; max: number }> {
    const result: Record<string, { average: number; count: number; min: number; max: number }> = {}
    
    for (const [label, values] of this.metrics.entries()) {
      if (values.length === 0) continue
      
      const min = Math.min(...values)
      const max = Math.max(...values)
      const average = values.reduce((a, b) => a + b, 0) / values.length
      
      result[label] = { average, count: values.length, min, max }
    }
    
    return result
  }

  clearMetrics(): void {
    this.metrics.clear()
  }
}

// 缓存工具
export class CacheManager {
  private static instance: CacheManager
  private cache: Map<string, { data: any; timestamp: number; ttl: number }> = new Map()

  static getInstance(): CacheManager {
    if (!CacheManager.instance) {
      CacheManager.instance = new CacheManager()
    }
    return CacheManager.instance
  }

  set(key: string, data: any, ttl: number = 5 * 60 * 1000): void {
    this.cache.set(key, {
      data,
      timestamp: Date.now(),
      ttl
    })
  }

  get(key: string): any | null {
    const item = this.cache.get(key)
    if (!item) return null

    const isExpired = Date.now() - item.timestamp > item.ttl
    if (isExpired) {
      this.cache.delete(key)
      return null
    }

    return item.data
  }

  has(key: string): boolean {
    return this.get(key) !== null
  }

  delete(key: string): boolean {
    return this.cache.delete(key)
  }

  clear(): void {
    this.cache.clear()
  }

  getSize(): number {
    return this.cache.size
  }
}

// 错误处理工具
export class ErrorHandler {
  private static instance: ErrorHandler
  private errorCount: Map<string, number> = new Map()
  private readonly maxErrors = 10
  private readonly errorWindow = 60 * 1000 // 1分钟

  static getInstance(): ErrorHandler {
    if (!ErrorHandler.instance) {
      ErrorHandler.instance = new ErrorHandler()
    }
    return ErrorHandler.instance
  }

  handleError(error: Error, context?: string): void {
    const errorKey = `${error.message}_${context || 'unknown'}`
    const currentCount = this.errorCount.get(errorKey) || 0
    
    if (currentCount >= this.maxErrors) {
      console.warn(`Too many errors for ${errorKey}, suppressing further logs`)
      return
    }

    this.errorCount.set(errorKey, currentCount + 1)
    
    // 清理旧的错误计数
    setTimeout(() => {
      const count = this.errorCount.get(errorKey) || 0
      if (count > 0) {
        this.errorCount.set(errorKey, count - 1)
      }
    }, this.errorWindow)

    console.error(`[${context || 'Unknown'}] Error:`, error)
  }

  clearErrorCounts(): void {
    this.errorCount.clear()
  }
}

// 防抖工具
export function debounce<T extends (...args: any[]) => any>(
  func: T,
  wait: number
): (...args: Parameters<T>) => void {
  let timeout: NodeJS.Timeout | null = null
  
  return (...args: Parameters<T>) => {
    if (timeout) clearTimeout(timeout)
    timeout = setTimeout(() => func(...args), wait)
  }
}

// 节流工具
export function throttle<T extends (...args: any[]) => any>(
  func: T,
  limit: number
): (...args: Parameters<T>) => void {
  let inThrottle: boolean = false
  
  return (...args: Parameters<T>) => {
    if (!inThrottle) {
      func(...args)
      inThrottle = true
      setTimeout(() => inThrottle = false, limit)
    }
  }
}

// 数据验证工具
export class Validator {
  static isEmail(email: string): boolean {
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
    return emailRegex.test(email)
  }

  static isPhone(phone: string): boolean {
    const phoneRegex = /^[\+]?[1-9][\d]{0,15}$/
    return phoneRegex.test(phone.replace(/\s/g, ''))
  }

  static isStrongPassword(password: string): boolean {
    const minLength = 8
    const hasUpperCase = /[A-Z]/.test(password)
    const hasLowerCase = /[a-z]/.test(password)
    const hasNumbers = /\d/.test(password)
    const hasSpecialChar = /[!@#$%^&*(),.?":{}|<>]/.test(password)

    return password.length >= minLength && hasUpperCase && hasLowerCase && hasNumbers && hasSpecialChar
  }

  static sanitizeString(str: string): string {
    return str.trim().replace(/[<>]/g, '')
  }

  static validateRequired(value: any, fieldName: string): string | null {
    if (!value || (typeof value === 'string' && value.trim() === '')) {
      return `${fieldName} 是必填项`
    }
    return null
  }
}

// 格式化工具
export class Formatter {
  static formatCurrency(amount: number, currency: string = 'MYR'): string {
    return new Intl.NumberFormat('ms-MY', {
      style: 'currency',
      currency: currency
    }).format(amount)
  }

  static formatDate(date: Date | string, format: 'short' | 'long' | 'relative' = 'short'): string {
    const dateObj = typeof date === 'string' ? new Date(date) : date
    
    if (format === 'relative') {
      const now = new Date()
      const diff = now.getTime() - dateObj.getTime()
      const days = Math.floor(diff / (1000 * 60 * 60 * 24))
      
      if (days === 0) return '今天'
      if (days === 1) return '昨天'
      if (days < 7) return `${days}天前`
      if (days < 30) return `${Math.floor(days / 7)}周前`
      if (days < 365) return `${Math.floor(days / 30)}个月前`
      return `${Math.floor(days / 365)}年前`
    }
    
    if (format === 'long') {
      return dateObj.toLocaleDateString('zh-CN', {
        year: 'numeric',
        month: 'long',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit'
      })
    }
    
    return dateObj.toLocaleDateString('zh-CN')
  }

  static formatFileSize(bytes: number): string {
    if (bytes === 0) return '0 Bytes'
    
    const k = 1024
    const sizes = ['Bytes', 'KB', 'MB', 'GB']
    const i = Math.floor(Math.log(bytes) / Math.log(k))
    
    return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i]
  }
}

// 数组工具
export class ArrayUtils {
  static chunk<T>(array: T[], size: number): T[][] {
    const chunks: T[][] = []
    for (let i = 0; i < array.length; i += size) {
      chunks.push(array.slice(i, i + size))
    }
    return chunks
  }

  static unique<T>(array: T[]): T[] {
    return [...new Set(array)]
  }

  static groupBy<T>(array: T[], key: keyof T): Record<string, T[]> {
    return array.reduce((groups, item) => {
      const group = String(item[key])
      groups[group] = groups[group] || []
      groups[group].push(item)
      return groups
    }, {} as Record<string, T[]>)
  }

  static sortBy<T>(array: T[], key: keyof T, direction: 'asc' | 'desc' = 'asc'): T[] {
    return [...array].sort((a, b) => {
      const aVal = a[key]
      const bVal = b[key]
      
      if (aVal < bVal) return direction === 'asc' ? -1 : 1
      if (aVal > bVal) return direction === 'asc' ? 1 : -1
      return 0
    })
  }
}

// ============================================================
// NFC Card UID Normalization
// ============================================================
// Problem: Phone NFC reads a 7-byte UID like "04:9E:D4:A3:68:26:81"
// while the dedicated card reader outputs the decimal of the first
// 4 bytes reversed, e.g. 2748620292 = 0xA3D49E04.
// This function normalizes any input to the decimal (card reader)
// canonical format so the same physical card matches regardless of
// which device scanned it.
// ============================================================

/**
 * Normalize any NFC card UID to the canonical decimal format.
 *
 * Input examples:
 *   - "04:9E:D4:A3:68:26:81"  (phone, 7-byte hex with colons)
 *   - "04-9E-D4-A3-68-26-81"  (phone, hyphen separator)
 *   - "049ED4A3682681"         (phone, raw hex)
 *   - "2748620292"             (card reader decimal)
 *   - "A3D49E04"               (card reader hex, first 4 bytes reversed)
 *
 * Output: canonical decimal string, e.g. "2748620292"
 * Returns the input unchanged if it cannot be parsed.
 */
export function normalizeCardUid(raw: string): string {
  if (!raw || typeof raw !== 'string') return raw

  const cleaned = raw.trim().toUpperCase()

  // Case 1: Already a plain decimal number (card reader format)
  if (/^\d+$/.test(cleaned)) {
    return cleaned
  }

  // Case 2: Colon or hyphen separated hex bytes (phone format)
  // e.g. "04:9E:D4:A3:68:26:81" or "04-9E-D4-A3-68-26-81"
  if (/^[0-9A-F]{2}([: -][0-9A-F]{2})+$/.test(cleaned)) {
    const bytes = cleaned.split(/[: -]/)
    // Take first 4 bytes, reverse, convert to decimal
    const first4 = bytes.slice(0, 4)
    const reversed = first4.reverse().join('')
    return String(parseInt(reversed, 16))
  }

  // Case 3: Raw hex string without separators (could be 14-char phone or 8-char reader)
  if (/^[0-9A-F]+$/.test(cleaned)) {
    // If 8 hex chars → likely card reader hex (reversed first 4)
    if (cleaned.length === 8) {
      return String(parseInt(cleaned, 16))
    }
    // If 14 hex chars → phone raw hex → take first 8 chars (4 bytes), reverse
    if (cleaned.length === 14) {
      const first8 = cleaned.slice(0, 8)
      const bytes: string[] = []
      for (let i = 0; i < 8; i += 2) bytes.push(first8.slice(i, i + 2))
      const reversed = bytes.reverse().join('')
      return String(parseInt(reversed, 16))
    }
    // Unknown length → try direct parse
    return String(parseInt(cleaned, 16))
  }

  // Unrecognized format → return as-is
  return cleaned
}

/**
 * Return ALL possible representations of a card UID to use in
 * PocketBase filter queries. This handles the transition period
 * where some cards may be stored in the old (phone) format.
 *
 * Returns an array of strings to match against card_uid / nfc_uid.
 */
export function getCardUidSearchTerms(raw: string): string[] {
  const terms = new Set<string>()
  const canonical = normalizeCardUid(raw)
  terms.add(canonical)

  // Also add the raw input (in case it's stored in original form)
  if (raw !== canonical) terms.add(raw)

  // If we normalized from phone format, also include the raw hex
  // and the reversed-4-byte hex version
  const cleaned = raw.trim().toUpperCase()
  if (/^[0-9A-F]{2}([: -][0-9A-F]{2})+$/.test(cleaned)) {
    const bytes = cleaned.split(/[: -]/)
    // Raw hex without separators
    terms.add(bytes.join(''))
    // First 4 bytes reversed, as hex (what card reader sees)
    const first4 = bytes.slice(0, 4)
    terms.add(first4.reverse().join(''))
  }

  // Also include the canonical value as hex (8-char)
  const canonicalNum = parseInt(canonical, 10)
  if (!isNaN(canonicalNum) && canonicalNum > 0) {
    // canonical decimal (no leading zeros)
    terms.add(String(canonicalNum))
    // zero-padded to 10 digits (matches how cards are often stored, e.g. "0026460164")
    terms.add(String(canonicalNum).padStart(10, '0'))
    // hex 8-char form
    terms.add(canonicalNum.toString(16).toUpperCase().padStart(8, '0'))
    // also a zero-padded hex (8-char with leading 0s) — some records stored padded
    const hx = canonicalNum.toString(16).toUpperCase()
    if (hx.length < 8) terms.add(hx.padStart(8, '0'))
    if (hx.length < 10) terms.add(hx.padStart(10, '0'))
  }

  return [...terms]
}

// 导出单例实例
export const performanceMonitor = PerformanceMonitor.getInstance()
export const cacheManager = CacheManager.getInstance()
export const errorHandler = ErrorHandler.getInstance()

// 年级统一映射 — 马来西亚 KSSM 体系
const GRADE_NAME_MAP: Record<string, string> = {
  // Standard 1-6 (小学)
  '1': 'Standard 1', '一年级': 'Standard 1',
  '2': 'Standard 2', '二年级': 'Standard 2',
  '3': 'Standard 3', '三年级': 'Standard 3',
  '4': 'Standard 4', '四年级': 'Standard 4',
  '5': 'Standard 5', '五年级': 'Standard 5',
  '6': 'Standard 6', '六年级': 'Standard 6',
  // Form 1-6 (中学)
  '7': 'Form 1',
  '8': 'Form 2',
  '9': 'Form 3',
  '10': 'Form 4',
  '11': 'Form 5',
  '12': 'Form 6',
  // Legacy / alternative
  'remove': 'Peralihan', 'peralihan': 'Peralihan',
  'y3': 'Standard 3', 'y4': 'Standard 4', 'y5': 'Standard 5', 'y6': 'Standard 6',
  'y7': 'Form 1', 'y8': 'Form 2', 'y9': 'Form 3', 'y10': 'Form 4', 'y11': 'Form 5', 'y12': 'Form 6',
  // 明年新生（预留入学，不按当前年级计入，排序沉底）
  '明年新生': '明年新生', 'upcoming': '明年新生', 'NXT': '明年新生',
}

// Peralihan shift: Form 1→Peralihan, Form 2→Form 1, etc.
const PERALIHAN_SHIFT: Record<string, string> = {
  'Form 1': 'Peralihan', 'Form 2': 'Form 1', 'Form 3': 'Form 2',
  'Form 4': 'Form 3', 'Form 5': 'Form 4', 'Form 6': 'Form 5',
}
export const applyPeralihan = (grade: string, isPeralihan?: boolean): string => {
  if (!isPeralihan) return grade
  return PERALIHAN_SHIFT[grade] || grade
}

export const formatGrade = (grade: string | undefined | null, isPeralihan?: boolean): string => {
  if (!grade) return ''
  const base = GRADE_NAME_MAP[grade] || grade
  return applyPeralihan(base, isPeralihan)
}

// 学段分类: 'primary'(小学 Standard/Peralihan) | 'secondary'(中学 Form)
export type SchoolLevel = 'primary' | 'secondary'
export const classifySchoolLevel = (grade: string | undefined | null): SchoolLevel | null => {
  if (!grade) return null
  const normalized = (GRADE_NAME_MAP[grade] || grade).toLowerCase()
  if (/form|中一|中二|中三|中四|中五|中六/.test(normalized)) return 'secondary'
  if (/standard|peralihan|一年级|二年级|三年级|四年级|五年级|六年级/.test(normalized)) return 'primary'
  const num = parseInt(grade)
  if (!isNaN(num)) return num >= 7 ? 'secondary' : 'primary'
  return null
}

// 期中/期末分数 → A-F 等级（82-100 A, 66-81 B, 60-65 C, 35-49 D, 20-34 E, 0-19 F）
export const scoreToGrade = (score: number | null | undefined): string => {
  if (score === null || score === undefined || isNaN(score as number)) return "-"
  if (score >= 82) return "A"
  if (score >= 66) return "B"
  if (score >= 60) return "C"
  if (score >= 35) return "D"
  if (score >= 20) return "E"
  return "F"
}

// A-F 等级对应的徽章颜色类
export const gradeColorClass = (grade: string): string => {
  switch (grade) {
    case "A": return "bg-green-500 text-white"
    case "B": return "bg-blue-500 text-white"
    case "C": return "bg-yellow-400 text-black"
    case "D": return "bg-orange-500 text-white"
    case "E": return "bg-orange-700 text-white"
    case "F": return "bg-red-500 text-white"
    default: return "bg-gray-200 text-gray-700"
  }
}

/** 本地时区的 YYYY-MM。⚠️ 不要用 toISOString().slice(0,7)：那是 UTC，本地早上 8 点前会取到上个月 */
export const toLocalMonthKey = (d: Date = new Date()): string =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`

/** 本地时区的 YYYY-MM-DD */
export const toLocalDateKey = (d: Date = new Date()): string =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

/**
 * PocketBase 时间戳 → 马来西亚时间的 HH:mm
 *
 * check_in / check_out 是 UTC 全时间戳（"2026-12-09T22:53:39.287Z" = 本地 12-10 06:53）。
 * 直接 slice 会显示成 22:53，老师看着以为是晚上打卡。固定按 Asia/Kuala_Lumpur 格式化，
 * 不受手机系统时区影响（老师出国/手机时区乱也不会错）。
 */
export const pbClock = (v: any): string => {
  if (!v) return ''
  const s = typeof v === 'string' ? (v.includes('T') ? v : v.replace(' ', 'T')) : v
  const d = new Date(s as any)
  if (Number.isNaN(d.getTime())) return String(v).slice(11, 16)
  return new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'Asia/Kuala_Lumpur' }).format(d)
}

/**
 * PocketBase 时间戳 → 本地日期（YYYY-MM-DD）
 *
 * PB 的 created/updated 是 UTC（"2026-12-02 23:59:16.117Z"）。
 * 直接 slice(0,10) 显示就是 UTC 日期 —— 12-03 早上 8 点跑的缺勤扣分，
 * 记录里写成 12-02，学生看到的日期跟备注里的日期差一天（2026-12-10 老板发现）。
 * 纯日期（"2026-12-03"）原样返回，别再套一层时区。
 */
export const pbDateKey = (v: any): string => {
  if (!v) return ''
  if (typeof v === 'string') {
    const s = v.trim()
    if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s
    const d = new Date(s.includes('T') ? s : s.replace(' ', 'T'))
    return Number.isNaN(d.getTime()) ? s.slice(0, 10) : toLocalDateKey(d)
  }
  const d = new Date(v)
  return Number.isNaN(d.getTime()) ? '' : toLocalDateKey(d)
}

/** PocketBase 时间戳 → 本地 YYYY-MM-DD HH:mm（申请时间等需要精确到分钟用） */
export const pbDateTime = (v: any): string => {
  if (!v) return ''
  const raw = String(v).trim()
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) return raw
  const d = pbDateKey(v)
  const c = pbClock(v)
  return c ? `${d} ${c}` : d
}

/**
 * 开发票的默认日期（老板要求，本地时区）：
 *   开票日 = 当月 25 号   到期日 = 下个月 7 号
 * ⚠️ 一律用 getFullYear/getMonth 构造本地日期，禁止 toISOString()（UTC 会差一天甚至差一个月）
 */
export const defaultInvoiceDates = (base: Date = new Date()): { issueDate: string; dueDate: string } => {
  const fmt = (d: Date) =>
    `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
  return {
    issueDate: fmt(new Date(base.getFullYear(), base.getMonth(), 25)),
    dueDate: fmt(new Date(base.getFullYear(), base.getMonth() + 1, 7)),
  }
}

/**
 * 学生头像 URL —— students.avatar 字段只存文件名（如 333195832626_xxx.jpeg），
 * 直接当 src 用会被浏览器当相对路径请求 → 404，一页 100+ 个无效请求把页面拖卡。
 * 统一在这里拼成 PB 文件端点。
 */
export function studentAvatarUrl(
  student: { id?: string; avatar?: string | null } | null | undefined
): string | undefined {
  if (!student) return undefined
  const a = String(student.avatar ?? '').trim()
  if (!a || a === 'null' || a === 'undefined') return undefined
  if (/^https?:\/\//i.test(a)) return a   // 已是完整外链
  if (a.startsWith('/')) return a           // 已是绝对路径
  if (!student.id) return undefined
  return `/api/pocketbase-proxy/api/files/students/${student.id}/${a}`
}

/**
 * 给 PB 文件地址加缩略图参数。
 *
 * 为什么必须加：PB 只有在「字段设置了 thumbs」时才按 ?thumb=WxH 生成缩略图，
 * 没设置的字段会原图返回。学生头像是手机拍的原图，单张能到 2MB，
 * 一个列表 100 多人 = 20MB+，页面就卡成几秒（2026-11-22 实测 15.8 秒）。
 *
 * 尺寸必须落在字段 thumbs 名单里（students.avatar: 100/300/600，
 * contribution_items.image: 100/400/800），否则 PB 还是吐原图。
 */
export function withThumb(url?: string | null, size = '100x100'): string | undefined {
  if (!url) return undefined
  if (!url.includes('/api/files/')) return url
  if (/[?&]thumb=/.test(url)) return url
  return `${url}${url.includes('?') ? '&' : '?'}thumb=${size}`
}

/**
 * 晚接判定：超过 7:05pm 接走就算迟。
 * 政策：7:05pm 起算，RM5/小时，首小时后叠加 RM5。
 */
export function isLatePickup(time?: string | null): boolean {
  if (!time) return false
  const m = String(time).trim().match(/^(\d{1,2}):(\d{2})/)
  if (!m) return false
  const mins = Number(m[1]) * 60 + Number(m[2])
  return mins > 19 * 60 + 5   // 19:05
}
