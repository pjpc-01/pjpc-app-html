import { NextResponse } from 'next/server'
import { webPushPublicKey } from '@/lib/web-push'

export const dynamic = 'force-dynamic'

/** 公开的 VAPID 公钥；订阅时浏览器需要它。 */
export async function GET() {
  return NextResponse.json({ success: true, publicKey: webPushPublicKey() })
}
