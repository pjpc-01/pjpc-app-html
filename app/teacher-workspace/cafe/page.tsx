"use client"

import { useState } from "react"
import { useLanguage } from "@/contexts/language-context"
import WorkspaceShell from "@/components/teacher/WorkspaceShell"
import CafeKitchen from "@/components/cafe/CafeKitchen"
import CafeMenuManager from "@/components/cafe/CafeMenuManager"

/**
 * 老师端 · 咖啡馆（2026-12-15 老板：cafe 放老师端）
 * 跟学生端 /my/cafe、后台 /cafe-kitchen /cafe-menu 用同一份组件。
 */
export default function TeacherCafePage() {
  const { t } = useLanguage()
  const [tab, setTab] = useState<"kitchen" | "menu">("kitchen")

  return (
    <WorkspaceShell title={t("咖啡馆")} description={t("厨房看单、菜单加菜，都在这一页")}>
      {() => (
        <div className="pb-4">
          <div className="flex gap-2">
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
      )}
    </WorkspaceShell>
  )
}
