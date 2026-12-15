"use client"

import React, { useCallback, useEffect, useMemo, useState } from "react"
import Link from "next/link"
import { useParams, useRouter } from "next/navigation"
import { ArrowLeft, CalendarDays, Check, Clock, Images, MapPin, X } from "lucide-react"
import { useParentChild } from "@/hooks/useParentChild"
import { useLanguage } from "@/contexts/language-context"
import { DAY_MODES, modeLabel } from "@/lib/activity-days"

/**
 * 家长端「活动详情 + 按天报名」（2026-12-07）
 *
 * 老板要求：列表点得进去看详情（description、海报、相册、时间地点），
 * 报名不是一句「参加」—— 一天一档：全天/半天、含不含午餐、缺席，再加家长同意。
 * 档位定义在 lib/activity-days.ts（跟后台名单同一份）。
 */

type Activity = {
  id: string
  title: string
  date: string
  endDate?: string
  time?: string
  startTime?: string
  endTime?: string
  center?: string
  category?: string
  description?: string
  photos?: string[]
  posters?: string[]
  dayList?: string[]
  regEnabled?: boolean
  regOptions?: string[]
  regDeadline?: string
  regOpen?: boolean
  regInstructions?: string
}

type Reg = {
  id: string
  activityId: string
  studentId: string
  studentName: string
  parentName: string
  parentPhone: string
  status: string
  note: string
  consent: boolean
  days: { date: string; mode: string }[]
}

const WEEK_ZH = ["星期日", "星期一", "星期二", "星期三", "星期四", "星期五", "星期六"]

function weekdayZh(ymd: string) {
  const [y, m, d] = ymd.split("-").map(Number)
  if (!y || !m || !d) return ""
  return WEEK_ZH[new Date(Date.UTC(y, m - 1, d)).getUTCDay()] || ""
}

function fmtDate(ymd: string) {
  if (!ymd) return ""
  const [, m, d] = ymd.split("-")
  return `${Number(m)}/${Number(d)}`
}

export default function ParentActivityDetailPage() {
  const params = useParams<{ id: string }>()
  const id = String(params?.id || "")
  const router = useRouter()
  const { kids, kid, multi, loading: kidsLoading } = useParentChild()
  const { t } = useLanguage()

  const [act, setAct] = useState<Activity | null>(null)
  const [regs, setRegs] = useState<Reg[]>([])
  const [busy, setBusy] = useState(true)
  const [err, setErr] = useState("")
  const [viewer, setViewer] = useState<number | null>(null)

  const [modes, setModes] = useState<Record<string, string>>({})
  const [parentName, setParentName] = useState("")
  const [parentPhone, setParentPhone] = useState("")
  const [note, setNote] = useState("")
  const [consent, setConsent] = useState(false)
  const [saving, setSaving] = useState(false)
  const [msg, setMsg] = useState("")
  const [editing, setEditing] = useState(false)

  const load = useCallback(async () => {
    if (!id) return
    setBusy(true)
    setErr("")
    try {
      const res = await fetch(`/api/parent/activities?id=${encodeURIComponent(id)}`, { cache: "no-store" })
      const d = await res.json()
      if (!d?.success) { setErr(String(d?.error || t("加载失败"))); return }
      setAct((d.activities || [])[0] || null)
      setRegs(Array.isArray(d.registrations) ? d.registrations : [])
    } catch {
      setErr(t("加载失败"))
    } finally {
      setBusy(false)
    }
  }, [id, t])

  useEffect(() => { load() }, [load])

  const mine: Reg | undefined = useMemo(
    () => regs.find((r) => r.activityId === id && kid && r.studentId === kid.id),
    [regs, id, kid]
  )

  const dayList = act?.dayList || []

  // 打开页面 / 换孩子：把表单预填成当前那条报名（没有就全默认「全天参加活动」）
  useEffect(() => {
    if (!act) return
    const opts = act.regOptions?.length ? act.regOptions : DAY_MODES.map((m) => m.key)
    const base: Record<string, string> = {}
    for (const d of dayList) {
      const hit = mine?.days?.find((x) => x.date === d)
      base[d] = hit?.mode || opts[0]
    }
    setModes(base)
    setParentName(mine?.parentName || "")
    setParentPhone(mine?.parentPhone || "")
    setNote(mine?.note || "")
    setConsent(!!mine?.consent)
    setEditing(false)
    setMsg("")
  }, [act, mine, kid?.id]) // eslint-disable-line react-hooks/exhaustive-deps

  async function submit() {
    if (!act || !kid) return
    if (!consent) { setMsg(t("要勾选同意才能报名")); return }
    setSaving(true); setMsg("")
    try {
      const res = await fetch("/api/parent/activities", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          activityId: act.id,
          studentId: kid.id,
          days: dayList.map((d) => ({ date: d, mode: modes[d] || (act.regOptions?.[0] || "full_programme") })),
          consent,
          parentName,
          parentPhone,
          note,
        }),
      })
      const d = await res.json()
      if (d?.success) {
        setMsg(d?.updated ? t("已更新你的选择") : t("活动报名已提交，等中心确认"))
        setEditing(false)
        await load()
      } else {
        setMsg(String(d?.error || t("报名失败")))
      }
    } catch {
      setMsg(t("报名失败"))
    } finally {
      setSaving(false)
    }
  }

  async function cancel() {
    if (!mine) return
    if (!window.confirm(t("确认要取消这个报名吗？"))) return
    setSaving(true); setMsg("")
    try {
      const res = await fetch(`/api/parent/activities?id=${encodeURIComponent(mine.id)}`, { method: "DELETE" })
      const d = await res.json()
      if (d?.success) { setMsg(t("已取消报名")); await load() } else { setMsg(String(d?.error || t("取消失败"))) }
    } catch {
      setMsg(t("取消失败"))
    } finally {
      setSaving(false)
    }
  }

  const photoUrl = (aid: string, f: string, thumb?: number) =>
    `/api/pocketbase-proxy/api/files/activities/${aid}/${encodeURIComponent(f)}` + (thumb ? `?thumb=${thumb}x${thumb}` : "")

  const confirmed = mine?.status === "confirmed"
  const pending = mine?.status === "pending"
  const showForm = !confirmed && (!pending || editing)

  if (busy || kidsLoading) {
    return (
      <div className="pb-8">
        <div className="mt-3 h-40 animate-pulse rounded-2xl bg-neutral-200/50" />
        <div className="mt-3 h-24 animate-pulse rounded-2xl bg-neutral-200/50" />
      </div>
    )
  }

  if (err || !act) {
    return (
      <div className="pb-8">
        <div className="mt-6 rounded-2xl bg-white p-4 text-center text-[13px] text-neutral-500 ring-1 ring-neutral-200/70">{err || t("找不到这个活动")}</div>
        <Link href="/parent/activities" className="mt-3 block text-center text-[12.5px] text-neutral-500">{t("返回活动列表")}</Link>
      </div>
    )
  }

  return (
    <div className="pb-24">
      <button type="button" onClick={() => router.back()} className="mt-2 inline-flex items-center gap-1 text-[12.5px] text-neutral-500">
        <ArrowLeft className="h-3.5 w-3.5" />{t("返回")}
      </button>

      {/* 海报 */}
      {!!act.posters?.length && (
        <div className="mt-2 flex gap-2 overflow-x-auto pb-1">
          {act.posters.map((f, i) => (
            <button key={f} type="button" onClick={() => setViewer(i)} className="shrink-0">
              <img
                src={photoUrl(act.id, f)}
                alt=""
                className="h-40 w-[260px] rounded-2xl object-cover ring-1 ring-neutral-200/70"
              />
            </button>
          ))}
        </div>
      )}

      <div className="mt-3 text-[19px] font-semibold leading-tight text-neutral-900">{act.title}</div>

      <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[12.5px] text-neutral-500">
        <span className="inline-flex items-center gap-1">
          <CalendarDays className="h-3.5 w-3.5" strokeWidth={1.7} />
          {fmtDate(act.date)}
          {act.endDate && act.endDate !== act.date ? ` – ${fmtDate(act.endDate)}` : ""}
          {act.date ? ` ${weekdayZh(act.date)}` : ""}
        </span>
        {(act.startTime || act.time) && (
          <span className="inline-flex items-center gap-1">
            <Clock className="h-3.5 w-3.5" strokeWidth={1.7} />
            {act.startTime ? `${act.startTime}${act.endTime ? "–" + act.endTime : ""}` : act.time}
          </span>
        )}
        {act.center && act.center !== "all" && (
          <span className="inline-flex items-center gap-1">
            <MapPin className="h-3.5 w-3.5" strokeWidth={1.7} />
            {act.center}
          </span>
        )}
        {act.category && <span className="rounded-full bg-neutral-100 px-2 py-0.5 text-[11px] text-neutral-600">{act.category}</span>}
      </div>

      {act.description && (
        <div className="mt-3 whitespace-pre-wrap rounded-2xl bg-white p-4 text-[13px] leading-relaxed text-neutral-700 ring-1 ring-neutral-200/70">
          {act.description}
        </div>
      )}

      {/* 相册 */}
      {!!act.photos?.length && (
        <div className="mt-4">
          <div className="mb-1.5 flex items-center justify-between text-[11.5px] text-neutral-400">
            <span className="inline-flex items-center gap-1"><Images className="h-3.5 w-3.5" strokeWidth={1.7} />{t("活动照片")}</span>
            <span>{act.photos.length} {t("张")}</span>
          </div>
          <div className="flex gap-1.5 overflow-x-auto pb-1">
            {act.photos.map((f, i) => (
              <button key={f} type="button" onClick={() => setViewer(i)} className="shrink-0">
                <img src={photoUrl(act.id, f, 240)} alt="" loading="lazy" className="h-20 w-20 rounded-xl object-cover ring-1 ring-neutral-200/70" />
              </button>
            ))}
          </div>
        </div>
      )}

      {/* 报名 */}
      <div className="mt-5 text-[15px] font-semibold text-neutral-900">{t("报名")}</div>
      {act.regInstructions && (
        <div className="mt-1 whitespace-pre-wrap text-[12px] leading-relaxed text-neutral-500">{act.regInstructions}</div>
      )}
      {act.regDeadline && (
        <div className="mt-1 text-[11.5px] text-neutral-400">{t("报名截止")}{t("：")}{act.regDeadline}</div>
      )}
      {multi && kids.length > 1 && (
        <div className="mt-1 text-[11.5px] text-neutral-400">
          {t("正在为")} {kid?.name || "—"} {t("报名")}{t("（")}{t("换孩子在顶部「我的」里切换")}{t("）")}
        </div>
      )}

      {confirmed && !editing ? (
        <div className="mt-2 rounded-2xl bg-white p-4 ring-1 ring-emerald-200/80">
          <div className="inline-flex items-center gap-1.5 text-[13px] font-medium text-emerald-700">
            <Check className="h-4 w-4" strokeWidth={2} />{t("已确认（回执已出）")}
          </div>
          <DaySummary days={mine?.days || []} t={t} />
          <div className="mt-2 text-[11.5px] text-neutral-400">{t("要改要取消，找中心")}</div>
        </div>
      ) : pending && !editing ? (
        <div className="mt-2 rounded-2xl bg-white p-4 ring-1 ring-amber-200/80">
          <div className="text-[13px] font-medium text-amber-700">{t("待确认")}</div>
          <DaySummary days={mine?.days || []} t={t} />
          <div className="mt-3 flex gap-2">
            <button type="button" onClick={() => setEditing(true)} className="rounded-full bg-neutral-900 px-4 py-1.5 text-[12.5px] font-medium text-white">
              {t("改我的选择")}
            </button>
            <button type="button" onClick={cancel} disabled={saving} className="inline-flex items-center gap-1 rounded-full bg-neutral-100 px-3 py-1.5 text-[12.5px] text-neutral-700 disabled:opacity-50">
              <X className="h-3.5 w-3.5" strokeWidth={2} />{t("取消报名")}
            </button>
          </div>
        </div>
      ) : showForm && act.regOpen === false ? (
        <div className="mt-2 rounded-2xl bg-white p-4 text-[13px] text-neutral-500 ring-1 ring-neutral-200/70">
          {t("这个活动的报名已经截止了")}
        </div>
      ) : showForm ? (
        <div className="mt-2 rounded-2xl bg-white p-4 ring-1 ring-neutral-200/70">
          <div className="text-[12.5px] text-neutral-500">{t("每天选一档")}</div>

          {/* 一键全选：10 天的营以前要一天一天点 10 次 */}
          {dayList.length > 1 && (
            <div className="mt-2 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => {
                  const mode = act.regOptions?.[0] || "full_programme"
                  const next: Record<string, string> = {}
                  for (const d of dayList) next[d] = mode
                  setModes(next)
                }}
                className="inline-flex h-9 items-center rounded-full bg-neutral-900 px-3.5 text-[12.5px] text-white"
              >
                {t("全部全天参加")}
              </button>
              <button
                type="button"
                onClick={() => {
                  const next: Record<string, string> = {}
                  for (const d of dayList) next[d] = "absent"
                  setModes(next)
                }}
                className="inline-flex h-9 items-center rounded-full bg-white px-3.5 text-[12.5px] text-neutral-700 ring-1 ring-neutral-200"
              >
                {t("全部不参加")}
              </button>
              <span className="self-center text-[11.5px] text-neutral-400">{t("点一次全套用，之后还能单天改")}</span>
            </div>
          )}

          <div className="mt-2 divide-y divide-neutral-100">
            {dayList.map((d) => (
              <div key={d} className="py-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-[13px] font-medium text-neutral-900">
                    {fmtDate(d)} <span className="text-[11.5px] font-normal text-neutral-400">{weekdayZh(d)}</span>
                  </span>
                </div>
                <div className="mt-2 flex flex-wrap gap-2">
                  {DAY_MODES.filter((m) => !act.regOptions?.length || act.regOptions.includes(m.key)).map((m) => {
                    const on = (modes[d] || (act.regOptions?.[0] || "full_programme")) === m.key
                    return (
                      <button
                        key={m.key}
                        type="button"
                        onClick={() => setModes((prev) => ({ ...prev, [d]: m.key }))}
                        className={
                          "inline-flex h-10 items-center rounded-full px-3.5 text-[12.5px] " +
                          (on ? "bg-neutral-900 text-white" : "bg-white text-neutral-600 ring-1 ring-neutral-200")
                        }
                      >
                        {t(m.zh)}
                      </button>
                    )
                  })}
                </div>
              </div>
            ))}
          </div>

          <div className="mt-3 grid grid-cols-2 gap-2.5">
            <input
              value={parentName}
              onChange={(e) => setParentName(e.target.value)}
              placeholder={t("家长姓名")}
              className="h-10 w-full rounded-xl bg-neutral-50 px-3 text-[13px] text-neutral-900 ring-1 ring-neutral-200 placeholder:text-neutral-400 focus:outline-none"
            />
            <input
              value={parentPhone}
              onChange={(e) => setParentPhone(e.target.value)}
              placeholder={t("联络电话")}
              className="h-10 w-full rounded-xl bg-neutral-50 px-3 text-[13px] text-neutral-900 ring-1 ring-neutral-200 placeholder:text-neutral-400 focus:outline-none"
            />
          </div>

          <input
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder={t("备注（过敏、接送安排等）")}
            className="mt-2.5 h-10 w-full rounded-xl bg-neutral-50 px-3 text-[13px] text-neutral-900 ring-1 ring-neutral-200 placeholder:text-neutral-400 focus:outline-none"
          />

          <label className="mt-3 flex items-start gap-2 text-[12.5px] leading-relaxed text-neutral-600">
            <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{t("我同意孩子参加上述活动，并已确认每天的安排")}</span>
          </label>

          <div className="mt-3 flex items-center gap-3">
            <button
              type="button"
              onClick={submit}
              disabled={saving}
              className="rounded-full bg-neutral-900 px-4 py-2 text-[12.5px] font-medium text-white disabled:opacity-50"
            >
              {saving ? t("提交中") : pending ? t("保存修改") : t("提交报名")}
            </button>
            {pending && (
              <button type="button" onClick={() => setEditing(false)} className="text-[12.5px] text-neutral-500">
                {t("不改了")}
              </button>
            )}
          </div>
        </div>
      ) : null}

      {msg && <div className="mt-3 rounded-xl bg-neutral-900 px-3 py-2 text-[12.5px] text-white">{msg}</div>}

      {/* 图片放大 */}
      {viewer !== null && (() => {
        const list = [...(act.posters || []), ...(act.photos || [])]
        const cur = list[viewer]
        if (!cur) return null
        return (
          <div className="fixed inset-0 z-[60] flex flex-col bg-black" onClick={() => setViewer(null)}>
            <div className="flex items-center justify-between px-4 pt-4 text-white/80">
              <span className="text-[12px]">{viewer + 1} / {list.length}</span>
              <button type="button" onClick={() => setViewer(null)} className="p-1"><X className="h-5 w-5" /></button>
            </div>
            <div className="flex flex-1 items-center justify-center p-2" onClick={(e) => e.stopPropagation()}>
              <img src={photoUrl(act.id, cur, 1400)} alt="" className="max-h-full max-w-full object-contain" />
            </div>
            <div className="flex items-center justify-between px-4 pb-6" onClick={(e) => e.stopPropagation()}>
              <button type="button" disabled={viewer === 0} onClick={() => setViewer(Math.max(0, viewer - 1))} className="rounded-full bg-white/10 px-4 py-2 text-[13px] text-white disabled:opacity-30">{t("上一张")}</button>
              <button type="button" disabled={viewer >= list.length - 1} onClick={() => setViewer(Math.min(list.length - 1, viewer + 1))} className="rounded-full bg-white/10 px-4 py-2 text-[13px] text-white disabled:opacity-30">{t("下一张")}</button>
            </div>
          </div>
        )
      })()}
    </div>
  )
}

function DaySummary({ days, t }: { days: { date: string; mode: string }[]; t: (s: string) => string }) {
  if (!days.length) return null
  return (
    <div className="mt-2 divide-y divide-neutral-100">
      {days.map((d) => (
        <div key={d.date} className="flex items-center justify-between py-1.5 text-[12.5px]">
          <span className="text-neutral-500">{fmtDate(d.date)} <span className="text-[11px] text-neutral-400">{weekdayZh(d.date)}</span></span>
          <span className={d.mode === "absent" ? "text-neutral-400" : "text-neutral-900"}>{t(modeLabel(d.mode))}</span>
        </div>
      ))}
    </div>
  )
}
