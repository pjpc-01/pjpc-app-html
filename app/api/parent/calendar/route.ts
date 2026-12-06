import { NextRequest, NextResponse } from 'next/server'
import { requireRoles } from '@/lib/api-auth'
import { getAdminToken } from '@/lib/pb-admin-token'
import { pbFetchRaw } from '@/lib/pb-fetch'
import { activityByDay } from '@/lib/activity-window'

/**
 * GET /api/parent/calendar
 *
 * 家长端日历的数据出口。
 * 为什么要服务端代取：public_holidays / activities 两个集合的读取规则只开给管理员，
 * 家长 token 直接查是 403（2026-12-05 实测），页面就会永远显示「还没有排期」。
 * 这里用管理员 token 取，只回「日期 + 名称 + 类型」三样，不带任何内部字段。
 */
export async function GET(request: NextRequest) {
  const gate = await requireRoles(request, ['parent'])
  if ('error' in gate) return gate.error

  try {
    const token = await getAdminToken()
    const today = new Date(Date.now() + 8 * 3600 * 1000).toISOString().slice(0, 10)
    const from = new Date(Date.now() + 8 * 3600 * 1000 - 30 * 86400_000).toISOString().slice(0, 10)

    const holidaysRes = await pbFetchRaw(
      `/api/collections/public_holidays/records?perPage=300&sort=date&filter=${encodeURIComponent(
        `date>="${from}"`
      )}`,
      { token }
    )
    // 跨天活动（假期营）要从 end_date 也能捞到，否则区间开头在 from 之前的记录会漏
    const actsRes = await pbFetchRaw(
      `/api/collections/activities/records?perPage=100&sort=-date&filter=${encodeURIComponent(
        `(date>="${from}" || end_date>="${from}")`
      )}`,
      { token }
    )

    const holidays = holidaysRes.ok ? (await holidaysRes.json())?.items || [] : []
    const acts = actsRes.ok ? (await actsRes.json())?.items || [] : []

    // kind 分三种，前端图例要用：public=公共假期 / school=学校假期 / activity=活动
    const rows = [
      ...holidays.map((x: any) => ({
        date: String(x.date || '').slice(0, 10),
        title: String(x.name || ''),
        kind:
          String(x.type || '') === 'school' ? 'school'
          : String(x.type || '') === 'closure' ? 'closure'
          : 'public',
      })),
      // 跨天活动铺到每一天（12/07–12/18 就是 12 个点），只按 date 放会只剩第一天
      ...Object.entries(activityByDay(acts)).flatMap(([date, list]) =>
        (list || []).map((x: any) => ({
          date,
          title: String(x.title || ''),
          kind: 'activity' as const,
        }))
      ),
    ]
      .filter((r) => r.date && r.title && r.date >= today)
      .sort((a, b) => (a.date < b.date ? -1 : 1))

    return NextResponse.json({ success: true, rows })
  } catch (e: any) {
    return NextResponse.json({ success: false, error: String(e?.message || e) }, { status: 500 })
  }
}
