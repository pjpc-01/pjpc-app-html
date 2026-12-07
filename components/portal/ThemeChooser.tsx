"use client"

import { Check } from "lucide-react"
import { useTheme, THEMES } from "@/contexts/theme-context"
import { useLanguage } from "@/contexts/language-context"

/**
 * 家长端 / 学生端用的主题选择器（2026-12-06）
 *
 * 后台那套 `components/settings/theme-picker.tsx` 用的是 shadcn 语义类 + 桌面三列，
 * 家长门户是 max-w-md 的手机外壳、底色写死中性白，直接塞进去会跟卡片风格打架。
 * 这里做一份手机版：两列大块、点一下即换、当前那块打勾。
 * 主题本身仍走同一个 `useTheme()`（localStorage `pjpc_theme`），不写数据库。
 */
export default function ThemeChooser() {
  const { theme, setTheme } = useTheme()
  const { t } = useLanguage()

  return (
    <div className="grid grid-cols-2 gap-2.5">
      {THEMES.map((meta) => {
        const active = theme === meta.id
        return (
          <button
            key={meta.id}
            type="button"
            onClick={() => setTheme(meta.id)}
            className={
              "relative overflow-hidden rounded-2xl bg-white p-2.5 text-left transition active:scale-[0.99] " +
              (active ? "ring-2 ring-neutral-900" : "ring-1 ring-neutral-200")
            }
          >
            <div className="mb-2 flex h-10 overflow-hidden rounded-xl ring-1 ring-black/5">
              <div className="flex-1" style={{ background: meta.swatch.bg }} />
              <div className="w-6" style={{ background: meta.swatch.primary }} />
              <div className="w-3.5" style={{ background: meta.swatch.accent }} />
            </div>
            <div className="flex items-center gap-1">
              <span className="truncate text-[13px] font-medium text-neutral-900">{t(meta.name)}</span>
              {active && <Check className="ml-auto h-3.5 w-3.5 shrink-0 text-neutral-900" />}
            </div>
            <div className="mt-0.5 truncate text-[10.5px] uppercase tracking-wide text-neutral-400">{meta.nameEn}</div>
          </button>
        )
      })}
    </div>
  )
}
