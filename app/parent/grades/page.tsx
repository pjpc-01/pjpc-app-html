"use client"

import React, { useEffect, useState } from "react"
import { useParentChild } from "@/hooks/useParentChild"
import { ChildSwitcher } from "@/components/parent/ChildSwitcher"
import { useGrades, GradeRecord } from "@/hooks/useGrades"
import { useLanguage } from "@/contexts/language-context"

/**
 * 家长端成绩（2026-12-05 改成一列）
 * 数据：grades（subject / score / grade_letter / term / year），走既有 useGrades。
 */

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
  const { getStudentGrades } = useGrades()
  const { t } = useLanguage()
  const [map, setMap] = useState<Record<string, GradeRecord[]>>({})
  const [busy, setBusy] = useState(true)

  const ids = kid ? [kid.id] : []
  const key = ids.join(",")

  useEffect(() => {
    if (!ids.length) { setBusy(false); return }
    let alive = true
    ;(async () => {
      try {
        const out: Record<string, GradeRecord[]> = {}
        for (const id of ids) out[id] = await getStudentGrades(id)
        if (alive) setMap(out)
      } finally {
        if (alive) setBusy(false)
      }
    })()
    return () => { alive = false }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])

  const all = Object.values(map).flat()

  return (
    <div className="pt-3">
      <div className="text-[17px] font-semibold text-neutral-900">{t("成绩")}</div>
      {multi && <ChildSwitcher kids={kids} current={kid?.id} onSelect={select} />}

      {loading || busy ? (
        <div className="mt-4 space-y-3">
          {[1, 2, 3].map((i) => <div key={i} className="h-12 animate-pulse rounded-xl bg-neutral-200/50" />)}
        </div>
      ) : error ? (
        <div className="pt-6 text-[13px] text-neutral-500">{error}</div>
      ) : all.length === 0 ? (
        <div className="py-12 text-center text-[13px] text-neutral-400">{t("还没有成绩记录")}</div>
      ) : (
        <div className="mt-1 divide-y divide-neutral-100">
          {all.map((g: any) => (
            <div key={g.id} className="flex items-center py-3">
              <div className="min-w-0 flex-1">
                <div className="text-[14px] text-neutral-900">{g.subject || "—"}</div>
                <div className="mt-0.5 text-[11.5px] text-neutral-400">
                  {TERM[String(g.term || "")] || g.term || ""}
                  {g.year ? ` · ${g.year}` : ""}
                </div>
              </div>
              <div className="text-right">
                <div className="text-[15px] font-medium tabular-nums text-neutral-900">{g.score ?? "—"}</div>
                <div className="text-[11px] text-neutral-400">{g.grade_letter || ""}</div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
