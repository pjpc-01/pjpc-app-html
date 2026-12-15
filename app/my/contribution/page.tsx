import { redirect } from "next/navigation"

/**
 * 「我的贡献」2026-12-15 已并入 /my/points（老板：贡献积分页面和积分融合）。
 * 旧链接、通知里的 link 还指着这里 → 直接转去积分页，不留死链。
 */
export default function MyContributionRedirect() {
  redirect("/my/points")
}
