"use client"

import { useEffect, useState } from "react"
import { useLanguage } from "@/contexts/language-context"

/**
 * 咖啡馆厨房屏（2026-12-15 建）—— 需要登录（学生/老师/管理员都行）。
 * 每 5 秒拉一次订单，新单 → 开始做 → 好了 → 拿走。
 */
type Line = { name: string; price: number; qty: number }
type Order = {
  id: string; seq: number; table?: string; customer?: string
  items: Line[]; total: number; note?: string; status: string; created: string
}

const NEXT: Record<string, { to: string; label: string }> = {
  new: { to: "making", label: "开始做" },
  making: { to: "ready", label: "好了" },
  ready: { to: "done", label: "拿走" },
}
const STATUS_LABEL: Record<string, string> = { new: "新单", making: "制作中", ready: "好了", done: "完成" }

export default function CafeKitchen() {
  const { t } = useLanguage()
  const [orders, setOrders] = useState<Order[]>([])
  const [loading, setLoading] = useState(true)
  const [err, setErr] = useState("")
  const [busy, setBusy] = useState("")
  const [refreshing, setRefreshing] = useState(false)
  const [updatedAt, setUpdatedAt] = useState("")

  const load = async (manual = false) => {
    if (manual) setRefreshing(true)
    try {
      const r = await fetch("/api/cafe/orders", { cache: "no-store" })
      const d = await r.json().catch(() => ({}))
      if (!r.ok || !d?.success) { setErr(String(d?.error || t("加载失败"))); return }
      setOrders(Array.isArray(d.orders) ? d.orders : [])
      setErr("")
    } catch {
      setErr(t("加载失败"))
    } finally {
      setLoading(false)
      setUpdatedAt(new Date().toLocaleTimeString("en-GB", { timeZone: "Asia/Kuala_Lumpur" }))
      if (manual) setRefreshing(false)
    }
  }

  useEffect(() => {
    load()
    const id = setInterval(load, 5000)
    return () => clearInterval(id)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const act = async (o: Order, to: string) => {
    setBusy(o.id)
    try {
      await fetch("/api/cafe/orders", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: o.id, status: to }),
      })
      await load()
    } finally {
      setBusy("")
    }
  }

  // 只算马来西亚「今天」的单（created 是 UTC 字串，不能直接 slice）
  const dayKey = (v: string) =>
    new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kuala_Lumpur", year: "numeric", month: "2-digit", day: "2-digit" })
      .format(new Date(String(v).replace(" ", "T")))
  const today = dayKey(new Date().toISOString())
  const todays = orders.filter((o) => o.created && dayKey(o.created) === today)
  const active = todays.filter((o) => o.status !== "done").sort((a, b) => a.seq - b.seq)
  const completed = todays.filter((o) => o.status === "done").sort((a, b) => b.seq - a.seq)
  const revenue = todays.reduce((a, o) => a + Number(o.total || 0), 0)

  return (
    <div className="w-full">
      <div className="mx-auto max-w-3xl">
        <div className="flex items-end justify-between">
          <div>
            <div className="text-[18px] font-semibold text-neutral-900">{t("咖啡馆厨房")}</div>
            <div className="mt-0.5 text-[12px] text-neutral-500">
              {t("每 5 秒自动刷新")}{updatedAt ? ` · ${t("上次")} ${updatedAt}` : ""}
            </div>
          </div>
          <button
            type="button"
            onClick={() => load(true)}
            disabled={refreshing}
            className="rounded-full bg-white px-4 py-1.5 text-[12.5px] text-neutral-700 ring-1 ring-neutral-200 disabled:opacity-60"
          >
            {refreshing ? t("刷新中...") : t("刷新")}
          </button>
        </div>

        <div className="mt-3 grid grid-cols-3 gap-2">
          <div className="rounded-2xl bg-white px-3 py-2.5 ring-1 ring-neutral-200/70">
            <div className="text-[11px] text-neutral-500">{t("今日订单")}</div>
            <div className="mt-0.5 text-[20px] font-bold tabular-nums text-neutral-900">{todays.length}</div>
          </div>
          <div className="rounded-2xl bg-white px-3 py-2.5 ring-1 ring-neutral-200/70">
            <div className="text-[11px] text-neutral-500">{t("今日营业额")}</div>
            <div className="mt-0.5 text-[20px] font-bold tabular-nums text-neutral-900">RM {revenue.toFixed(2)}</div>
          </div>
          <div className="rounded-2xl bg-white px-3 py-2.5 ring-1 ring-neutral-200/70">
            <div className="text-[11px] text-neutral-500">{t("已完成")}</div>
            <div className="mt-0.5 text-[20px] font-bold tabular-nums text-neutral-900">{completed.length}</div>
          </div>
        </div>

        {err && <div className="mt-3 rounded-xl bg-red-50 px-3 py-2 text-[12.5px] text-red-600">{err}</div>}

        {loading ? (
          <div className="mt-4 space-y-3">
            {[1, 2].map((i) => <div key={i} className="h-28 animate-pulse rounded-2xl bg-neutral-200/60" />)}
          </div>
        ) : active.length === 0 ? (
          <div className="mt-8 rounded-2xl bg-white p-8 text-center text-[13px] text-neutral-500 ring-1 ring-neutral-200/70">
            {t("现在没有新订单")}
          </div>
        ) : (
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            {active.map((o) => {
              const nx = NEXT[o.status]
              return (
                <div key={o.id} className="rounded-2xl bg-white p-4 ring-1 ring-neutral-200/70">
                  <div className="flex items-start justify-between gap-2">
                    <div className="text-[26px] font-bold leading-none tabular-nums text-neutral-900">
                      #{String(o.seq).padStart(3, "0")}
                    </div>
                    <span className={
                      "rounded-full px-2 py-0.5 text-[11px] font-medium " +
                      (o.status === "new" ? "bg-amber-100 text-amber-700"
                        : o.status === "making" ? "bg-sky-100 text-sky-700"
                        : "bg-emerald-100 text-emerald-700")
                    }>
                      {t(STATUS_LABEL[o.status] || o.status)}
                    </span>
                  </div>
                  {(o.table || o.customer) && (
                    <div className="mt-1.5 flex items-center gap-2">
                      {o.table && (
                        <span className="rounded-lg bg-neutral-900 px-2.5 py-1 text-[13px] font-semibold text-white">
                          {t("桌")} {o.table}
                        </span>
                      )}
                      {o.customer && <span className="text-[13px] text-neutral-600">{o.customer}</span>}
                    </div>
                  )}
                  <div className="mt-2 divide-y divide-neutral-100">
                    {o.items.map((l, i) => (
                      <div key={i} className="flex items-center justify-between py-1.5 text-[14px]">
                        <span className="text-neutral-900">{l.name}</span>
                        <span className="font-semibold tabular-nums text-neutral-700">×{l.qty}</span>
                      </div>
                    ))}
                  </div>
                  {o.note && <div className="mt-2 rounded-lg bg-amber-50 px-2 py-1.5 text-[12.5px] text-amber-800">{o.note}</div>}
                  <div className="mt-2 text-[12px] text-neutral-400 tabular-nums">
                    RM {Number(o.total).toFixed(2)} · {new Date(String(o.created).replace(" ", "T")).toLocaleTimeString("en-GB", { timeZone: "Asia/Kuala_Lumpur", hour: "2-digit", minute: "2-digit" })}
                  </div>
                  {nx && (
                    <button
                      type="button"
                      disabled={busy === o.id}
                      onClick={() => act(o, nx.to)}
                      className="mt-3 w-full rounded-full bg-neutral-900 py-2.5 text-[13.5px] font-medium text-white disabled:opacity-50"
                    >
                      {t(nx.label)}
                    </button>
                  )}
                </div>
              )
            })}
          </div>
        )}

        {completed.length > 0 && (
          <div className="mt-6">
            <div className="text-[12px] font-semibold uppercase tracking-wide text-neutral-400">{t("今日已完成")}</div>
            <div className="mt-1.5 divide-y divide-neutral-100 rounded-2xl bg-white px-4 ring-1 ring-neutral-200/70">
              {completed.map((o) => (
                <div key={o.id} className="flex items-center gap-3 py-2.5">
                  <span className="w-12 text-[13px] font-semibold tabular-nums text-neutral-400">#{String(o.seq).padStart(3, "0")}</span>
                  {o.table && <span className="rounded bg-neutral-100 px-1.5 py-0.5 text-[11.5px] text-neutral-600">{t("桌")} {o.table}</span>}
                  <span className="min-w-0 flex-1 truncate text-[13px] text-neutral-700">
                    {o.items.map((l) => `${l.name}×${l.qty}`).join("、")}
                  </span>
                  <span className="text-[13px] tabular-nums text-neutral-900">RM {Number(o.total).toFixed(2)}</span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
