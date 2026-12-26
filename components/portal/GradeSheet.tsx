"use client"

import { useLanguage } from "@/contexts/language-context"
import { scoreToGrade } from "@/lib/utils"

export type GradeSheetRow = {
  id: string
  subject: string
  score: number | null
  letter: string
  cmp?: { from: string; to: string; delta: number } | null
}

function gradeBadge(letter: string) {
  switch (String(letter || "").trim().toUpperCase().charAt(0)) {
    case "A": return "bg-emerald-100 text-emerald-700"
    case "B": return "bg-blue-100 text-blue-700"
    case "C": return "bg-amber-100 text-amber-700"
    case "D": return "bg-orange-100 text-orange-700"
    case "E": return "bg-rose-100 text-rose-700"
    case "F": return "bg-red-100 text-red-700"
    default: return "bg-neutral-100 text-neutral-500"
  }
}

function deltaText(delta: number) {
  return delta > 0 ? `+${delta}级` : delta < 0 ? `${delta}级` : "0级"
}

/** 家长端 / 学生端共用的成绩单：顶部总览 + 每科等级徽章 + 进步级数 */
export default function GradeSheet({ rows }: { rows: GradeSheetRow[] }) {
  const { t } = useLanguage()
  const valid = rows.filter((r) => r.score != null)
  const avg = valid.length
    ? Math.round((valid.reduce((sum, r) => sum + Number(r.score), 0) / valid.length) * 10) / 10
    : null
  const avgLetter = avg != null ? scoreToGrade(avg) : ""
  const passCount = valid.filter((r) => Number(r.score) >= 50).length
  const diffs = rows.map((r) => r.cmp?.delta).filter((d): d is number => d != null)
  const progress = diffs.length ? diffs.reduce((a, b) => a + b, 0) : null

  return (
    <div className="mt-3">
      <div className="grid grid-cols-4 rounded-2xl bg-white px-2 py-3 ring-1 ring-neutral-200">
        <div className="text-center">
          <p className="text-[10.5px] text-neutral-400">{t("平均分")}</p>
          <p className="mt-1 text-[19px] font-bold leading-none tabular-nums text-neutral-900">{avg ?? "—"}</p>
        </div>
        <div className="text-center">
          <p className="text-[10.5px] text-neutral-400">{t("等级")}</p>
          <span className={"mt-1 inline-flex h-6 min-w-6 items-center justify-center rounded-lg px-1.5 text-[13px] font-bold " + gradeBadge(avgLetter)}>{avgLetter || "—"}</span>
        </div>
        <div className="text-center">
          <p className="text-[10.5px] text-neutral-400">{t("及格")}</p>
          <p className="mt-1 text-[19px] font-bold leading-none tabular-nums text-neutral-900">{passCount}<span className="text-[11px] font-normal text-neutral-400">/{valid.length}</span></p>
        </div>
        <div className="text-center">
          <p className="text-[10.5px] text-neutral-400">{t("进步")}</p>
          <p className={"mt-1 text-[19px] font-bold leading-none tabular-nums " + (progress != null && progress > 0 ? "text-emerald-600" : progress != null && progress < 0 ? "text-rose-600" : "text-neutral-400")}>
            {progress != null ? deltaText(progress) : "—"}
          </p>
        </div>
      </div>

      <div className="mt-2.5 divide-y divide-neutral-100 rounded-2xl bg-white px-3.5 ring-1 ring-neutral-200">
        {rows.map((r) => (
          <div key={r.id} className="flex items-center justify-between gap-3 py-3">
            <div className="min-w-0">
              <p className="truncate text-[14px] font-medium text-neutral-900">{r.subject || "—"}</p>
              {r.cmp ? (
                <p className={"mt-0.5 text-[11px] " + (r.cmp.delta > 0 ? "text-emerald-600" : r.cmp.delta < 0 ? "text-rose-600" : "text-neutral-400")}>
                  {r.cmp.from} → {r.cmp.to} · {deltaText(r.cmp.delta)}
                </p>
              ) : null}
            </div>
            <div className="flex shrink-0 items-center gap-2.5">
              <span className="text-[17px] font-semibold tabular-nums text-neutral-900">{r.score ?? "—"}</span>
              <span className={"inline-flex h-9 w-9 items-center justify-center rounded-xl text-[16px] font-bold " + gradeBadge(r.letter || scoreToGrade(r.score))}>
                {String(r.letter || scoreToGrade(r.score) || "—").trim().toUpperCase().charAt(0) || "—"}
              </span>
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}
