"use client"

import { pbDateKey } from "@/lib/utils"

import React, { useCallback, useEffect, useRef, useState } from "react"
import { useRouter } from "next/navigation"
import { ChevronLeft, X } from "lucide-react"
import { useLanguage } from "@/contexts/language-context"

/**
 * 家长端铃铛弹层（2026-12-07 第二版）
 *
 * 老板：「弹窗从铃铛那边弹出来啊，从下面是什么丑东西」。
 * 所以是从右上角铃铛下面垂下来的一块面板，不是底部抽屉。
 *
 * 内容只放通知（站内通知 + 中心公告时间线）。
 * 对话是独立页面（底栏「消息」），不塞进这里。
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
}

export default function NotificationsPanel({
  open,
  onClose,
  anchorRef,
}: {
  open: boolean
  onClose: () => void
  anchorRef?: React.RefObject<HTMLElement | null>
}) {
  const { t } = useLanguage()
  const router = useRouter()
  const [rows, setRows] = useState<Item[]>([])
  const [busy, setBusy] = useState(false)
  const [detail, setDetail] = useState<Item | null>(null)
  const boxRef = useRef<HTMLDivElement | null>(null)

  const load = useCallback(async () => {
    setBusy(true)
    try {
      const [nRes, aRes] = await Promise.all([
        fetch("/api/notifications?limit=50", { cache: "no-store" }).catch(() => null),
        fetch("/api/announcements?perPage=30&sort=-created", { cache: "no-store" }).catch(() => null),
      ])
      const nData = nRes ? await nRes.json().catch(() => null) : null
      const aData = aRes ? await aRes.json().catch(() => null) : null

      const personal: Item[] = ((nData?.items || []) as any[]).map((x) => ({
        key: "n-" + x.id,
        id: x.id,
        source: "personal" as const,
        title: x.title || "",
        body: x.body || "",
        date: pbDateKey(x.created),
        read: !!x.read,
        link: x.link || "",
      }))

      const payload: any = aData?.data || aData
      const list: any[] = (payload && (payload.items || payload.data || payload.records)) || (Array.isArray(payload) ? payload : [])
      const notices: Item[] = list.map((a) => ({
        key: "a-" + a.id,
        id: a.id,
        source: "notice" as const,
        title: a.title || "",
        body: a.content || a.description || "",
        date: pbDateKey(a.date || a.created),
        read: true,
        link: "",
      }))

      setRows([...personal, ...notices].sort((x, y) => (x.date < y.date ? 1 : x.date > y.date ? -1 : 0)))
    } catch {
      setRows([])
    } finally {
      setBusy(false)
    }
  }, [])

  useEffect(() => {
    if (open) load()
    else setDetail(null)
  }, [open, load])

  // 点外面关掉（点到铃铛本身不算外面，交给铃铛自己 toggle）
  useEffect(() => {
    if (!open) return
    const onDoc = (e: MouseEvent) => {
      const el = e.target as Node
      if (boxRef.current?.contains(el)) return
      if (anchorRef?.current?.contains(el)) return
      onClose()
    }
    document.addEventListener("mousedown", onDoc)
    return () => document.removeEventListener("mousedown", onDoc)
  }, [open, onClose, anchorRef])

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
      window.dispatchEvent(new Event("pjpc:notif-read"))
    } catch { /* 忽略 */ }
  }

  if (!open) return null

  const md = (d: string) => (d ? d.slice(5).replace("-", "/") : "—")

  return (
    <>
      {/* 挡住外面点击的透明层不必要，用 document 监听就够 */}
      <div className="absolute right-[69px] top-[46px] z-40 h-2.5 w-2.5 rotate-45 rounded-[2px] bg-white ring-1 ring-neutral-200/70" />
      <div
        ref={boxRef}
        className="absolute right-2 top-[52px] z-40 w-[270px] max-w-[calc(100vw-2rem)] rounded-2xl bg-white shadow-[0_10px_30px_rgba(0,0,0,0.16)] ring-1 ring-neutral-200/70"
      >
        <div className="flex items-center justify-between rounded-t-2xl border-b border-neutral-100 px-3.5 py-2.5">
          <span className="text-[14px] font-semibold text-neutral-900">
            {detail ? detail.title || t("公告") : t("通知")}
          </span>
          <div className="flex items-center gap-3">
            {!detail && (
              <button type="button" onClick={readAll} className="text-[12px] text-neutral-400">
                {t("全标已读")}
              </button>
            )}
            <button type="button" onClick={onClose} aria-label={t("关闭")} className="text-neutral-400">
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {detail ? (
          <div className="max-h-[60vh] overflow-y-auto rounded-b-2xl px-3.5 py-3">
            <button type="button" onClick={() => setDetail(null)} className="mb-2 flex items-center gap-1 text-[12.5px] text-neutral-500">
              <ChevronLeft className="h-3.5 w-3.5" /> {t("返回")}
            </button>
            <div className="text-[11px] text-neutral-400">{md(detail.date)}</div>
            <div className="mt-1.5 whitespace-pre-wrap text-[13.5px] leading-relaxed text-neutral-800">{detail.body}</div>
            {detail.link ? (
              <button
                type="button"
                onClick={() => { onClose(); router.push(detail.link) }}
                className="mt-4 w-full rounded-xl bg-neutral-900 py-2 text-[13px] font-medium text-white"
              >
                {t("去看看")}
              </button>
            ) : null}
          </div>
        ) : (
          <div className="max-h-[62vh] overflow-y-auto rounded-b-2xl">
            {busy && rows.length === 0 && (
              <p className="py-8 text-center text-[12.5px] text-neutral-400">{t("加载中...")}</p>
            )}
            {!busy && rows.length === 0 && (
              <p className="py-8 text-center text-[12.5px] text-neutral-400">{t("还没有消息")}</p>
            )}
            {rows.map((it) => (
              <button
                key={it.key}
                type="button"
                onClick={() => openItem(it)}
                className="flex w-full items-start gap-2 border-b border-neutral-50 px-3.5 py-2.5 text-left active:bg-neutral-50"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5">
                    <span className="truncate text-[13.5px] font-medium text-neutral-900">{it.title || t("公告")}</span>
                    {!it.read && <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-rose-500" />}
                  </div>
                  {it.body && <p className="mt-0.5 line-clamp-2 text-[12px] text-neutral-500">{it.body}</p>}
                </div>
                <span className="shrink-0 text-[10.5px] text-neutral-400">{md(it.date)}</span>
              </button>
            ))}
          </div>
        )}
      </div>
    </>
  )
}
