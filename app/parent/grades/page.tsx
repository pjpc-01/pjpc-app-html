"use client"

import React, { useEffect, useMemo, useState } from "react"
import { useParentChild } from "@/hooks/useParentChild"
import { ChildSwitcher } from "@/components/parent/ChildSwitcher"
import { useLanguage } from "@/contexts/language-context"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { gradeLetterDiff } from "@/lib/grades"

/**
 * 家长端成绩（2026-12-06 改版）
 *
 * 老板要「学校成绩 + 安亲班月测」，最省事又不多一个入口的做法：
 * 同一页两个 tab —— 学校成绩（grades）/ 安亲班月测（monthly_test_scores）。
 * 数据走 /api/parent/academic（服务端代取，只能看自己孩子）。
 */

type Grade = { id: string; subject: string; term: string; year: number; score: number | null; letter: string; comment: string }
type Monthly = { id: string; subject: string; year: number; month: number; score: number | null; fullMarks: number; notes: string }

const TERM: Record<string, string> = {
  midterm: "年中",
  final: "年末",
  term1: "第一学期",
  term2: "第二学期",
  term3: "第三学期",
  term4: "第四学期",
}

/** 学期排序用：term4 > term3 > term2 > term1，年末 > 年中（越靠后越新） */
const TERM_ORDER: Record<string, number> = { term1: 1, term2: 2, term3: 3, term4: 4, midterm: 5, final: 6 }

export default function ParentGradesPage() {
  const { kids, kid, select, multi, loading, error } = useParentChild()
  const { t } = useLanguage()
  const [tab, setTab] = useState<"school" | "monthly">("school")
  const [grades, setGrades] = useState<Grade[]>([])
  const [monthly, setMonthly] = useState<Monthly[]>([])
  const [busy, setBusy] = useState(true)
  const [err, setErr] = useState("")
  /** 选中的「年份|学期」，空 = 还在等数据自动选最新 */
  const [pick, setPick] = useState("")

  const sid = kid?.id || ""

  // 可选的「年份 + 学期」组合（从成绩里推，没数据的学期不摆出来）
  const termOptions = useMemo(() => {
    const map = new Map<string, { key: string; year: number; term: string }>()
    for (const g of grades) {
      const term = String(g.term || "")
      const year = Number(g.year || 0)
      if (!term && !year) continue
      const key = `${year}|${term}`
      if (!map.has(key)) map.set(key, { key, year, term })
    }
    return [...map.values()].sort(
      (a, b) => b.year - a.year || (TERM_ORDER[b.term] || 0) - (TERM_ORDER[a.term] || 0)
    )
  }, [grades])

  // 换孩子 / 第一次拿到数据时，默认选最新那一学期
  useEffect(() => {
    if (!termOptions.length) { setPick(""); return }
    if (!termOptions.some((o) => o.key === pick)) setPick(termOptions[0].key)
  }, [termOptions, pick])

  /** 同一科的上一次成绩（学校成绩按 学期倒序、月测按月份倒序），用来算进步/退步 */
  const prevSchool = useMemo(() => {
    const map: Record<string, { key: number; score: number; letter: string }[]> = {}
    for (const g of grades) {
      if (g.score == null) continue
      const sub = String(g.subject || "")
      if (!sub) continue
      const order = Number(g.year || 0) * 10 + (TERM_ORDER[String(g.term || "")] || 0)
      ;(map[sub] = map[sub] || []).push({ key: order, score: Number(g.score), letter: String(g.letter || "") })
    }
    for (const k of Object.keys(map)) map[k].sort((a, b) => a.key - b.key)
    return map
  }, [grades])

  const schoolDelta = (g: Grade) => {
    if (g.score == null) return null
    const order = Number(g.year || 0) * 10 + (TERM_ORDER[String(g.term || "")] || 0)
    const list = (prevSchool[String(g.subject || "")] || []).filter((x) => x.key < order)
    if (!list.length) return null
    return Number(g.score) - list[list.length - 1].score
  }

  const schoolGradeCmp = (g: Grade) => {
    const order = Number(g.year || 0) * 10 + (TERM_ORDER[String(g.term || "")] || 0)
    const list = (prevSchool[String(g.subject || "")] || []).filter((x) => x.key < order)
    if (!list.length) return null
    const prev = list[list.length - 1]
    const delta = gradeLetterDiff(prev.letter, g.letter)
    if (delta == null) return null
    return { from: prev.letter, to: g.letter, delta }
  }

  const prevMonthly = useMemo(() => {
    const map: Record<string, { key: number; pct: number }[]> = {}
    for (const m of monthly) {
      if (m.score == null) continue
      const full = Number(m.fullMarks || 100) || 100
      const key = Number(m.year || 0) * 100 + Number(m.month || 0)
      ;(map[String(m.subject || "")] = map[String(m.subject || "")] || []).push({
        key,
        pct: (Number(m.score) / full) * 100,
      })
    }
    for (const k of Object.keys(map)) map[k].sort((a, b) => a.key - b.key)
    return map
  }, [monthly])

  const monthlyDelta = (m: Monthly) => {
    if (m.score == null) return null
    const full = Number(m.fullMarks || 100) || 100
    const key = Number(m.year || 0) * 100 + Number(m.month || 0)
    const list = (prevMonthly[String(m.subject || "")] || []).filter((x) => x.key < key)
    if (!list.length) return null
    return (Number(m.score) / full) * 100 - list[list.length - 1].pct
  }

  const Trend = ({ delta }: { delta: number | null }) => {
    if (delta == null || Math.abs(delta) < 0.5) return null
    const up = delta > 0
    return (
      <span className={"ml-1.5 text-[11px] tabular-nums " + (up ? "text-emerald-600" : "text-rose-600")}>
        {up ? "↑" : "↓"}
        {Math.abs(Math.round(delta))}
      </span>
    )
  }

  const shownGrades = useMemo(() => {
    if (!pick) return grades
    return grades.filter((g) => `${Number(g.year || 0)}|${String(g.term || "")}` === pick)
  }, [grades, pick])

  useEffect(() => {
    if (!sid) { setBusy(false); return }
    let alive = true
    setBusy(true)
    setErr("")
    fetch(`/api/parent/academic?studentId=${encodeURIComponent(sid)}`, { cache: "no-store" })
      .then((r) => r.json())
      .then((d) => {
        if (!alive) return
        if (!d?.success) { setErr(String(d?.error || t("加载失败"))); return }
        setGrades(Array.isArray(d.grades) ? d.grades : [])
        setMonthly(Array.isArray(d.monthly) ? d.monthly : [])
      })
      .catch(() => alive && setErr(t("加载失败")))
      .finally(() => alive && setBusy(false))
    return () => { alive = false }
  }, [sid, t])

  return (
    <div className="pt-3">
      <div className="text-[17px] font-semibold text-neutral-900">{t("成绩")}</div>
      {multi && <ChildSwitcher kids={kids} current={kid?.id} onSelect={select} />}

      <div className="mt-3 flex gap-2">
        {([["school", "学校成绩"], ["monthly", "安亲班月测"]] as const).map(([k, label]) => (
          <button
            key={k}
            type="button"
            onClick={() => setTab(k)}
            className={
              "rounded-full px-3 py-1.5 text-[12.5px] " +
              (tab === k ? "bg-neutral-900 text-white" : "bg-white text-neutral-600 ring-1 ring-neutral-200")
            }
          >
            {t(label)}
          </button>
        ))}
      </div>

      {loading || busy ? (
        <div className="mt-4 space-y-3">
          {[1, 2, 3].map((i) => <div key={i} className="h-12 animate-pulse rounded-xl bg-neutral-200/50" />)}
        </div>
      ) : error || err ? (
        <div className="pt-6 text-[13px] text-neutral-500">{error || err}</div>
      ) : tab === "school" ? (
        grades.length === 0 ? (
          <div className="py-12 text-center text-[13px] text-neutral-400">{t("还没有成绩记录")}</div>
        ) : (
          <>
            {termOptions.length > 1 && (
              <div className="mt-3">
                <Select value={pick} onValueChange={setPick}>
                  <SelectTrigger className="h-9 w-auto min-w-[8.5rem] text-[13px]">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {termOptions.map((o) => (
                      <SelectItem key={o.key} value={o.key}>
                        {t(TERM[o.term] || o.term || "—")}
                        {o.year ? ` ${o.year}` : ""}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}
            {shownGrades.length === 0 ? (
              <div className="py-12 text-center text-[13px] text-neutral-400">{t("这学期还没有成绩")}</div>
            ) : (
          <div className="mt-2 divide-y divide-neutral-100">
            {shownGrades.map((g) => (
              <div key={g.id} className="flex items-center py-3">
                <div className="min-w-0 flex-1">
                  <div className="text-[14px] text-neutral-900">{g.subject || "—"}</div>
                  <div className="mt-0.5 text-[11.5px] text-neutral-400">
                    {t(TERM[String(g.term || "")] || g.term || "")}
                    {g.year ? ` · ${g.year}` : ""}
                  </div>
                </div>
                <div className="text-right">
                  <div className="text-[15px] font-medium tabular-nums text-neutral-900">
                    {g.score ?? "—"}
                    <Trend delta={schoolDelta(g)} />
                  </div>
                  <div className="text-[11px] text-neutral-400">
                    {g.letter || ""}
                    {(() => {
                      const cmp = schoolGradeCmp(g)
                      if (!cmp) return null
                      return (
                        <span className={"ml-1.5 " + (cmp.delta > 0 ? "text-emerald-600" : cmp.delta < 0 ? "text-rose-600" : "text-neutral-400")}>
                          {cmp.from}→{cmp.to} {cmp.delta > 0 ? `+${cmp.delta}级` : cmp.delta < 0 ? `${cmp.delta}级` : "0级"}
                        </span>
                      )
                    })()}
                  </div>
                </div>
              </div>
            ))}
          </div>
            )}
          </>
        )
      ) : monthly.length === 0 ? (
        <div className="py-12 text-center text-[13px] text-neutral-400">{t("还没有月测成绩")}</div>
      ) : (
        <div className="mt-2 space-y-4">
          {Object.entries(
            monthly.reduce<Record<string, Monthly[]>>((acc, m) => {
              const key = `${m.year}-${String(m.month).padStart(2, "0")}`
              ;(acc[key] = acc[key] || []).push(m)
              return acc
            }, {})
          )
            .sort((a, b) => b[0].localeCompare(a[0]))
            .map(([key, rows]) => (
              <div key={key}>
                <div className="text-[11.5px] font-medium text-neutral-400">{key}</div>
                <div className="mt-1 divide-y divide-neutral-100">
                  {rows.map((m) => (
                    <div key={m.id} className="flex items-center py-2.5">
                      <div className="min-w-0 flex-1 text-[14px] text-neutral-900">{m.subject || "—"}</div>
                      <div className="text-right text-[14px] tabular-nums text-neutral-900">
                        {m.score ?? "—"}
                        <Trend delta={monthlyDelta(m)} />
                        {m.fullMarks ? <span className="text-[11.5px] text-neutral-400"> / {m.fullMarks}</span> : null}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ))}
        </div>
      )}
    </div>
  )
}
