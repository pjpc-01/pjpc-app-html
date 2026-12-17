"use client"

import { useEffect, useRef, useState } from "react"
import { useLanguage } from "@/contexts/language-context"
import CafeReceipt from "./CafeReceipt"
import CafeOrderDetail from "./CafeOrderDetail"
import { CAFE_PAY as PAY, CAFE_PAY_LABEL as PAY_LABEL } from "./cafe-pay"
import { CAFE_FROZEN, CAFE_FROZEN_DAY } from "@/lib/cafe-config"

/**
 * 咖啡馆厨房屏（2026-12-15 建）—— 需要登录（学生/老师/管理员都行）。
 * 每 5 秒拉一次订单，新单 → 开始做 → 好了 → 拿走。
 *
 * 2026-12-15 晚补：跨天没做完的单照样显示（带日期）、新单提示音、屏幕常亮、
 * 切回页面立刻刷新、单子可以删掉。
 * 2026-12-16：每单记收款方式（现金 / TNG / 转账），营业额只算已收款的单。
 */
type Line = { name: string; price: number; qty: number }
type Order = {
  id: string; seq: number; code?: string; day?: string; table?: string; customer?: string
  items: Line[]; total: number; note?: string; status: string; created: string
  paid?: boolean; payment_method?: string; paid_at?: string
}

const NEXT: Record<string, { to: string; label: string }> = {
  new: { to: "making", label: "开始做" },
  making: { to: "ready", label: "好了" },
  ready: { to: "done", label: "拿走" },
}
const STATUS_LABEL: Record<string, string> = { new: "新单", making: "制作中", ready: "好了", done: "完成" }
// 收款方式（2026-12-16）在 ./cafe-pay，收据组件也用同一份

export default function CafeKitchen() {
  const { t } = useLanguage()
  const [orders, setOrders] = useState<Order[]>([])
  const [loading, setLoading] = useState(true)
  const [err, setErr] = useState("")
  const [busy, setBusy] = useState("")
  const [refreshing, setRefreshing] = useState(false)
  const [updatedAt, setUpdatedAt] = useState("")
  const [sound, setSound] = useState(false)
  const [receipt, setReceipt] = useState<Order | null>(null)
  const [detailId, setDetailId] = useState<string | null>(null)
  const seen = useRef<Set<string>>(new Set())
  const firstLoad = useRef(true)
  const audio = useRef<AudioContext | null>(null)
  const soundRef = useRef(sound)

  // 提示音（浏览器要用户点一下才能出声，所以做成开关）
  const beep = () => {
    try {
      type AudioCtor = typeof AudioContext
      const Ctor: AudioCtor | undefined =
        window.AudioContext || (window as unknown as { webkitAudioContext?: AudioCtor }).webkitAudioContext
      if (!Ctor) return
      const ctx = audio.current || new Ctor()
      audio.current = ctx
      ctx.resume().catch(() => {})
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()
      osc.type = "sine"
      osc.frequency.value = 880
      const now = ctx.currentTime
      gain.gain.setValueAtTime(0.0001, now)
      gain.gain.exponentialRampToValueAtTime(0.25, now + 0.03)
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.55)
      osc.connect(gain)
      gain.connect(ctx.destination)
      osc.start(now)
      osc.stop(now + 0.6)
    } catch { /* 没声音不影响接单 */ }
  }

  useEffect(() => {
    try { setSound(localStorage.getItem("pjpc_cafe_sound") === "1") } catch {}
  }, [])

  const toggleSound = () => {
    setSound((v) => {
      const next = !v
      try { localStorage.setItem("pjpc_cafe_sound", next ? "1" : "0") } catch {}
      if (next) beep()
      return next
    })
  }

  const load = async (manual = false) => {
    if (manual) setRefreshing(true)
    try {
      const r = await fetch("/api/cafe/orders", { cache: "no-store" })
      const d = await r.json().catch(() => ({}))
      if (!r.ok || !d?.success) { setErr(String(d?.error || t("加载失败"))); return }
      const list: Order[] = Array.isArray(d.orders) ? d.orders : []
      setOrders(list)
      setErr("")
      // 新单提示音：只在已经装载过之后、且是新出现的 new 单才响
      const fresh = list.filter((o) => o.status === "new" && !seen.current.has(o.id))
      list.forEach((o) => seen.current.add(o.id))
      if (!firstLoad.current && fresh.length > 0 && soundRef.current) beep()
      firstLoad.current = false
    } catch {
      setErr(t("加载失败"))
    } finally {
      setLoading(false)
      setUpdatedAt(new Date().toLocaleTimeString("en-GB", { timeZone: "Asia/Kuala_Lumpur" }))
      if (manual) setRefreshing(false)
    }
  }

  useEffect(() => { soundRef.current = sound }, [sound])

  useEffect(() => {
    load()
    const id = setInterval(load, 5000)
    return () => clearInterval(id)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // 屏幕常亮 + 切回页面立刻刷新（手机锁屏后定时器会被浏览器暂停）
  useEffect(() => {
    let lock: { release: () => Promise<void> } | null = null
    const wake = async () => {
      try {
        const wl = (navigator as unknown as { wakeLock?: { request: (t: string) => Promise<any> } }).wakeLock
        if (wl && document.visibilityState === "visible") {
          lock = await wl.request("screen")
        }
      } catch { /* 不支持就算了 */ }
    }
    wake()
    const onVis = () => {
      if (document.visibilityState === "visible") {
        wake()
        load()
      }
    }
    document.addEventListener("visibilitychange", onVis)
    return () => {
      document.removeEventListener("visibilitychange", onVis)
      try { lock?.release() } catch {}
    }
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

  const pay = async (o: Order, method: string) => {
    if (o.paid && o.payment_method === method) return
    // 第一次收款要先确认，防手滑点错（已收过改方式不用再确认）
    if (!o.paid && !window.confirm(`${t("确定收款")} RM ${Number(o.total).toFixed(2)} · ${t(PAY_LABEL[method] || method)}？`)) return
    setBusy(o.id)
    try {
      await fetch("/api/cafe/orders", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: o.id, paid: true, payment_method: method }),
      })
      await load()
    } finally {
      setBusy("")
    }
  }

  const unpay = async (o: Order) => {
    if (!window.confirm(`${t("取消收款")} #${codeOf(o)}？`)) return
    setBusy(o.id)
    try {
      await fetch("/api/cafe/orders", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: o.id, paid: false }),
      })
      await load()
    } finally {
      setBusy("")
    }
  }

  const remove = async (o: Order) => {
    const msg = o.paid
      ? `${t("已收")} RM ${Number(o.total).toFixed(2)} · ${t("确定删掉")} #${codeOf(o)}？`
      : `${t("删掉这单")} #${codeOf(o)}？`
    if (!window.confirm(msg)) return
    setBusy(o.id)
    try {
      await fetch(`/api/cafe/orders?id=${encodeURIComponent(o.id)}`, { method: "DELETE" })
      await load()
    } finally {
      setBusy("")
    }
  }

  // 只算马来西亚「今天」的单（created 是 UTC 字串，不能直接 slice）
  const dayKey = (v: string) =>
    new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kuala_Lumpur", year: "numeric", month: "2-digit", day: "2-digit" })
      .format(new Date(String(v).replace(" ", "T")))
  // 定格时按定格那天算「今天」，否则过了午夜统计会变空（2026-12-16 老板：怎么刷新变今天的了）
  const today = CAFE_FROZEN ? CAFE_FROZEN_DAY : dayKey(new Date().toISOString())
  const dayOf = (o: Order) => o.day || (o.created ? dayKey(o.created) : today)
  // 号码 = 桌号 + 当桌当天序号（#801 = 桌 8 第一单），老单没有 code 字段就按这个拼
  const codeOf = (o: Order) => o.code || `${o.table || ""}${String(o.seq).padStart(2, "0")}`
  const todays = orders.filter((o) => dayOf(o) === today)
  // 没做完的单不分日期都显示（昨晚没点「拿走」的，今天还在）
  const active = orders
    .filter((o) => o.status !== "done")
    .sort((a, b) => (String(a.created) < String(b.created) ? -1 : 1))
  const completed = todays.filter((o) => o.status === "done").sort((a, b) => (String(a.created) > String(b.created) ? -1 : 1))
  // 营业额只算已收款的单；没收的另列
  const revenue = todays.filter((o) => o.paid).reduce((a, o) => a + Number(o.total || 0), 0)
  const unpaidTotal = todays.filter((o) => !o.paid).reduce((a, o) => a + Number(o.total || 0), 0)
  const detailOrder = detailId ? orders.find((o) => o.id === detailId) || null : null

  return (
    <div className="w-full">
      <div className="mx-auto max-w-3xl">
        <div className="flex items-end justify-between gap-2">
          <div className="min-w-0">
            <div className="text-[18px] font-semibold text-neutral-900">{t("咖啡馆厨房")}</div>
            <div className="mt-0.5 text-[12px] text-neutral-500">
              {t("每 5 秒自动刷新")}{updatedAt ? ` · ${t("上次")} ${updatedAt}` : ""}
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              onClick={toggleSound}
              className={
                "rounded-full px-3 py-1.5 text-[12.5px] ring-1 " +
                (sound ? "bg-neutral-900 text-white ring-neutral-900" : "bg-white text-neutral-700 ring-neutral-200")
              }
            >
              {sound ? t("提示音开") : t("提示音关")}
            </button>
            <button
              type="button"
              onClick={() => load(true)}
              disabled={refreshing}
              className="rounded-full bg-white px-4 py-1.5 text-[12.5px] text-neutral-700 ring-1 ring-neutral-200 disabled:opacity-60"
            >
              {refreshing ? t("刷新中...") : t("刷新")}
            </button>
          </div>
        </div>

        <div className="mt-3 grid grid-cols-3 gap-2">
          <div className="rounded-2xl bg-white px-3 py-2.5 ring-1 ring-neutral-200/70">
            <div className="text-[11px] text-neutral-500">{t("今日订单")}</div>
            <div className="mt-0.5 text-[20px] font-bold tabular-nums text-neutral-900">{todays.length}</div>
          </div>
          <div className="rounded-2xl bg-white px-3 py-2.5 ring-1 ring-neutral-200/70">
            <div className="text-[11px] text-neutral-500">{t("今日已收")}</div>
            <div className="mt-0.5 text-[20px] font-bold tabular-nums text-neutral-900">RM {revenue.toFixed(2)}</div>
            {unpaidTotal > 0 && (
              <div className="text-[11px] font-medium tabular-nums text-rose-600">{t("未收")} RM {unpaidTotal.toFixed(2)}</div>
            )}
          </div>
          <div className="rounded-2xl bg-white px-3 py-2.5 ring-1 ring-neutral-200/70">
            <div className="text-[11px] text-neutral-500">{t("已完成")}</div>
            <div className="mt-0.5 text-[20px] font-bold tabular-nums text-neutral-900">{completed.length}</div>
          </div>
        </div>

        {CAFE_FROZEN && (
          <div className="mt-3 rounded-xl bg-neutral-200/70 px-3 py-2 text-[12.5px] text-neutral-600">
            {t("今天已结束，数据已定格（只能看）")} · {CAFE_FROZEN_DAY}
          </div>
        )}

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
              const old = dayOf(o) !== today
              return (
                <div key={o.id} className="rounded-2xl bg-white p-4 ring-1 ring-neutral-200/70">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-baseline gap-2">
                      <div className="text-[26px] font-bold leading-none tabular-nums text-neutral-900">
                        #{codeOf(o)}
                      </div>
                      {old && (
                        <span className="rounded bg-rose-100 px-1.5 py-0.5 text-[11px] font-medium text-rose-700">
                          {dayOf(o).slice(5)}
                        </span>
                      )}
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
                  {/* 收款挪到桌号下面 + 按钮加大到 44px 高，手机上别滑到卡底才按得到（2026-12-16） */}
                  <div className="mt-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className={"text-[13px] font-semibold " + (o.paid ? "text-emerald-600" : "text-rose-600")}>
                        {o.paid ? `${t("已收")} · ${t(PAY_LABEL[o.payment_method || ""] || "")}` : t("未收款")}
                      </span>
                      {o.paid && (
                        <div className="flex items-center gap-0.5">
                          <button
                            type="button"
                            onClick={() => setReceipt(o)}
                            className="rounded-lg px-2.5 py-2 text-[12.5px] text-neutral-500 underline underline-offset-2"
                          >
                            {t("收据")}
                          </button>
                          {!CAFE_FROZEN && (
                            <button
                              type="button"
                              disabled={busy === o.id}
                              onClick={() => unpay(o)}
                              className="rounded-lg px-2.5 py-2 text-[12.5px] text-rose-600 underline underline-offset-2 disabled:opacity-60"
                            >
                              {t("取消收款")}
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                    {!CAFE_FROZEN && (
                    <div className="mt-1.5 grid grid-cols-3 gap-2">
                      {PAY.map((pm) => {
                        const on = !!o.paid && o.payment_method === pm.key
                        return (
                          <button
                            key={pm.key}
                            type="button"
                            disabled={busy === o.id}
                            onClick={() => pay(o, pm.key)}
                            className={
                              "h-11 rounded-xl text-[14px] font-medium ring-1 disabled:opacity-60 " +
                              (on ? "bg-emerald-600 text-white ring-emerald-600" : "bg-white text-neutral-700 ring-neutral-200 active:bg-neutral-100")
                            }
                          >
                            {t(pm.label)}
                          </button>
                        )
                      })}
                    </div>
                    )}
                  </div>
                  <div className="mt-2 divide-y divide-neutral-100">
                    {o.items.map((l, i) => (
                      <div key={i} className="flex items-center justify-between py-1.5 text-[14px]">
                        <span className="text-neutral-900">{l.name}</span>
                        <span className="font-semibold tabular-nums text-neutral-700">×{l.qty}</span>
                      </div>
                    ))}
                  </div>
                  {o.note && <div className="mt-2 rounded-lg bg-amber-50 px-2 py-1.5 text-[12.5px] text-amber-800">{o.note}</div>}
                  <div className="mt-2 flex items-center justify-between gap-2 text-[12px] text-neutral-400 tabular-nums">
                    <span>
                      RM {Number(o.total).toFixed(2)} · {new Date(String(o.created).replace(" ", "T")).toLocaleTimeString("en-GB", { timeZone: "Asia/Kuala_Lumpur", hour: "2-digit", minute: "2-digit" })}
                    </span>
                    <button
                      type="button"
                      onClick={() => setDetailId(o.id)}
                      className="shrink-0 text-[11.5px] text-neutral-500 underline underline-offset-2"
                    >
                      {t("详情")}
                    </button>
                  </div>
                  {!CAFE_FROZEN && nx && (
                    <button
                      type="button"
                      disabled={busy === o.id}
                      onClick={() => act(o, nx.to)}
                      className="mt-3 w-full rounded-full bg-neutral-900 py-2.5 text-[13.5px] font-medium text-white disabled:opacity-50"
                    >
                      {t(nx.label)}
                    </button>
                  )}
                  {!CAFE_FROZEN && (
                    <button
                      type="button"
                      disabled={busy === o.id}
                      onClick={() => remove(o)}
                      className="mt-1.5 w-full rounded-full py-1.5 text-[12px] text-neutral-400"
                    >
                      {t("删掉这单")}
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
                  <span className="min-w-[2.75rem] text-[13px] font-semibold tabular-nums text-neutral-400">#{codeOf(o)}</span>
                  {o.table && <span className="rounded bg-neutral-100 px-1.5 py-0.5 text-[11.5px] text-neutral-600">{t("桌")} {o.table}</span>}
                  <span className="min-w-0 flex-1 truncate text-[13px] text-neutral-700">
                    {o.items.map((l) => `${l.name}×${l.qty}`).join("、")}
                  </span>
                  <span className={
                    "shrink-0 rounded px-1.5 py-0.5 text-[10.5px] " +
                    (o.paid ? "bg-emerald-50 text-emerald-700" : "bg-rose-50 text-rose-700")
                  }>
                    {o.paid ? t(PAY_LABEL[o.payment_method || ""] || "已收") : t("未收款")}
                  </span>
                  <span className="text-[13px] tabular-nums text-neutral-900">RM {Number(o.total).toFixed(2)}</span>
                  <button
                    type="button"
                    onClick={() => setDetailId(o.id)}
                    className="shrink-0 rounded-lg px-1.5 py-1.5 text-[12px] text-neutral-500 underline underline-offset-2"
                  >
                    {t("详情")}
                  </button>
                  {!CAFE_FROZEN && o.paid && (
                    <button
                      type="button"
                      disabled={busy === o.id}
                      onClick={() => unpay(o)}
                      className="shrink-0 rounded-lg px-1.5 py-1.5 text-[12px] text-rose-600 underline underline-offset-2 disabled:opacity-60"
                    >
                      {t("取消收款")}
                    </button>
                  )}
                  {o.paid && (
                    <button
                      type="button"
                      onClick={() => setReceipt(o)}
                      className="shrink-0 rounded-lg px-1.5 py-1.5 text-[12px] text-neutral-500 underline underline-offset-2"
                    >
                      {t("收据")}
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
      {detailOrder && (
        <CafeOrderDetail
          order={detailOrder}
          statusLabel={t(STATUS_LABEL[detailOrder.status] || detailOrder.status)}
          busy={busy === detailOrder.id}
          onClose={() => setDetailId(null)}
          onPay={(m) => pay(detailOrder, m)}
          onUnpay={() => unpay(detailOrder)}
          onReceipt={() => setReceipt(detailOrder)}
          readOnly={CAFE_FROZEN}
        />
      )}
      {receipt && <CafeReceipt order={receipt} onClose={() => setReceipt(null)} />}
    </div>
  )
}
