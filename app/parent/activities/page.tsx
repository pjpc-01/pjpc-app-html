"use client"

import React, { useCallback, useEffect, useMemo, useState } from "react"
import Link from "next/link"
import { CalendarDays, Check, ChevronRight, Clock, Images, MapPin } from "lucide-react"
import { useParentChild } from "@/hooks/useParentChild"
import { ChildSwitcher } from "@/components/parent/ChildSwitcher"
import { useLanguage } from "@/contexts/language-context"

/**
 * 家长端「活动报名」列表（2026-12-06 建，2026-12-07 改成点进去看详情）
 *
 * 列表只做导航：海报缩略图 + 标题 + 日期时间 + 报名状态，点一条进 /parent/activities/[id]。
 * 详情页才做 description、相册、按天选档（全天/半天/午餐/缺席）与同意。
 */

type Activity = {
  id: string
  title: string
  date: string
  endDate?: string
  time?: string
  startTime?: string
  endTime?: string
  center: string
  category: string
  description: string
  photos?: string[]
  poster?: string
}

type Reg = {
  id: string
  activityId: string
  studentId: string
  studentName: string
  status: string
}

export default function ParentActivitiesPage() {
  const { kids, kid, select, multi, loading: kidsLoading } = useParentChild()
  const { t } = useLanguage()
  const [activities, setActivities] = useState<Activity[]>([])
  const [regs, setRegs] = useState<Reg[]>([])
  const [busy, setBusy] = useState(true)

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/parent/activities", { cache: "no-store" })
      const d = await res.json()
      setActivities(Array.isArray(d?.activities) ? d.activities : [])
      setRegs(Array.isArray(d?.registrations) ? d.registrations : [])
    } catch {
      setActivities([])
      setRegs([])
    } finally {
      setBusy(false)
    }
  }, [])

  useEffect(() => { load() }, [load])

  const mineByActivity = useMemo(() => {
    const m: Record<string, Reg> = {}
    for (const r of regs) {
      if (kid && r.studentId === kid.id) m[r.activityId] = r
    }
    return m
  }, [regs, kid])

  const fmt = (d: string) => {
    if (!d) return ""
    const [, m, day] = d.split("-")
    return `${Number(m)}/${Number(day)}`
  }

  const photoUrl = (id: string, f: string, thumb?: number) =>
    `/api/pocketbase-proxy/api/files/activities/${id}/${encodeURIComponent(f)}` + (thumb ? `?thumb=${thumb}x${thumb}` : "")

  return (
    <div className="pb-8">
      <div className="pt-4 text-[17px] font-semibold text-neutral-900">{t("活动报名")}</div>
      <div className="mt-0.5 text-[12.5px] text-neutral-500">{t("挑好活动，给孩子报名")}</div>

      {multi && kid && <ChildSwitcher kids={kids} current={kid.id} onSelect={select} />}

      {busy || kidsLoading ? (
        <div className="mt-4 space-y-3">
          {[1, 2, 3].map((i) => <div key={i} className="h-20 animate-pulse rounded-2xl bg-neutral-200/50" />)}
        </div>
      ) : activities.length === 0 ? (
        <div className="mt-8 text-center text-[13px] text-neutral-500">{t("还没有可以报名的活动")}</div>
      ) : (
        <div className="mt-4 space-y-2.5">
          {activities.map((a) => {
            const mine = mineByActivity[a.id]
            const confirmed = mine?.status === "confirmed"
            const pending = mine?.status === "pending"
            return (
              <Link
                key={a.id}
                href={`/parent/activities/${a.id}`}
                className="flex items-center gap-3 rounded-2xl bg-white p-3 ring-1 ring-neutral-200/70 active:bg-neutral-50"
              >
                {a.poster ? (
                  <img
                    src={photoUrl(a.id, a.poster, 240)}
                    alt=""
                    loading="lazy"
                    className="h-16 w-16 shrink-0 rounded-xl object-cover ring-1 ring-neutral-200/70"
                  />
                ) : (
                  <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-xl bg-neutral-100">
                    <Images className="h-5 w-5 text-neutral-400" strokeWidth={1.6} />
                  </div>
                )}

                <div className="min-w-0 flex-1">
                  <div className="truncate text-[14.5px] font-medium text-neutral-900">{a.title}</div>

                  <div className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[11.5px] text-neutral-500">
                    <span className="inline-flex items-center gap-1">
                      <CalendarDays className="h-3 w-3" strokeWidth={1.7} />
                      {fmt(a.date)}
                      {a.endDate && a.endDate !== a.date ? `–${fmt(a.endDate)}` : ""}
                    </span>
                    {(a.startTime || a.time) && (
                      <span className="inline-flex items-center gap-1">
                        <Clock className="h-3 w-3" strokeWidth={1.7} />
                        {a.startTime ? `${a.startTime}${a.endTime ? "–" + a.endTime : ""}` : a.time}
                      </span>
                    )}
                    {a.center && a.center !== "all" && (
                      <span className="inline-flex items-center gap-1">
                        <MapPin className="h-3 w-3" strokeWidth={1.7} />
                        {a.center}
                      </span>
                    )}
                  </div>

                  <div className="mt-1.5 text-[11.5px]">
                    {confirmed ? (
                      <span className="inline-flex items-center gap-1 font-medium text-emerald-700">
                        <Check className="h-3.5 w-3.5" strokeWidth={2} />{t("已确认（回执已出）")}
                      </span>
                    ) : pending ? (
                      <span className="text-amber-600">{t("待确认")}</span>
                    ) : (
                      <span className="text-neutral-400">{t("还没报名 · 点开看详情")}</span>
                    )}
                  </div>
                </div>

                <ChevronRight className="h-4 w-4 shrink-0 text-neutral-300" strokeWidth={2} />
              </Link>
            )
          })}
        </div>
      )}

      {kids.length > 0 && !kid && !kidsLoading && (
        <div className="mt-4 text-center text-[12.5px] text-neutral-500">{t("先选一个孩子")}</div>
      )}
    </div>
  )
}
