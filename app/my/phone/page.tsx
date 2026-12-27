"use client"

import { useEffect, useState } from "react"
import { AlertCircle, Smartphone, Check, Clock } from "lucide-react"
import { useLanguage } from "@/contexts/language-context"

/**
 * 学生端「学生手机使用记录表 / Student Mobile Usage Log」（2026-12-09 重做）
 *
 * 一天会来回几次：
 *   交手机（手机放柜台）→ 领回（开始用）→ 再交（用够了）→ 再领回 …
 *
 * 每一轮记一行：
 *   No | 日期 | 交手机 | 领回 | 保管时长 | 使用时长 | 使用目的 | 备注
 *   保管时长 = 领回 − 交手机      （手机躺在柜台的时间）
 *   使用时长 = 下次交手机 − 这次领回（学生真正拿着手机的时间）
 *
 * 老板 2026-12-09：以前把保管时长标成「使用时长」，数字是反的；
 * 而且领回后就不让再交，一天只能记一次。现在按轮次来。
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
  custody_min?: number | null
  usage_min?: number | null
  seq?: number
}

function dur(min?: number | null) {
  if (min === null || min === undefined) return "—"
  if (min < 0) return "—"
  const h = Math.floor(min / 60), m = min % 60
  return h > 0 ? `${h}h ${String(m).padStart(2, "0")}m` : `${m}m`
}

function toMin(t?: string) {
  if (!t) return null
  const [h, m] = String(t).split(":").map(Number)
  return Number.isFinite(h) && Number.isFinite(m) ? h * 60 + m : null
}

function nowMin() {
  const d = new Date()
  return d.getHours() * 60 + d.getMinutes()
}

export default function MyPhonePage() {
  const { t, language } = useLanguage()
  const [today, setToday] = useState("")
  const [todayRow, setTodayRow] = useState<Row | null>(null)
  const [state, setState] = useState<"none" | "custody" | "using">("none")
  const [rows, setRows] = useState<Row[]>([])
  const [busy, setBusy] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState("")
  const [purpose, setPurpose] = useState("")
  const [remark, setRemark] = useState("")
  const [flash, setFlash] = useState("")
  const [courseOnly, setCourseOnly] = useState(false)
  const [, setTick] = useState(0)

  const load = async () => {
    setBusy(true)
    try {
      const r = await fetch("/api/phone-log", { cache: "no-store" })
      const d = await r.json()
      if (!d?.success) { setError(String(d?.error || t("加载失败"))); return }
      setToday(String(d.today || ""))
      setCourseOnly(Boolean(d.course_only))
      setTodayRow(d.today_row || null)
      setState((d.state as any) || "none")
      setRows(Array.isArray(d.rows) ? d.rows : [])
      setError("")
    } catch {
      setError(t("加载失败"))
    } finally {
      setBusy(false)
    }
  }

  useEffect(() => { void load() }, [])
  // 保管/使用中的分钟数要一直走
  useEffect(() => {
    const id = setInterval(() => setTick(x => x + 1), 30000)
    return () => clearInterval(id)
  }, [])

  // 已经选过用途就回填，别让学生重复选
  useEffect(() => {
    if (todayRow?.purpose && !purpose) setPurpose(String(todayRow.purpose))
    if (todayRow?.remark && !remark) setRemark(String(todayRow.remark))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [todayRow])

  async function act(action: "in" | "out") {
    if (action === "out" && !purpose) { setError(t("请先选择使用目的")); return }
    setSaving(true); setFlash(""); setError("")
    try {
      const r = await fetch("/api/phone-log", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, purpose: purpose || undefined, remark: remark || undefined }),
      })
      const d = await r.json()
      if (!d?.success) { setError(String(d?.error || t("没记上，再试一次"))); return }
      setRemark(""); setPurpose("")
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
  const usingNow = state === "using" ? (toMin(outTime) === null ? null : nowMin() - toMin(outTime)!) : null
  // 只有今天的保管记录才显示「我要领回手机」；隔天没领回的旧记录不再给领回按钮
  const canReturn = state === "custody" && String(todayRow?.log_date || "").slice(0, 10) === today
  const purposeLabel = (k?: string) => {
    const p = PURPOSE.find((x) => x.key === String(k || ""))
    return p ? (language === "zh" ? p.zh : p.en) : ""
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
            {state === "none" ? t("今天还没交手机") : state === "custody" ? t("手机在柜台（保管中）") : t("手机在你手上（使用中）")}
          </div>
        </div>

        {state !== "none" && (
          <div className="mt-3 grid grid-cols-3 gap-2">
            <div className="rounded-xl bg-neutral-50 p-2.5">
              <div className="text-[10.5px] text-neutral-400">{t("交手机")}</div>
              <div className="mt-0.5 text-[15px] font-semibold tabular-nums text-neutral-900">{inTime || "—"}</div>
            </div>
            <div className="rounded-xl bg-neutral-50 p-2.5">
              <div className="text-[10.5px] text-neutral-400">{t("领回")}</div>
              <div className="mt-0.5 text-[15px] font-semibold tabular-nums text-neutral-900">{outTime || "—"}</div>
            </div>
            <div className="rounded-xl bg-neutral-50 p-2.5">
              <div className="text-[10.5px] text-neutral-400">
                {state === "custody" ? t("保管中") : t("使用中")}
              </div>
              <div className="mt-0.5 text-[15px] font-semibold tabular-nums text-neutral-900">
                {state === "using" ? dur(usingNow) : "—"}
              </div>
            </div>
          </div>
        )}

        {/* 今天已经来回几次 */}
        {rows.filter(r => String(r.log_date || "").slice(0, 10) === today).length > 1 && (
          <div className="mt-2 text-[11px] text-neutral-400">
            {t("今天第")}{rows.filter(r => String(r.log_date || "").slice(0, 10) === today).length}{t("次交手机")}
          </div>
        )}

        {canReturn ? (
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
                  {language === "zh" ? p.zh : p.en}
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
              disabled={saving || !purpose}
              onClick={() => void act("out")}
              className={"mt-2 w-full rounded-xl py-3 text-[14px] font-medium text-white active:opacity-90 " + (saving || !purpose ? "bg-neutral-300" : "bg-neutral-900")}
            >
              {saving ? t("记录中…") : t("我要领回手机")}
            </button>
          </>
        ) : (
          <>
            {state === "using" && (
              <div className="mt-3 rounded-xl bg-amber-50 px-3 py-2 text-[11.5px] leading-relaxed text-amber-800">
                {t("用完或放学就点下面交回，使用时长会记到那一刻。")}
              </div>
            )}
            <button
              type="button"
              disabled={saving}
              onClick={() => void act("in")}
              className={"mt-2 w-full rounded-xl py-3 text-[14px] font-medium text-white active:opacity-90 " + (saving ? "bg-neutral-400" : "bg-neutral-900")}
            >
              {saving ? t("记录中…") : state === "using" ? t("手机交回柜台") : t("我现在交手机")}
            </button>
          </>
        )}

        {state === "using" && todayRow && (
          <div className="mt-3 text-[11.5px] text-neutral-500">
            {t("使用目的")}{t("：")}{purposeLabel(todayRow.purpose) || "—"}
            {todayRow.remark ? ` · ${todayRow.remark}` : ""}
          </div>
        )}

        {canReturn && (
          <div className="mt-2 flex items-center gap-1.5 rounded-xl bg-emerald-50 px-3 py-2 text-[12px] text-emerald-800">
            <Check className="h-4 w-4" />
            {t("手机已交柜台，要领回时再点一次")}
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
            <div key={r.id} className="py-2.5">
              <div className="flex items-center gap-2">
                <div className="w-[70px] shrink-0 text-[11.5px] tabular-nums text-neutral-400">
                  {String(r.log_date || "").slice(0, 10)}
                  {r.seq && r.seq > 1 ? <span className="ml-1 text-neutral-300">#{r.seq}</span> : null}
                </div>
                <div className="min-w-0 flex-1 text-[12.5px] text-neutral-800">
                  <span className="inline-flex items-center gap-1 tabular-nums">
                    <Clock className="h-3 w-3 text-neutral-300" />{r.in_time || "—"}
                  </span>
                  <span className="mx-1.5 text-neutral-300">→</span>
                  <span className="tabular-nums">{r.out_time || (String(r.log_date || "").slice(0, 10) < today ? t("未领回") : "—")}</span>
                </div>
              </div>
              <div className="mt-1 flex flex-wrap gap-x-3 pl-[78px] text-[11px] text-neutral-500">
                <span>{t("保管")} {dur(r.custody_min)}</span>
                <span>{t("使用")} {r.out_time ? dur(r.usage_min) : "—"}</span>
                {(r.purpose || r.remark) && (
                  <span className="text-neutral-400">
                    {purposeLabel(r.purpose)}
                    {r.remark ? ` · ${r.remark}` : ""}
                  </span>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
      </>
      )}
    </div>
  )
}
