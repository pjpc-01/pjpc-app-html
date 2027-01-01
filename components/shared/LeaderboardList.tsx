// ═══ Shared Leaderboard ════════════════════════════════════════════
"use client"

import { Card, CardContent } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { RefreshCw, Maximize2 } from "lucide-react"
import { gradeLabel } from "@/lib/grades"
import { useLanguage } from "@/contexts/language-context";
import { withThumb } from "@/lib/utils"

export interface LeaderboardStudent {
  id: string
  name: string
  points: number
  center: string
  grade: string
  student_id?: string
  avatar?: string
  title?: string
  title_icon?: string
}

export interface CenterInfo {
  id: string
  code: string
  name: string
}

// 年级显示统一走 @/lib/grades（原来这里自己写了一份 GRADE_DISPLAY，「预备班」措辞与别处不一致）
const toGradeDisplay = (grade: string): string => gradeLabel(grade)

export interface LeaderboardPageProps {
  rankings: LeaderboardStudent[]
  loading?: boolean
  onStudentClick?: (s: LeaderboardStudent) => void
  compact?: boolean
  centers: CenterInfo[]
  centerFilter: string
  onCenterChange: (center: string) => void
  onRefresh?: () => void
  onFullscreen?: () => void
  fullscreenDisabled?: boolean
}

export type LeaderboardVariant = "dark" | "light" | "plain"

// ─── Component ────────────────────────────────────────────────────

export function LeaderboardList({
  students,
  variant = "dark",
  multiColumn = false,
  onStudentClick,
  startRank = 1,
}: {
  students: LeaderboardStudent[]
  variant?: LeaderboardVariant
  multiColumn?: boolean
  onStudentClick?: (s: LeaderboardStudent) => void
  startRank?: number
}) {
  const { t } = useLanguage();
  if (students.length === 0) {
    return (
      <div className="text-center py-12">
        <p className={variant === "dark" ? "text-white/30 text-sm" : "text-gray-400 text-sm"}>{t("暂无积分排行")}</p>
      </div>
    )
  }

  const getAvatarUrl = (s: LeaderboardStudent) => {
    if (!s.avatar) return null
    if (s.avatar.startsWith("http")) return s.avatar
    return withThumb(`/api/pocketbase-proxy/api/files/students/${s.id}/${s.avatar}`, "100x100")
  }

  // ── 中性排行行（/points/leaderboard 与全屏看板用） ──
  if (variant !== "light") {
    const dark = variant === "dark"
    const row = (s: LeaderboardStudent, r: number) => {
      const top3 = r <= 3
      const url = getAvatarUrl(s)
      return (
        <div
          key={s.id}
          className={`flex items-center gap-2.5 px-3 py-1.5 transition-colors ${
            dark
              ? "border-b border-white/5 last:border-0 hover:bg-white/5"
              : "border-b border-gray-50 last:border-0 hover:bg-gray-50"
          } ${onStudentClick ? "cursor-pointer" : ""}`}
          onClick={() => onStudentClick?.(s)}
        >
          <span className={`w-6 shrink-0 text-right text-xs tabular-nums ${
            dark ? (top3 ? "font-semibold text-white" : "text-white/40")
                 : (top3 ? "font-semibold text-gray-900" : "text-gray-400")
          }`}>{r}</span>
          {url ? (
            <img
              src={url}
              alt={s.name}
              className="h-7 w-7 shrink-0 rounded-full object-cover"
              onError={(e) => { (e.target as HTMLImageElement).style.display = 'none' }}
            />
          ) : (
            <span className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[10px] font-medium ${
              dark ? "bg-white/10 text-white/60" : "bg-gray-100 text-gray-500"
            }`}>{s.name.charAt(0)}</span>
          )}
          <div className="flex min-w-0 flex-1 items-center gap-1.5">
            <span className={`truncate text-sm ${dark ? "text-gray-100" : "text-gray-900"}`}>{s.name}</span>
            {s.title ? (
              <span className={`shrink-0 text-[10px] ${dark ? "text-white/40" : "text-gray-400"}`}>
                {s.title_icon ? `${s.title_icon} ` : ""}{t(s.title)}
              </span>
            ) : null}
            <span className={`shrink-0 text-[10px] ${dark ? "text-white/40" : "text-gray-400"}`}>
              {t(toGradeDisplay(s.grade))}{s.student_id ? ` · ${s.student_id}` : ""}
            </span>
          </div>
          <span className={`shrink-0 text-sm font-medium tabular-nums ${dark ? "text-white" : "text-gray-900"}`}>
            {s.points}<span className={`ml-0.5 text-[10px] font-normal ${dark ? "text-white/40" : "text-gray-400"}`}>{t("分")}</span>
          </span>
        </div>
      )
    }

    if (multiColumn) {
      return (
        <div
          className="grid gap-x-4 gap-y-0"
          style={{ gridAutoFlow: "column", gridTemplateRows: "repeat(10, auto)" }}
        >
          {students.map((s, i) => row(s, startRank + i))}
        </div>
      )
    }

    return <div>{students.map((s, i) => row(s, startRank + i))}</div>
  }

  // ── 彩色排行行（仅电视看板 slideshow 用） ──
  const badgeStyle = (r: number): React.CSSProperties => {
    if (r === 1) return { backgroundColor: "#FACC15", color: "white" }
    if (r === 2) return { backgroundColor: "#D1D5DB", color: "white" }
    if (r === 3) return { backgroundColor: "#CD7F32", color: "white" }
    return { backgroundColor: "#F3F4F6", color: "#9CA3AF" }
  }

  const nameCol = (r: number) =>
    r === 1 ? "text-[#B8860B]" :
    r === 2 ? "text-[#71717A]" :
    r === 3 ? "text-[#8B5E3C]" :
    "text-black"
  const gradeCol = (r: number) =>
    r === 1 ? "text-[#D4A017]/80" :
    r === 2 ? "text-[#71717A]/80" :
    r === 3 ? "text-[#8B5E3C]/80" :
    "text-gray-600"
  const idCol = "bg-blue-50 text-blue-500"
  const ptsCol = "text-amber-600"
  const borderCls = "border-b border-gray-50"

  const avatarEl = (s: LeaderboardStudent, r: number) => {
    const url = getAvatarUrl(s)
    if (url) {
      return (
        <img
          src={url}
          alt={s.name}
          className="w-7 h-7 rounded-full shrink-0 object-cover border border-white/20"
          onError={(e) => { (e.target as HTMLImageElement).style.display = 'none' }}
        />
      )
    }
    return (
      <span className={`w-7 h-7 rounded-full shrink-0 flex items-center justify-center text-[10px] font-bold ${nameCol(r)}`}
        style={{ backgroundColor: "#E5E7EB" }}>
        {s.name.charAt(0)}
      </span>
    )
  }

  const coloredRow = (s: LeaderboardStudent, r: number) => (
    <div
      key={s.id}
      className={`flex items-center gap-2.5 px-3 py-2 cursor-pointer transition-colors ${borderCls}`}
      onClick={() => onStudentClick?.(s)}
    >
      <span className="w-7 h-7 text-xs rounded-full flex items-center justify-center font-bold shrink-0" style={badgeStyle(r)}>{r}</span>
      {avatarEl(s, r)}
      <div className="flex-1 min-w-0">
        <span className={`text-sm font-medium truncate ${nameCol(r)}`}>
          {s.name}
        </span>
        {s.title ? (
          <span className={`shrink-0 rounded px-1.5 py-0.5 text-[10px] leading-none ${
            r === 1 ? "bg-amber-400/30 text-amber-100" : "bg-gray-100 text-gray-600"
          }`}>
            {s.title_icon ? `${s.title_icon} ` : ""}{t(s.title)}
          </span>
        ) : null}
        {s.student_id && (
          <span className={`text-[10px] ml-1.5 px-1.5 py-0.5 rounded shrink-0 ${idCol}`}>{s.student_id}</span>
        )}
        <p className={`text-[10px] leading-tight ${gradeCol(r)}`}>{t(toGradeDisplay(s.grade))}</p>
      </div>
      <span className={`text-sm font-bold tabular-nums shrink-0 ${ptsCol}`}>
        {s.points}<span className="text-[10px] font-normal opacity-60 ml-0.5">{t("分")}</span>
      </span>
    </div>
  )

  if (multiColumn) {
    // Column-major grid: fill top→bottom, auto-create next column
    return (
      <div
        className="grid gap-x-4 gap-y-0"
        style={{
          gridAutoFlow: "column",
          gridTemplateRows: "repeat(10, auto)",
        }}
      >
        {students.map((s, i) => coloredRow(s, startRank + i))}
      </div>
    )
  }

  return (
    <div>
      {students.map((s, i) => coloredRow(s, startRank + i))}
    </div>
  )
}

// ─── Full leaderboard view ────────────────────────────────────────

const LIST_MAX_H = "max-h-[calc(100vh-16rem)]"

export function LeaderboardView({
  rankings,
  centers = [],
  centerFilter,
  loading = false,
  compact = false,
  onCenterChange,
  onRefresh,
  onFullscreen,
  onStudentClick,
  fullscreenDisabled,
}: LeaderboardPageProps) {
  const { t } = useLanguage();
  const filtered = rankings
    .filter(s => {
      if (!centerFilter || centerFilter === "all" || centerFilter === "") return true
      return s.center === centerFilter
    })
    .sort((a, b) => b.points - a.points)

  return (
    <div className="space-y-3">
      {!compact && (
        <div className="flex flex-wrap items-center gap-1.5">
          <Button
            size="sm"
            variant={!centerFilter || centerFilter === "all" || centerFilter === "" ? "default" : "outline"}
            onClick={() => onCenterChange("all")}
            className="h-8 text-xs"
          >
            {t("全部")}
          </Button>
          {centers.map(c => (
            <Button
              key={c.id}
              size="sm"
              variant={centerFilter === c.code ? "default" : "outline"}
              onClick={() => onCenterChange(c.code)}
              className="h-8 text-xs"
            >
              {c.name || c.code}
            </Button>
          ))}
          <div className="ml-auto flex items-center gap-0.5">
            {onRefresh && (
              <Button variant="ghost" size="sm" onClick={onRefresh} className="h-8 w-8 p-0">
                <RefreshCw className="h-3.5 w-3.5" />
              </Button>
            )}
            {onFullscreen && (
              <Button variant="ghost" size="sm" onClick={onFullscreen} className="h-8 w-8 p-0" disabled={fullscreenDisabled || filtered.length === 0}>
                <Maximize2 className="h-4 w-4" />
              </Button>
            )}
          </div>
        </div>
      )}

      <Card>
        <CardContent className="p-0">
          {loading ? (
            <div className="space-y-2 p-4 pt-3">
              {[0, 1, 2, 3, 4, 5, 6, 7].map(i => <div key={i} className="h-7 rounded bg-gray-100" />)}
            </div>
          ) : filtered.length === 0 ? (
            <p className="py-8 text-center text-xs text-gray-400">{t("暂无积分排行")}</p>
          ) : (
            <div className={compact ? "" : `${LIST_MAX_H} overflow-y-auto`}>
              <LeaderboardList
                students={filtered}
                variant={compact ? "dark" : "plain"}
                onStudentClick={onStudentClick}
              />
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  )
}
