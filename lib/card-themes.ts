/**
 * 学生卡（2026-12-17 老板：Google Wallet 那样点开放大 + 自己设计卡面 + 游戏式 profile）
 *
 * - 主题：学生可在卡片详情里选（存 students.card_theme）；有上传背景图（students.card_bg）就用图。
 * - 等级：按总积分算，每 100 分一级（Lv 1 起，负分也算 Lv 1）。
 * 这三样（首页小卡、展开大卡、设计预览）统一用这里的配色，别各写一套。
 */
export type CardTheme = {
  id: string
  name: string
  bg: string
  /** 卡面文字用浅色还是深色 */
  ink: "light" | "dark"
  chip: string
}

export const CARD_THEMES: CardTheme[] = [
  { id: "midnight", name: "午夜蓝", bg: "linear-gradient(135deg,#0f172a 0%,#1e3a8a 55%,#312e81 100%)", ink: "light", chip: "rgba(255,255,255,0.18)" },
  { id: "ocean", name: "海洋", bg: "linear-gradient(135deg,#0ea5e9 0%,#2563eb 60%,#1e3a8a 100%)", ink: "light", chip: "rgba(255,255,255,0.2)" },
  { id: "sunset", name: "日落", bg: "linear-gradient(135deg,#fb7185 0%,#f97316 55%,#fbbf24 100%)", ink: "light", chip: "rgba(255,255,255,0.22)" },
  { id: "forest", name: "森林", bg: "linear-gradient(135deg,#10b981 0%,#047857 55%,#064e3b 100%)", ink: "light", chip: "rgba(255,255,255,0.2)" },
  { id: "graphite", name: "石墨", bg: "linear-gradient(135deg,#18181b 0%,#3f3f46 65%,#52525b 100%)", ink: "light", chip: "rgba(255,255,255,0.16)" },
  { id: "lavender", name: "薰衣草", bg: "linear-gradient(135deg,#c4b5fd 0%,#8b5cf6 60%,#6d28d9 100%)", ink: "light", chip: "rgba(255,255,255,0.22)" },
  { id: "gold", name: "金色", bg: "linear-gradient(135deg,#fde68a 0%,#f59e0b 55%,#b45309 100%)", ink: "dark", chip: "rgba(255,255,255,0.35)" },
  { id: "sakura", name: "樱花", bg: "linear-gradient(135deg,#fce7f3 0%,#f9a8d4 55%,#f472b6 100%)", ink: "dark", chip: "rgba(255,255,255,0.45)" },
  { id: "matcha", name: "抹茶", bg: "linear-gradient(135deg,#ecfccb 0%,#bef264 55%,#84cc16 100%)", ink: "dark", chip: "rgba(255,255,255,0.45)" },
]

export const DEFAULT_CARD_THEME = "midnight"

export function cardTheme(id?: string | null): CardTheme {
  return CARD_THEMES.find((x) => x.id === String(id || "")) || CARD_THEMES[0]
}

/** 等级：每 100 分一级（Lv 1 起）；积分可以为负，负分停在 Lv 1 / 0 XP */
export function levelInfo(points: number) {
  const xp = Math.max(0, Math.floor(Number(points) || 0))
  const need = 100
  const level = Math.floor(xp / need) + 1
  const into = xp % need
  return { level, into, need, pct: Math.round((into / need) * 100) }
}
