"use client"

import React, { useCallback, useEffect, useMemo, useState } from "react"
import { CalendarDays, Check, Clock, MapPin, X } from "lucide-react"
import { useParentChild } from "@/hooks/useParentChild"
import { ChildSwitcher } from "@/components/parent/ChildSwitcher"
import { useLanguage } from "@/contexts/language-context"

/**
 * 家长端「活动报名」（2026-12-06）
 *
 * 数据：/api/parent/activities（家长 token 读不到 activities 集合，走服务端代取）
 * 一个活动 + 当前孩子 = 一条报名。报了显示「待确认」，中心确认后变「已确认」（＝回执）。
 * 已确认的要取消得找中心；待确认的可以自己取消。
 */

type Activity = {
  id: string
  title: string
  date: string
  endDate?: string
  time: string
  center: string
  category: string
  description: string
}

type Reg = {
  id: string
  activityId: string
  studentId: string
  studentName: string
  status: string
  note: string
}

export default function ParentActivitiesPage() {
  const { kids, kid, select, multi, loading: kidsLoading } = useParentChild()
  const { t } = useLanguage()
  const [activities, setActivities] = useState<Activity[]>([])
  const [regs, setRegs] = useState<Reg[]>([])
  const [busy, setBusy] = useState(true)
  const [savingId, setSavingId] = useState("")
  const [msg, setMsg] = useState("")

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

  useEffect(() => {
    load()
  }, [load])

  const mineByActivity = useMemo(() => {
    const m: Record<string, Reg> = {}
    for (const r of regs) {
      if (kid && r.studentId === kid.id) m[r.activityId] = r
    }
    return m
  }, [regs, kid])

  async function signUp(a: Activity) {
    if (!kid) return
    setSavingId(a.id)
    setMsg("")
    try {
      const res = await fetch("/api/parent/activities", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ activityId: a.id, studentId: kid.id }),
      })
      const d = await res.json()
      if (d?.success) {
        setMsg(t("活动报名已提交，等中心确认"))
        await load()
      } else {
        setMsg(String(d?.error || t("报名失败")))
      }
    } catch {
      setMsg(t("报名失败"))
    } finally {
      setSavingId("")
    }
  }

  async function cancel(r: Reg) {
    if (!window.confirm(t("确认要取消这个报名吗？"))) return
    setSavingId(r.activityId)
    setMsg("")
    try {
      const res = await fetch(`/api/parent/activities?id=${encodeURIComponent(r.id)}`, { method: "DELETE" })
      const d = await res.json()
      if (d?.success) {
        setMsg(t("已取消报名"))
        await load()
      } else {
        setMsg(String(d?.error || t("取消失败")))
      }
    } catch {
      setMsg(t("取消失败"))
    } finally {
      setSavingId("")
    }
  }

  const fmt = (d: string) => {
    if (!d) return ""
    const [y, m, day] = d.split("-")
    return `${Number(m)}/${Number(day)} ${y}`
  }

  return (
    <div className="pb-8">
      <div className="pt-4 text-[17px] font-semibold text-neutral-900">{t("活动报名")}</div>
      <div className="mt-0.5 text-[12.5px] text-neutral-500">{t("挑好活动，给孩子报名")}</div>

      {multi && kid && <ChildSwitcher kids={kids} current={kid.id} onSelect={select} />}

      {msg && (
        <div className="mt-3 rounded-xl bg-neutral-900 px-3 py-2 text-[12.5px] text-white">{msg}</div>
      )}

      {busy || kidsLoading ? (
        <div className="mt-4 space-y-3">
          {Array.from({ length: 3 }).map((_, i) => (
            <div key={i} className="h-24 animate-pulse rounded-2xl bg-neutral-200/50" />
          ))}
        </div>
      ) : activities.length === 0 ? (
        <div className="mt-8 text-center text-[13px] text-neutral-500">{t("还没有可以报名的活动")}</div>
      ) : (
        <div className="mt-4 space-y-3">
          {activities.map((a) => {
            const mine = mineByActivity[a.id]
            const confirmed = mine?.status === "confirmed"
            const pending = mine?.status === "pending"
            return (
              <div key={a.id} className="rounded-2xl bg-white p-4 ring-1 ring-neutral-200/70">
                <div className="text-[15px] font-medium text-neutral-900">{a.title}</div>

                <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px] text-neutral-500">
                  <span className="inline-flex items-center gap-1">
                    <CalendarDays className="h-3.5 w-3.5" strokeWidth={1.7} />
                    {fmt(a.date)}{a.endDate && a.endDate !== a.date ? ` – ${fmt(a.endDate)}` : ""}
                  </span>
                  {a.time && (
                    <span className="inline-flex items-center gap-1">
                      <Clock className="h-3.5 w-3.5" strokeWidth={1.7} />
                      {a.time}
                    </span>
                  )}
                  {a.center && a.center !== "all" && (
                    <span className="inline-flex items-center gap-1">
                      <MapPin className="h-3.5 w-3.5" strokeWidth={1.7} />
                      {a.center}
                    </span>
                  )}
                </div>

                {a.description && (
                  <div className="mt-2 text-[12.5px] leading-relaxed text-neutral-600">{a.description}</div>
                )}

                <div className="mt-3 flex items-center justify-between">
                  {confirmed ? (
                    <span className="inline-flex items-center gap-1 text-[12.5px] font-medium text-emerald-700">
                      <Check className="h-4 w-4" strokeWidth={2} />
                      {t("已确认（回执已出）")}
                    </span>
                  ) : pending ? (
                    <span className="text-[12.5px] text-amber-600">{t("待确认")}</span>
                  ) : (
                    <span className="text-[12.5px] text-neutral-400">{t("还没报名")}</span>
                  )}

                  {confirmed ? (
                    <span className="text-[12px] text-neutral-400">{t("要取消找中心")}</span>
                  ) : pending ? (
                    <button
                      type="button"
                      onClick={() => cancel(mine)}
                      disabled={savingId === a.id}
                      className="inline-flex items-center gap-1 rounded-full bg-neutral-100 px-3 py-1.5 text-[12.5px] text-neutral-700 active:bg-neutral-200 disabled:opacity-50"
                    >
                      <X className="h-3.5 w-3.5" strokeWidth={2} />
                      {t("取消报名")}
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => signUp(a)}
                      disabled={!kid || savingId === a.id}
                      className="rounded-full bg-neutral-900 px-4 py-1.5 text-[12.5px] font-medium text-white active:bg-neutral-800 disabled:opacity-50"
                    >
                      {savingId === a.id ? t("提交中") : t("报名")}
                    </button>
                  )}
                </div>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
