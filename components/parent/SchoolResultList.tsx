"use client"

import { useEffect, useState } from "react"
import { FileText, GraduationCap } from "lucide-react"
import { useLanguage } from "@/contexts/language-context"
import { pbDateKey } from "@/lib/utils"

/**
 * 家长 / 学生端：只看老师已经存好的学校成绩单（2026-12-11）
 *
 * 老板定调：家长不用自己去学校网站查 —— 管理员在后台查好、存档，家长点开就能看。
 * 所以这里没有任何输入框，只有「已存档的成绩单」列表；没有就提示等老师上传。
 */
type Saved = { id: string; exam_title: string; created: string; file?: string[]; form?: string; kelas?: string }

export default function SchoolResultList({ studentId }: { studentId?: string }) {
  const { t } = useLanguage()
  const [items, setItems] = useState<Saved[]>([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let alive = true
    ;(async () => {
      try {
        const q = studentId ? `&studentId=${encodeURIComponent(studentId)}` : ""
        const r = await fetch(`/api/school-result?action=saved${q}`, { cache: "no-store" })
        const d = await r.json().catch(() => ({}))
        if (!alive) return
        setItems(Array.isArray(d?.items) ? d.items : [])
      } catch {
        if (alive) setItems([])
      } finally {
        if (alive) setLoading(false)
      }
    })()
    return () => { alive = false }
  }, [studentId])

  return (
    <div className="mt-3 rounded-2xl bg-white p-3 ring-1 ring-neutral-200/70">
      <div className="flex items-start gap-2">
        <GraduationCap className="mt-0.5 h-4 w-4 shrink-0 text-neutral-400" strokeWidth={1.8} />
        <div className="min-w-0 flex-1">
          <div className="text-[13px] font-medium text-neutral-900">{t("学校成绩单")}</div>
          <div className="mt-0.5 text-[11.5px] text-neutral-400">{t("学校期末成绩单，老师查好后放在这里")}</div>
        </div>
      </div>

      {loading ? (
        <div className="mt-3 h-10 animate-pulse rounded-xl bg-neutral-100" />
      ) : items.length === 0 ? (
        <div className="mt-3 rounded-xl bg-neutral-50 px-3 py-3 text-[12px] leading-relaxed text-neutral-500">
          {t("还没有成绩单。学校出成绩后老师会统一查好上传，到时候这里就能点开。")}
        </div>
      ) : (
        <div className="mt-2 divide-y divide-neutral-100">
          {items.map((s) => {
            const f = Array.isArray(s.file) ? (s.file[0] || "") : String(s.file || "")
            return (
              <a
                key={s.id}
                href={`/api/school-result?action=file&id=${encodeURIComponent(s.id)}&f=${encodeURIComponent(f)}`}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center justify-between gap-2 py-2.5"
              >
                <div className="min-w-0">
                  <div className="truncate text-[13px] text-neutral-900">{s.exam_title || t("成绩单")}</div>
                  <div className="text-[10.5px] text-neutral-400">
                    {[s.form, s.kelas].filter(Boolean).join(" · ")}
                    {s.created ? ` · ${pbDateKey(s.created)}` : ""}
                  </div>
                </div>
                <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-neutral-900 px-2.5 py-1 text-[11.5px] text-white">
                  <FileText className="h-3 w-3" />{t("打开")}
                </span>
              </a>
            )
          })}
        </div>
      )}
    </div>
  )
}
