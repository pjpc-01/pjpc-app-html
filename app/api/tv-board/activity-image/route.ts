import { NextRequest, NextResponse } from 'next/server'
import { PB_URL } from '@/lib/pb-fetch'

export const dynamic = 'force-dynamic'

/**
 * 看板活动海报转出（2026-12-07）
 * GET /api/tv-board/activity-image?id=<活动id>&f=<文件名>
 *
 * 为什么要有它：墙上的看板没人登录，不能走 /api/pocketbase-proxy（要登录态）；
 * 而 PB 在 8090 只对内网开。这里只允许取 activities 集合的图片，白名单兜住，不外泄别的文件。
 */
export async function GET(request: NextRequest) {
  const id = String(request.nextUrl.searchParams.get('id') || '').trim()
  const file = String(request.nextUrl.searchParams.get('f') || '').trim()
  if (!id || !file) return NextResponse.json({ error: '缺参数' }, { status: 400 })
  // 只认 activities 的文件名格式，挡住 ../ 之类
  if (!/^[A-Za-z0-9._-]+$/.test(file) || file.includes('..')) {
    return NextResponse.json({ error: '文件名不合法' }, { status: 400 })
  }
  if (!/^[A-Za-z0-9]+$/.test(id)) return NextResponse.json({ error: 'id 不合法' }, { status: 400 })

  const res = await fetch(`${PB_URL}/api/files/activities/${id}/${file}`, { cache: 'no-store' })
  if (!res.ok) return NextResponse.json({ error: '取图失败' }, { status: res.status })

  const buf = await res.arrayBuffer()
  return new NextResponse(buf, {
    status: 200,
    headers: {
      'Content-Type': res.headers.get('content-type') || 'image/jpeg',
      'Cache-Control': 'public, max-age=300',
    },
  })
}
