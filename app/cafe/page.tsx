"use client"

import { useEffect, useMemo, useState } from "react"
import { useLanguage } from "@/contexts/language-context"
import { cafeOptions } from "@/lib/cafe-options"
import { CAFE_FROZEN } from "@/lib/cafe-config"

/**
 * 学生咖啡馆 · 扫码点单（2026-12-15 建）
 * 免登录：家长/老师/学生扫桌上二维码就能用，提交后厨房屏（/cafe-kitchen）立刻看到。
 * 菜单在 cafe_menu 集合，价格由服务端按菜单重算，前端传的数字不算。
 */
const CAT_KEY: Record<string, string> = { "Main Course": "主食", "Drinks": "饮料", "Desserts": "甜点" }
type Item = { id: string; name: string; price: number; category?: string; available?: boolean; desc?: string; photo?: string }

export default function CafeOrderPage() {
  const { t } = useLanguage()
  const [items, setItems] = useState<Item[]>([])
  const [loading, setLoading] = useState(true)
  // cart 的 key：没选项的菜 = id；有选项（Hot / Cold）的 = `id|选项`
  const [cart, setCart] = useState<Record<string, number>>({})
  const [pick, setPick] = useState<Record<string, string>>({})
  const [customer, setCustomer] = useState("")
  const [note, setNote] = useState("")
  const [table, setTable] = useState("")
  const [tableFromQr, setTableFromQr] = useState(false)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState("")
  const [done, setDone] = useState<{ code: string; total: number; lines: { name: string; qty: number; price: number }[] } | null>(null)

  useEffect(() => {
    // 桌上二维码带 ?t=A1，下单时一起送到厨房屏
    try {
      const t0 = (new URLSearchParams(window.location.search).get("t") || "").trim()
      if (t0) { setTable(t0); setTableFromQr(true) }
    } catch {}
    fetch("/api/cafe/menu", { cache: "no-store" })
      .then((r) => r.json())
      .then((d) => setItems((d?.items || []).filter((x: Item) => x.available !== false)))
      .catch(() => setErr(t("加载失败")))
      .finally(() => setLoading(false))
  }, [t])

  const groups = useMemo(() => {
    const g: Record<string, Item[]> = {}
    items.forEach((x) => {
      const k = (x.category || "").trim() || "其他"
      ;(g[k] = g[k] || []).push(x)
    })
    return Object.entries(g)
  }, [items])

  const lines = useMemo(() => {
    const out: { id: string; name: string; price: number; qty: number; option: string }[] = []
    for (const x of items) {
      const opts = cafeOptions(x.desc)
      const keys = opts.length ? opts.map((o) => ({ key: `${x.id}|${o}`, opt: o })) : [{ key: x.id, opt: "" }]
      for (const k of keys) {
        const q = cart[k.key] || 0
        if (q > 0) {
          out.push({
            id: x.id,
            name: k.opt ? `${x.name} (${k.opt})` : x.name,
            price: Number(x.price),
            qty: q,
            option: k.opt,
          })
        }
      }
    }
    return out
  }, [items, cart])
  const total = lines.reduce((a, l) => a + l.price * l.qty, 0)
  const count = lines.reduce((a, l) => a + l.qty, 0)

  const bump = (key: string, d: number) =>
    setCart((c) => {
      const n = Math.max(0, Math.min(30, (c[key] || 0) + d))
      const next = { ...c }
      if (n === 0) delete next[key]
      else next[key] = n
      return next
    })

  const submit = async () => {
    if (!lines.length) return
    if (!table.trim()) { setErr(t("先填桌号")); return }
    setBusy(true); setErr("")
    try {
      const r = await fetch("/api/cafe/orders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ items: lines.map((l) => ({ id: l.id, qty: l.qty, option: l.option })), customer, note, table }),
      })
      const d = await r.json().catch(() => ({}))
      if (!r.ok || !d?.success) throw new Error(d?.error || t("提交失败"))
      setDone({ code: d.code, total: Number(d.order?.total ?? total), lines })
      setCart({}); setCustomer(""); setNote("")
    } catch (e: any) {
      setErr(String(e?.message || e))
    } finally {
      setBusy(false)
    }
  }

  if (CAFE_FROZEN) {
    return (
      <div
        className="mx-auto flex min-h-screen w-full max-w-md flex-col items-center justify-center px-6 text-center"
        style={{ background: "#fffaf3" }}
      >
        <div className="text-[20px] font-bold text-neutral-900">{t("Warm Little Home Café")}</div>
        <div className="mt-5 text-[17px] font-semibold text-neutral-800">{t("今天已经结束营业")}</div>
        <div className="mt-1 text-[13px] text-neutral-500">{t("谢谢光临！")}</div>
      </div>
    )
  }

  if (done) {
    return (
      <div className="mx-auto flex min-h-screen w-full max-w-md flex-col items-center justify-center px-5 py-10 text-center" style={{ background: "#fffaf3" }}>
        <div className="text-[13px] text-neutral-500">{t("已经收到你的订单")}</div>
        <div className="mt-2 text-[52px] font-bold leading-none tabular-nums text-neutral-900">{done.code}</div>
        <div className="mt-3 rounded-full bg-neutral-900 px-4 py-1.5 text-[13.5px] font-semibold text-white tabular-nums">
          {t("去柜台付款")} RM {done.total.toFixed(2)}
        </div>
        <div className="mt-2 text-[12.5px] text-neutral-500">{t("现金 / TNG / 转账都可以，付了等叫号")}</div>
        <div className="mt-6 w-full rounded-2xl bg-white p-4 text-left ring-1 ring-neutral-200/70">
          {done.lines.map((l) => (
            <div key={l.name} className="flex items-center justify-between py-1 text-[13.5px]">
              <span className="text-neutral-800">{l.name} × {l.qty}</span>
              <span className="tabular-nums text-neutral-500">RM {(l.price * l.qty).toFixed(2)}</span>
            </div>
          ))}
          <div className="mt-2 flex items-center justify-between border-t border-neutral-100 pt-2 text-[14px] font-semibold">
            <span>{t("合计")}</span>
            <span className="tabular-nums">RM {done.total.toFixed(2)}</span>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setDone(null)}
          className="mt-6 w-full rounded-full bg-neutral-900 px-5 py-3 text-[14px] font-medium text-white"
        >
          {t("再点一单")}
        </button>
      </div>
    )
  }

  return (
    <div className="mx-auto min-h-screen w-full max-w-md px-4 pb-28 pt-5" style={{ background: "#fffaf3" }}>
      <div className="text-[20px] font-bold text-neutral-900">{t("Warm Little Home Café")}</div>
      <div className="mt-0.5 text-[12.5px] text-neutral-500">{t("选好之后按「下单」，拿到号码去柜台付款")}</div>
      {tableFromQr && (
        <div className="mt-2 inline-block rounded-full bg-neutral-900 px-3 py-1 text-[12px] font-medium text-white">{t("桌")} {table}</div>
      )}
      {!tableFromQr && (
        <input
          value={table}
          onChange={(e) => setTable(e.target.value)}
          placeholder={t("桌号（扫桌上的二维码会自动填）")}
          inputMode="numeric"
          className="mt-3 h-11 w-full rounded-xl bg-white px-3 text-[13.5px] outline-none ring-1 ring-neutral-200 focus:ring-neutral-900"
        />
      )}

      {loading ? (
        <div className="mt-6 space-y-3">
          {[1, 2, 3].map((i) => <div key={i} className="h-16 animate-pulse rounded-2xl bg-neutral-200/60" />)}
        </div>
      ) : items.length === 0 ? (
        <div className="mt-10 rounded-2xl bg-white p-6 text-center text-[13px] text-neutral-500 ring-1 ring-neutral-200/70">
          {err || t("菜单还没准备好，等一下再来")}
        </div>
      ) : (
        <>
          {groups.map(([cat, arr]) => (
            <div key={cat} className="mt-5">
              <div className="text-[12px] font-semibold uppercase tracking-wide text-neutral-400">{t(CAT_KEY[cat] || cat)}</div>
              <div className="mt-1.5 divide-y divide-neutral-100 rounded-2xl bg-white px-4 ring-1 ring-neutral-200/70">
                {arr.map((x) => {
                  const opts = cafeOptions(x.desc)
                  const sel = opts.length ? pick[x.id] || opts[0] : ""
                  const key = opts.length ? `${x.id}|${sel}` : x.id
                  const q = cart[key] || 0
                  return (
                    <div key={x.id} className="py-3">
                      <div className="flex items-center justify-between gap-3">
                        {x.photo && (
                          <img
                            src={x.photo}
                            alt={x.name}
                            loading="lazy"
                            className="h-16 w-16 shrink-0 rounded-xl bg-neutral-100 object-cover"
                          />
                        )}
                        <div className="min-w-0 flex-1">
                          <div className="text-[14px] font-medium text-neutral-900">{x.name}</div>
                          {x.desc && opts.length === 0 && <div className="mt-0.5 text-[11.5px] leading-snug text-neutral-400">{x.desc}</div>}
                          <div className="mt-0.5 text-[12.5px] tabular-nums text-neutral-500">RM {Number(x.price).toFixed(2)}</div>
                        </div>
                        {q === 0 ? (
                          <button
                            type="button"
                            onClick={() => bump(key, 1)}
                            className="h-8 rounded-full bg-neutral-900 px-4 text-[13px] font-medium text-white active:scale-95"
                          >
                            {t("加")}
                          </button>
                        ) : (
                          <div className="flex items-center gap-2">
                            <button type="button" onClick={() => bump(key, -1)} className="h-8 w-8 rounded-full bg-neutral-100 text-[16px] text-neutral-700">−</button>
                            <span className="w-5 text-center text-[14px] font-semibold tabular-nums">{q}</span>
                            <button type="button" onClick={() => bump(key, 1)} className="h-8 w-8 rounded-full bg-neutral-900 text-[16px] text-white">+</button>
                          </div>
                        )}
                      </div>
                      {opts.length > 0 && (
                        <div className="mt-2 flex flex-wrap gap-1.5">
                          {opts.map((o) => {
                            const on = sel === o
                            return (
                              <button
                                key={o}
                                type="button"
                                onClick={() => setPick((p) => ({ ...p, [x.id]: o }))}
                                className={
                                  "h-8 rounded-full px-3 text-[12.5px] font-medium ring-1 " +
                                  (on ? "bg-neutral-900 text-white ring-neutral-900" : "bg-white text-neutral-600 ring-neutral-200")
                                }
                              >
                                {o}
                              </button>
                            )
                          })}
                        </div>
                      )}
                    </div>
                  )
                })}
              </div>
            </div>
          ))}

          <div className="mt-5 space-y-2">
            <input
              value={customer}
              onChange={(e) => setCustomer(e.target.value)}
              placeholder={t("你的名字（方便叫号，可不填）")}
              className="h-11 w-full rounded-xl bg-white px-3 text-[13.5px] outline-none ring-1 ring-neutral-200 focus:ring-neutral-900"
            />
            <input
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder={t("备注（少糖、不要冰…可不填）")}
              className="h-11 w-full rounded-xl bg-white px-3 text-[13.5px] outline-none ring-1 ring-neutral-200 focus:ring-neutral-900"
            />
          </div>
        </>
      )}

      {err && !done && items.length > 0 && (
        <div className="mt-3 rounded-xl bg-red-50 px-3 py-2 text-[12.5px] text-red-600">{err}</div>
      )}

      {items.length > 0 && (
        <div className="fixed inset-x-0 bottom-0 z-20 border-t border-neutral-200 bg-white/95 px-4 py-3 backdrop-blur" style={{ paddingBottom: "calc(0.75rem + env(safe-area-inset-bottom))" }}>
          <div className="mx-auto flex max-w-md items-center gap-3">
            <div className="min-w-0 flex-1">
              <div className="text-[12px] text-neutral-500">{count} {t("样")}</div>
              <div className="text-[18px] font-semibold tabular-nums text-neutral-900">RM {total.toFixed(2)}</div>
            </div>
            <button
              type="button"
              disabled={busy || !count || !table.trim()}
              onClick={submit}
              className="h-12 flex-1 rounded-full bg-neutral-900 text-[14px] font-medium text-white disabled:bg-neutral-300"
            >
              {busy ? t("提交中…") : t("下单")}
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
