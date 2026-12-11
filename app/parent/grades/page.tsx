"use client"

import React, { useEffect, useState } from "react"
import { useParentChild } from "@/hooks/useParentChild"
import { ChildSwitcher } from "@/components/parent/ChildSwitcher"
import SchoolResultList from "@/components/parent/SchoolResultList"
import { useLanguage } from "@/contexts/language-context"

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

export default function ParentGradesPage() {
  const { kids, kid, select, multi, loading, error } = useParentChild()
  const { t } = useLanguage()
  const [tab, setTab] = useState<"school" | "monthly">("school")
  const [grades, setGrades] = useState<Grade[]>([])
  const [monthly, setMonthly] = useState<Monthly[]>([])
  const [busy, setBusy] = useState(true)
  const [err, setErr] = useState("")

  const sid = kid?.id || ""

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

      {/* 学校成绩单入口（学校自己的查询站，2026-12-08 换站） */}
      {tab === "school" && <SchoolResultList studentId={kid?.id} />}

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
          <div className="mt-2 divide-y divide-neutral-100">
            {grades.map((g) => (
              <div key={g.id} className="flex items-center py-3">
                <div className="min-w-0 flex-1">
                  <div className="text-[14px] text-neutral-900">{g.subject || "—"}</div>
                  <div className="mt-0.5 text-[11.5px] text-neutral-400">
                    {t(TERM[String(g.term || "")] || g.term || "")}
                    {g.year ? ` · ${g.year}` : ""}
                  </div>
                </div>
                <div className="text-right">
                  <div className="text-[15px] font-medium tabular-nums text-neutral-900">{g.score ?? "—"}</div>
                  <div className="text-[11px] text-neutral-400">{g.letter || ""}</div>
                </div>
              </div>
            ))}
          </div>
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
