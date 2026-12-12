"use client"

import { pbDateKey } from "@/lib/utils"

import { useCallback, useEffect, useState } from "react"
import { useRouter } from "next/navigation"
import { Bell, CheckCheck } from "lucide-react"
import { useLanguage } from "@/contexts/language-context"

/**
 * 学生端「通知」（2026-12-13 建）
 *
 * 以前学生端点铃铛跳到 /my/notices —— 那只是中心公告，
 * 未读角标数的是 notifications（成绩/请假/考勤），点进去一条也看不到，
 * 角标永远清不掉。这里把「个人通知 + 公告」合成一条时间线，跟家长端一致。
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

export default function MyNotificationsPage() {
  const { t } = useLanguage()
  const router = useRouter()
  const [rows, setRows] = useState<Item[]>([])
  const [unread, setUnread] = useState(0)
  const [busy, setBusy] = useState(true)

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
      setUnread(Number(nData?.unread || 0))
    } catch {
      setRows([])
    } finally {
      setBusy(false)
    }
  }, [])

  useEffect(() => { load() }, [load])

  const openItem = async (it: Item) => {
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
    if (it.link) router.push(it.link)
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

  return (
    <div className="pb-8">
      <div className="flex items-baseline justify-between gap-3 pt-3">
        <div>
          <div className="text-[17px] font-semibold text-neutral-900">{t("通知")}</div>
          <div className="mt-0.5 text-[12.5px] text-neutral-500">
            {unread > 0 ? `${unread} ${t("条未读")}` : t("全部已读")}
          </div>
        </div>
        {unread > 0 && (
          <button
            type="button"
            onClick={readAll}
            className="inline-flex items-center gap-1 rounded-full bg-white px-3 py-1.5 text-[12px] text-neutral-700 ring-1 ring-neutral-200 active:bg-neutral-50"
          >
            <CheckCheck className="h-3.5 w-3.5" strokeWidth={1.8} />
            {t("全部已读")}
          </button>
        )}
      </div>

      {busy ? (
        <div className="mt-4 space-y-3">
          {[1, 2, 3].map((i) => <div key={i} className="h-16 animate-pulse rounded-xl bg-neutral-200/50" />)}
        </div>
      ) : rows.length === 0 ? (
        <div className="py-12 text-center text-[13px] text-neutral-400">{t("暂时没有通知")}</div>
      ) : (
        <div className="mt-2 divide-y divide-neutral-100">
          {rows.map((it) => (
            <button
              key={it.key}
              type="button"
              onClick={() => openItem(it)}
              className="flex w-full items-start gap-3 py-3 text-left active:bg-neutral-50"
            >
              <span className="mt-0.5 shrink-0">
                {it.source === "personal" && !it.read ? (
                  <span className="mt-1 block h-1.5 w-1.5 rounded-full bg-rose-500" />
                ) : (
                  <Bell className="h-3.5 w-3.5 text-neutral-300" strokeWidth={1.7} />
                )}
              </span>
              <span className="min-w-0 flex-1">
                <span className={"block text-[13.5px] leading-snug " + (!it.read && it.source === "personal" ? "font-medium text-neutral-900" : "text-neutral-800")}>
                  {it.title}
                </span>
                {it.body && (
                  <span className="mt-0.5 block whitespace-pre-wrap text-[12px] leading-relaxed text-neutral-500">{it.body}</span>
                )}
              </span>
              <span className="shrink-0 text-[11px] tabular-nums text-neutral-400">{it.date ? it.date.slice(5).replace("-", "/") : ""}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
