// 咖啡馆收款方式（2026-12-16）：跟 /api/cafe/orders 的 PAY_METHODS 对应
export const CAFE_PAY: { key: string; label: string }[] = [
  { key: "cash", label: "现金" },
  { key: "tng", label: "TNG" },
  { key: "bank", label: "转账" },
]

export const CAFE_PAY_LABEL: Record<string, string> = { cash: "现金", tng: "TNG", bank: "转账" }
