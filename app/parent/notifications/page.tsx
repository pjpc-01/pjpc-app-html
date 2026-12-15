"use client"

import { pbDateKey } from "@/lib/utils"

import React, { useCallback, useEffect, useState } from "react"
import { useRouter } from "next/navigation"
import { ChevronLeft } from "lucide-react"
import { useParentPortal } from "@/hooks/useParentPortal"
import { useLanguage } from "@/contexts/language-context"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"

/**
 * 家长端「消息」（2026-12-06 改成合并收件箱）
 *
 * 以前这个页面只读 /api/announcements —— 也就是只看得到中心公告。
 * 系统里其实一直在写 notifications（月测成绩、请假审批、缴费核对都有），
 * 但家长端从来没有地方看，等于白发。
 *
 * 现在：公告 + 我的通知合成一条时间线。个人通知带未读标记，点开即已读，
 * 底栏「消息」上有未读数角标。有 link 的直接跳对应页面。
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
  /** 分类：缴费 / 成绩 / 考勤 / 请假 / 活动 / 其他（公告 = notice） */
  kind: string
}

const KIND_ZH: Record<string, string> = {
  payment: "缴费",
  invoice: "缴费",
  grade: "成绩",
  attendance: "考勤",
  leave: "请假",
  activity: "活动",
  achievement: "成就",
  contribution: "积分",
  redemption: "积分",
  suggestion: "建议",
  system: "系统",
  notice: "公告",
}

export default function ParentMessagesPage() {
  const { loading } = useParentPortal()
  const { t } = useLanguage()
  const router = useRouter()
  const [rows, setRows] = useState<Item[]>([])
  const [unread, setUnread] = useState(0)
  const [busy, setBusy] = useState(true)
  const [open, setOpen] = useState<Item | null>(null)
  /** 分类筛选：付款、成绩、活动以前全混在一条线，翻起来靠运气 */
  const [kind, setKind] = useState("all")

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
        high: false,
        kind: String(x.kind || "system"),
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
        high: a.priority === "high",
        kind: "notice",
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
    setOpen(it)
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
    } catch { /* 忽略 */ }
  }

  const md = (d: string) => (d ? d.slice(5).replace("-", "/") : "—")

  // 只摆数据里真的有的分类
  const kindOptions = Array.from(new Set(rows.map((r) => r.kind).filter(Boolean)))
  const shown = kind === "all" ? rows : rows.filter((r) => r.kind === kind)

  if (open) {
    return (
      <div className="pt-3">
        <button type="button" onClick={() => setOpen(null)} className="mb-3 flex items-center gap-1 text-[13px] text-neutral-500">
          <ChevronLeft className="h-4 w-4" /> {t("返回")}
        </button>
        <div className="text-[17px] font-semibold leading-snug text-neutral-900">{open.title || t("公告")}</div>
        <div className="mt-1 text-[12px] text-neutral-400">{md(open.date)}</div>
        <div className="mt-4 whitespace-pre-wrap text-[14px] leading-relaxed text-neutral-800">{open.body}</div>
        {open.link ? (
          <button
            type="button"
            onClick={() => router.push(open.link)}
            className="mt-6 w-full rounded-xl bg-neutral-900 py-3 text-[14px] font-medium text-white"
          >
            {t("去看看")}
          </button>
        ) : null}
      </div>
    )
  }

  return (
    <div className="pt-3">
      

      <div className="flex items-center justify-between">
        <div className="text-[17px] font-semibold text-neutral-900">{t("消息")}</div>
        {unread > 0 && (
          <button type="button" onClick={readAll} className="text-[12px] text-neutral-400">
            {t("全部已读")}
          </button>
        )}
      </div>

      {rows.length > 0 && kindOptions.length > 1 && (
        <div className="mt-2">
          <Select value={kind} onValueChange={setKind}>
            <SelectTrigger className="h-8 w-auto min-w-[7rem] border-neutral-300 text-[12.5px]">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">{t("全部分类")}</SelectItem>
              {kindOptions.map((k) => (
                <SelectItem key={k} value={k}>{t(KIND_ZH[k] || k)}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      )}

      {loading || busy ? (
        <div className="mt-4 space-y-3">
          {[1, 2, 3, 4].map((i) => <div key={i} className="h-14 animate-pulse rounded-xl bg-neutral-200/50" />)}
        </div>
      ) : rows.length === 0 ? (
        <div className="py-12 text-center text-[13px] text-neutral-400">{t("还没有消息")}</div>
      ) : (
        <div className="mt-2 divide-y divide-neutral-100">
          {shown.map((a) => (
            <button
              key={a.key}
              type="button"
              onClick={() => openItem(a)}
              className="flex w-full gap-3 py-3 text-left active:bg-neutral-50"
            >
              <div className="w-11 shrink-0 pt-0.5 text-[12.5px] tabular-nums text-neutral-400">{md(a.date)}</div>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  {!a.read && <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-rose-500" />}
                  <span className={"truncate text-[14px] " + (a.read ? "text-neutral-800" : "font-semibold text-neutral-900")}>
                    {a.title || t("公告")}
                  </span>
                  {a.high && (
                    <span className="shrink-0 rounded-full bg-rose-50 px-2 py-0.5 text-[10.5px] text-rose-600">{t("重要")}</span>
                  )}
                </div>
                <div className="mt-0.5 line-clamp-2 text-[12.5px] leading-snug text-neutral-500">
                  {(a.body || "").slice(0, 80)}
                </div>
              </div>
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
