"use client"

import React from "react"
import Link from "next/link"
import { useLanguage } from "@/contexts/language-context"

/**
 * 家长端「帮助」（2026-12-06）
 * 参考图那边叫 Help Centre / Contact Support。这里只写家长真会问的四条，
 * 联系中心先给电话号码（中心资料以后接 centers 表，别写死假号）。
 */

const FAQ = [
  { q: "学费什么时候要缴？", a: "每月 7 日之前。账单在缴费页可以点开看明细。" },
  { q: "孩子缺席，学费会减吗？", a: "不会。因病、假期或其他原因缺席，学费都不延期也不退。" },
  { q: "缴费后多久会更新？", a: "中心收款并登记后，缴费页会显示已付款和收据号。" },
  { q: "资料填错了怎么办？", a: "学生资料在家长端是只读的，请直接联络中心修改。" },
]

export default function ParentHelpPage() {
  const { t } = useLanguage()

  return (
    <div className="pt-3">
      <div className="text-[17px] font-semibold text-neutral-900">{t("帮助")}</div>

      <div className="mt-5 text-[12px] font-medium text-neutral-400">{t("常见问题")}</div>
      <div className="mt-1 divide-y divide-neutral-100">
        {FAQ.map((f) => (
          <div key={f.q} className="py-3">
            <div className="text-[13.5px] text-neutral-900">{t(f.q)}</div>
            <div className="mt-0.5 text-[12.5px] leading-relaxed text-neutral-500">{t(f.a)}</div>
          </div>
        ))}
      </div>

      <div className="mt-6 text-[12px] font-medium text-neutral-400">{t("联系我们")}</div>
      <div className="mt-2 text-[13px] leading-relaxed text-neutral-700">
        <div>PU1 / BATU14</div>
        <div className="mt-0.5 text-neutral-500">{t("WhatsApp 或直接来电都可以，工作日 9:00–18:00。")}</div>
      </div>

      <Link
        href="/parent/dashboard"
        className="mt-8 block rounded-2xl border border-neutral-300 py-3 text-center text-[13.5px] text-neutral-600 active:bg-neutral-50"
      >
        {t("返回首页")}
      </Link>
    </div>
  )
}
