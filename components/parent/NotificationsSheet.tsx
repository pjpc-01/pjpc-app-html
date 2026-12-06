"use client"

import React, { useCallback, useEffect, useState } from "react"
import { useRouter } from "next/navigation"
import { ChevronLeft, Loader2, MessageSquare, Plus, X } from "lucide-react"
import { useLanguage } from "@/contexts/language-context"

/**
 * 家长端铃铛弹窗（2026-12-07）
 *
 * 老板的原话：「做一个铃铛 icon 放账户右边就行，像我们原本的那个，直接像原本的弹窗不就好了」。
 * 所以不再占底栏一项、也不用另开一整页：
 *   通知 = 站内通知 + 中心公告（时间线）
 *   对话 = 和中心的会话（一天一条），点进去才跳到聊天页
 */

type Item = {
  key: string
  id: string
  source: "notice" | "personal"
  title: string
  body: string
  date: string
  read: boolean
  link: string
  high: boolean
}

type Session = {
  id: string
  title: string
  date: string
  lastBody: string
  lastRole: string
  unread: number
}

export default function NotificationsSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t } = useLanguage()
  const router = useRouter()
  const [tab, setTab] = useState<"notice" | "chat">("notice")
  const [rows, setRows] = useState<Item[]>([])
  const [sessions, setSessions] = useState<Session[]>([])
  const [unread, setUnread] = useState(0)
  const [busy, setBusy] = useState(false)
  const [detail, setDetail] = useState<Item | null>(null)
  const [creating, setCreating] = useState(false)
  const [title, setTitle] = useState("")

  const load = useCallback(async () => {
    setBusy(true)
    try {
      const [nRes, aRes, mRes] = await Promise.all([
        fetch("/api/notifications?limit=50", { cache: "no-store" }).catch(() => null),
        fetch("/api/announcements?perPage=30&sort=-created", { cache: "no-store" }).catch(() => null),
        fetch("/api/parent/messages", { cache: "no-store" }).catch(() => null),
      ])
      const nData = nRes ? await nRes.json().catch(() => null) : null
      const aData = aRes ? await aRes.json().catch(() => null) : null
      const mData = mRes ? await mRes.json().catch(() => null) : null

      const personal: Item[] = ((nData?.items || []) as any[]).map((x) => ({
        key: "n-" + x.id,
        id: x.id,
        source: "personal" as const,
        title: x.title || "",
        body: x.body || "",
        date: String(x.created || "").slice(0, 10),
        read: !!x.read,
        link: x.link || "",
        high: false,
      }))

      const payload: any = aData?.data || aData
      const list: any[] = (payload && (payload.items || payload.data || payload.records)) || (Array.isArray(payload) ? payload : [])
      const notices: Item[] = list.map((a) => ({
        key: "a-" + a.id,
        id: a.id,
        source: "notice" as const,
        title: a.title || "",
        body: a.content || a.description || "",
        date: String(a.date || a.created || "").slice(0, 10),
        read: true,
        link: "",
        high: a.priority === "high",
      }))

      setRows([...personal, ...notices].sort((x, y) => (x.date < y.date ? 1 : x.date > y.date ? -1 : 0)))
      setUnread(Number(nData?.unread || 0))
      setSessions(Array.isArray(mData?.sessions) ? mData.sessions : [])
    } catch {
      setRows([])
    } finally {
      setBusy(false)
    }
  }, [])

  useEffect(() => {
    if (open) load()
  }, [open, load])

  useEffect(() => {
    if (!open) {
      setDetail(null)
      setCreating(false)
      setTitle("")
    }
  }, [open])

  const openItem = async (it: Item) => {
    setDetail(it)
    if (it.source === "personal" && !it.read) {
      try {
        await fetch("/api/notifications", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ id: it.id }),
        })
        setRows((rs) => rs.map((r) => (r.key === it.key ? { ...r, read: true } : r)))
        setUnread((u) => Math.max(0, u - 1))
        window.dispatchEvent(new Event("pjpc:notif-read"))
      } catch { /* 标已读失败不影响看内容 */ }
    }
  }

  const readAll = async () => {
    try {
      await fetch("/api/notifications", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ all: true }),
      })
      setRows((rs) => rs.map((r) => ({ ...r, read: true })))
      setUnread(0)
      window.dispatchEvent(new Event("pjpc:notif-read"))
    } catch { /* 忽略 */ }
  }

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
        onClose()
        router.push(`/parent/messages/${d.id}`)
      }
    } finally {
      setBusy(false)
    }
  }

  if (!open) return null

  const md = (d: string) => (d ? d.slice(5).replace("-", "/") : "—")

  return (
    <div className="fixed inset-0 z-[60] flex items-end justify-center bg-black/30" onClick={onClose}>
      <div
        className="flex max-h-[82vh] w-full max-w-md flex-col rounded-t-2xl bg-white"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-neutral-100 px-4 py-3">
          <div className="text-[15px] font-semibold text-neutral-900">
            {detail ? detail.title || t("公告") : t("消息")}
          </div>
          <button type="button" onClick={onClose} aria-label={t("关闭")} className="text-neutral-400">
            <X className="h-5 w-5" />
          </button>
        </div>

        {detail ? (
          <div className="overflow-y-auto px-4 py-3">
            <button type="button" onClick={() => setDetail(null)} className="mb-2 flex items-center gap-1 text-[13px] text-neutral-500">
              <ChevronLeft className="h-4 w-4" /> {t("返回")}
            </button>
            <div className="text-[12px] text-neutral-400">{md(detail.date)}</div>
            <div className="mt-2 whitespace-pre-wrap text-[14px] leading-relaxed text-neutral-800">{detail.body}</div>
            {detail.link ? (
              <button
                type="button"
                onClick={() => { onClose(); router.push(detail.link) }}
                className="mt-5 w-full rounded-xl bg-neutral-900 py-2.5 text-[14px] font-medium text-white"
              >
                {t("去看看")}
              </button>
            ) : null}
          </div>
        ) : creating ? (
          <div className="px-4 py-3">
            <p className="text-[14px] font-medium text-neutral-900">{t("开一个新话题")}</p>
            <p className="mt-1 text-[12px] text-neutral-500">{t("比如：关于 12 月账单、请假、换课")}</p>
            <input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={t("主题（可不填）")}
              className="mt-3 w-full rounded-xl border border-neutral-200 px-3 py-2.5 text-[14px] outline-none focus:border-orange-400"
            />
            <div className="mt-3 flex gap-2">
              <button onClick={() => setCreating(false)} className="flex-1 rounded-xl border border-neutral-200 py-2.5 text-[14px] text-neutral-600">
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
        ) : (
          <>
            <div className="flex items-center gap-4 border-b border-neutral-100 px-4 text-[13px]">
              <button
                type="button"
                onClick={() => setTab("notice")}
                className={"-mb-px border-b-2 py-2.5 " + (tab === "notice" ? "border-neutral-900 font-medium text-neutral-900" : "border-transparent text-neutral-400")}
              >
                {t("通知")}{unread > 0 ? ` · ${unread}` : ""}
              </button>
              <button
                type="button"
                onClick={() => setTab("chat")}
                className={"-mb-px border-b-2 py-2.5 " + (tab === "chat" ? "border-neutral-900 font-medium text-neutral-900" : "border-transparent text-neutral-400")}
              >
                {t("对话")}{sessions.reduce((n, s) => n + (s.unread || 0), 0) > 0 ? ` · ${sessions.reduce((n, s) => n + (s.unread || 0), 0)}` : ""}
              </button>
              <button type="button" onClick={readAll} className="ml-auto py-2 text-[12px] text-neutral-400">
                {t("全标已读")}
              </button>
            </div>

            <div className="min-h-0 flex-1 overflow-y-auto">
              {busy && rows.length === 0 && (
                <p className="py-10 text-center text-[13px] text-neutral-400">{t("加载中...")}</p>
              )}

              {tab === "notice" ? (
                rows.length === 0 ? (
                  <p className="py-10 text-center text-[13px] text-neutral-400">{t("还没有消息")}</p>
                ) : (
                  rows.map((it) => (
                    <button
                      key={it.key}
                      type="button"
                      onClick={() => openItem(it)}
                      className="flex w-full items-start gap-2 border-b border-neutral-50 px-4 py-3 text-left active:bg-neutral-50"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <span className="truncate text-[14px] font-medium text-neutral-900">{it.title || t("公告")}</span>
                          {!it.read && <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-rose-500" />}
                        </div>
                        {it.body && <p className="mt-0.5 line-clamp-2 text-[12.5px] text-neutral-500">{it.body}</p>}
                      </div>
                      <span className="shrink-0 text-[11px] text-neutral-400">{md(it.date)}</span>
                    </button>
                  ))
                )
              ) : sessions.length === 0 ? (
                <p className="py-10 text-center text-[13px] text-neutral-400">{t("还没有对话，点下面新增开始")}</p>
              ) : (
                sessions.map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => { onClose(); router.push(`/parent/messages/${s.id}`) }}
                    className="flex w-full items-start gap-3 border-b border-neutral-50 px-4 py-3 text-left active:bg-neutral-50"
                  >
                    <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-orange-100 text-[12px] font-semibold text-orange-700">
                      {t("中")}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-baseline gap-2">
                        <span className="truncate text-[14px] font-medium text-neutral-900">{t("中心")}</span>
                        <span className="ml-auto shrink-0 text-[11px] text-neutral-400">{s.date}</span>
                      </div>
                      <p className="mt-0.5 truncate text-[12.5px] text-neutral-500">
                        {s.lastBody ? `${s.lastRole === "parent" ? t("我") : t("中心")}: ${s.lastBody}` : t("还没有消息")}
                      </p>
                    </div>
                    {s.unread > 0 && <span className="mt-2 h-2 w-2 shrink-0 rounded-full bg-rose-500" />}
                  </button>
                ))
              )}
            </div>

            {tab === "chat" && (
              <div className="border-t border-neutral-100 p-3">
                <button
                  type="button"
                  onClick={() => setCreating(true)}
                  className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-orange-500 py-2.5 text-[14px] font-medium text-white"
                >
                  <Plus className="h-4 w-4" /> {t("新增")}
                </button>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  )
}
