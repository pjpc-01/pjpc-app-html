"use client"

import { useEffect, useState } from "react"
import { AlertCircle, ChevronDown, Image as ImageIcon } from "lucide-react"
import { useLanguage } from "@/contexts/language-context"

/**
 * 我的活动（2026-12-07，学生端只读）
 *
 * 报名是家长的事（要家长同意签名），学生端只展示：活动名、日期、地点时间、说明、海报、相册。
 * 点一条展开详情，不跳页——学生端页面少一页少一跳转。
 */

type Act = {
  id: string
  title: string
  date: string
  endDate: string
  startTime: string
  endTime: string
  center: string
  category: string
  description: string
  posters: string[]
  photos: string[]
  dayCount: number
}

const f = (v: string) => (v ? `${v.slice(8, 10)}/${v.slice(5, 7)}/${v.slice(0, 4)}` : "")
const weekday = (v: string, lang?: string) => {
  if (!v) return ""
  const names = ["日", "一", "二", "三", "四", "五", "六"]
  const d = new Date(`${v.slice(0, 10)}T00:00:00+08:00`)
  if (Number.isNaN(d.getTime())) return ""
  if (lang === "en") return d.toLocaleDateString("en-US", { weekday: "long", timeZone: "Asia/Kuala_Lumpur" })
  return `星期${names[d.getDay()]}`
}
const fileUrl = (coll: string, recId: string, name: string, thumb?: string) =>
  `/api/pocketbase-proxy/api/files/${coll}/${recId}/${encodeURIComponent(name)}${thumb ? `?thumb=${thumb}` : ""}`

export default function MyActivitiesPage() {
  const { t, language } = useLanguage()
  const [rows, setRows] = useState<Act[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState("")
  const [openId, setOpenId] = useState("")

  useEffect(() => {
    let alive = true
    setLoading(true)
    fetch("/api/student/activities", { cache: "no-store" })
      .then((r) => r.json())
      .then((d) => {
        if (!alive) return
        if (!d?.success) { setError(String(d?.error || t("加载失败"))); return }
        setRows(Array.isArray(d.activities) ? d.activities : [])
      })
      .catch(() => alive && setError(t("加载失败")))
      .finally(() => alive && setLoading(false))
    return () => { alive = false }
  }, [t])

  return (
    <div className="pb-8">
      <div className="pt-3 text-[17px] font-semibold text-neutral-900">{t("我的活动")}</div>
      <div className="mt-0.5 text-[12.5px] text-neutral-500">{t("假期营、出游、特别活动；报名由家长在家长端处理")}</div>

      {loading ? (
        <div className="mt-4 space-y-3">
          {[1, 2].map((i) => <div key={i} className="h-20 animate-pulse rounded-2xl bg-neutral-200/50" />)}
        </div>
      ) : error ? (
        <div className="mt-6 rounded-2xl bg-white p-4 text-center text-[13px] text-neutral-500 ring-1 ring-neutral-200/70">
          <p className="flex items-center justify-center gap-1.5"><AlertCircle className="h-4 w-4" />{error}</p>
        </div>
      ) : rows.length === 0 ? (
        <div className="py-12 text-center text-[13px] text-neutral-400">{t("最近没有活动")}</div>
      ) : (
        <div className="mt-2 divide-y divide-neutral-100">
          {rows.map((a) => {
            const open = openId === a.id
            const span = a.endDate && a.endDate !== a.date ? `${f(a.date)} – ${f(a.endDate)}` : f(a.date)
            return (
              <div key={a.id} className="py-3">
                <button type="button" onClick={() => setOpenId(open ? "" : a.id)} className="flex w-full items-start gap-3 text-left">
                  {a.posters.length > 0 ? (
                    <img
                      src={fileUrl("activities", a.id, a.posters[0], "240x240")}
                      alt=""
                      className="h-14 w-14 shrink-0 rounded-xl object-cover"
                    />
                  ) : (
                    <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl bg-neutral-100 text-neutral-300">
                      <ImageIcon className="h-5 w-5" />
                    </div>
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-[14px] font-medium text-neutral-900">{a.title}</div>
                    <div className="mt-0.5 text-[11.5px] text-neutral-500">
                      {span}{weekday(a.date, language) ? ` · ${weekday(a.date, language)}` : ""}
                      {a.dayCount > 1 ? ` · ${a.dayCount} ${t("天")}` : ""}
                    </div>
                    <div className="mt-0.5 text-[11.5px] text-neutral-400">
                      {a.startTime ? `${a.startTime}${a.endTime ? `–${a.endTime}` : ""}` : t("全天")}
                      {a.category ? ` · ${t(a.category)}` : ""}
                    </div>
                  </div>
                  <ChevronDown className={"mt-1 h-4 w-4 shrink-0 text-neutral-300 transition-transform " + (open ? "rotate-180" : "")} />
                </button>

                {open && (
                  <div className="mt-2 rounded-2xl bg-white p-3 ring-1 ring-neutral-200/70">
                    {a.description ? (
                      <p className="whitespace-pre-wrap text-[12.5px] leading-relaxed text-neutral-600">{a.description}</p>
                    ) : (
                      <p className="text-[12px] text-neutral-400">{t("没有更多说明")}</p>
                    )}
                    {a.photos.length > 0 && (
                      <div className="mt-2 grid grid-cols-3 gap-1.5">
                        {a.photos.slice(0, 9).map((p) => (
                          <img key={p} src={fileUrl("activities", a.id, p, "240x240")} alt="" className="aspect-square w-full rounded-lg object-cover" />
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
