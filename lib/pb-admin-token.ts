// 共享 PB 管理员 token 获取（服务端）
//
// 全站只有这里读 POCKETBASE_ADMIN_EMAIL / POCKETBASE_ADMIN_PASSWORD。
// 之前 10 个文件各写一遍 auth-with-password，改一处漏一处，密码散在 10 个地方；
// 现在别的文件一律 import 这里的函数，不再自己拼 identity/password。
//
// 注意：这是 superuser 身份，绕过所有集合规则。只准在服务端路由里用，
// 并且调用方自己负责鉴权（requireRoles / x-*-token），别直接暴露给浏览器。

const PB_URL = process.env.POCKETBASE_URL || 'http://127.0.0.1:8090'

/**
 * 全站唯一读管理员凭据的地方。
 * 兼容历史写法：不同文件用过 POCKETBASE_ADMIN_* 和 ADMIN_* 两套变量名，都认。
 * 其它文件（lib/pocketbase.ts、lib/auth-utils.ts 等）一律 import 这两个常量，不再自己读环境变量。
 */
export const PB_ADMIN_EMAIL = process.env.POCKETBASE_ADMIN_EMAIL || process.env.ADMIN_EMAIL || ''
export const PB_ADMIN_PASSWORD = process.env.POCKETBASE_ADMIN_PASSWORD || process.env.ADMIN_PASSWORD || ''

let cachedToken: string | null = null
let tokenExpiry = 0
let inFlight: Promise<string> | null = null

/**
 * 获取 PB 管理员 token（60 秒缓存，并发只发一次请求）。
 * 返回裸 token 字符串；失败直接 throw，让调用方看得见（不再静默返回空）。
 */
export async function getAdminToken(): Promise<string> {
  if (cachedToken && Date.now() < tokenExpiry) return cachedToken
  if (inFlight) return inFlight

  if (!PB_ADMIN_EMAIL || !PB_ADMIN_PASSWORD) {
    // 环境变量丢了以前是「认证失败」这种含糊错误，现在直接说清楚缺哪个
    throw new Error(
      `PocketBase 管理员凭据缺失：${!PB_ADMIN_EMAIL ? 'POCKETBASE_ADMIN_EMAIL ' : ''}${!PB_ADMIN_PASSWORD ? 'POCKETBASE_ADMIN_PASSWORD' : ''}`.trim() +
        ' 未设置（检查 .env.local）',
    )
  }

  inFlight = (async () => {
    const res = await fetch(`${PB_URL}/api/collections/_superusers/auth-with-password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ identity: PB_ADMIN_EMAIL, password: PB_ADMIN_PASSWORD }),
      cache: 'no-store',
    })
    if (!res.ok) {
      const text = await res.text().catch(() => '')
      throw new Error(`PB 管理员登录失败：${res.status} ${text.slice(0, 120)}`)
    }
    const data = await res.json()
    cachedToken = data.token as string
    tokenExpiry = Date.now() + 60_000
    return cachedToken as string
  })().finally(() => {
    inFlight = null
  })

  return inFlight
}

/** 给「认证失败不影响主流程」的老代码用：失败返回 null，不抛 */
export async function getAdminTokenOrNull(): Promise<string | null> {
  try {
    return await getAdminToken()
  } catch (err) {
    console.error('[pb-admin-token]', err)
    return null
  }
}

/** 清缓存（换账号或怀疑 token 失效时调用） */
export function resetAdminToken() {
  cachedToken = null
  tokenExpiry = 0
}
