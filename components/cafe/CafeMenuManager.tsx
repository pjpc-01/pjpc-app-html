"use client"

import { useEffect, useRef, useState } from "react"
import { useLanguage } from "@/contexts/language-context"

/**
 * 咖啡馆菜单管理（2026-12-15 建）—— 学生自己加/改/下架。
 * 加完立即出现在 /cafe 点单页。
 */
const CAT_KEY: Record<string, string> = { "Main Course": "主食", "Drinks": "饮料", "Desserts": "甜点" }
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
  const [role, setRole] = useState("")
  const photoFor = useRef<string>("")
  const fileRef = useRef<HTMLInputElement | null>(null)

  useEffect(() => {
    try {
      const raw = localStorage.getItem("pocketbase_auth")
      const rec = raw ? JSON.parse(raw)?.record : null
      setRole(String(rec?.role || ""))
    } catch {}
  }, [])

  // 照片：选完先在浏览器压成 420 方图（JPEG q0.8）再存 data URL，避免原图几 MB 直接进库
  const shrink = async (f: File): Promise<string> => {
    const url = URL.createObjectURL(f)
    try {
      const img = await new Promise<HTMLImageElement>((res, rej) => {
        const i = new Image()
        i.onload = () => res(i)
        i.onerror = () => rej(new Error("图片读不了"))
        i.src = url
      })
      const S = 420
      const cv = document.createElement("canvas")
      cv.width = S; cv.height = S
      const ctx = cv.getContext("2d")
      if (!ctx) throw new Error("图片处理失败")
      ctx.fillStyle = "#fffaf3"
      ctx.fillRect(0, 0, S, S)
      const r = Math.min(S / img.width, S / img.height)
      const w = img.width * r, h = img.height * r
      ctx.drawImage(img, (S - w) / 2, (S - h) / 2, w, h)
      return cv.toDataURL("image/jpeg", 0.8)
    } finally {
      URL.revokeObjectURL(url)
    }
  }

  const pickPhoto = (x: Item) => {
    photoFor.current = x.id
    fileRef.current?.click()
  }

  const onPhotoPicked = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0]
    e.target.value = ""
    if (!f || !photoFor.current) return
    const id = photoFor.current
    setMsg("")
    try {
      const photo = await shrink(f)
      const r = await fetch("/api/cafe/menu", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, photoData: photo }),
      })
      const d = await r.json().catch(() => ({}))
      if (!r.ok || !d?.success) throw new Error(d?.error || t("提交失败"))
      await load()
    } catch (err: any) {
      setMsg(String(err?.message || err))
    }
  }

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
            <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={onPhotoPicked} />
            {items.map((x) => (
              <div key={x.id} className="flex items-center gap-3 py-3">
                <button
                  type="button"
                  onClick={() => pickPhoto(x)}
                  title={t("换照片")}
                  className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-neutral-100 text-[10.5px] text-neutral-500"
                >
                  {x.photo ? (
                    <img src={x.photo} alt={x.name} className="h-full w-full object-cover" />
                  ) : (
                    t("照片")
                  )}
                </button>
                <div className="min-w-0 flex-1">
                  <div className="text-[14px] font-medium text-neutral-900">
                    {x.name}
                    {x.available === false && <span className="ml-2 rounded bg-neutral-100 px-1.5 py-0.5 text-[11px] text-neutral-500">{t("已下架")}</span>}
                  </div>
                  <div className="mt-0.5 text-[11.5px] text-neutral-400">{x.category ? t(CAT_KEY[x.category] || x.category) : "—"}{x.desc ? ` · ${x.desc}` : ""}</div>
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
                {role !== "student" && (
                  <button type="button" onClick={() => del(x)} className="h-8 rounded-full px-2 text-[12px] text-red-500">
                    {t("删")}
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
