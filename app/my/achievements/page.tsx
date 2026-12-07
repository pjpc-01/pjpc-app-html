"use client"

import { useCallback, useEffect, useState } from "react"
import { AlertCircle, Check } from "lucide-react"
import { useLanguage } from "@/contexts/language-context"

/**
 * 我的成就（2026-12-07 改版：照家长端版式）
 * 达成条件自动解锁，可挑一个当称号。去掉了 PageLayout / Card / Button 组件，
 * 改成圆角白块 + 纯按钮。
 */
type Ach = { id: string; code: string; name: string; description: string; icon: string; condition: string; earned: boolean }

export default function MyAchievementsPage() {
  const { t } = useLanguage()
  const [items, setItems] = useState<Ach[]>([])
  const [title, setTitle] = useState("")
  const [titleIcon, setTitleIcon] = useState("")
  const [stats, setStats] = useState<any>({})
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState("")
  const [busy, setBusy] = useState("")

  const load = useCallback(async () => {
    setLoading(true); setError("")
    try {
      const r = await fetch("/api/achievements")
      const d = await r.json().catch(() => ({}))
      if (!r.ok || !d?.success) throw new Error(d?.error || `加载失败（HTTP ${r.status}）`)
      setItems(d.achievements || [])
      setTitle(d.student?.title || "")
      setTitleIcon(d.student?.title_icon || "")
      setStats(d.stats || {})
    } catch (e: any) {
      setError(String(e?.message || e))
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => { load() }, [load])

  const setAsTitle = async (a: Ach) => {
    setBusy(a.code); setError("")
    try {
      const isCurrent = title === a.name
      const r = await fetch("/api/achievements", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code: isCurrent ? "" : a.code }),
      })
      const d = await r.json().catch(() => ({}))
      if (!r.ok || !d?.success) throw new Error(d?.error || `设置失败（HTTP ${r.status}）`)
      setTitle(d.title || ""); setTitleIcon(d.title_icon || "")
    } catch (e: any) {
      setError(String(e?.message || e))
    } finally {
      setBusy("")
    }
  }

  const earned = items.filter((x) => x.earned)
  const locked = items.filter((x) => !x.earned)

  return (
    <div className="pb-8">
      <div className="pt-3 text-[17px] font-semibold text-neutral-900">{t("我的成就")}</div>
      <div className="mt-0.5 text-[12.5px] text-neutral-500">{t("达成条件自动解锁，可以挑一个当自己的称号")}</div>

      <div className="mt-3 rounded-2xl bg-white p-4 ring-1 ring-neutral-200/70">
        <div className="text-[12px] text-neutral-400">{t("我现在的称号")}</div>
        <div className="mt-0.5 text-[16px] font-semibold text-neutral-900">
          {title ? `${titleIcon} ${title}` : t("还没设称号")}
        </div>
        <div className="mt-3 grid grid-cols-3 gap-2">
          {[
            { v: `${earned.length}/${items.length}`, l: t("已解锁") },
            { v: stats.contributed ?? 0, l: t("累计贡献") },
            { v: stats.points ?? 0, l: t("总积分") },
          ].map((x) => (
            <div key={x.l} className="text-center">
              <div className="text-[15px] font-semibold tabular-nums text-neutral-900">{x.v}</div>
              <div className="mt-0.5 text-[11px] text-neutral-500">{x.l}</div>
            </div>
          ))}
        </div>
      </div>

      {error && (
        <div className="mt-3 flex items-center gap-1.5 rounded-xl bg-red-50 px-3 py-2 text-[12.5px] text-red-600">
          <AlertCircle className="h-4 w-4" />{error}
        </div>
      )}

      {loading ? (
        <div className="mt-4 space-y-3">
          {[1, 2, 3].map((i) => <div key={i} className="h-24 animate-pulse rounded-2xl bg-neutral-200/50" />)}
        </div>
      ) : (
        <>
          <div className="mt-4 text-[13px] font-medium text-neutral-900">{t("已解锁")} ({earned.length})</div>
          {earned.length === 0 ? (
            <div className="py-10 text-center text-[13px] text-neutral-400">{t("还没解锁成就，继续努力")}</div>
          ) : (
            <div className="mt-2 grid grid-cols-2 gap-2.5">
              {earned.map((a) => (
                <div key={a.id} className="rounded-2xl bg-white p-3 text-center ring-1 ring-amber-200/80">
                  <div className="text-[26px] leading-none">{a.icon || "🏅"}</div>
                  <div className="mt-1.5 text-[13px] font-medium text-neutral-900">{t(a.name)}</div>
                  <div className="mt-0.5 text-[10.5px] leading-snug text-neutral-400">{t(a.condition)}</div>
                  <button
                    type="button"
                    disabled={busy === a.code}
                    onClick={() => setAsTitle(a)}
                    className={
                      "mt-2 w-full rounded-full py-1.5 text-[11.5px] font-medium disabled:opacity-50 " +
                      (title === a.name ? "bg-white text-neutral-700 ring-1 ring-neutral-300" : "bg-neutral-900 text-white")
                    }
                  >
                    {title === a.name ? <span className="inline-flex items-center gap-1"><Check className="h-3 w-3" />{t("使用中")}</span> : t("设为称号")}
                  </button>
                </div>
              ))}
            </div>
          )}

          {locked.length > 0 && (
            <>
              <div className="mt-4 text-[13px] font-medium text-neutral-900">{t("还没解锁")} ({locked.length})</div>
              <div className="mt-2 grid grid-cols-2 gap-2.5">
                {locked.map((a) => (
                  <div key={a.id} className="rounded-2xl bg-white/60 p-3 text-center ring-1 ring-neutral-200/60">
                    <div className="text-[26px] leading-none opacity-40 grayscale">{a.icon || "🏅"}</div>
                    <div className="mt-1.5 text-[13px] text-neutral-600">{t(a.name)}</div>
                    <div className="mt-0.5 text-[10.5px] leading-snug text-neutral-400">{t(a.condition)}</div>
                  </div>
                ))}
              </div>
            </>
          )}
        </>
      )}
    </div>
  )
}
