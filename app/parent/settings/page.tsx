"use client"

import React, { useEffect, useState } from "react"
import { useRouter } from "next/navigation"
import { useAuth } from "@/contexts/pocketbase-auth-context"
import { useLanguage } from "@/contexts/language-context"
import ThemeChooser from "@/components/portal/ThemeChooser"
import { enableWebPush, hasWebPushSubscription, isIosNotInstalled, webPushSupported } from "@/lib/web-push-client"

/**
 * 家长端「设置」（2026-12-06）
 * 只放三件真事：语言、登录账号、退出。没有开关是假的（通知开关后端还没有），先不摆。
 */

export default function ParentSettingsPage() {
  const { t, language, setLanguage } = useLanguage()
  const { userProfile, logout } = useAuth()
  const router = useRouter()
  const [pushState, setPushState] = useState<"loading" | "off" | "on" | "denied" | "unsupported" | "ios">("loading")
  const [pushBusy, setPushBusy] = useState(false)
  const [pushMsg, setPushMsg] = useState("")

  useEffect(() => {
    ;(async () => {
      if (isIosNotInstalled()) { setPushState("ios"); return }
      if (!webPushSupported()) { setPushState("unsupported"); return }
      if (Notification.permission === "denied") { setPushState("denied"); return }
      setPushState((await hasWebPushSubscription()) ? "on" : "off")
    })()
  }, [])

  const turnOnPush = async () => {
    setPushBusy(true); setPushMsg("")
    const err = await enableWebPush()
    setPushBusy(false)
    if (!err) { setPushState("on"); return }
    if (err === "iphone_install") { setPushState("ios"); return }
    if (err === "denied") { setPushState("denied"); return }
    if (err === "unsupported") { setPushState("unsupported"); return }
    setPushMsg(
      err === "not_configured" ? t("通知服务还没配置")
      : t("开启通知失败，请稍后再试")
    )
  }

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

      <div className="mt-5 text-[12px] font-medium text-neutral-400">{t("通知")}</div>
      <div className="mt-2 rounded-2xl bg-white p-4 ring-1 ring-neutral-200/70">
        {pushState === "ios" ? (
          <p className="text-[12.5px] leading-relaxed text-neutral-500">
            {t("iPhone 请先用 Safari 打开 pjpcapp.com，点分享 → 加到主屏幕，再从主屏幕打开这个 App 开启通知（需要 iOS 16.4 以上）。")}
          </p>
        ) : pushState === "unsupported" ? (
          <p className="text-[12.5px] leading-relaxed text-neutral-500">{t("这个浏览器不支持通知，请用 Safari / Chrome，或安装 PJPC App。")}</p>
        ) : pushState === "on" ? (
          <p className="text-[12.5px] text-emerald-700">{t("通知已开启")}</p>
        ) : pushState === "denied" ? (
          <p className="text-[12.5px] leading-relaxed text-neutral-500">{t("通知权限被拒绝了，请到手机设置里把通知打开。")}</p>
        ) : pushState === "off" ? (
          <button
            type="button"
            onClick={turnOnPush}
            disabled={pushBusy}
            className="w-full rounded-xl bg-neutral-900 py-2.5 text-[13px] font-medium text-white disabled:opacity-60"
          >
            {pushBusy ? t("开启中...") : t("开启通知")}
          </button>
        ) : (
          <div className="h-9 animate-pulse rounded-xl bg-neutral-100" />
        )}
        {pushMsg ? <p className="mt-2 text-[12px] text-rose-600">{pushMsg}</p> : null}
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
