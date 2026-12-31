"use client"

import { pbDateKey } from "@/lib/utils"

/**
 * 我的贡献（学生）—— 货架式排版（类似 Shopee/Lazada 的商品列表）。
 *
 * 规则：中心放升级物品标目标积分；学生把普通积分投进去（总积分真的扣，
 * 排行榜会掉），投多少 1:1 攒贡献积分；贡献积分只能换私人物品。
 */
import { useEffect, useState } from "react"
import { Input } from "@/components/ui/input"
import { useLanguage } from "@/contexts/language-context"
import { AlertCircle, Gift, Heart, Trophy, Lightbulb, History, Camera } from "lucide-react"

type Any_ = Record<string, any>

function Thumb({ url, alt, badge }: { url?: string; alt: string; badge?: string }) {
  const { t } = useLanguage()
  return (
    <div className="relative aspect-square w-full overflow-hidden bg-gray-100">
      {url
        ? <img src={url} alt={alt} className="h-full w-full object-cover" />
        : <div className="flex h-full w-full items-center justify-center text-xs text-gray-400">{t("无图")}</div>}
      {badge && (
        <span className="absolute left-2 top-2 rounded bg-black/70 px-2 py-0.5 text-[11px] font-medium text-white">{badge}</span>
      )}
    </div>
  )
}

export default function ContributionBody() {
  const { t } = useLanguage()
  const [data, setData] = useState<Any_ | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState("")
  // 中心升级物品：已完成的收进另一个 tab，默认只看进行中（2026-12-16 老板要的）
  const [goalTab, setGoalTab] = useState<"active" | "done">("active")

  // 投入弹窗
  const [donateItem, setDonateItem] = useState<Any_ | null>(null)
  const [amount, setAmount] = useState("")
  const [busy, setBusy] = useState(false)
  const [withdrawing, setWithdrawing] = useState("")
  const [msg, setMsg] = useState("")

  // 单个物品的贡献榜（弹窗）
  const [boardItem, setBoardItem] = useState<Any_ | null>(null)
  const [board, setBoard] = useState<Any_ | null>(null)
  const [boardLoading, setBoardLoading] = useState(false)

  // 我要提议物品
  const [propType, setPropType] = useState<"upgrade" | "reward">("upgrade")
  const [propName, setPropName] = useState("")
  const [propDesc, setPropDesc] = useState("")
  const [propImg, setPropImg] = useState<File | null>(null)
  const [myReqs, setMyReqs] = useState<any[]>([])
  const [proposing, setProposing] = useState(false)

  const load = async () => {
    try {
      const r = await fetch("/api/contribution/summary")
      const d = await r.json().catch(() => ({}))
      if (!r.ok || !d?.success) throw new Error(d?.error || `加载失败（HTTP ${r.status}）`)
      setData(d)
      setError("")
      try {
        const r2 = await fetch("/api/contribution/item-requests")
        const d2 = await r2.json().catch(() => ({}))
        if (r2.ok && d2?.success) setMyReqs(d2.requests || [])
      } catch { /* 提议列表拉不到不影响主内容 */ }
    } catch (e: any) {
      setError(String(e?.message || e))
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => { load() }, [])

  const donate = async () => {
    const n = Math.floor(Number(amount || 0))
    if (!donateItem) return
    if (!n || n <= 0) { setMsg(t("请输入要投入的积分")); return }
    setBusy(true); setMsg("")
    try {
      const r = await fetch("/api/contribution/donate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ itemId: donateItem.id, points: n }),
      })
      const d = await r.json().catch(() => ({}))
      if (!r.ok || !d?.success) throw new Error(d?.error || `投入失败（HTTP ${r.status}）`)
      setDonateItem(null); setAmount("")
      await load()
      const got = Number(d.earned_contribution_points ?? n)
      setMsg(`${t("已投入")} ${n} ${t("分")}，${t("贡献积分")} +${got}</b>`.replace("</b>", ""))
    } catch (e: any) {
      setMsg(String(e?.message || e))
    } finally {
      setBusy(false)
    }
  }

  // 撤回自己投给未完成物品的贡献积分（已完成物品不能撤）
  const withdraw = async (x: Any_) => {
    if (!window.confirm(`${t("确定撤回")}「${x.itemName}」${t("的投入？积分会退回总积分")}`)) return
    setWithdrawing(String(x.itemId || "")); setMsg("")
    try {
      const r = await fetch("/api/contribution/withdraw", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ itemId: x.itemId }),
      })
      const d = await r.json().catch(() => ({}))
      if (!r.ok || !d?.success) throw new Error(d?.error || `撤回失败（HTTP ${r.status}）`)
      await load()
      setMsg(`${t("撤回成功，积分已退回")}：${d.refunded} ${t("分")}`)
    } catch (e: any) {
      setMsg(String(e?.message || e))
    } finally {
      setWithdrawing("")
    }
  }

  // 每个物品自己的贡献榜：谁给这个东西投了多少分
  const openBoard = async (x: Any_) => {
    setBoardItem(x); setBoard(null); setBoardLoading(true)
    try {
      const r = await fetch(`/api/contribution/item-ranking?itemId=${encodeURIComponent(x.id)}`)
      const d = await r.json().catch(() => ({}))
      if (!r.ok || !d?.success) throw new Error(d?.error || `加载失败（HTTP ${r.status}）`)
      setBoard(d)
    } catch (e: any) {
      setBoard({ error: String(e?.message || e) })
    } finally {
      setBoardLoading(false)
    }
  }

  const redeem = async (x: Any_) => {
    if (!window.confirm(`${t("确定用")} ${x.cost_points} ${t("贡献积分换")}「${x.name}」？`)) return
    setBusy(true); setMsg("")
    try {
      const r = await fetch("/api/contribution/redeem", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ itemId: x.id }),
      })
      const d = await r.json().catch(() => ({}))
      if (!r.ok || !d?.success) throw new Error(d?.error || `兑换失败（HTTP ${r.status}）`)
      await load()
      setMsg(`${t("已申请兑换")}：${x.name}，${t("等老师审批")}`)
    } catch (e: any) {
      setMsg(String(e?.message || e))
    } finally {
      setBusy(false)
    }
  }

  const submitProposal = async () => {
    if (propName.trim().length < 2) { setMsg(t("写上物品名称")); return }
    if (propDesc.trim().length < 2) { setMsg(t("说说想要什么")); return }
    setProposing(true); setMsg("")
    try {
      const fd = new FormData()
      fd.append("type", propType)
      fd.append("name", propName.trim())
      fd.append("description", propDesc.trim())
      if (propImg) fd.append("image", propImg)
      const r = await fetch("/api/contribution/item-requests", { method: "POST", body: fd })
      const d = await r.json().catch(() => ({}))
      if (!r.ok || !d?.success) throw new Error(d?.error || `提交失败（HTTP ${r.status}）`)
      setPropName(""); setPropDesc(""); setPropImg(null)
      setMsg(t("已提交，等老师审批"))
      await load()
    } catch (e: any) {
      setMsg(String(e?.message || e))
    } finally {
      setProposing(false)
    }
  }

  const shell = (children: React.ReactNode) => (
    <div className="space-y-6">{children}</div>
  )

  if (loading) return shell(<p className="text-gray-500 py-10 text-center">{t("加载中...")}</p>)
  if (error || !data) {
    return shell(
      <div className="rounded-xl border bg-white py-10 text-center">
        <p className="text-red-600 flex items-center justify-center gap-2"><AlertCircle className="h-4 w-4" />{error || t("加载失败")}</p>
        <button className="mt-3 rounded border px-3 py-1.5 text-sm" onClick={load}>{t("重新加载")}</button>
      </div>
    )
  }

  const b = data.balance || { contributed: 0, spent: 0, available: 0, points_now: 0 }
  // 还在进行中的贡献：投进去的分已从总积分扣掉并锁着，物品完成才发贡献积分。
  // 学生看不到这段，会以为「我投了怎么没多积分」，所以这里给个「完成后预计」。
  const willEarn = Number((b as Any_).locked?.willEarn || 0)
  const estTotal = Number(b.available || 0) + willEarn
  // 我对每个物品投了多少（含锁定/已发放），用于物品卡上的「完成后 +N」
  const myDonation = new Map<string, Any_>(
    ((data as Any_).my_donations || []).map((d: Any_) => [String(d.itemId || ''), d])
  )
  const items = (data.items || []).filter((x: Any_) => x.status === "active")
  const achieved = (data.items || []).filter((x: Any_) => x.status === "achieved")
  const rewards = (data.rewards || []).filter((x: Any_) => x.status === "active")

  return shell(
    <>
      {/* 余额条 */}
      <div className="grid grid-cols-3 gap-2">
        <div className="rounded-xl border bg-white px-4 py-3">
          <p className="text-xs text-gray-500">{t("可用贡献积分")}</p>
          <p className="mt-1 text-2xl font-semibold text-orange-600">{b.available}</p>
        </div>
        <div className="rounded-xl border bg-orange-50 px-4 py-3">
          <p className="text-xs text-gray-500">{t("完成后预计")}</p>
          <p className="mt-1 text-2xl font-semibold text-orange-600">{estTotal}</p>
          <p className="mt-1 text-[11px] text-gray-500">
            {t("现在")} {b.available}
            {willEarn > 0 ? <>{" + "}{t("待发放")} {willEarn}</> : null}
          </p>
        </div>
        <div className="rounded-xl border bg-white px-4 py-3">
          <p className="text-xs text-gray-500">{t("累计贡献")}</p>
          <p className="mt-1 text-2xl font-semibold">{b.contributed}</p>
          <p className="mt-1 text-[11px] text-gray-500">
            {t("占本中心贡献")} {(data.community?.my_center_percent ?? 0)}%
            {" · "}{t("全校")} {(data.community?.my_percent ?? 0)}%
          </p>
        </div>
      </div>

      <p className="text-xs text-gray-500">
        {t("现在的比率")}{t("：")}{t("每投入 1 分得")} {data.rate ?? 1} {t("贡献积分")}
        {" · "}{t("余额")} {b.balance ?? b.available}{t("（")}{t("待批占用")} {b.held ?? 0}{t("）")}
      </p>

      {msg && <div className="rounded-lg border bg-white px-3 py-2 text-sm text-gray-700">{msg}</div>}

      {/* 中心升级物品（已完成的不混在列表里，去「已完成」tab） */}
      <section className="space-y-3">
        <div className="flex items-end justify-between">
          <h2 className="flex items-center gap-2 text-base font-semibold"><Heart className="h-4 w-4 text-orange-500" />{t("中心要升级的东西")}</h2>
          <p className="text-xs text-gray-500">{t("投进去的积分先从总积分扣掉并锁着，物品完成才发放贡献积分；物品下架会全数退回")}</p>
        </div>

        {achieved.length > 0 && (
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setGoalTab("active")}
              className={"h-9 rounded-full px-4 text-[13px] font-medium " + (goalTab === "active" ? "bg-neutral-900 text-white" : "bg-white text-neutral-600 ring-1 ring-neutral-200")}
            >
              {t("进行中")} {items.length}
            </button>
            <button
              type="button"
              onClick={() => setGoalTab("done")}
              className={"h-9 rounded-full px-4 text-[13px] font-medium " + (goalTab === "done" ? "bg-neutral-900 text-white" : "bg-white text-neutral-600 ring-1 ring-neutral-200")}
            >
              {t("已完成")} {achieved.length}
            </button>
          </div>
        )}

        {goalTab === "active" ? (
          items.length === 0 ? (
            <div className="rounded-xl border bg-white py-8 text-center text-sm text-gray-500">{t("中心还没有放物品")}</div>
          ) : (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
            {items.map((x: Any_) => (
              <div key={x.id} className="flex flex-col overflow-hidden rounded-xl border bg-white transition-shadow hover:shadow-md">
                <Thumb url={x.image_url} alt={x.name} />
                <div className="flex flex-1 flex-col gap-2 p-3">
                  <p className="line-clamp-2 min-h-[2.5rem] text-sm font-medium">{x.name}</p>
                  <div>
                    <p className="text-sm font-semibold text-orange-600">
                      {x.current_points} <span className="text-xs font-normal text-gray-500">/ {x.target_points}</span>
                    </p>
                    <div className="mt-1 h-1.5 w-full overflow-hidden rounded bg-gray-100">
                      <div className="h-full bg-orange-500" style={{ width: `${x.progress}%` }} />
                    </div>
                    {(() => {
                      const d = myDonation.get(String(x.id))
                      if (!d || d.status !== "pending") return null
                      return (
                        <p className="mt-1 text-[11px] text-orange-600">
                          {t("我已投")} {d.points} {t("分")} · {t("完成后可得")} +{d.earned}
                        </p>
                      )
                    })()}
                  </div>
                  <div className="mt-auto flex gap-2">
                    <button
                      className="flex-1 rounded-md bg-orange-500 py-2 text-sm font-medium text-white hover:bg-orange-600 disabled:opacity-50"
                      disabled={busy}
                      onClick={() => { setDonateItem(x); setAmount(""); setMsg("") }}
                    >{t("贡献积分")}</button>
                    <button
                      className="rounded-md border px-2.5 py-2 text-sm text-gray-700 hover:bg-gray-50"
                      onClick={() => openBoard(x)}
                    >{t("贡献榜")}</button>
                  </div>
                </div>
              </div>
            ))}
            </div>
          )
        ) : (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
            {achieved.map((x: Any_) => (
              <div key={x.id} className="flex flex-col overflow-hidden rounded-xl border bg-white">
                <Thumb url={x.image_url} alt={x.name} badge={t("已完成")} />
                <div className="flex flex-1 flex-col gap-2 p-3">
                  <p className="line-clamp-2 min-h-[2.5rem] text-sm font-medium">{x.name}</p>
                  <p className="text-xs text-gray-500">{t("已经筹集够了")}</p>
                  <div className="mt-auto flex gap-2">
                    <div className="flex-1 rounded-md bg-gray-100 py-2 text-center text-sm text-gray-500">{t("已完成")}</div>
                    <button
                      className="rounded-md border px-2.5 py-2 text-sm text-gray-700 hover:bg-gray-50"
                      onClick={() => openBoard(x)}
                    >{t("贡献榜")}</button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* 兑换商店 */}
      <section className="space-y-3">
        <div className="flex items-end justify-between">
          <h2 className="flex items-center gap-2 text-base font-semibold"><Gift className="h-4 w-4 text-orange-500" />{t("可以兑换的东西")}</h2>
          <p className="text-xs text-gray-500">{t("只能用贡献积分，不能加回总积分")}</p>
        </div>

        {rewards.length === 0 ? (
          <div className="rounded-xl border bg-white py-8 text-center text-sm text-gray-500">{t("暂时没有可以兑换的东西")}</div>
        ) : (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
            {rewards.map((x: Any_) => {
              const short = b.available < x.cost_points
              return (
                <div key={x.id} className="flex flex-col overflow-hidden rounded-xl border bg-white transition-shadow hover:shadow-md">
                  <Thumb url={x.image_url} alt={x.name} />
                  <div className="flex flex-1 flex-col gap-2 p-3">
                    <p className="line-clamp-2 min-h-[2.5rem] text-sm font-medium">{x.name}</p>
                    {x.description && <p className="line-clamp-1 text-xs text-gray-500">{x.description}</p>}
                    <p className="text-base font-semibold text-orange-600">
                      {x.cost_points} <span className="text-xs font-normal text-gray-500">{t("贡献积分")}</span>
                    </p>
                    <p className="text-xs text-gray-500">
                      {x.stock === null || x.stock === undefined ? t("不限量") : `${t("剩")} ${x.stock}`}
                    </p>
                    <button
                      className="mt-auto w-full rounded-md bg-orange-500 py-2 text-sm font-medium text-white hover:bg-orange-600 disabled:bg-gray-200 disabled:text-gray-500"
                      disabled={busy || short}
                      onClick={() => redeem(x)}
                    >{short ? `${t("还差")} ${x.cost_points - b.available}` : t("兑换")}</button>
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </section>

      {/* 我要提议物品 */}
      <section className="space-y-3">
        <div className="flex items-end justify-between">
          <h2 className="flex items-center gap-2 text-base font-semibold"><Lightbulb className="h-4 w-4 text-orange-500" />{t("我想提议物品")}</h2>
          <p className="text-xs text-gray-500">{t("想要中心买什么，或想要什么私人物品，写下来给老师看")}</p>
        </div>
        <div className="rounded-xl border bg-white p-3 space-y-2">
          <div className="flex gap-2">
            <button
              onClick={() => setPropType("upgrade")}
              className={`rounded-md px-3 py-1.5 text-sm ${propType === "upgrade" ? "bg-gray-900 text-white" : "border text-gray-600"}`}
            >{t("中心升级物品")}</button>
            <button
              onClick={() => setPropType("reward")}
              className={`rounded-md px-3 py-1.5 text-sm ${propType === "reward" ? "bg-gray-900 text-white" : "border text-gray-600"}`}
            >{t("私人物品")}</button>
          </div>
          <Input className="h-9" placeholder={t("物品名称，例如：电子琴")} value={propName} onChange={(e) => setPropName(e.target.value)} />
          <textarea
            className="min-h-[70px] w-full resize-y rounded-md border px-3 py-2 text-sm"
            placeholder={t("为什么想要它？想拿来做什么？")}
            value={propDesc}
            onChange={(e) => setPropDesc(e.target.value)}
          />
          <div className="flex flex-wrap items-center gap-2">
            <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border px-3 py-1.5 text-sm text-gray-700 hover:bg-gray-50">
              <Camera className="h-4 w-4" />
              {propImg ? propImg.name.slice(0, 18) : t("加照片（可选）")}
              <input type="file" accept="image/*" className="hidden" onChange={(e) => setPropImg(e.target.files?.[0] || null)} />
            </label>
            <button
              className="rounded-md bg-orange-500 px-4 py-1.5 text-sm font-medium text-white hover:bg-orange-600 disabled:opacity-50"
              disabled={proposing}
              onClick={submitProposal}
            >{proposing ? t("提交中…") : t("提交提议")}</button>
          </div>
          {myReqs.length > 0 && (
            <div className="space-y-1.5 pt-1">
              <p className="text-xs font-medium text-gray-600">{t("我提过的")}</p>
              {myReqs.map((rc: any) => (
                <div key={rc.id} className="flex flex-wrap items-center gap-2 rounded border px-2 py-1.5 text-sm">
                  <span className="text-[11px] text-gray-400">{rc.type === "reward" ? t("私人物品") : t("中心升级")}</span>
                  <span className="font-medium">{rc.name}</span>
                  <span className={`ml-auto rounded px-2 py-0.5 text-[11px] ${
                    rc.status === "approved" ? "bg-green-50 text-green-700" : rc.status === "rejected" ? "bg-red-50 text-red-600" : "bg-amber-50 text-amber-700"
                  }`}>
                    {rc.status === "approved" ? t("已通过") : rc.status === "rejected" ? t("已拒绝") : t("待审批")}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* 我投过的物品（按物品汇总） */}
      <section className="space-y-3">
        <h2 className="flex items-center gap-2 text-base font-semibold"><Heart className="h-4 w-4 text-orange-500" />{t("我投过的物品")}</h2>
        {(data.my_donations || []).length === 0 ? (
          <div className="rounded-xl border bg-white py-6 text-center text-sm text-gray-500">{t("还没有投过积分")}</div>
        ) : (
          <>
            <div className="space-y-2 md:hidden">
              {(data.my_donations || []).map((x: any) => (
                <div key={x.itemId || x.itemName} className="rounded-xl border bg-white p-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 font-medium">{x.itemName}</div>
                    <span className={`shrink-0 rounded px-1.5 py-0.5 text-[11px] ${
                      x.status === "released" ? "bg-green-50 text-green-700"
                      : x.status === "refunded" ? "bg-gray-100 text-gray-600"
                      : "bg-orange-50 text-orange-700"
                    }`}>
                      {x.status === "released" ? t("物品完成已入账") : x.status === "refunded" ? t("已退回") : t("等物品完成")}
                    </span>
                  </div>
                  <div className="mt-2 grid grid-cols-3 gap-2 text-xs">
                    <div>
                      <div className="text-gray-400">{t("我投入")}</div>
                      <div className="font-medium text-gray-900">{x.points}</div>
                    </div>
                    <div>
                      <div className="text-gray-400">{t("贡献积分")}</div>
                      <div className="font-medium text-gray-900">{x.earned}</div>
                    </div>
                    <div>
                      <div className="text-gray-400">{t("次数")}</div>
                      <div className="font-medium text-gray-900">{x.times}</div>
                    </div>
                  </div>
                  {x.can_withdraw && (
                    <button
                      disabled={withdrawing === String(x.itemId || "")}
                      onClick={() => withdraw(x)}
                      className="mt-3 h-9 w-full rounded-md border border-neutral-200 px-3 text-xs text-neutral-600 hover:bg-neutral-50 disabled:opacity-50"
                    >{withdrawing === String(x.itemId || "") ? t("撤回中…") : t("撤回")}</button>
                  )}
                </div>
              ))}
            </div>
            <div className="hidden overflow-x-auto rounded-xl border bg-white md:block">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b bg-gray-50 text-left text-xs text-gray-500">
                    <th className="px-3 py-2">{t("物品")}</th>
                    <th className="px-3 py-2 text-right">{t("我投入")}</th>
                    <th className="px-3 py-2 text-right">{t("贡献积分")}</th>
                    <th className="px-3 py-2 text-right">{t("次数")}</th>
                    <th className="px-3 py-2">{t("状态")}</th>
                    <th className="px-3 py-2"></th>
                  </tr>
                </thead>
                <tbody>
                  {(data.my_donations || []).map((x: any) => (
                    <tr key={x.itemId || x.itemName} className="border-b last:border-0">
                      <td className="px-3 py-2 font-medium">{x.itemName}</td>
                      <td className="px-3 py-2 text-right">{x.points}</td>
                      <td className="px-3 py-2 text-right">{x.earned}</td>
                      <td className="px-3 py-2 text-right text-xs text-gray-500">{x.times}</td>
                      <td className="px-3 py-2">
                        <span className={`rounded px-1.5 py-0.5 text-[11px] ${
                          x.status === "released" ? "bg-green-50 text-green-700"
                          : x.status === "refunded" ? "bg-gray-100 text-gray-600"
                          : "bg-orange-50 text-orange-700"
                        }`}>
                          {x.status === "released" ? t("物品完成已入账") : x.status === "refunded" ? t("已退回") : t("等物品完成")}
                        </span>
                      </td>
                      <td className="px-3 py-2 text-right">
                        {x.can_withdraw && (
                          <button
                            disabled={withdrawing === String(x.itemId || "")}
                            onClick={() => withdraw(x)}
                            className="whitespace-nowrap rounded border border-neutral-200 px-2 py-1 text-xs text-neutral-600 hover:bg-neutral-50 disabled:opacity-50"
                          >{withdrawing === String(x.itemId || "") ? t("撤回中…") : t("撤回")}</button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </section>

      {/* 我的贡献积分明细 */}
      <section className="space-y-3">
        <h2 className="flex items-center gap-2 text-base font-semibold"><History className="h-4 w-4 text-orange-500" />{t("我的贡献积分明细")}</h2>
        {(data.my_point_logs || []).length === 0 ? (
          <div className="rounded-xl border bg-white py-6 text-center text-sm text-gray-500">{t("还没有明细")}</div>
        ) : (
          <div className="overflow-x-auto rounded-xl border bg-white">
            <table className="min-w-[520px] w-full text-sm">
              <thead>
                <tr className="border-b bg-gray-50 text-left text-xs text-gray-500">
                  <th className="px-3 py-2">{t("时间")}</th>
                  <th className="px-3 py-2">{t("类型")}</th>
                  <th className="px-3 py-2 text-right">{t("变动")}</th>
                  <th className="px-3 py-2 text-right">{t("余额")}</th>
                  <th className="px-3 py-2">{t("说明")}</th>
                </tr>
              </thead>
              <tbody>
                {(data.my_point_logs || []).map((x: any) => (
                  <tr key={x.id} className="border-b last:border-0">
                    <td className="px-3 py-2 text-xs text-gray-500">{(x.created || "").slice(0, 16).replace("T", " ")}</td>
                    <td className="px-3 py-2 text-xs">
                      {x.kind === "donate" ? t("投入") : x.kind === "redeem" ? t("兑换") : x.kind === "refund" ? t("退回") : t("手动调整")}
                    </td>
                    <td className={`px-3 py-2 text-right font-semibold ${Number(x.amount) > 0 ? "text-green-600" : "text-red-600"}`}>
                      {Number(x.amount) > 0 ? "+" : ""}{x.amount}
                    </td>
                    <td className="px-3 py-2 text-right text-gray-600">{x.balance_after}</td>
                    <td className="px-3 py-2 text-xs text-gray-600">{x.note || "-"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* 记录 */}
      <section className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <div className="rounded-xl border bg-white">
          <div className="flex items-center gap-2 border-b px-4 py-3 text-sm font-semibold"><Trophy className="h-4 w-4 text-gray-500" />{t("我的贡献记录")}</div>
          <div className="px-4 py-2">
            {(data.my_logs || []).length === 0 ? <p className="py-3 text-sm text-gray-500">{t("还没有贡献记录")}</p> : (
              <ul className="divide-y">
                {(data.my_logs || []).map((x: Any_) => (
                  <li key={x.id} className="flex items-center justify-between py-2 text-sm">
                    <div>
                      <p>{x.item_name || "-"}</p>
                      <p className="text-xs text-gray-400">{pbDateKey(x.created)}</p>
                    </div>
                    <span className="font-medium text-orange-600">+{x.points}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>

        <div className="rounded-xl border bg-white">
          <div className="flex items-center gap-2 border-b px-4 py-3 text-sm font-semibold"><Gift className="h-4 w-4 text-gray-500" />{t("我的兑换记录")}</div>
          <div className="px-4 py-2">
            {(data.my_redemptions || []).length === 0 ? <p className="py-3 text-sm text-gray-500">{t("还没有兑换记录")}</p> : (
              <ul className="divide-y">
                {(data.my_redemptions || []).map((x: Any_) => (
                  <li key={x.id} className="flex items-center justify-between py-2 text-sm">
                    <div>
                      <p>{x.item_name || "-"}</p>
                      <p className="text-xs text-gray-400">{pbDateKey(x.created)} · {x.cost} {t("分")}</p>
                    </div>
                    <span className={`rounded px-2 py-0.5 text-[11px] ${
                      x.status === "rejected" ? "bg-red-50 text-red-600"
                        : x.status === "pending" ? "bg-gray-100 text-gray-600"
                          : "bg-green-50 text-green-700"
                    }`}>
                      {t(x.status === "approved" ? "已批准" : x.status === "rejected" ? "被拒绝" : x.status === "delivered" ? "已领取" : "待审批")}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </section>

      {/* 单个物品的贡献榜 */}
      {boardItem && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onClick={() => setBoardItem(null)}>
          <div className="flex max-h-[85vh] w-full max-w-md flex-col rounded-xl bg-white p-5" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="text-base font-semibold">{t("贡献榜")} · {boardItem.name}</p>
                <p className="mt-1 text-xs text-gray-500">
                  {t("已筹")} {board?.raised ?? boardItem.current_points} / {boardItem.target_points}
                  {board?.donors ? ` · ${board.donors} ${t("人")}` : ""}
                </p>
              </div>
              <button className="rounded border px-2 py-1 text-xs text-gray-600 hover:bg-gray-50" onClick={() => setBoardItem(null)}>{t("关闭")}</button>
            </div>

            <div className="mt-3 min-h-0 flex-1 overflow-y-auto">
              {boardLoading ? (
                <p className="py-6 text-center text-sm text-gray-500">{t("加载中…")}</p>
              ) : board?.error ? (
                <p className="py-6 text-center text-sm text-red-600">{board.error}</p>
              ) : (board?.rows || []).length === 0 ? (
                <p className="py-6 text-center text-sm text-gray-500">{t("还没有人给这个物品投分")}</p>
              ) : (
                <ul className="divide-y">
                  {(board?.rows || []).slice(0, 20).map((r: any) => {
                    const mine = !!(data?.student?.id && r.studentId === data.student.id)
                    return (
                      <li key={r.studentId} className={`flex items-center gap-2 px-1 py-2 text-sm ${mine ? "rounded bg-orange-50" : ""}`}>
                        <span className="w-6 text-center text-xs text-gray-500">{r.rank}</span>
                        <span className="min-w-0 flex-1 truncate">{r.studentName}{mine ? `（${t("我")}）` : ""}</span>
                        <span className="text-xs text-gray-400">{r.times} {t("次")}</span>
                        <span className="w-12 text-right font-medium text-orange-600">{r.points}</span>
                      </li>
                    )
                  })}
                </ul>
              )}
            </div>
            <p className="mt-3 text-[11px] text-gray-400">{t("只算投进这个物品的分，已退回的不算")}</p>
          </div>
        </div>
      )}

      {/* 投入弹窗 */}
      {donateItem && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onClick={() => setDonateItem(null)}>
          <div className="w-full max-w-sm rounded-xl bg-white p-5" onClick={(e) => e.stopPropagation()}>
            <p className="text-base font-semibold">{donateItem.name}</p>
            <p className="mt-1 text-xs text-gray-500">
              {t("已筹")} {donateItem.current_points} / {donateItem.target_points} · {t("我的总积分")} {b.points_now}
            </p>
            <div className="mt-4">
              <Input
                type="number" min={1} step={1} value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder={t("投入多少分")}
                autoFocus
              />
              <div className="mt-2 flex gap-2">
                {[10, 20, 50].map((n) => (
                  <button key={n} className="rounded border px-3 py-1 text-xs hover:bg-gray-50" onClick={() => setAmount(String(n))}>+{n}</button>
                ))}
                <button className="rounded border px-3 py-1 text-xs hover:bg-gray-50" onClick={() => setAmount(String(Math.max(0, b.points_now)))}>{t("全部")}</button>
              </div>
              {msg && <p className="mt-2 text-xs text-red-600">{msg}</p>}
            </div>
            <div className="mt-5 flex justify-end gap-2">
              <button className="rounded-md border px-4 py-2 text-sm" onClick={() => setDonateItem(null)}>{t("取消")}</button>
              <button className="rounded-md bg-orange-500 px-4 py-2 text-sm font-medium text-white disabled:opacity-50" disabled={busy} onClick={donate}>
                {busy ? t("处理中…") : t("确定投入")}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  )
}
