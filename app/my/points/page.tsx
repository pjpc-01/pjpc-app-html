"use client"

import { pbDateKey } from "@/lib/utils"

import { useEffect, useState } from "react"
import Link from "next/link"
import { useLanguage } from "@/contexts/language-context"
import { useStudentHome } from "@/hooks/useStudentHome"
import { AlertCircle, Star } from "lucide-react"

/**
 * 我的积分（2026-12-07 改版：照家长端版式）
 * 标题写第一行、两块数字用圆角白块、流水用 divide-y 列表，不用 PageLayout / Card。
 */
export default function MyPointsPage() {
  const { t } = useLanguage()
  const { data, loading, error, reload } = useStudentHome()
  // 贡献积分并进这一页（老板 2026-12-10：学生找不到「我的贡献」，要跟积分放一起看）
  const [contrib, setContrib] = useState<any>(null)
  useEffect(() => {
    fetch("/api/contribution/summary", { cache: "no-store" })
      .then((r) => r.json())
      .then((d) => { if (d?.success) setContrib(d) })
      .catch(() => {})
  }, [])

  const p = data?.points || { total: 0, monthly: 0, recent: [] }
  const recent: any[] = p.recent || []

  return (
    <div className="pb-8">
      <div className="pt-3 text-[17px] font-semibold text-neutral-900">{t("我的积分")}</div>
      <div className="mt-0.5 text-[12.5px] text-neutral-500">{t("我的积分和每一次变动")}</div>

      {loading ? (
        <div className="mt-4 space-y-3">
          {[1, 2, 3].map((i) => <div key={i} className="h-16 animate-pulse rounded-2xl bg-neutral-200/50" />)}
        </div>
      ) : error ? (
        <div className="mt-6 rounded-2xl bg-white p-4 text-center text-[13px] text-neutral-500 ring-1 ring-neutral-200/70">
          <p className="flex items-center justify-center gap-1.5"><AlertCircle className="h-4 w-4" />{error}</p>
          <button type="button" className="mt-3 rounded-full bg-neutral-900 px-4 py-1.5 text-[12.5px] text-white" onClick={reload}>
            {t("重新加载")}
          </button>
        </div>
      ) : (
        <>
          <div className="mt-3 grid grid-cols-2 gap-3">
            <div className="rounded-2xl bg-white p-4 ring-1 ring-neutral-200/70">
              <div className="text-[12px] text-neutral-400">{t("总积分")}</div>
              <div className="mt-1 text-[26px] font-semibold leading-none tabular-nums text-neutral-900">{p.total}</div>
            </div>
            <div className="rounded-2xl bg-white p-4 ring-1 ring-neutral-200/70">
              <div className="text-[12px] text-neutral-400">{t("本月积分")}</div>
              <div className="mt-1 text-[26px] font-semibold leading-none tabular-nums text-neutral-900">{p.monthly}</div>
            </div>
          </div>

          {contrib && (() => {
            const b = contrib.balance || {}
            const willEarn = Number(b.locked?.willEarn || 0)
            return (
              <Link href="/my/contribution" className="mt-3 block rounded-2xl bg-white p-4 ring-1 ring-neutral-200/70 active:bg-neutral-50">
                <div className="flex items-center justify-between">
                  <span className="flex items-center gap-1.5 text-[12px] text-neutral-400">
                    <Star className="h-3.5 w-3.5" />{t("贡献积分")}
                  </span>
                  <span className="text-[11.5px] text-neutral-400">{t("看明细")} ›</span>
                </div>
                <div className="mt-2 grid grid-cols-3 text-center">
                  <div>
                    <div className="text-[19px] font-semibold leading-none tabular-nums text-neutral-900">{Number(b.available || 0)}</div>
                    <div className="mt-1 text-[11px] text-neutral-400">{t("可用")}</div>
                  </div>
                  <div>
                    <div className="text-[19px] font-semibold leading-none tabular-nums text-amber-600">{willEarn}</div>
                    <div className="mt-1 text-[11px] text-neutral-400">{t("待发放")}</div>
                  </div>
                  <div>
                    <div className="text-[19px] font-semibold leading-none tabular-nums text-neutral-900">{Number(b.contributed || 0)}</div>
                    <div className="mt-1 text-[11px] text-neutral-400">{t("累计贡献")}</div>
                  </div>
                </div>
              </Link>
            )
          })()}

          <div className="mt-4 text-[13px] font-medium text-neutral-900">{t("积分流水")}</div>
          <div className="mt-0.5 text-[11.5px] text-neutral-400">{t("最近")} {recent.length} {t("条")}</div>

          {recent.length === 0 ? (
            <div className="py-12 text-center text-[13px] text-neutral-400">{t("暂无记录")}</div>
          ) : (
            <div className="mt-1 divide-y divide-neutral-100">
              {recent.map((x) => {
                const n = Number(x.amount)
                return (
                  <div key={x.id} className="flex items-center justify-between py-2.5">
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-[13.5px] text-neutral-900">{x.reason || "—"}</div>
                      <div className="mt-0.5 text-[11px] text-neutral-400">{pbDateKey(x.created)}</div>
                    </div>
                    <span className={"shrink-0 text-[14px] font-medium tabular-nums " + (n >= 0 ? "text-emerald-600" : "text-red-600")}>
                      {n > 0 ? "+" : ""}{x.amount}
                    </span>
                  </div>
                )
              })}
            </div>
          )}
        </>
      )}
    </div>
  )
}
