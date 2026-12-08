"use client"

import { useEffect, useState } from "react"
import { AlertCircle, Smartphone, Check, Clock } from "lucide-react"
import { useLanguage } from "@/contexts/language-context"

/**
 * 学生端「手机签到簿」（2026-12-08）
 *
 * 纸本一栏两个时间两个签名：
 *   Date | Time | Sign | Time | Sign | Remark
 * → 这里按同一个记录结构：交手机（in）、领回（out），签名自动用登录身份，不用手写。
 * 数据走 /api/phone-log，学生只能记自己（服务端用登录学生 id，不看前端传的值）。
 */

type Row = {
  id: string
  log_date: string
  in_time?: string
  out_time?: string
  in_sign?: string
  out_sign?: string
  remark?: string
}

export default function MyPhonePage() {
  const { t } = useLanguage()
  const [today, setToday] = useState("")
  const [todayRow, setTodayRow] = useState<Row | null>(null)
  const [rows, setRows] = useState<Row[]>([])
  const [busy, setBusy] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState("")
  const [remark, setRemark] = useState("")
  const [flash, setFlash] = useState("")

  const load = async () => {
    setBusy(true)
    try {
      const r = await fetch("/api/phone-log", { cache: "no-store" })
      const d = await r.json()
      if (!d?.success) { setError(String(d?.error || t("加载失败"))); return }
      setToday(String(d.today || ""))
      setTodayRow(d.today_row || null)
      setRows(Array.isArray(d.rows) ? d.rows : [])
      setError("")
    } catch {
      setError(t("加载失败"))
    } finally {
      setBusy(false)
    }
  }

  useEffect(() => { void load() }, [])

  async function act(action: "in" | "out") {
    setSaving(true); setFlash(""); setError("")
    try {
      const r = await fetch("/api/phone-log", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, remark: remark || undefined }),
      })
      const d = await r.json()
      if (!d?.success) { setError(String(d?.error || t("没记上，再试一次"))); return }
      setRemark("")
      setFlash(action === "in" ? t("交手机时间已记下") : t("领回手机时间已记下"))
      await load()
      setTimeout(() => setFlash(""), 2500)
    } catch {
      setError(t("没记上，再试一次"))
    } finally {
      setSaving(false)
    }
  }

  const inTime = todayRow?.in_time || ""
  const outTime = todayRow?.out_time || ""
  const state: "none" | "in" | "done" = outTime ? "done" : inTime ? "in" : "none"

  return (
    <div className="pb-6">
      <div className="pt-3 text-[17px] font-semibold text-neutral-900">{t("手机签到簿")}</div>
      <div className="mt-0.5 text-[12px] text-neutral-400">
        {today || ""} · {t("交手机和领回手机都按这里，签名用你的账号名")}
      </div>

      {error && (
        <div className="mt-3 flex items-center gap-1.5 rounded-xl bg-red-50 px-3 py-2 text-[12px] text-red-700">
          <AlertCircle className="h-4 w-4" />{error}
        </div>
      )}

      {/* 今天 */}
      <div className="mt-3 rounded-2xl bg-white p-4 ring-1 ring-neutral-200/70">
        <div className="flex items-center gap-2">
          <Smartphone className="h-4 w-4 text-neutral-400" strokeWidth={1.8} />
          <div className="text-[13px] font-medium text-neutral-900">
            {state === "none" ? t("今天还没交手机") : state === "in" ? t("手机在柜台") : t("今天已经领回了")}
          </div>
        </div>

        {state !== "none" && (
          <div className="mt-3 grid grid-cols-2 gap-2">
            <div className="rounded-xl bg-neutral-50 p-2.5">
              <div className="text-[10.5px] text-neutral-400">{t("交手机")}</div>
              <div className="mt-0.5 text-[16px] font-semibold tabular-nums text-neutral-900">{inTime || "—"}</div>
              <div className="text-[10.5px] text-neutral-400">{todayRow?.in_sign || ""}</div>
            </div>
            <div className="rounded-xl bg-neutral-50 p-2.5">
              <div className="text-[10.5px] text-neutral-400">{t("领回")}</div>
              <div className="mt-0.5 text-[16px] font-semibold tabular-nums text-neutral-900">{outTime || "—"}</div>
              <div className="text-[10.5px] text-neutral-400">{todayRow?.out_sign || ""}</div>
            </div>
          </div>
        )}

        {state !== "done" && (
          <>
            <div className="mt-3 flex flex-wrap gap-1.5">
              {["回家", "没带手机", "要早走"].map((x) => (
                <button
                  key={x}
                  type="button"
                  onClick={() => setRemark(x)}
                  className={"rounded-full px-2.5 py-1 text-[11.5px] " + (remark === x ? "bg-neutral-900 text-white" : "bg-neutral-100 text-neutral-600")}
                >
                  {t(x)}
                </button>
              ))}
            </div>
            <input
              value={remark}
              onChange={(e) => setRemark(e.target.value)}
              placeholder={t("备注（选填）：放哪一格、手机型号")}
              className="mt-2 w-full rounded-xl border border-neutral-200 bg-white px-3 py-2 text-[12.5px] outline-none focus:border-neutral-900"
            />
            <button
              type="button"
              disabled={saving}
              onClick={() => void act(state === "none" ? "in" : "out")}
              className={"mt-2 w-full rounded-xl py-3 text-[14px] font-medium text-white active:opacity-90 " + (saving ? "bg-neutral-400" : "bg-neutral-900")}
            >
              {saving ? t("记录中…") : state === "none" ? t("我现在交手机") : t("我要领回手机")}
            </button>
          </>
        )}

        {state === "done" && (
          <div className="mt-3 flex items-center gap-1.5 rounded-xl bg-emerald-50 px-3 py-2 text-[12px] text-emerald-800">
            <Check className="h-4 w-4" />
            {t("交和领都记好了，明天再交时重新点")}
          </div>
        )}

        {flash && <div className="mt-2 text-center text-[11.5px] text-neutral-500">{flash}</div>}
      </div>

      {/* 之前几天 */}
      <div className="mt-4 text-[13.5px] font-semibold text-neutral-900">{t("最近记录")}</div>
      {busy ? (
        <div className="mt-2 space-y-2">
          {[1, 2, 3].map((i) => <div key={i} className="h-11 animate-pulse rounded-xl bg-neutral-200/40" />)}
        </div>
      ) : rows.length === 0 ? (
        <div className="py-8 text-center text-[12.5px] text-neutral-400">{t("还没有记录")}</div>
      ) : (
        <div className="mt-1 divide-y divide-neutral-100">
          {rows.map((r) => (
            <div key={r.id} className="flex items-center gap-3 py-2.5">
              <div className="w-[70px] shrink-0 text-[11.5px] tabular-nums text-neutral-400">{String(r.log_date || "").slice(0, 10)}</div>
              <div className="min-w-0 flex-1 text-[12.5px] text-neutral-800">
                <span className="inline-flex items-center gap-1 tabular-nums">
                  <Clock className="h-3 w-3 text-neutral-300" />{r.in_time || "—"}
                </span>
                <span className="mx-1.5 text-neutral-300">→</span>
                <span className="tabular-nums">{r.out_time || "—"}</span>
                {r.remark ? <span className="ml-2 text-[11px] text-neutral-400">{r.remark}</span> : null}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
