"use client"

import { useEffect } from "react"
import { useLanguage } from "@/contexts/language-context"
import { CAFE_PAY, CAFE_PAY_LABEL as PAY_LABEL } from "./cafe-pay"

type Line = { name: string; price: number; qty: number }
export type DetailOrder = {
  id: string; seq: number; code?: string; table?: string; customer?: string
  items: Line[]; total: number; note?: string; status: string; created: string
  paid?: boolean; payment_method?: string; paid_at?: string
}

/**
 * 咖啡馆订单详情弹层（2026-12-16 老板要的）：厨房屏那张卡点「详情」就开这个，
 * 看完整时间 / 客人 / 备注 / 每项单价小计 / 收款方式与时间，也能在这里收款、取消收款、开收据。
 */
export default function CafeOrderDetail({
  order,
  statusLabel,
  busy,
  onClose,
  onPay,
  onUnpay,
  onReceipt,
  readOnly,
}: {
  order: DetailOrder
  statusLabel: string
  busy: boolean
  onClose: () => void
  onPay: (method: string) => void
  onUnpay: () => void
  onReceipt: () => void
  readOnly?: boolean
}) {
  const { t } = useLanguage()

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose() }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [onClose])

  const code = order.code || `${order.table || ""}${String(order.seq).padStart(2, "0")}`
  const fmt = (v?: string) =>
    v ? new Date(String(v).replace(" ", "T")).toLocaleString("en-GB", {
      timeZone: "Asia/Kuala_Lumpur", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit",
    }) : ""

  return (
    <div className="fixed inset-0 z-[65] flex items-end justify-center bg-black/40 sm:items-center" onClick={onClose}>
      <div
        className="max-h-[88vh] w-full max-w-md overflow-y-auto rounded-t-3xl bg-white p-5 sm:rounded-3xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-baseline gap-2">
            <span className="text-[24px] font-bold leading-none tabular-nums text-neutral-900">#{code}</span>
            <span className="rounded-full bg-neutral-100 px-2 py-0.5 text-[11px] font-medium text-neutral-600">{statusLabel}</span>
          </div>
          <button type="button" onClick={onClose} className="rounded-full px-2 py-1 text-[12.5px] text-neutral-500">
            {t("关闭")}
          </button>
        </div>

        <div className="mt-3 space-y-1.5 text-[12.5px] text-neutral-600">
          <div className="flex justify-between gap-3">
            <span className="text-neutral-400">{t("桌")}</span>
            <span className="font-medium text-neutral-800">{order.table || "-"}</span>
          </div>
          {order.customer && (
            <div className="flex justify-between gap-3">
              <span className="text-neutral-400">{t("客人")}</span>
              <span className="font-medium text-neutral-800">{order.customer}</span>
            </div>
          )}
          <div className="flex justify-between gap-3">
            <span className="text-neutral-400">{t("下单时间")}</span>
            <span className="tabular-nums">{fmt(order.created)}</span>
          </div>
          <div className="flex justify-between gap-3">
            <span className="text-neutral-400">{t("收款")}</span>
            <span className={"tabular-nums " + (order.paid ? "text-emerald-700" : "text-rose-600")}>
              {order.paid
                ? `${t(PAY_LABEL[order.payment_method || ""] || "已收")}${order.paid_at ? " · " + fmt(order.paid_at) : ""}`
                : t("未收款")}
            </span>
          </div>
        </div>

        <div className="mt-4 divide-y divide-neutral-100 border-y border-neutral-100">
          {order.items.map((l, i) => (
            <div key={i} className="flex items-center justify-between gap-2 py-2 text-[13px]">
              <span className="min-w-0 flex-1 text-neutral-900">{l.name}</span>
              <span className="shrink-0 tabular-nums text-neutral-400">RM {Number(l.price).toFixed(2)} × {l.qty}</span>
              <span className="w-[4.5rem] shrink-0 text-right font-medium tabular-nums text-neutral-800">
                RM {(Number(l.price) * Number(l.qty)).toFixed(2)}
              </span>
            </div>
          ))}
          <div className="flex items-center justify-between py-2 text-[14px] font-bold text-neutral-900">
            <span>{t("合计")}</span>
            <span className="tabular-nums">RM {Number(order.total).toFixed(2)}</span>
          </div>
        </div>

        {order.note && (
          <div className="mt-3 rounded-xl bg-amber-50 px-3 py-2 text-[12.5px] text-amber-800">
            {t("备注")}: {order.note}
          </div>
        )}

        <div className="mt-4">
          <span className={"text-[12.5px] " + (order.paid ? "text-emerald-600" : "text-rose-600")}>
            {order.paid ? t("已收") : t("未收款")}
          </span>
          {!readOnly && (
          <div className="mt-1.5 grid grid-cols-3 gap-2">
            {CAFE_PAY.map((pm) => {
              const on = !!order.paid && order.payment_method === pm.key
              return (
                <button
                  key={pm.key}
                  type="button"
                  disabled={busy}
                  onClick={() => onPay(pm.key)}
                  className={
                    "h-11 rounded-xl text-[14px] font-medium ring-1 disabled:opacity-60 " +
                    (on ? "bg-emerald-600 text-white ring-emerald-600" : "bg-white text-neutral-700 ring-neutral-200 active:bg-neutral-100")
                  }
                >
                  {t(pm.label)}
                </button>
              )
            })}
          </div>
          )}
        </div>

        {order.paid && (
          <div className="mt-2 flex items-center gap-2">
            <button
              type="button"
              onClick={onReceipt}
              className="rounded-lg px-2.5 py-2 text-[13px] text-neutral-500 underline underline-offset-2"
            >
              {t("收据")}
            </button>
            {!readOnly && (
              <button
                type="button"
                disabled={busy}
                onClick={onUnpay}
                className="rounded-lg px-2.5 py-2 text-[13px] text-rose-600 underline underline-offset-2 disabled:opacity-60"
              >
                {t("取消收款")}
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  )
}
