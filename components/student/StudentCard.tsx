"use client"

/**
 * 学生卡（2026-12-17 老板：像 Google Wallet 那样点卡放大 + 学生能自己设计卡面 + 游戏式 profile）
 *
 * 首页只放一张小卡；点了全屏展开：
 *  - 上面是大卡（主题 / 自定义背景）
 *  - 下面：等级 + XP 条、四项数据、称号、徽章、门禁卡号（可复制）
 *  - 「设计卡片」→ 选主题 / 上传背景 / 保存
 * 数据：GET /api/student/card；保存 PATCH / POST 同一个路由。
 */
import { useCallback, useEffect, useMemo, useState } from "react"
import { createPortal } from "react-dom"
import Link from "next/link"
import { X, Copy, Check, Palette, ImagePlus, Trash2, ChevronRight, SmartphoneNfc } from "lucide-react"
import { useLanguage } from "@/contexts/language-context"
import { formatGrade } from "@/lib/utils"
import { CARD_THEMES, cardTheme, levelInfo, DEFAULT_CARD_THEME } from "@/lib/card-themes"

function initials(name: string) {
  const raw = String(name || "").trim()
  if (!raw) return "·"
  if (/[\u4e00-\u9fa5]/.test(raw)) return raw.replace(/[^\u4e00-\u9fa5]/g, "").slice(-2)
  const p = raw.split(/\s+/)
  return p.length === 1 ? p[0].slice(0, 2).toUpperCase() : (p[0][0] + p[p.length - 1][0]).toUpperCase()
}

type CardDetail = {
  profile: {
    id: string; name: string; student_id: string; grade: string; center: string
    avatar: string; title: string; title_icon: string; points: number
  }
  design: { theme: string; bg: string }
  stats: { points: number; attendance: number; homework: number; contributed: number }
  badges: { code: string; name: string; icon: string }[]
  earned_count: number
  total: number
  nfc: { uid: string; status: string } | null
  today: { state: "none" | "checked_in" | "done"; check_in: string; check_out: string }
}

type FaceProps = {
  name: string
  sid: string
  grade?: string
  center?: string
  avatar?: string
  title?: string
  titleIcon?: string
  theme: string
  bg?: string
  points: number
}

/** 卡面本身（首页小卡 / 展开大卡 / 设计预览 都这一份） */
function CardFace({ name, sid, grade, center, avatar, title, titleIcon, theme, bg, points }: FaceProps) {
  const { t } = useLanguage()
  const th = cardTheme(theme)
  const lv = levelInfo(points)
  const light = bg ? true : th.ink === "light"
  const fg = light ? "#ffffff" : "#1c1917"
  const sub = light ? "rgba(255,255,255,0.74)" : "rgba(28,25,23,0.62)"
  const chipBg = bg ? "rgba(0,0,0,0.38)" : th.chip
  const gradeText = [formatGrade(grade, false), center].filter(Boolean).join(" · ")

  return (
    <div
      className="relative aspect-[1.586/1] w-full overflow-hidden rounded-[22px] shadow-[0_18px_40px_-18px_rgba(0,0,0,0.55)]"
      style={bg
        ? { backgroundColor: "#111", backgroundImage: `url(${bg})`, backgroundSize: "cover", backgroundPosition: "center", color: fg }
        : { background: th.bg, color: fg }}
    >
      {bg && <div className="absolute inset-0" style={{ background: "linear-gradient(180deg,rgba(0,0,0,0.12) 0%,rgba(0,0,0,0.62) 100%)" }} />}
      <div className="relative flex h-full flex-col justify-between p-4">
        <div className="flex items-start justify-between gap-2">
          <div className="text-[10px] font-semibold uppercase tracking-[0.18em]" style={{ opacity: 0.66 }}>PJPC · Student Card</div>
          <div className="rounded-full px-2.5 py-[3px] text-[11px] font-semibold tabular-nums" style={{ background: chipBg }}>
            Lv {lv.level}
          </div>
        </div>

        <div className="flex items-center gap-3">
          {avatar ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={avatar} alt={name} className="h-12 w-12 shrink-0 rounded-full object-cover ring-2 ring-white/40" />
          ) : (
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full text-[14px] font-semibold" style={{ background: chipBg }}>
              {initials(name)}
            </div>
          )}
          <div className="min-w-0 flex-1">
            <div className="truncate text-[17px] font-bold leading-tight">{name || "-"}</div>
            <div className="mt-1 truncate text-[11.5px] font-medium" style={{ color: sub }}>
              {title ? `${titleIcon ? titleIcon + " " : ""}${title}` : gradeText}
            </div>
          </div>
        </div>

        <div className="flex items-end justify-between gap-2">
          <div className="min-w-0">
            <div className="text-[9px] uppercase tracking-[0.16em]" style={{ opacity: 0.6 }}>{t("学号")}</div>
            <div className="truncate text-[13px] font-semibold tracking-wide tabular-nums">{sid || "—"}</div>
          </div>
          {title && gradeText ? (
            <div className="shrink-0 text-[11px] font-medium" style={{ color: sub }}>{gradeText}</div>
          ) : null}
        </div>
      </div>
    </div>
  )
}

function compressImage(file: File, maxW = 1200): Promise<string> {
  return new Promise((resolve, reject) => {
    const img = new Image()
    const url = URL.createObjectURL(file)
    img.onload = () => {
      URL.revokeObjectURL(url)
      const scale = Math.min(1, maxW / img.width)
      const w = Math.max(1, Math.round(img.width * scale))
      const h = Math.max(1, Math.round(img.height * scale))
      const c = document.createElement("canvas")
      c.width = w
      c.height = h
      const ctx = c.getContext("2d")
      if (!ctx) return reject(new Error("canvas"))
      ctx.drawImage(img, 0, 0, w, h)
      resolve(c.toDataURL("image/jpeg", 0.82))
    }
    img.onerror = () => {
      URL.revokeObjectURL(url)
      reject(new Error("bad image"))
    }
    img.src = url
  })
}

export default function StudentCard({ student, points, onUpdated }: { student: any; points: number; onUpdated?: () => void }) {
  const { t } = useLanguage()
  const [open, setOpen] = useState(false)
  const [detail, setDetail] = useState<CardDetail | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState("")
  const [tab, setTab] = useState<"profile" | "design" | "wallet">("profile")
  const [pickTheme, setPickTheme] = useState<string>(DEFAULT_CARD_THEME)
  const [pendingBg, setPendingBg] = useState("")
  const [removeBg, setRemoveBg] = useState(false)
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(false)
  const [copied, setCopied] = useState(false)
  const [busyPhoto, setBusyPhoto] = useState(false)

  const sid = String(student?.id || "")
  const bgName = String(student?.card_bg || "")
  const homeBg = bgName ? `/api/pocketbase-proxy/api/files/students/${sid}/${encodeURIComponent(bgName)}` : ""

  const loadDetail = useCallback(async () => {
    setLoading(true)
    setError("")
    try {
      const r = await fetch("/api/student/card", { cache: "no-store" })
      const d = await r.json()
      if (!r.ok || !d?.success) throw new Error(String(d?.error || t("加载失败")))
      setDetail(d)
      setPickTheme(String(d?.design?.theme || DEFAULT_CARD_THEME))
      setPendingBg("")
      setRemoveBg(false)
    } catch (e: any) {
      setError(String(e?.message || e))
    } finally {
      setLoading(false)
    }
  }, [t])

  const openCard = () => {
    setOpen(true)
    setTab("profile")
    setSaved(false)
    setError("")
    void loadDetail()
  }

  useEffect(() => {
    if (!open) return
    const prev = document.body.style.overflow
    document.body.style.overflow = "hidden"
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false) }
    window.addEventListener("keydown", onKey)
    return () => {
      document.body.style.overflow = prev
      window.removeEventListener("keydown", onKey)
    }
  }, [open])

  const copyUid = async () => {
    const uid = String(detail?.nfc?.uid || "")
    if (!uid) return
    try { await navigator.clipboard.writeText(uid) } catch { /* 剪贴板不可用就算了 */ }
    setCopied(true)
    setTimeout(() => setCopied(false), 1600)
  }

  const onPickPhoto = async (f: File | null) => {
    if (!f) return
    if (!/^image\//.test(f.type || "")) { setError(t("只能选图片")); return }
    setBusyPhoto(true)
    setError("")
    try {
      const data = await compressImage(f)
      setPendingBg(data)
      setRemoveBg(false)
      setSaved(false)
    } catch {
      setError(t("图片打不开"))
    } finally {
      setBusyPhoto(false)
    }
  }

  const save = async () => {
    setSaving(true)
    setError("")
    setSaved(false)
    try {
      if (pendingBg) {
        const r = await fetch("/api/student/card", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ bgData: pendingBg }),
        })
        const d = await r.json().catch(() => ({}))
        if (!r.ok || !d?.success) throw new Error(String(d?.error || t("保存失败")))
      }
      const r2 = await fetch("/api/student/card", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ theme: pickTheme, ...(removeBg ? { removeBg: true } : {}) }),
      })
      const d2 = await r2.json().catch(() => ({}))
      if (!r2.ok || !d2?.success) throw new Error(String(d2?.error || t("保存失败")))
      setSaved(true)
      await loadDetail()
      onUpdated?.()
    } catch (e: any) {
      setError(String(e?.message || e))
    } finally {
      setSaving(false)
    }
  }

  // 展开时用 detail（最新），没加载完用首页那份
  const view = useMemo(() => {
    const p = detail?.profile
    return {
      name: String(p?.name || student?.name || ""),
      sid: String(p?.student_id || student?.student_id || ""),
      grade: String(p?.grade || student?.grade || ""),
      center: String(p?.center || student?.center || ""),
      avatar: String(p?.avatar || (student?.avatar ? `/api/pocketbase-proxy/api/files/students/${sid}/${encodeURIComponent(student.avatar)}` : "")),
      title: String(p?.title || student?.title || ""),
      titleIcon: String(p?.title_icon || student?.title_icon || ""),
      points: Number(p?.points ?? points ?? 0),
    }
  }, [detail, student, points, sid])

  const themeForFace = detail?.design?.theme || String(student?.card_theme || "")
  const bgForFace = detail ? detail.design.bg : homeBg
  const lv = levelInfo(detail?.stats?.points ?? view.points)

  const compact = (
    <button type="button" onClick={openCard} className="block w-full rounded-[22px] text-left transition active:scale-[0.985]">
      <CardFace
        name={view.name}
        sid={view.sid}
        grade={view.grade}
        center={view.center}
        avatar={view.avatar}
        title={view.title}
        titleIcon={view.titleIcon}
        theme={themeForFace}
        bg={bgForFace}
        points={view.points}
      />
    </button>
  )

  return (
    <>
      {compact}
      {open && typeof document !== "undefined" && createPortal(
        <div className="fixed inset-0 z-[999] overflow-y-auto bg-neutral-950">
          <div className="mx-auto flex min-h-full w-full max-w-md flex-col px-4 pb-8 pt-3">
            <div className="flex items-center justify-between text-white">
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label={t("关闭")}
                className="flex h-9 w-9 items-center justify-center rounded-full bg-white/10"
              >
                <X className="h-4.5 w-4.5" />
              </button>
              <div className="text-[13px] font-medium text-white/80">{t("我的卡片")}</div>
              <div className="w-9" />
            </div>

            <div className="mt-3">
              <CardFace
                name={view.name}
                sid={view.sid}
                grade={view.grade}
                center={view.center}
                avatar={view.avatar}
                title={view.title}
                titleIcon={view.titleIcon}
                theme={tab === "design" ? pickTheme : themeForFace}
                bg={tab === "design"
                  ? (pendingBg || (removeBg ? "" : bgForFace))
                  : bgForFace}
                points={view.points}
              />
            </div>

            {loading && !detail ? (
              <div className="py-10 text-center text-[12.5px] text-white/50">{t("加载中...")}</div>
            ) : tab === "profile" ? (
              <div className="mt-4 space-y-3 text-white">
                {error && <div className="rounded-xl bg-rose-500/15 px-3 py-2 text-[12.5px] text-rose-200">{error}</div>}

                {detail?.profile?.title && (
                  <div className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1 text-[12.5px] font-medium">
                    <span>{detail.profile.title_icon}</span>
                    <span>{detail.profile.title}</span>
                  </div>
                )}

                <div className="rounded-2xl bg-white/10 p-4">
                  <div className="flex items-end justify-between">
                    <div>
                      <div className="text-[11px] text-white/55">{t("等级")}</div>
                      <div className="text-[28px] font-bold leading-none tabular-nums">Lv {lv.level}</div>
                    </div>
                    <div className="text-right text-[11.5px] tabular-nums text-white/60">{lv.into} / {lv.need} XP</div>
                  </div>
                  <div className="mt-2.5 h-2 overflow-hidden rounded-full bg-white/15">
                    <div className="h-full rounded-full bg-white" style={{ width: `${lv.pct}%` }} />
                  </div>
                  <div className="mt-4 grid grid-cols-4 gap-2 text-center">
                    {[
                      { lab: t("积分"), val: detail?.stats?.points ?? view.points },
                      { lab: t("出勤"), val: detail?.stats?.attendance ?? 0 },
                      { lab: t("作业"), val: detail?.stats?.homework ?? 0 },
                      { lab: t("贡献"), val: detail?.stats?.contributed ?? 0 },
                    ].map((x) => (
                      <div key={x.lab} className="rounded-xl bg-white/5 py-2">
                        <div className="text-[17px] font-semibold tabular-nums">{x.val}</div>
                        <div className="mt-0.5 text-[10.5px] text-white/55">{x.lab}</div>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="rounded-2xl bg-white/10 p-4">
                  <div className="flex items-center justify-between">
                    <div className="text-[13px] font-semibold">
                      {t("徽章")} <span className="font-normal tabular-nums text-white/50">{detail?.earned_count ?? 0} / {detail?.total ?? 0}</span>
                    </div>
                    <Link href="/my/achievements" className="flex items-center gap-0.5 text-[12px] text-white/70">
                      {t("查看全部")}<ChevronRight className="h-3.5 w-3.5" />
                    </Link>
                  </div>
                  {(detail?.badges?.length || 0) === 0 ? (
                    <div className="mt-2 text-[12px] text-white/50">{t("还没有徽章")}</div>
                  ) : (
                    <div className="mt-2.5 flex flex-wrap gap-2">
                      {detail!.badges.map((b) => (
                        <div key={b.code} className="flex items-center gap-1.5 rounded-full bg-white/10 px-2.5 py-1 text-[12px]">
                          <span>{b.icon}</span>
                          <span>{t(b.name)}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="rounded-2xl bg-white/10 p-4">
                  <div className="text-[13px] font-semibold">{t("门禁卡")}</div>
                  {detail?.nfc?.uid ? (
                    <>
                      <div className="mt-2 flex items-center justify-between gap-2">
                        <div className="truncate font-mono text-[15px] tracking-wide tabular-nums">{detail.nfc.uid}</div>
                        <button
                          type="button"
                          onClick={copyUid}
                          className="flex h-9 shrink-0 items-center gap-1.5 rounded-full bg-white/10 px-3 text-[12.5px] font-medium text-white"
                        >
                          {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                          {copied ? t("已复制") : t("复制卡号")}
                        </button>
                      </div>

                      <div className="mt-3 text-[12px] text-white/60">
                        {detail.today?.state === "checked_in"
                          ? `${t("已签到")} ${detail.today.check_in} · ${t("还没签退")}`
                          : detail.today?.state === "done"
                            ? `${t("今天已完成")} ${detail.today.check_in}${detail.today.check_out ? " – " + detail.today.check_out : ""}`
                            : t("今天还没打卡")}
                      </div>

                      <button
                        type="button"
                        onClick={() => { setTab("wallet"); setError("") }}
                        className="mt-3 flex h-11 w-full items-center justify-center gap-2 rounded-2xl bg-white text-[14px] font-semibold text-neutral-900"
                      >
                        <SmartphoneNfc className="h-4 w-4" />
                        {t("手机当卡（放进手机钱包）")}
                      </button>
                    </>
                  ) : (
                    <div className="mt-1.5 text-[12px] text-white/55">{t("还没有发卡，找老师登记")}</div>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => { setTab("design"); setSaved(false); setError("") }}
                  className="flex h-12 w-full items-center justify-center gap-2 rounded-2xl bg-white text-[14px] font-semibold text-neutral-900"
                >
                  <Palette className="h-4 w-4" />{t("设计卡片")}
                </button>
              </div>
            ) : tab === "wallet" ? (
              <div className="mt-4 space-y-3 text-white">
                <div className="rounded-2xl bg-white/10 p-4">
                  <div className="text-[14px] font-semibold">{t("手机当卡（放进手机钱包）")}</div>
                  <div className="mt-1.5 text-[12.5px] leading-relaxed text-white/70">
                    {t("你的学生卡是普通门禁卡。把它放进手机自带的钱包后，手机贴读卡器就等于刷卡打卡，不用带实体卡。")}
                  </div>
                  <ol className="mt-3 space-y-2 text-[12.5px] leading-relaxed text-white/80">
                    <li>{t("1. 打开手机自带的钱包：小米/红米 → 小米钱包；华为/荣耀 → 华为钱包；OPPO / vivo 也有门卡功能")}</li>
                    <li>{t("2. 找「门禁卡 / 门卡 / 钥匙」→「模拟门卡」或「添加」")}</li>
                    <li>{t("3. 把这张实体学生卡贴在手机背面，等它读完")}</li>
                    <li>{t("4. 名字可以改成「温馨小屋」；之后手机贴读卡器就是打卡")}</li>
                  </ol>
                </div>

                <div className="rounded-2xl bg-white/10 p-4">
                  <div className="text-[13px] font-semibold">{t("要注意")}</div>
                  <ul className="mt-2 space-y-2 text-[12.5px] leading-relaxed text-white/75">
                    <li>{t("· 手机提示「卡片已加密，部分数据未能复制」不用慌，先去读卡器试一下，能响就说明能用")}</li>
                    <li>{t("· 手机里读到的还是同一个卡号，学校这边不用重新登记，积分照算")}</li>
                    <li>{t("· iPhone 的 Apple 钱包不能模拟门禁卡，只能用实体卡")}</li>
                    <li>{t("· 手机没有钱包门卡功能的话，继续用实体卡")}</li>
                  </ul>
                </div>

                {error && <div className="rounded-xl bg-rose-500/15 px-3 py-2 text-[12.5px] text-rose-200">{error}</div>}

                <button
                  type="button"
                  onClick={() => { setTab("profile"); setError("") }}
                  className="flex h-12 w-full items-center justify-center rounded-2xl bg-white text-[14px] font-semibold text-neutral-900"
                >
                  {t("返回")}
                </button>
              </div>
            ) : (
              <div className="mt-4 space-y-3 text-white">
                <div className="text-[13px] font-semibold">{t("选择主题")}</div>
                <div className="grid grid-cols-3 gap-2">
                  {CARD_THEMES.map((th) => (
                    <button
                      key={th.id}
                      type="button"
                      onClick={() => { setPickTheme(th.id); setRemoveBg(true); setSaved(false) }}
                      className={"relative overflow-hidden rounded-xl ring-2 " + (pickTheme === th.id ? "ring-white" : "ring-transparent")}
                    >
                      <div
                        className="flex h-[72px] items-end p-2 text-[11.5px] font-medium"
                        style={{ background: th.bg, color: th.ink === "light" ? "#fff" : "#1c1917" }}
                      >
                        {t(th.name)}
                      </div>
                      {pickTheme === th.id && (
                        <span className="absolute right-1.5 top-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-white text-neutral-900">
                          <Check className="h-3 w-3" />
                        </span>
                      )}
                    </button>
                  ))}
                </div>

                <div className="rounded-2xl bg-white/10 p-4">
                  <div className="text-[13px] font-semibold">{t("自定义背景")}</div>
                  <div className="mt-2 flex gap-2">
                    <label className="flex h-10 flex-1 cursor-pointer items-center justify-center gap-2 rounded-xl bg-white text-[13px] font-medium text-neutral-900">
                      <ImagePlus className="h-4 w-4" />{busyPhoto ? t("处理中...") : t("上传照片")}
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={(e) => { void onPickPhoto(e.target.files?.[0] || null); e.currentTarget.value = "" }}
                      />
                    </label>
                    {(pendingBg || (detail?.design?.bg && !removeBg)) && (
                      <button
                        type="button"
                        onClick={() => { setPendingBg(""); setRemoveBg(true); setSaved(false) }}
                        className="flex h-10 items-center justify-center gap-1.5 rounded-xl bg-white/10 px-3 text-[13px] text-rose-300"
                      >
                        <Trash2 className="h-4 w-4" />{t("移除背景")}
                      </button>
                    )}
                  </div>
                  <p className="mt-2 text-[11.5px] leading-relaxed text-white/50">
                    {t("建议用横图；用照片时卡片文字会自动变白并压暗背景")}
                  </p>
                </div>

                {error && <div className="rounded-xl bg-rose-500/15 px-3 py-2 text-[12.5px] text-rose-200">{error}</div>}
                {saved && <div className="rounded-xl bg-emerald-500/15 px-3 py-2 text-[12.5px] text-emerald-200">{t("已保存")}</div>}

                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => { setTab("profile"); setError("") }}
                    className="flex h-12 flex-1 items-center justify-center rounded-2xl bg-white/10 text-[14px] font-medium"
                  >
                    {t("返回")}
                  </button>
                  <button
                    type="button"
                    onClick={() => { void save() }}
                    disabled={saving}
                    className="flex h-12 flex-[2] items-center justify-center rounded-2xl bg-white text-[14px] font-semibold text-neutral-900 disabled:opacity-60"
                  >
                    {saving ? t("保存中...") : t("保存")}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>,
        document.body
      )}
    </>
  )
}

