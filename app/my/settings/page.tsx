"use client"

import { useRouter } from "next/navigation"
import ThemeChooser from "@/components/portal/ThemeChooser"
import { useAuth } from "@/contexts/pocketbase-auth-context"
import { useLanguage } from "@/contexts/language-context"

/**
 * 学生端「设置」（2026-12-06）
 *
 * 学生以前没有自己的设置页，主题只能靠后台 `/settings`（学生进不去）。
 * 这里跟家长端同一套：语言、外观（两列主题块）、账号信息、退出。
 */
export default function MySettingsPage() {
  const { t, language, setLanguage } = useLanguage()
  const { userProfile, logout } = useAuth()
  const router = useRouter()

  return (
    <div className="pb-8">
      <div className="pt-3 text-[17px] font-semibold text-neutral-900">{t("设置")}</div>
      <div className="mt-0.5 text-[12.5px] text-neutral-500">{t("语言、外观与登录账号")}</div>
      <div className="max-w-md space-y-5 p-4 md:p-6">
        <section>
          <div className="text-[12px] font-medium text-neutral-400">{t("语言")}</div>
          <div className="mt-2 flex gap-2">
            {[["zh", "中文"], ["en", "English"]].map(([k, label]) => (
              <button
                key={k}
                type="button"
                onClick={() => setLanguage(k as any)}
                className={
                  "rounded-full px-3.5 py-1.5 text-[12.5px] " +
                  (language === k ? "bg-neutral-900 text-white" : "bg-white text-neutral-600 ring-1 ring-neutral-200")
                }
              >
                {label}
              </button>
            ))}
          </div>
        </section>

        <section>
          <div className="text-[12px] font-medium text-neutral-400">{t("外观")}</div>
          <div className="mt-2">
            <ThemeChooser />
          </div>
        </section>

        <section>
          <div className="text-[12px] font-medium text-neutral-400">{t("登录账号")}</div>
          <div className="mt-2 divide-y divide-neutral-100 rounded-xl bg-white px-3 ring-1 ring-neutral-200">
            <div className="flex justify-between py-2.5 text-[13px]">
              <span className="text-neutral-400">{t("账号")}</span>
              <span className="text-neutral-900">{userProfile?.email || "—"}</span>
            </div>
            <div className="flex justify-between py-2.5 text-[13px]">
              <span className="text-neutral-400">{t("名称")}</span>
              <span className="text-neutral-900">{userProfile?.name || "—"}</span>
            </div>
          </div>
        </section>

        <button
          type="button"
          onClick={async () => {
            await logout()
            router.replace("/login")
          }}
          className="w-full rounded-2xl border border-neutral-300 py-3 text-[13.5px] text-neutral-600 active:bg-neutral-50"
        >
          {t("退出登录")}
        </button>
      </div>
        </div>
  )
}
