"use client"

function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4)
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/")
  const raw = atob(base64)
  const out = new Uint8Array(raw.length)
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i)
  return out
}

export function isIosNotInstalled(): boolean {
  if (typeof window === "undefined") return false
  const ios = /iphone|ipad|ipod/i.test(navigator.userAgent)
  const standalone =
    window.matchMedia("(display-mode: standalone)").matches ||
    (navigator as any).standalone === true
  return ios && !standalone
}

export function webPushSupported(): boolean {
  if (typeof window === "undefined") return false
  return "serviceWorker" in navigator && "PushManager" in window && "Notification" in window
}

/** 开启 Web Push：要权限 → 订阅 → 存到服务器。返回 null 表示成功，否则是给用户看的错误。 */
export async function enableWebPush(): Promise<string | null> {
  if (isIosNotInstalled()) return "iphone_install"
  if (!webPushSupported()) return "unsupported"
  try {
    const perm = Notification.permission === "granted"
      ? "granted"
      : await Notification.requestPermission()
    if (perm !== "granted") return "denied"

    const reg = await navigator.serviceWorker.ready
    const keyRes = await fetch("/api/push/key", { cache: "no-store" })
    const keyData = await keyRes.json().catch(() => null)
    const publicKey = String(keyData?.publicKey || "")
    if (!publicKey) return "not_configured"

    let sub = await reg.pushManager.getSubscription()
    if (!sub) {
      sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(publicKey) as any,
      })
    }
    const res = await fetch("/api/push/subscribe", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ subscription: sub.toJSON() }),
    })
    const d = await res.json().catch(() => null)
    if (!res.ok || !d?.success) return String(d?.error || "subscribe_failed")
    return null
  } catch (e: any) {
    return String(e?.message || e || "failed")
  }
}

export async function hasWebPushSubscription(): Promise<boolean> {
  if (!webPushSupported()) return false
  try {
    const reg = await navigator.serviceWorker.ready
    const sub = await reg.pushManager.getSubscription()
    return !!sub && Notification.permission === "granted"
  } catch {
    return false
  }
}
