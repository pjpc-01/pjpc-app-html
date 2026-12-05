"use client"

/**
 * 孩子切换条：一排圆角小按钮。只有一个孩子时什么都不渲染。
 */
import { useLanguage } from "@/contexts/language-context"

export function ChildSwitcher({
  kids,
  current,
  onSelect,
}: {
  kids: { id: string; name?: string }[]
  current?: string
  onSelect: (id: string) => void
}) {
  const { t } = useLanguage()
  if (kids.length < 2) return null

  const short = (n?: string) => {
    const raw = String(n || "").trim()
    const han = raw.replace(/[^\u4e00-\u9fa5]/g, "")
    if (han) return han.slice(-2)
    return raw.split(/\s+/)[0]?.slice(0, 6) || t("孩子")
  }

  return (
    <div className="-mx-5 mt-3 flex gap-2 overflow-x-auto px-5 pb-1">
      {kids.map((k) => (
        <button
          key={k.id}
          type="button"
          onClick={() => onSelect(k.id)}
          className={
            "shrink-0 rounded-full px-3 py-1.5 text-[12.5px] " +
            (current === k.id
              ? "bg-neutral-900 text-white"
              : "bg-white text-neutral-600 ring-1 ring-neutral-200")
          }
        >
          {short(k.name)}
        </button>
      ))}
    </div>
  )
}
