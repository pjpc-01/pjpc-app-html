"use client"

/**
 * 看板活动海报（假期营）—— 2026-12-07
 * 墙上那块屏没人操作，所以这里只放图 + 日期，不放按钮。
 *
 * 尺寸用 vh 卡死：看板是固定 1920×1080，海报要占满剩下的高度，
 * 但底部标题条要留位置，所以图片盒子 = 100vh - 170px，object-contain 不变形。
 */
export default function ActivityPosterDisplay({ activity }: { activity: any }) {
  if (!activity) return null

  const src = `/api/tv-board/activity-image?id=${encodeURIComponent(activity.id)}&f=${encodeURIComponent(activity.image)}`
  const d1 = activity.date ? String(activity.date).slice(5).replace("-", "/") : ""
  const d2 = activity.end_date && activity.end_date !== activity.date ? String(activity.end_date).slice(5).replace("-", "/") : ""
  const when = d1 && d2 ? `${d1} – ${d2}` : d1

  return (
    <div className="flex w-full flex-col items-center px-4 py-2">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={src}
        alt={activity.title}
        className="rounded-lg"
        style={{ width: "100%", height: "calc(100vh - 170px)", objectFit: "contain" }}
      />
      <div className="mt-2 flex w-full items-center justify-between gap-4">
        <p className="truncate text-2xl font-bold text-gray-800">{activity.title}</p>
        <p className="shrink-0 text-xl font-medium text-gray-500">
          {when}
          {activity.category ? ` · ${activity.category}` : ""}
        </p>
      </div>
    </div>
  )
}
