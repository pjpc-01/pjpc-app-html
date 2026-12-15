"use client"

import { useEffect, useState } from "react"
import { useLanguage } from "@/contexts/language-context"

/**
 * 咖啡馆菜单管理（2026-12-15 建）—— 学生自己加/改/下架。
 * 加完立即出现在 /cafe 点单页。
 */
type Item = { id: string; name: string; price: number; category?: string; desc?: string; photo?: string; available?: boolean; sort?: number }

export default function CafeMenuManager() {
  const { t } = useLanguage()
  const [items, setItems] = useState<Item[]>([])
  const [loading, setLoading] = useState(true)
  const [err, setErr] = useState("")
  const [name, setName] = useState("")
  const [price, setPrice] = useState("")
  const [cat, setCat] = useState("")
  const [desc, setDesc] = useState("")
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState("")

  const load = async () => {
    try {
      const r = await fetch("/api/cafe/menu", { cache: "no-store" })
      const d = await r.json().catch(() => ({}))
      setItems(Array.isArray(d?.items) ? d.items : [])
    } finally {
      setLoading(false)
    }
  }
  useEffect(() => { load() }, [])

  const add = async () => {
    if (!name.trim()) { setMsg(t("写上名字")); return }
    setBusy(true); setMsg("")
    try {
      const r = await fetch("/api/cafe/menu", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: name.trim(), price: Number(price || 0), category: cat.trim(), desc: desc.trim() }),
      })
      const d = await r.json().catch(() => ({}))
      if (!r.ok || !d?.success) throw new Error(d?.error || t("提交失败"))
      setName(""); setPrice(""); setCat(""); setDesc("")
      await load()
    } catch (e: any) {
      setMsg(String(e?.message || e))
    } finally {
      setBusy(false)
    }
  }

  const toggle = async (x: Item) => {
    await fetch("/api/cafe/menu", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: x.id, available: !(x.available !== false) }),
    })
    await load()
  }

  const changePrice = async (x: Item, v: string) => {
    const n = Number(v)
    if (!Number.isFinite(n) || n < 0) return
    await fetch("/api/cafe/menu", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: x.id, price: n }),
    })
    await load()
  }

  const del = async (x: Item) => {
    if (!window.confirm(`${t("删除")}「${x.name}」？`)) return
    await fetch(`/api/cafe/menu?id=${encodeURIComponent(x.id)}`, { method: "DELETE" })
    await load()
  }

  return (
    <div className="w-full">
      <div className="mx-auto max-w-2xl">
        <div className="text-[18px] font-semibold text-neutral-900">{t("咖啡馆菜单")}</div>
        <div className="mt-0.5 text-[12px] text-neutral-500">{t("加进来的东西会马上出现在点单页")}</div>

        <div className="mt-4 rounded-2xl bg-white p-3 ring-1 ring-neutral-200/70">
          <div className="flex flex-wrap gap-2">
            <input value={name} onChange={(e) => setName(e.target.value)} placeholder={t("名称")} className="h-10 min-w-[8rem] flex-1 rounded-xl px-3 text-[13.5px] ring-1 ring-neutral-200 outline-none focus:ring-neutral-900" />
            <input value={price} onChange={(e) => setPrice(e.target.value)} placeholder={t("价格")} inputMode="decimal" className="h-10 w-24 rounded-xl px-3 text-[13.5px] ring-1 ring-neutral-200 outline-none focus:ring-neutral-900" />
            <input value={cat} onChange={(e) => setCat(e.target.value)} placeholder={t("分类（饮料 / 小吃）")} className="h-10 w-40 rounded-xl px-3 text-[13.5px] ring-1 ring-neutral-200 outline-none focus:ring-neutral-900" />
            <input value={desc} onChange={(e) => setDesc(e.target.value)} placeholder={t("说明（口味 / 配料，可不填）")} className="h-10 min-w-[10rem] flex-1 rounded-xl px-3 text-[13.5px] ring-1 ring-neutral-200 outline-none focus:ring-neutral-900" />
            <button type="button" onClick={add} disabled={busy} className="h-10 rounded-full bg-neutral-900 px-5 text-[13px] font-medium text-white disabled:opacity-50">
              {busy ? t("提交中…") : t("加上去")}
            </button>
          </div>
          {msg && <div className="mt-2 text-[12px] text-red-600">{msg}</div>}
        </div>

        {loading ? (
          <div className="mt-4 space-y-2">{[1, 2, 3].map((i) => <div key={i} className="h-12 animate-pulse rounded-xl bg-neutral-200/60" />)}</div>
        ) : items.length === 0 ? (
          <div className="mt-6 rounded-2xl bg-white p-8 text-center text-[13px] text-neutral-500 ring-1 ring-neutral-200/70">{t("还没有菜，上面加一个")}</div>
        ) : (
          <div className="mt-4 divide-y divide-neutral-100 rounded-2xl bg-white px-4 ring-1 ring-neutral-200/70">
            {items.map((x) => (
              <div key={x.id} className="flex items-center gap-3 py-3">
                {x.photo && <img src={x.photo} alt={x.name} className="h-10 w-10 shrink-0 rounded-lg bg-neutral-100 object-cover" />}
                <div className="min-w-0 flex-1">
                  <div className="text-[14px] font-medium text-neutral-900">
                    {x.name}
                    {x.available === false && <span className="ml-2 rounded bg-neutral-100 px-1.5 py-0.5 text-[11px] text-neutral-500">{t("已下架")}</span>}
                  </div>
                  <div className="mt-0.5 text-[11.5px] text-neutral-400">{x.category || "—"}{x.desc ? ` · ${x.desc}` : ""}</div>
                </div>
                <div className="flex items-center gap-1">
                  <span className="text-[12px] text-neutral-400">RM</span>
                  <input
                    defaultValue={String(x.price ?? 0)}
                    onBlur={(e) => { if (e.target.value !== String(x.price)) changePrice(x, e.target.value) }}
                    inputMode="decimal"
                    className="h-8 w-16 rounded-lg px-2 text-right text-[13px] tabular-nums ring-1 ring-neutral-200 outline-none focus:ring-neutral-900"
                  />
                </div>
                <button type="button" onClick={() => toggle(x)} className="h-8 rounded-full bg-neutral-100 px-3 text-[12px] text-neutral-700">
                  {x.available === false ? t("上架") : t("下架")}
                </button>
                <button type="button" onClick={() => del(x)} className="h-8 rounded-full px-2 text-[12px] text-red-500">
                  {t("删")}
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
