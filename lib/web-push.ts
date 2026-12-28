import webpush from 'web-push'

/**
 * Web Push（浏览器 / iOS 主屏幕 PWA）。
 * FCM 只覆盖 Android APK；iPhone Safari 16.4+ 加到主屏幕后走这一套。
 * 没配 VAPID 时安静返回，绝不影响站内通知。
 */

const PB_URL = process.env.POCKETBASE_URL || 'http://127.0.0.1:8090'

function vapid() {
  const publicKey = String(process.env.VAPID_PUBLIC_KEY || '').trim()
  const privateKey = String(process.env.VAPID_PRIVATE_KEY || '').trim()
  const subject = String(process.env.VAPID_SUBJECT || 'mailto:admin@pjpcapp.com').trim()
  if (!publicKey || !privateKey) return null
  return { publicKey, privateKey, subject }
}

export function webPushPublicKey(): string {
  return vapid()?.publicKey || ''
}

export function webPushConfigured(): boolean {
  return !!vapid()
}

function adminBearer(token: string): string {
  return 'Bearer ' + String(token || '').replace(/^Bearer\s+/i, '')
}

export async function pushWebToUser(
  adminToken: string,
  userId: string,
  msg: { title: string; body?: string; link?: string; kind?: string }
): Promise<number> {
  const keys = vapid()
  if (!keys || !userId) return 0
  const auth = adminBearer(adminToken)

  try {
    const res = await fetch(
      `${PB_URL}/api/collections/push_subscriptions/records?perPage=30&filter=${encodeURIComponent(`user_id="${userId}"`)}`,
      { headers: { Authorization: auth }, cache: 'no-store' }
    )
    if (!res.ok) return 0
    const data = await res.json().catch(() => ({ items: [] }))
    const subs: any[] = Array.isArray(data?.items) ? data.items : []
    if (!subs.length) return 0

    let badge = 1
    try {
      const cr = await fetch(
        `${PB_URL}/api/collections/notifications/records?perPage=1&filter=${encodeURIComponent(`user="${userId}" && read=false`)}`,
        { headers: { Authorization: auth }, cache: 'no-store' }
      )
      if (cr.ok) badge = Math.max(1, Number((await cr.json())?.totalItems || 1))
    } catch { /* badge 取不到就给 1 */ }

    const payload = JSON.stringify({
      title: String(msg.title || 'PJPC').slice(0, 200),
      body: String(msg.body || '').slice(0, 1000),
      link: msg.link || '/',
      kind: msg.kind || 'system',
      badge,
    })

    let sent = 0
    for (const s of subs) {
      if (!s.endpoint || !s.p256dh || !s.auth_key) continue
      try {
        await webpush.sendNotification(
          { endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth_key } },
          payload,
          {
            vapidDetails: keys,
            TTL: 3600,
            urgency: 'normal',
          }
        )
        sent++
      } catch (e: any) {
        const code = Number(e?.statusCode || 0)
        if (code === 404 || code === 410) {
          await fetch(`${PB_URL}/api/collections/push_subscriptions/records/${s.id}`, {
            method: 'DELETE',
            headers: { Authorization: auth },
          }).catch(() => {})
        } else {
          console.error('[WEBPUSH] 发送失败:', code || e?.message || e)
        }
      }
    }
    return sent
  } catch (e: any) {
    console.error('[WEBPUSH] 异常:', e?.message || e)
    return 0
  }
}
