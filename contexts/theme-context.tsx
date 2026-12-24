"use client"

import React, { createContext, useCallback, useContext, useEffect, useState } from "react"
import KineticHeadings from "@/components/motion/KineticHeadings"

/**
 * 全站主题（2026-11-27）
 *
 * 做法：主题 = `<html data-theme="...">` + app/globals.css 里的一组 CSS 变量覆盖。
 * 组件本身只写语义类（bg-card / text-foreground / border-border），所以换主题不用碰页面。
 *
 * 注意：四个主题都是「浅底 + 强性格」，因为页面里有大量写死的 bg-white / text-gray-*，
 * 真正深色底需要逐页改，暂时不做，免得一换主题整站花掉。
 */

export type ThemeId = "phantom" | "paper" | "glitch" | "scramble" | "dark"

export type ThemeMeta = {
  id: ThemeId
  name: string
  nameEn: string
  desc: string
  emoji: string
  /** 预览用色块（cls 值不含 hsl()，直接给 CSS 颜色字符串） */
  swatch: { bg: string; primary: string; accent: string; text: string }
}

export const THEMES: ThemeMeta[] = [
  {
    id: "phantom",
    name: "幽灵玻璃",
    nameEn: "Phantom Glass",
    desc: "原本的中性灰白玻璃质感，最稳、最耐看",
    emoji: "🪟",
    swatch: { bg: "#FAFAFA", primary: "#2E2E2E", accent: "#E5E5E5", text: "#2E2E2E" },
  },
  {
    id: "paper",
    name: "纸墨台账",
    nameEn: "Paper Ledger",
    desc: "暖灰纸底 + 墨色字 + 发丝线表格，像一份干净的台账；金额等宽右对齐",
    emoji: "📜",
    swatch: { bg: "#F8F8F7", primary: "#1E2126", accent: "#0F766E", text: "#1E2126" },
  },
  {
    id: "glitch",
    name: "故障霓虹",
    nameEn: "Glitch Neon",
    desc: "青洋红双色、扫描线、标题 RGB 错位抖动",
    emoji: "⚡",
    swatch: { bg: "#F6FAFC", primary: "#00C2D4", accent: "#FF2D95", text: "#0B1B22" },
  },
  {
    id: "scramble",
    name: "乱码终端",
    nameEn: "Scramble Terminal",
    desc: "荧光绿 + 等宽字 + 闪烁光标，像在敲终端",
    emoji: "💻",
    swatch: { bg: "#F7FAF7", primary: "#12A150", accent: "#8CF7B0", text: "#10231A" },
  },
  {
    id: "dark",
    name: "夜间模式",
    nameEn: "Dark Mode",
    desc: "深色底 + 浅色字，晚上看不刺眼",
    emoji: "🌙",
    swatch: { bg: "#0E1116", primary: "#E6E9EF", accent: "#3B82F6", text: "#E6E9EF" },
  },
]

const STORAGE_KEY = "pjpc_theme"

type ThemeCtx = {
  theme: ThemeId
  setTheme: (t: ThemeId) => void
  themes: ThemeMeta[]
}

const ThemeContext = createContext<ThemeCtx | undefined>(undefined)

function applyTheme(id: ThemeId) {
  if (typeof document === "undefined") return
  const root = document.documentElement
  if (id === "phantom") {
    delete root.dataset.theme
  } else {
    root.dataset.theme = id
  }
}

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [theme, setThemeState] = useState<ThemeId>("phantom")


  // 首帧：读本地保存的主题（layout 里还有一段内联脚本先设好，避免闪一下）
  useEffect(() => {
    let saved = "phantom" as ThemeId
    try {
      const v = localStorage.getItem(STORAGE_KEY)
      if (v === "glitch" || v === "scramble" || v === "phantom" || v === "paper" || v === "dark") saved = v
    } catch { /* 隐私模式读不到就用默认 */ }
    setThemeState(saved)
    applyTheme(saved)
  }, [])

  const setTheme = useCallback((t: ThemeId) => {
    setThemeState(t)
    applyTheme(t)
    try { localStorage.setItem(STORAGE_KEY, t) } catch { /* 忽略 */ }
  }, [theme])

  return (
    <ThemeContext.Provider value={{ theme, setTheme, themes: THEMES }}>
      {children}
      <KineticHeadings />
    </ThemeContext.Provider>
  )
}

export function useTheme() {
  const ctx = useContext(ThemeContext)
  if (!ctx) throw new Error("useTheme 必须在 ThemeProvider 内使用")
  return ctx
}
