"use client"

import { useEffect, useState } from "react"
import { AlertCircle, Smartphone, Check, Clock } from "lucide-react"
import { useLanguage } from "@/contexts/language-context"

/**
 * 学生端「学生手机使用记录表 / Student Mobile Usage Log」（2026-12-08）
 *
 * 纸本格式（老板给的）：
 *   No | 日期 Date | 领取时间 Taken At | 归还时间 Returned At | 使用时长 Duration | 使用目的 Purpose(✓) | 备注 Remarks
 * Purpose 五个：玩 Play / 上网 Internet / 回家 Go Home / 功课 Homework / 找资料 Research
 *
 * 学生自己点：交手机（Taken At）→ 领回（Returned At），签名用账号名，
 * 时长由两个时间算出来，不让人填。数据走 /api/phone-log，学生只能记自己。
 */

const PURPOSE: Array<{ key: string; zh: string; en: string }> = [
  { key: "play", zh: "玩", en: "Play" },
  { key: "internet", zh: "上网", en: "Internet" },
  { key: "go_home", zh: "回家", en: "Go Home" },
  { key: "homework", zh: "功课", en: "Homework" },
  { key: "research", zh: "找资料", en: "Research" },
]

type Row = {
  id: string
  log_date: string
  in_time?: string
  out_time?: string
  in_sign?: string
  out_sign?: string
  remark?: string
  purpose?: string
  duration_min?: number | null
}

function dur(min?: number | null) {
  if (min === null || min === undefined) return "—"
  const h = Math.floor(min / 60), m = min % 60
  return h > 0 ? `${h}h ${String(m).padStart(2, "0")}m` : `${m}m`
}

export default function MyPhonePage() {
  const { t } = useLanguage()
  const [today, setToday] = useState("")
  const [todayRow, setTodayRow] = useState<Row | null>(null)
  const [rows, setRows] = useState<Row[]>([])
  const [busy, setBusy] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState("")
  const [purpose, setPurpose] = useState("")
  const [remark, setRemark] = useState("")
  const [flash, setFlash] = useState("")
  const [courseOnly, setCourseOnly] = useState(false)

  const load = async () => {
    setBusy(true)
    try {
      const r = await fetch("/api/phone-log", { cache: "no-store" })
      const d = await r.json()
      if (!d?.success) { setError(String(d?.error || t("加载失败"))); return }
      setToday(String(d.today || ""))
      setCourseOnly(Boolean(d.course_only))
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

  // 已经选过用途就回填，别让学生重复选
  useEffect(() => {
    if (todayRow?.purpose && !purpose) setPurpose(String(todayRow.purpose))
    if (todayRow?.remark && !remark) setRemark(String(todayRow.remark))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [todayRow])

  async function act(action: "in" | "out") {
    setSaving(true); setFlash(""); setError("")
    try {
      const r = await fetch("/api/phone-log", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, purpose: purpose || undefined, remark: remark || undefined }),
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
  const purposeLabel = (k?: string) => {
    const p = PURPOSE.find((x) => x.key === String(k || ""))
    return p ? `${p.zh} ${p.en}` : ""
  }

  return (
    <div className="pb-6">
      <div className="pt-3 text-[17px] font-semibold text-neutral-900">{t("手机使用记录")}</div>
      <div className="mt-0.5 text-[12px] text-neutral-400">
        {today || ""} · {t("交手机、领回各点一次，时长自动算")}
      </div>

      {error && (
        <div className="mt-3 flex items-center gap-1.5 rounded-xl bg-red-50 px-3 py-2 text-[12px] text-red-700">
          <AlertCircle className="h-4 w-4" />{error}
        </div>
      )}

      {/* 只上拳课（MMA）的同学不用交手机 */}
      {courseOnly ? (
        <div className="mt-3 rounded-2xl bg-white p-4 text-[12.5px] leading-relaxed text-neutral-600 ring-1 ring-neutral-200/70">
          {t("你只上拳课（MMA），不用交手机，这一页不用管。")}
        </div>
      ) : (
      <>
      {/* 今天 */}
      <div className="mt-3 rounded-2xl bg-white p-4 ring-1 ring-neutral-200/70">
        <div className="flex items-center gap-2">
          <Smartphone className="h-4 w-4 text-neutral-400" strokeWidth={1.8} />
          <div className="text-[13px] font-medium text-neutral-900">
            {state === "none" ? t("今天还没交手机") : state === "in" ? t("手机在柜台") : t("今天已经领回了")}
          </div>
        </div>

        {state !== "none" && (
          <div className="mt-3 grid grid-cols-3 gap-2">
            <div className="rounded-xl bg-neutral-50 p-2.5">
              <div className="text-[10.5px] text-neutral-400">{t("领取时间")}</div>
              <div className="mt-0.5 text-[15px] font-semibold tabular-nums text-neutral-900">{inTime || "—"}</div>
            </div>
            <div className="rounded-xl bg-neutral-50 p-2.5">
              <div className="text-[10.5px] text-neutral-400">{t("归还时间")}</div>
              <div className="mt-0.5 text-[15px] font-semibold tabular-nums text-neutral-900">{outTime || "—"}</div>
            </div>
            <div className="rounded-xl bg-neutral-50 p-2.5">
              <div className="text-[10.5px] text-neutral-400">{t("使用时长")}</div>
              <div className="mt-0.5 text-[15px] font-semibold tabular-nums text-neutral-900">
                {outTime ? dur(todayRow?.duration_min) : "—"}
              </div>
            </div>
          </div>
        )}

        {state !== "done" && (
          <>
            <div className="mt-3 text-[11.5px] text-neutral-500">{t("使用目的（选一个）")}</div>
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              {PURPOSE.map((p) => (
                <button
                  key={p.key}
                  type="button"
                  onClick={() => setPurpose(p.key)}
                  className={
                    "rounded-full px-2.5 py-1 text-[11.5px] " +
                    (purpose === p.key ? "bg-neutral-900 text-white" : "bg-neutral-100 text-neutral-600")
                  }
                >
                  {p.zh} · {p.en}
                </button>
              ))}
            </div>

            <input
              value={remark}
              onChange={(e) => setRemark(e.target.value)}
              placeholder={t("备注 Remarks（选填）")}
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
          <>
            <div className="mt-3 text-[11.5px] text-neutral-500">
              {t("使用目的")}{t("：")}{purposeLabel(todayRow?.purpose) || "—"}
              {todayRow?.remark ? ` · ${todayRow.remark}` : ""}
            </div>
            <div className="mt-2 flex items-center gap-1.5 rounded-xl bg-emerald-50 px-3 py-2 text-[12px] text-emerald-800">
              <Check className="h-4 w-4" />
              {t("交和领都记好了，明天再交时重新点")}
            </div>
          </>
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
            <div key={r.id} className="py-2.5">
              <div className="flex items-center gap-2">
                <div className="w-[70px] shrink-0 text-[11.5px] tabular-nums text-neutral-400">{String(r.log_date || "").slice(0, 10)}</div>
                <div className="min-w-0 flex-1 text-[12.5px] text-neutral-800">
                  <span className="inline-flex items-center gap-1 tabular-nums">
                    <Clock className="h-3 w-3 text-neutral-300" />{r.in_time || "—"}
                  </span>
                  <span className="mx-1.5 text-neutral-300">→</span>
                  <span className="tabular-nums">{r.out_time || "—"}</span>
                  {r.out_time ? <span className="ml-1.5 text-[11px] text-neutral-400">{dur(r.duration_min)}</span> : null}
                </div>
              </div>
              {(r.purpose || r.remark) && (
                <div className="mt-0.5 pl-[78px] text-[11px] text-neutral-400">
                  {purposeLabel(r.purpose)}
                  {r.remark ? ` · ${r.remark}` : ""}
                </div>
              )}
            </div>
          ))}
        </div>
      )}
      </>
      )}
    </div>
  )
}
