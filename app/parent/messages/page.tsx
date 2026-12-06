"use client"

import React, { useCallback, useEffect, useState } from "react"
import { useRouter, useSearchParams } from "next/navigation"
import { Bell, Loader2, Plus } from "lucide-react"
import { useParentPortal } from "@/hooks/useParentPortal"
import { useLanguage } from "@/contexts/language-context"

/**
 * 家长端「消息」会话列表（2026-12-07）
 *
 * 照参考 App：一天一条会话，点进去看那天的记录；也能自己「新增」开一条谈别的事。
 * 同一天多条消息合并进同一条会话，不会堆成一长串。
 */

type Session = {
  id: string
  title: string
  date: string
  auto: boolean
  lastBody: string
  lastRole: string
  lastAt: string
  unread: number
}

const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]

function fmtDay(day: string) {
  if (!day) return ""
  const [y, m, d] = day.split("-")
  return `${d}-${MON[Number(m) - 1] || m}-${y}`
}

function fmtTime(iso: string) {
  if (!iso) return ""
  const t = new Date(new Date(iso).getTime() + 8 * 3600 * 1000)
  const hh = t.getUTCHours()
  const mm = String(t.getUTCMinutes()).padStart(2, "0")
  const half = hh < 12 ? "AM" : "PM"
  const h12 = hh % 12 === 0 ? 12 : hh % 12
  return `${h12}:${mm} ${half}`
}

export default function ParentMessagesPage() {
  const { t } = useLanguage()
  const router = useRouter()
  const { loading } = useParentPortal()
  const params = useSearchParams()
  const [rows, setRows] = useState<Session[]>([])
  const [open, setOpen] = useState(false)
  const [title, setTitle] = useState("")
  const [busy, setBusy] = useState(false)

  const load = useCallback(async () => {
    const res = await fetch("/api/parent/messages", { cache: "no-store" }).catch(() => null)
    const d = res ? await res.json().catch(() => null) : null
    if (d?.success) setRows(Array.isArray(d.sessions) ? d.sessions : [])
  }, [])

  // 从账单详情点「发送消息」进来：直接开一条话题，主题带上票号
  useEffect(() => {
    const inv = params.get("invoice")
    if (inv) {
      setTitle(`${t("关于账单")} ${inv}`)
      setOpen(true)
    }
  }, [params, t])

  useEffect(() => {
    if (loading) return
    load()
    const timer = setInterval(load, 20000)
    return () => clearInterval(timer)
  }, [loading, load])

  const createSession = async () => {
    if (busy) return
    setBusy(true)
    try {
      const res = await fetch("/api/parent/messages?action=session", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title: title.trim() }),
      })
      const d = await res.json().catch(() => null)
      if (d?.success && d.id) {
        setOpen(false)
        setTitle("")
        router.push(`/parent/messages/${d.id}`)
      }
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="min-h-[100dvh] bg-slate-50 pb-24">
      <div className="sticky top-0 z-10 flex items-center gap-2 border-b border-slate-200 bg-white px-3 py-2.5">
        <p className="flex-1 text-[17px] font-semibold text-slate-900">{t("消息")}</p>
        <button onClick={() => router.push("/parent/notifications")} className="p-1 text-slate-500" aria-label={t("通知")}>
          <Bell className="h-5 w-5" />
        </button>
      </div>

      <div className="space-y-2 px-3 py-3">
        {rows.length === 0 && (
          <p className="pt-12 text-center text-[13px] text-slate-400">{t("还没有消息，点下面新增开始")}</p>
        )}
        {rows.map((s) => {
          const who = s.lastRole === "parent" ? t("我") : t("中心")
          return (
            <button
              key={s.id}
              onClick={() => router.push(`/parent/messages/${s.id}`)}
              className="flex w-full items-start gap-3 rounded-xl border border-slate-200 bg-white px-3 py-3 text-left active:bg-slate-50"
            >
              <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-orange-100 text-[13px] font-semibold text-orange-700">
                {t("中")}
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-baseline gap-2">
                  <span className="truncate text-[14px] font-semibold text-slate-900">{t("中心")}</span>
                  <span className="ml-auto shrink-0 text-[11px] text-slate-400">
                    {fmtDay(s.date)} {fmtTime(s.lastAt)}
                  </span>
                </div>
                <p className="mt-0.5 truncate text-[12.5px] text-slate-500">
                  {s.lastBody ? `${who}: ${s.lastBody}` : t("还没有消息")}
                </p>
              </div>
              {s.unread > 0 && <span className="mt-2 h-2 w-2 shrink-0 rounded-full bg-rose-500" />}
            </button>
          )
        })}
      </div>

      <button
        onClick={() => setOpen(true)}
        className="fixed bottom-[calc(4.75rem+env(safe-area-inset-bottom))] right-4 z-40 flex h-12 items-center gap-1.5 rounded-full bg-orange-500 px-4 text-[14px] font-medium text-white shadow-lg"
      >
        <Plus className="h-4 w-4" /> {t("新增")}
      </button>

      {open && (
        <div className="fixed inset-0 z-20 flex items-end bg-black/40" onClick={() => setOpen(false)}>
          <div className="w-full rounded-t-2xl bg-white p-4" onClick={(e) => e.stopPropagation()}>
            <p className="text-[15px] font-semibold text-slate-900">{t("开一个新话题")}</p>
            <p className="mt-1 text-[12px] text-slate-500">{t("比如：关于 12 月账单、请假、换课")}</p>
            <input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={t("主题（可不填）")}
              className="mt-3 w-full rounded-xl border border-slate-200 px-3 py-2.5 text-[14px] outline-none focus:border-orange-400"
            />
            <div className="mt-3 flex gap-2">
              <button onClick={() => setOpen(false)} className="flex-1 rounded-xl border border-slate-200 py-2.5 text-[14px] text-slate-600">
                {t("取消")}
              </button>
              <button
                onClick={createSession}
                disabled={busy}
                className="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-orange-500 py-2.5 text-[14px] font-medium text-white disabled:opacity-50"
              >
                {busy && <Loader2 className="h-4 w-4 animate-spin" />}
                {t("开始")}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
