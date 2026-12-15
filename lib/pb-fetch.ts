/**
 * 访问 PocketBase 的唯一入口（服务端）
 *
 * 以前 66 个 API 路由各自写：
 *   const PB_URL = 'http://127.0.0.1:8090'
 *   async function pbAuth() { return getAdminToken() }
 *   await fetch(`${PB_URL}/api/collections/x/records`, { headers: { Authorization: token }, cache: 'no-store' })
 * 改地址/改超时/加审计头要改 66 处，还经常漏一处 cache: 'no-store' 拿到旧数据。
 *
 * 现在：
 *   const data = await pbFetch(`/api/collections/students/records?perPage=1`)
 *   const rec  = await pbFetch(`/api/collections/students/records/${id}`, { method: 'PATCH', body: { grade: '中一' } })
 *   const res  = await pbFetchRaw(`/api/collections/x/records`, { token })  // 需要看状态码时
 *
 * 规矩：
 *  - 默认带管理员 token（内部服务调用），要用户身份就显式传 token
 *  - 默认 cache: 'no-store'，PB 是实时数据，缓存只会拿到旧值
 *  - 默认 30 秒超时；PB 报了非 2xx 直接抛 PbHttpError（带状态码和响应体片段），
 *    调用方想自己处理状态码就用 pbFetchRaw（不抛）
 */

import { getAdminToken } from './pb-admin-token'
import { paginateAll } from './paginate'

export const PB_URL =
  process.env.POCKETBASE_URL || process.env.NEXT_PUBLIC_POCKETBASE_URL || 'http://127.0.0.1:8090'

export class PbHttpError extends Error {
  status: number
  body: string
  constructor(status: number, body: string, path: string) {
    super(`PocketBase ${status} ${path}${body ? ' — ' + body.slice(0, 200) : ''}`)
    this.name = 'PbHttpError'
    this.status = status
    this.body = body
  }
}

export interface PbFetchOptions {
  /** 显式指定 token（例如用户身份的 token）；不传则用管理员 token */
  token?: string
  method?: string
  /** 对象 → 自动 JSON 序列化；字符串/Buffer → 原样发 */
  body?: unknown
  headers?: Record<string, string>
  /** 超时，默认 30 秒 */
  timeoutMs?: number
  /** 'no-store'（默认） | 'force-cache' | 数字秒 */
  cache?: RequestCache | number
}

function buildInit(opts: PbFetchOptions, token: string): RequestInit {
  // 有人会把 header 原值（已带 "Bearer "）当 token 传进来，再拼一次就变成
  // "Bearer Bearer xxx" —— PB 会当成匿名，列表接口还回 200 空数组，静默失效。
  // 2026-12-03 收据/报告/薪资 PDF 和导航顺序就是这么坏的，这里统一剥掉。
  const bare = token.replace(/^Bearer\s+/i, '')
  const headers: Record<string, string> = {
    Authorization: 'Bearer ' + bare,
    ...(opts.headers || {}),
  }
  let body: BodyInit | undefined
  if (opts.body !== undefined) {
    if (typeof FormData !== 'undefined' && opts.body instanceof FormData) {
      // 文件上传：Content-Type 交给 fetch 自己带 boundary，别手动写
      body = opts.body
    } else if (typeof opts.body === 'string' || opts.body instanceof Uint8Array) {
      body = opts.body as BodyInit
    } else {
      headers['Content-Type'] = headers['Content-Type'] || 'application/json'
      body = JSON.stringify(opts.body)
    }
  }
  const cache: RequestCache = typeof opts.cache === 'number' ? 'no-store' : (opts.cache || 'no-store')
  return {
    method: opts.method || (body ? 'POST' : 'GET'),
    headers,
    body,
    cache,
    signal: AbortSignal.timeout(opts.timeoutMs ?? 30_000),
  }
}

/** 路径可以是 `/api/collections/...`，也可以直接写 `/collections/...` */
function normalizeUrl(path: string): string {
  if (/^https?:\/\//i.test(path)) return path
  const p = path.startsWith('/') ? path : '/' + path
  return PB_URL + (p.startsWith('/api/') ? p : '/api' + p)
}

/** 原始响应（不抛错，需要判断 status 时用） */
export async function pbFetchRaw(path: string, opts: PbFetchOptions = {}): Promise<Response> {
  const token = opts.token || (await getAdminToken())
  return fetch(normalizeUrl(path), buildInit(opts, token))
}

/** 拿 JSON；非 2xx 抛 PbHttpError */
export async function pbFetch<T = any>(path: string, opts: PbFetchOptions = {}): Promise<T> {
  const res = await pbFetchRaw(path, opts)
  const text = await res.text()
  if (!res.ok) throw new PbHttpError(res.status, text, path)
  if (!text) return undefined as unknown as T
  try {
    return JSON.parse(text) as T
  } catch {
    return text as unknown as T
  }
}

/** 列表查询的便捷包装：返回 items（拿不到就当空数组，别让页面炸） */
export async function pbList<T = any>(collection: string, query = '', opts: PbFetchOptions = {}): Promise<T[]> {
  const qs = query ? (query.startsWith('?') ? query : '?' + query) : ''
  const data = await pbFetch<{ items?: T[] }>(`/api/collections/${collection}/records${qs}`, opts)
  return Array.isArray(data?.items) ? data.items : []
}

/**
 * 拉完一整张表（真分页，不靠 perPage=500 猜）。
 *
 * 以前写 `perPage=500` 的地方一旦过 500 条就静默少一半（PB 还会把 perPage 静默压回上限，
 * 本机 0.39.6 实测 1000 —— 用 scripts/check-pagination.mjs 量）；这里逐页拿直到取完。
 * `query` 里可以带 filter/sort/expand，但**别带 page/perPage**（这里管）。
 *
 *   const rows = await pbListAll('invoices', `filter=${enc('deleted != true')}&sort=-created`)
 */
export async function pbListAll<T = any>(
  collection: string,
  query = '',
  opts: PbFetchOptions & { pageSize?: number; maxPages?: number } = {}
): Promise<T[]> {
  const raw = query.replace(/^\?/, '')
  const kept = raw
    .split('&')
    .filter(Boolean)
    .filter(kv => !/^(page|perPage|skipTotal)=/i.test(kv))
    .join('&')

  return paginateAll<T>(async (page, perPage) => {
    const qs = [kept, `page=${page}`, `perPage=${perPage}`].filter(Boolean).join('&')
    return pbFetch<{ items?: T[]; totalItems?: number }>(
      `/api/collections/${collection}/records?${qs}`,
      { token: opts.token, headers: opts.headers, timeoutMs: opts.timeoutMs }
    )
  }, { pageSize: opts.pageSize, maxPages: opts.maxPages })
}
