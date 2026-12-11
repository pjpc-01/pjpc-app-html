"use client"

import { ExternalLink, GraduationCap } from "lucide-react"
import { useLanguage } from "@/contexts/language-context"
import { SCHOOL_RESULT_SITE } from "@/lib/portal-links"

/**
 * 家长端「中学成绩单查询」入口（2026-12-08）
 *
 * 学校的成绩单不在我们系统里，是学校自己的查询站（选年级 → 选班 → IC 后 4 位）。
 * 这里只做一个跳转入口 + 三步说明，不在我们的页面里收集任何学号/IC。
 */
export default function SchoolResultCard() {
  const { t } = useLanguage()
  const s = SCHOOL_RESULT_SITE

  return (
    <div className="mt-3 rounded-2xl bg-white p-3 ring-1 ring-neutral-200/70">
      <div className="flex items-start gap-2">
        <GraduationCap className="mt-0.5 h-4 w-4 shrink-0 text-neutral-400" strokeWidth={1.8} />
        <div className="min-w-0 flex-1">
          <div className="text-[13px] font-medium text-neutral-900">{t(s.title)}</div>
          <div className="mt-0.5 text-[11.5px] text-neutral-400">{s.school}</div>
          <div className="mt-1.5 text-[11.5px] leading-relaxed text-neutral-500">
            {t("学校的系统，按顺序填")}
            <div className="mt-1 flex flex-wrap items-center gap-1">
              {s.steps.map((x, i) => (
                <span key={x} className="flex items-center gap-1">
                  <span className="rounded-md bg-neutral-100 px-1.5 py-0.5">{t(x)}</span>
                  {i < s.steps.length - 1 ? <span className="text-neutral-300">→</span> : null}
                </span>
              ))}
            </div>
            <div className="mt-1">{t("我们自己这里不存 IC 和学号。")}</div>
          </div>
          <a
            href={s.url}
            target="_blank"
            rel="noopener noreferrer"
            className="mt-2 inline-flex items-center gap-1 rounded-full bg-neutral-900 px-3 py-1.5 text-[12px] text-white active:bg-neutral-800"
          >
            {t("打开查询")}
            <ExternalLink className="h-3.5 w-3.5" />
          </a>
        </div>
      </div>
    </div>
  )
}
