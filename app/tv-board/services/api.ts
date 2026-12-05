/**
 * TV Board API 服务
 * 统一管理所有API调用，简化错误处理和重试逻辑
 */

interface ApiResponse<T> {
  success: boolean
  data?: T
  students?: T
  error?: string
  details?: string
}

interface ApiConfig {
  timeout?: number
  retries?: number
  retryDelay?: number
}

/** 各接口包装不同（students / items / data / records），统一拆成数组 */
function unwrapList(raw: any): any[] {
  if (Array.isArray(raw)) return raw
  if (!raw || typeof raw !== 'object') return []
  for (const k of ['students', 'items', 'data', 'records']) {
    if (Array.isArray(raw[k])) return raw[k]
    if (raw[k] && typeof raw[k] === 'object') return unwrapList(raw[k])
  }
  return []
}

class ApiService {
  private baseConfig: ApiConfig = {
    timeout: 60000, // 增加超时时间到60秒
    retries: 3, // 增加重试次数
    retryDelay: 3000 // 增加重试延迟到3秒
  }
  
  // 简单的持久化缓存
  private cache = new Map<string, { data: any; timestamp: number }>()
  private cacheTimeout = 5000 
  private STORAGE_KEY = 'tv_board_api_cache_v2'

  constructor() {
    this.loadCacheFromStorage()
  }

  private loadCacheFromStorage() {
    if (typeof window === 'undefined') return   // SSR 保护：服务端没有 localStorage
    try {
      const stored = localStorage.getItem(this.STORAGE_KEY)
      if (stored) {
        const parsed = JSON.parse(stored)
        this.cache = new Map(Object.entries(parsed))
      }
    } catch (e) {
      console.error('[API] 加载缓存失败:', e)
    }
  }

  private saveCacheToStorage() {
    if (typeof window === 'undefined') return   // SSR 保护
    try {
      const obj = Object.fromEntries(this.cache)
      localStorage.setItem(this.STORAGE_KEY, JSON.stringify(obj))
    } catch (e) {
      console.error('[API] 保存缓存失败:', e)
    }
  }

  // 清除缓存
  clearCache() {
    this.cache.clear()
    if (typeof window !== 'undefined') localStorage.removeItem(this.STORAGE_KEY)
  }

  // 清除特定模式的缓存
  clearCacheByPattern(pattern: string) {
    const keysToDelete = Array.from(this.cache.keys()).filter(key => key.includes(pattern))
    keysToDelete.forEach(key => this.cache.delete(key))
  }

  private async fetchWithRetry<T>(
    url: string, 
    options: RequestInit = {}, 
    config: ApiConfig = {}
  ): Promise<ApiResponse<T>> {
    const finalConfig = { ...this.baseConfig, ...config }
    let lastError: Error | null = null

  // 检查缓存（仅对GET请求）
  if (options.method === 'GET' || !options.method) {
    const cacheKey = `${url}_${JSON.stringify(options)}`
    const cached = this.cache.get(cacheKey)
    if (cached && Date.now() - cached.timestamp < this.cacheTimeout) {
      return { success: true, data: cached.data }
    }
  }

    for (let attempt = 0; attempt <= finalConfig.retries!; attempt++) {
      try {
        const controller = new AbortController()
        const timeoutId = setTimeout(() => controller.abort(), finalConfig.timeout)

        const response = await fetch(url, {
          ...options,
          signal: controller.signal,
          cache: 'no-store',
          headers: {
            'Cache-Control': 'no-cache, no-store, must-revalidate',
            'Pragma': 'no-cache',
            'Expires': '0',
            ...options.headers
          }
        })

        clearTimeout(timeoutId)

        if (!response.ok) {
          // 尝试获取响应体中的错误信息
          let errorBody = null
          try {
            const errorText = await response.text()
            try {
              errorBody = JSON.parse(errorText)
            } catch {
              errorBody = { raw: errorText }
            }
          } catch (bodyError) {
            console.error('[API] 无法读取错误响应体:', bodyError)
          }

          // 对于401错误，不进行重试
          if (response.status === 401) {
            console.error(`[API] 401错误详情:`, {
              url,
              status: response.status,
              statusText: response.statusText,
              errorBody
            })
            throw new Error(`认证失败 (401): 请检查服务器配置或登录状态`)
          }
          // 对于408超时，不进行重试
          if (response.status === 408) {
            console.error(`[API] 408错误详情:`, {
              url,
              status: response.status,
              statusText: response.statusText,
              errorBody
            })
            throw new Error(`请求超时 (408): 服务器响应时间过长，请稍后重试`)
          }
          // 对于500错误，提供更友好的错误信息
          if (response.status === 500) {
            console.error(`[API] 500错误详情:`, {
              url,
              status: response.status,
              statusText: response.statusText,
              headers: Object.fromEntries(response.headers.entries()),
              errorBody
            })
            const errorMessage = errorBody?.error || errorBody?.message || '服务器暂时不可用'
            throw new Error(`服务器内部错误 (500): ${errorMessage}`)
          }
          // 对于其他错误
          console.error(`[API] ${response.status}错误详情:`, {
            url,
            status: response.status,
            statusText: response.statusText,
            errorBody
          })
          const errorMessage = errorBody?.error || errorBody?.message || response.statusText
          throw new Error(`HTTP ${response.status}: ${errorMessage}`)
        }

        let data
        try {
          data = await response.json()
        } catch (jsonError) {
          console.error(`[API] JSON解析失败:`, {
            url,
            status: response.status,
            error: jsonError
          })
          throw new Error(`响应数据格式错误: ${jsonError instanceof Error ? jsonError.message : '未知错误'}`)
        }
        
        // 存储到缓存（仅对GET请求）
        if (options.method === 'GET' || !options.method) {
          const cacheKey = `${url}_${JSON.stringify(options)}`
          this.cache.set(cacheKey, { data, timestamp: Date.now() })
          this.saveCacheToStorage()
        }
        
        // 各接口的包装不一样：students / items / data / records 都见过，
        // 统一在这里拆成数组，否则上层看到的是「成功但 0 条」。
        const payload = Array.isArray(data)
          ? data
          : (data?.students ?? data?.items ?? data?.data ?? data?.records ?? data)

        return { success: true, data: payload }
      } catch (error) {
        lastError = error instanceof Error ? error : new Error('Unknown error')
        
        if (attempt < finalConfig.retries!) {
          const delay = finalConfig.retryDelay! * Math.pow(2, attempt)
          await new Promise(resolve => setTimeout(resolve, delay))
        }
      }
    }

    return {
      success: false,
      error: lastError?.message || 'Request failed',
      details: lastError?.stack
    }
  }

  // 获取活动（含海报）—— 看板公开接口
  async getActivities(center: string): Promise<ApiResponse<any[]>> {
    const result = await this.fetchWithRetry<any>(
      `/api/tv-board/data?resource=activities&center=${encodeURIComponent(center)}`,
      {},
      { timeout: 20000, retries: 1 }
    )
    if (result.success) {
      const list = unwrapList(result.data)
      return { success: true, data: Array.isArray(list) ? list : [] }
    }
    return { success: false, data: [], error: result.error }
  }

  // 获取学生数据
  async getStudents(center: string): Promise<ApiResponse<any[]>> {
    
    // 优先使用最稳定的端点
    const endpoints = [
      `/api/tv-board/data?resource=students&center=${encodeURIComponent(center)}&limit=500` // 主要端点（工作正常）
    ]

    for (const endpoint of endpoints) {
      const result = await this.fetchWithRetry<any>(endpoint, {}, {
        timeout: 45000, // 减少超时时间
        retries: 2 // 减少重试次数
      })
      if (result.success) {
        // 学生API返回的数据结构是 {success: true, data: [...], total: ...}
        const finalData = unwrapList(result.data)
        return {
          success: true,
          data: Array.isArray(finalData) ? finalData : []
        }
      }
    }

    // 如果所有端点都失败，尝试全量获取
    const result = await this.fetchWithRetry<any>('/api/tv-board/data?resource=students&limit=500', {}, {
      timeout: 45000,
      retries: 1
    })
    if (result.success) {
      // 学生API返回的数据结构是 {success: true, data: [...], total: ...}
      const finalData = unwrapList(result.data)
      return {
        success: true,
        data: Array.isArray(finalData) ? finalData : []
      }
    }

    return result
  }

  // 获取积分数据
  async getPoints(): Promise<ApiResponse<any[]>> {
    
    const result = await this.fetchWithRetry<any>('/api/tv-board/data?resource=points&page=1&per_page=300', {}, {
      timeout: 45000, // 减少超时时间
      retries: 2 // 减少重试次数
    })
    if (result.success) {
      const finalData = unwrapList(result.data)
      return {
        success: true,
        data: Array.isArray(finalData) ? finalData : []
      }
    }
    return result
  }

  // 获取公告数据
  async getAnnouncements(): Promise<ApiResponse<any[]>> {
    const result = await this.fetchWithRetry<any>('/api/tv-board/data?resource=announcements&status=published&page=1&per_page=50')
    if (result.success) {
      return {
        success: true,
        data: result.data?.data?.items || result.data?.items || []
      }
    }
    return result
  }

  // 获取交易记录
  async getTransactions(center: string, limit: number = 5): Promise<ApiResponse<any[]>> {
    const url = `/api/tv-board/data?resource=points&transactions=true&limit=${limit}&center=${encodeURIComponent(center)}`
    const result = await this.fetchWithRetry<any>(url)
    if (result.success) {
      return {
        success: true,
        data: result.data?.items || result.data?.transactions || []
      }
    }
    return result
  }

}

export const apiService = new ApiService()
export default apiService
