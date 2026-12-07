"use client"

import React from "react"
import { useRouter } from "next/navigation"
import { useAuth } from "@/contexts/pocketbase-auth-context"
import { useLanguage } from "@/contexts/language-context"
import ThemeChooser from "@/components/portal/ThemeChooser"

/**
 * 家长端「设置」（2026-12-06）
 * 只放三件真事：语言、登录账号、退出。没有开关是假的（通知开关后端还没有），先不摆。
 */

export default function ParentSettingsPage() {
  const { t, language, setLanguage } = useLanguage()
  const { userProfile, logout } = useAuth()
  const router = useRouter()

  return (
    <div className="pt-3">
      <div className="text-[17px] font-semibold text-neutral-900">{t("设置")}</div>

      <div className="mt-5 text-[12px] font-medium text-neutral-400">{t("语言")}</div>
      <div className="mt-2 flex gap-2">
        {[["zh", "中文"], ["en", "English"]].map(([k, label]) => (
          <button
            key={k}
            type="button"
            onClick={() => setLanguage(k as any)}
            className={
              "rounded-full px-3 py-1.5 text-[12.5px] " +
              (language === k ? "bg-neutral-900 text-white" : "bg-white text-neutral-600 ring-1 ring-neutral-200")
            }
          >
            {label}
          </button>
        ))}
      </div>

      <div className="mt-5 text-[12px] font-medium text-neutral-400">{t("外观")}</div>
      <div className="mt-2">
        <ThemeChooser />
      </div>

      <div className="mt-5 text-[12px] font-medium text-neutral-400">{t("登录账号")}</div>
      <div className="mt-2 divide-y divide-neutral-100">
        <div className="flex justify-between py-2.5 text-[13px]">
          <span className="text-neutral-400">{t("账号")}</span>
          <span className="text-neutral-900">{userProfile?.email || "—"}</span>
        </div>
        <div className="flex justify-between py-2.5 text-[13px]">
          <span className="text-neutral-400">{t("名称")}</span>
          <span className="text-neutral-900">{userProfile?.name || "—"}</span>
        </div>
      </div>

      <button
        type="button"
        onClick={async () => { await logout(); router.replace("/login") }}
        className="mt-6 w-full rounded-2xl border border-neutral-300 py-3 text-[13.5px] text-neutral-600 active:bg-neutral-50"
      >
        {t("退出登录")}
      </button>

      <div className="mt-6 text-center text-[11px] text-neutral-400">PJPC</div>
    </div>
  )
}
