import { NextRequest, NextResponse } from 'next/server'
import { requireRoles } from '@/lib/api-auth'
import { getAdminToken } from '@/lib/pb-admin-token'
import { pbListAll } from '@/lib/pb-fetch'
import { activityDays, optionsFor } from '@/lib/activity-days'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

/**
 * GET /api/student/activities
 *
 * 学生端「我的活动」—— **只看不报名**（2026-12-07）。报名仍然由家长走 /parent/activities/[id]，
 * 因为报名要家长同意签名；学生端只展示活动内容，免得两边各报一条。
 * 跨天活动按 date–end_date 铺天（跟家长端同一个 activityDays 口径）。
 */
export async function GET(request: NextRequest) {
  const gate = await requireRoles(request, ['student'])
  if ('error' in gate) return gate.error

  const sid = String((gate.session as any).studentId || '')
  try {
    const token = await getAdminToken()
    const rows = await pbListAll<any>(
      'activities',
      'sort=-date&perPage=50&fields=id,title,date,end_date,start_time,end_time,center,category,description,image,photos',
      { token }
    )

    const today = new Date(Date.now() + 8 * 3600 * 1000).toISOString().slice(0, 10)
    const list = (rows || [])
      .filter((a: any) => String(a.end_date || a.date || '').slice(0, 10) >= today)
      .map((a: any) => ({
        id: a.id,
        title: a.title || '',
        date: String(a.date || '').slice(0, 10),
        endDate: String(a.end_date || '').slice(0, 10),
        startTime: a.start_time || '',
        endTime: a.end_time || '',
        center: a.center || 'all',
        category: a.category || '',
        description: a.description || '',
        posters: Array.isArray(a.image) ? a.image : (a.image ? [a.image] : []),
        photos: Array.isArray(a.photos) ? a.photos.filter(Boolean) : [],
        dayCount: activityDays(a.date, a.end_date).length,
      }))

    return NextResponse.json({ success: true, activities: list, studentId: sid })
  } catch (e: any) {
    return NextResponse.json({ success: false, error: String(e?.message || e) }, { status: 500 })
  }
}
