"use client"

import { useEffect, useState } from "react"
import { AlertCircle } from "lucide-react"
import { useLanguage } from "@/contexts/language-context"
import SchoolResultList from "@/components/parent/SchoolResultList"

/**
 * 我的报告（2026-12-07 改版：照家长端版式）
 * 走 PB 代理读 student_reports —— 代理按登录学生自动加「只看自己」条件。
 */
export default function MyReportsPage() {
  const { t } = useLanguage()
  const [rows, setRows] = useState<any[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState("")

  const load = async () => {
    setLoading(true)
    try {
      const r = await fetch("/api/pocketbase-proxy/api/collections/student_reports/records?perPage=50&sort=-created")
      const d = await r.json().catch(() => ({}))
      if (!r.ok) throw new Error(d?.message || d?.error || `加载失败（HTTP ${r.status}）`)
      setRows(d?.items || [])
      setError("")
    } catch (e: any) {
      setError(String(e?.message || e))
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => { load() }, [])

  return (
    <div className="pb-8">
      <div className="pt-3 text-[17px] font-semibold text-neutral-900">{t("我的报告")}</div>
      <div className="mt-0.5 text-[12.5px] text-neutral-500">{t("每个学期的成绩报告")}</div>

      <SchoolResultList />

      {loading ? (
        <div className="mt-4 space-y-3">
          {[1, 2, 3].map((i) => <div key={i} className="h-14 animate-pulse rounded-xl bg-neutral-200/50" />)}
        </div>
      ) : error ? (
        <div className="mt-6 rounded-2xl bg-white p-4 text-center text-[13px] text-neutral-500 ring-1 ring-neutral-200/70">
          <p className="flex items-center justify-center gap-1.5"><AlertCircle className="h-4 w-4" />{error}</p>
          <button type="button" className="mt-3 rounded-full bg-neutral-900 px-4 py-1.5 text-[12.5px] text-white" onClick={load}>
            {t("重新加载")}
          </button>
        </div>
      ) : rows.length === 0 ? (
        <div className="py-12 text-center text-[13px] text-neutral-400">{t("还没有报告")}</div>
      ) : (
        <div className="mt-2 divide-y divide-neutral-100">
          {rows.map((r) => (
            <a key={r.id} href={`/student-report/${r.id}`} className="flex items-center justify-between py-3">
              <span className="text-[14px] text-neutral-900">
                {r.term || "—"} · {r.year || "—"}
              </span>
              <span className="text-[12.5px] text-neutral-400">{t("查看")}</span>
            </a>
          ))}
        </div>
      )}
    </div>
  )
}
