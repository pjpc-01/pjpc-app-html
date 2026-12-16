"use client"

import { useEffect } from "react"
import { useLanguage } from "@/contexts/language-context"
import { CAFE_PAY_LABEL } from "./cafe-pay"

type Line = { name: string; price: number; qty: number }
export type ReceiptOrder = {
  id: string; seq: number; code?: string; day?: string; table?: string
  items: Line[]; total: number; paid?: boolean; payment_method?: string; created: string
}

/**
 * 咖啡馆收据（2026-12-16）—— 只出给客人的小票，不碰财务 receipts 那套。
 * 厨房屏点「收据」弹出这张，按「打印 / 存 PDF」走浏览器打印（纸宽 76mm，小票机 / A4 都能印）。
 */
export default function CafeReceipt({ order, onClose }: { order: ReceiptOrder; onClose: () => void }) {
  const { t } = useLanguage()

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose() }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [onClose])

  const code = order.code || `${order.table || ""}${String(order.seq).padStart(2, "0")}`
  const d = new Date(String(order.created).replace(" ", "T"))
  const dateStr = d.toLocaleString("en-GB", {
    timeZone: "Asia/Kuala_Lumpur", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit",
  })
  const method = CAFE_PAY_LABEL[order.payment_method || ""] || ""

  return (
    <div
      className="fixed inset-0 z-[70] flex items-start justify-center overflow-y-auto bg-black/40 p-4"
      onClick={onClose}
    >
      <style>{`@media print { .cafe-receipt-paper { width: 76mm !important; } }`}</style>
      <div className="w-full max-w-[340px]" onClick={(e) => e.stopPropagation()}>
        <div className="no-print mb-2 flex items-center justify-between gap-2">
          <button type="button" onClick={onClose} className="rounded-full bg-white/90 px-3 py-1.5 text-[12.5px] text-neutral-700">
            {t("关闭")}
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="rounded-full bg-neutral-900 px-4 py-1.5 text-[12.5px] font-medium text-white"
          >
            {t("打印 / 存 PDF")}
          </button>
        </div>

        <div className="print-area cafe-receipt-paper rounded-2xl bg-white p-5 text-neutral-900">
          <div className="text-center">
            <div className="text-[16px] font-bold tracking-wide">Warm Little Home Café</div>
            <div className="mt-0.5 text-[10.5px] text-neutral-500">PJPC</div>
          </div>

          <div className="mt-3 border-y border-dashed border-neutral-300 py-2 text-[12px]">
            <div className="flex justify-between py-0.5">
              <span className="text-neutral-500">{t("订单号")}</span>
              <span className="font-semibold">#{code}</span>
            </div>
            {order.table && (
              <div className="flex justify-between py-0.5">
                <span className="text-neutral-500">{t("桌")}</span>
                <span>{order.table}</span>
              </div>
            )}
            <div className="flex justify-between py-0.5">
              <span className="text-neutral-500">{t("日期")}</span>
              <span className="tabular-nums">{dateStr}</span>
            </div>
            <div className="flex justify-between py-0.5">
              <span className="text-neutral-500">{t("付款方式")}</span>
              <span>{method ? t(method) : "-"}</span>
            </div>
          </div>

          <div className="py-2 text-[12px]">
            {order.items.map((l, i) => (
              <div key={i} className="flex justify-between py-0.5">
                <span className="pr-2">{l.name} ×{l.qty}</span>
                <span className="shrink-0 tabular-nums">RM {(Number(l.price) * Number(l.qty)).toFixed(2)}</span>
              </div>
            ))}
          </div>

          <div className="flex justify-between border-y border-dashed border-neutral-300 py-2 text-[13px] font-bold">
            <span>{t("合计")}</span>
            <span className="tabular-nums">RM {Number(order.total).toFixed(2)}</span>
          </div>

          <div className="pt-3 text-center text-[11.5px] text-neutral-500">{t("谢谢光临")}</div>
        </div>
      </div>
    </div>
  )
}
