"use client"

import { useState } from "react"
import { useLanguage } from "@/contexts/language-context"
import CafeKitchen from "@/components/cafe/CafeKitchen"
import CafeMenuManager from "@/components/cafe/CafeMenuManager"

/**
 * 学生端 · 咖啡馆（2026-12-15 老板：咖啡馆是学生做的，入口放学生端）
 * 两个 tab：厨房（看单、换状态） / 菜单（加菜、改价、下架）
 * 和后台 /cafe-kitchen、/cafe-menu 用的是同一份组件。
 */
export default function MyCafePage() {
  const { t } = useLanguage()
  const [tab, setTab] = useState<"kitchen" | "menu">("kitchen")

  return (
    <div className="pb-28">
      <div className="pt-3 text-[17px] font-semibold text-neutral-900">{t("咖啡馆")}</div>
      <div className="mt-0.5 text-[12px] text-neutral-400">{t("厨房看单、菜单加菜，都在这一页")}</div>

      <div className="mt-3 flex gap-2">
        <button
          type="button"
          onClick={() => setTab("kitchen")}
          className={
            "h-9 rounded-full px-4 text-[13px] font-medium " +
            (tab === "kitchen" ? "bg-neutral-900 text-white" : "bg-white text-neutral-600 ring-1 ring-neutral-200")
          }
        >
          {t("厨房")}
        </button>
        <button
          type="button"
          onClick={() => setTab("menu")}
          className={
            "h-9 rounded-full px-4 text-[13px] font-medium " +
            (tab === "menu" ? "bg-neutral-900 text-white" : "bg-white text-neutral-600 ring-1 ring-neutral-200")
          }
        >
          {t("菜单")}
        </button>
      </div>

      <div className="mt-4">{tab === "kitchen" ? <CafeKitchen /> : <CafeMenuManager />}</div>
    </div>
  )
}
