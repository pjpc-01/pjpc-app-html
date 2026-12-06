"use client"

import React, { useEffect, useState } from "react"
import { Download, FileText } from "lucide-react"
import { useParentChild } from "@/hooks/useParentChild"
import { ChildSwitcher } from "@/components/parent/ChildSwitcher"
import { useLanguage } from "@/contexts/language-context"

/**
 * 家长端「报告」（2026-12-06）
 * 数据：student_reports（term / year / 平均分 / 班级名次 / 老师评语）
 * 下载：/api/parent/report/pdf?id= → 内部转发 /api/report/render，同一份模板。
 */

type Row = { id: string; term: string; year: number; reportDate: string; overall: number; midterm: number; final: number; rank: number; teacherComment: string }

const TERM: Record<string, string> = {
  midterm: "年中",
  final: "年末",
  term1: "第一学期",
  term2: "第二学期",
  term3: "第三学期",
  term4: "第四学期",
}

function authToken(): string {
  try {
    const raw = localStorage.getItem("pocketbase_auth")
    if (!raw) return ""
    const p = JSON.parse(raw)
    return String(p?.token || p?.model?.token || "")
  } catch {
    return ""
  }
}

export default function ParentReportsPage() {
  const { kids, kid, select, multi, loading, error } = useParentChild()
  const { t } = useLanguage()
  const [rows, setRows] = useState<Row[]>([])
  const [busy, setBusy] = useState(true)
  const [err, setErr] = useState("")
  const [downloading, setDownloading] = useState("")

  const sid = kid?.id || ""

  useEffect(() => {
    if (!sid) { setBusy(false); return }
    let alive = true
    setBusy(true)
    setErr("")
    fetch(`/api/parent/reports?studentId=${encodeURIComponent(sid)}`, { cache: "no-store" })
      .then((r) => r.json())
      .then((d) => {
        if (!alive) return
        if (!d?.success) { setErr(String(d?.error || t("加载失败"))); return }
        setRows(Array.isArray(d.items) ? d.items : [])
      })
      .catch(() => alive && setErr(t("加载失败")))
      .finally(() => alive && setBusy(false))
    return () => { alive = false }
  }, [sid, t])

  // 下载要带 Authorization，<a href> 不会带 token，只能 fetch → blob
  const download = async (r: Row) => {
    setDownloading(r.id)
    try {
      const res = await fetch(`/api/parent/report/pdf?id=${encodeURIComponent(r.id)}`, {
        headers: { Authorization: authToken() },
        cache: "no-store",
      })
      if (!res.ok) {
        const d = await res.json().catch(() => ({}))
        throw new Error(d?.error || `下载失败（${res.status}）`)
      }
      const blob = await res.blob()
      const url = URL.createObjectURL(blob)
      const a = document.createElement("a")
      a.href = url
      a.download = `Report_${r.term || "report"}_${r.year || ""}.pdf`
      document.body.appendChild(a)
      a.click()
      a.remove()
      setTimeout(() => URL.revokeObjectURL(url), 4000)
    } catch (e: any) {
      setErr(String(e?.message || e))
    } finally {
      setDownloading("")
    }
  }

  return (
    <div className="pt-3">
      <div className="text-[17px] font-semibold text-neutral-900">{t("报告")}</div>
      {multi && <ChildSwitcher kids={kids} current={kid?.id} onSelect={select} />}

      {loading || busy ? (
        <div className="mt-4 space-y-3">
          {[1, 2].map((i) => <div key={i} className="h-16 animate-pulse rounded-xl bg-neutral-200/50" />)}
        </div>
      ) : error || err ? (
        <div className="pt-6 text-[13px] text-neutral-500">{error || err}</div>
      ) : rows.length === 0 ? (
        <div className="py-12 text-center text-[13px] text-neutral-400">{t("还没有报告")}</div>
      ) : (
        <div className="mt-2 space-y-3">
          {rows.map((r) => (
            <div key={r.id} className="rounded-2xl bg-white p-3.5 ring-1 ring-neutral-200">
              <div className="flex items-center gap-2">
                <FileText className="h-4 w-4 shrink-0 text-neutral-400" />
                <div className="min-w-0 flex-1">
                  <div className="text-[14px] font-medium text-neutral-900">
                    {t(TERM[String(r.term || "")] || r.term || "—")} · {r.year || ""}
                  </div>
                  <div className="mt-0.5 text-[11.5px] text-neutral-400">
                    {r.reportDate ? String(r.reportDate).slice(0, 10) : ""}
                    {r.overall ? ` · 平均 ${r.overall}` : ""}
                    {r.rank ? ` · 第 ${r.rank} 名` : ""}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => download(r)}
                  disabled={downloading === r.id}
                  className="flex shrink-0 items-center gap-1 rounded-xl bg-neutral-900 px-3 py-2 text-[12px] font-medium text-white disabled:opacity-50"
                >
                  <Download className="h-3.5 w-3.5" />
                  {downloading === r.id ? t("生成中") : t("下载 PDF")}
                </button>
              </div>
              {r.teacherComment && (
                <p className="mt-2 line-clamp-3 text-[12px] leading-relaxed text-neutral-500">{r.teacherComment}</p>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
