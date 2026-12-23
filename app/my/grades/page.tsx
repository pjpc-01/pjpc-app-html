"use client"

import { useEffect, useMemo, useState } from "react"
import { useLanguage } from "@/contexts/language-context"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { gradeLetterDiff } from "@/lib/grades"

/**
 * 我的成绩（2026-12-12）
 *
 * 老板：「学生端没成绩，家长端的成绩还有那个什么查询，不是叫你删了吗？
 *        学生端的则是在报告，也删了。」
 *
 * → 外部「学校成绩查询站」的入口从家长端和家长报告页全部撤掉（后台 /grades 还留着）；
 * → 学生端补一个只读成绩页，跟家长端同一套版式：学校成绩 / 安亲班月测。
 *
 * 数据走 PocketBase 代理，服务端会 AND 上「studentId = 我自己」，前端改不掉。
 */

type Grade = { id: string; subject: string; term: string; year: number; score: number | null; letter: string }
type Monthly = { id: string; subject: string; year: number; month: number; score: number | null; fullMarks: number }

const TERM: Record<string, string> = {
  midterm: "年中",
  final: "年末",
  term1: "第一学期",
  term2: "第二学期",
  term3: "第三学期",
  term4: "第四学期",
}

const TERM_ORDER: Record<string, number> = { term1: 1, term2: 2, term3: 3, term4: 4, midterm: 5, final: 6 }

export default function MyGradesPage() {
  const { t } = useLanguage()
  const [tab, setTab] = useState<"school" | "monthly">("school")
  const [grades, setGrades] = useState<Grade[]>([])
  const [monthly, setMonthly] = useState<Monthly[]>([])
  const [busy, setBusy] = useState(true)
  const [err, setErr] = useState("")
  const [pick, setPick] = useState("")

  useEffect(() => {
    let alive = true
    setBusy(true)
    setErr("")
    Promise.all([
      fetch("/api/pocketbase-proxy/api/collections/grades/records?perPage=200&sort=-year", { cache: "no-store" }),
      fetch("/api/pocketbase-proxy/api/collections/monthly_test_scores/records?perPage=200&sort=-year,-month", { cache: "no-store" }),
    ])
      .then(async ([gr, mo]) => {
        const gd = await gr.json().catch(() => ({}))
        const md = await mo.json().catch(() => ({}))
        if (!alive) return
        if (!gr.ok) { setErr(String(gd?.message || gd?.error || t("加载失败"))); return }
        setGrades(Array.isArray(gd?.items) ? gd.items : [])
        setMonthly(Array.isArray(md?.items) ? md.items : [])
      })
      .catch(() => alive && setErr(t("加载失败")))
      .finally(() => alive && setBusy(false))
    return () => { alive = false }
  }, [t])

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

  useEffect(() => {
    if (!termOptions.length) { setPick(""); return }
    if (!termOptions.some((o) => o.key === pick)) setPick(termOptions[0].key)
  }, [termOptions, pick])

  const prevSchool = useMemo(() => {
    const map: Record<string, { key: number; letter: string }[]> = {}
    for (const g of grades) {
      if (g.score == null) continue
      const sub = String(g.subject || "")
      if (!sub) continue
      const order = Number(g.year || 0) * 10 + (TERM_ORDER[String(g.term || "")] || 0)
      ;(map[sub] = map[sub] || []).push({ key: order, letter: String(g.letter || "") })
    }
    for (const k of Object.keys(map)) map[k].sort((a, b) => a.key - b.key)
    return map
  }, [grades])

  const gradeCmp = (g: Grade) => {
    const order = Number(g.year || 0) * 10 + (TERM_ORDER[String(g.term || "")] || 0)
    const list = (prevSchool[String(g.subject || "")] || []).filter((x) => x.key < order)
    if (!list.length) return null
    const prev = list[list.length - 1]
    const delta = gradeLetterDiff(prev.letter, g.letter)
    if (delta == null) return null
    return { from: prev.letter, to: g.letter, delta }
  }

  const shownGrades = useMemo(() => {
    if (!pick) return grades
    return grades.filter((g) => `${Number(g.year || 0)}|${String(g.term || "")}` === pick)
  }, [grades, pick])

  return (
    <div className="pb-8 pt-3">
      <div className="text-[17px] font-semibold text-neutral-900">{t("我的成绩")}</div>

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

      {busy ? (
        <div className="mt-4 space-y-3">
          {[1, 2, 3].map((i) => <div key={i} className="h-12 animate-pulse rounded-xl bg-neutral-200/50" />)}
        </div>
      ) : err ? (
        <div className="pt-6 text-[13px] text-neutral-500">{err}</div>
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
                      <div className="text-[15px] font-medium tabular-nums text-neutral-900">{g.score ?? "—"}</div>
                      <div className="text-[11px] text-neutral-400">
                        {g.letter || ""}
                        {(() => {
                          const cmp = gradeCmp(g)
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
