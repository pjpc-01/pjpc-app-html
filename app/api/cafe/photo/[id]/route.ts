import { NextRequest, NextResponse } from 'next/server'
import { pbFetch, pbFetchRaw } from '@/lib/pb-fetch'
import { getAdminToken } from '@/lib/pb-admin-token'

/**
 * 咖啡馆菜单照片（2026-12-15）
 * cafe_menu 集合的 API rule 全是 null（只走服务端），所以图片也由这里代为读取。
 * 路径：/api/cafe/photo/<菜单记录 id>?v=<文件名>（v 只是换图后破缓存用）
 */
export async function GET(_request: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await ctx.params
    const rec = await pbFetch<any>(`/api/collections/cafe_menu/records/${encodeURIComponent(id)}`)
    const name = String(rec?.image || '')
    if (!name) return new NextResponse('not found', { status: 404 })
    const token = await getAdminToken()
    const r = await pbFetchRaw(`/api/files/cafe_menu/${rec.id}/${encodeURIComponent(name)}`, { token })
    if (!r.ok) return new NextResponse('not found', { status: 404 })
    const buf = await r.arrayBuffer()
    return new NextResponse(buf, {
      headers: {
        'Content-Type': r.headers.get('content-type') || 'image/jpeg',
        'Cache-Control': 'public, max-age=86400',
      },
    })
  } catch {
    return new NextResponse('not found', { status: 404 })
  }
}
