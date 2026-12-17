/**
 * 咖啡馆菜单的「选项」解析（2026-12-16）
 * 菜单的 desc 如果是 "Cold / Warm / Hot" 这种斜线列表，就当作客人要选的选项
 * （点单页会显示 chip、订单里名字带 (Cold)；像 "With a side of fries" 这种说明不会变选项）。
 */
export function cafeOptions(desc?: string): string[] {
  const d = String(desc || "").trim()
  if (!d.includes("/")) return []
  const parts = d.split("/").map((s) => s.trim()).filter(Boolean)
  if (parts.length < 2 || parts.length > 6) return []
  if (parts.some((p) => p.length > 24)) return []
  return parts
}
