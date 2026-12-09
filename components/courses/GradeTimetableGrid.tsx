"use client"

/**
 * 各年级课表 —— 照纸质海报的版式排（老板 2026-11-28 要求「跟那张图一模一样」）
 *
 * 版式：
 *   左栏 早上 Morning（按上课时间自动归到上午的年级），右栏 下午 Afternoon；
 *   每个年级一张表，5 列：Standard 年级 / Day 星期 / Subject 科目 / Time 时间 / Teacher 老师；
 *   年级格与时间格纵向合并 5 行（周一到周五），科目格写「ENG 英文」这种缩写＋中文；
 *   着色行（一/三/五）用年级颜色＋白字，二/四留白底黑字；细黑线外框。
 *
 * 数据只取时间表模板（day_of_week 有值），不碰月度生成的真实排班记录。
 */
import { useState, useEffect, useCallback, useRef, useLayoutEffect } from "react"
import type { CSSProperties } from "react"
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Loader2, AlertCircle, RefreshCw, Printer } from "lucide-react"
import { gradeCanon, gradeLabel, gradeRank } from "@/lib/grades"
import { useLanguage } from "@/contexts/language-context"


const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri"]
// 纸质课表星期列只写英文（Monday…Friday），这里照它
const DAY_EN: Record<string, string> = { Mon: "Monday", Tue: "Tuesday", Wed: "Wednesday", Thu: "Thursday", Fri: "Friday" }

// 科目缩写：照纸质课表（英文缩写 + 中文）
const SUBJECT_CODE: Record<string, string> = {
  "英文": "ENG", "国文": "BM", "数学": "MATH", "科学": "SCIENCE", "华文": "BC",
  "历史": "GEO & SEJ", "地理": "GEO", "道德": "PM", "美术": "PSV",
}

// 老师显示名：纸质课表用短名（大写）。找不到就原样大写。
const TEACHER_SHORT: Record<string, string> = {
  "NG SHI JIE": "SHI JIE",
  "HIN CHOON PING": "HIN",
  "THONG WEI TING": "WEI TING",
  "MAH WEI LEONG": "MAH",
  "NG SZE EN": "ALICIA",
  "YEE SIU HUAY": "YEE",
  "YAP SHIEN JIN": "YAP",
  "HO SIAK BOON": "HO",
  "JOSEPHINE POOI YIN LEE": "JOSEPHINE",
  "LIM ZHE HONG": "TONY",
}

// 一个年级一套颜色：tint = 着色行底色（白字），head = 表头，day = 星期列
const GRADE_STYLE = [
  { tint: "#e8737f", head: "#f7c9cf", day: "#f9dde1" },
  { tint: "#6fa8dc", head: "#cde4f7", day: "#dceaf8" },
  { tint: "#f0a45e", head: "#f9dcc0", day: "#fbe6d2" },
  { tint: "#7cbf72", head: "#cfeacb", day: "#dff0dc" },
  { tint: "#5b8fd6", head: "#c9dbf3", day: "#dbe7f8" },
  { tint: "#9b7cd4", head: "#ddd0f2", day: "#e9e0f8" },
]
const styleFor = (idx: number) => GRADE_STYLE[idx % GRADE_STYLE.length]

interface Course { id: string; title: string; subject: string; grade_level?: string }
interface Slot {
  grade: string
  day: string
  start: string
  end: string
  subject: string
  teacher: string
}

// "08:30" → "8.30am"；"16:00" → "4.00pm"
function clock(hhmm: string): string {
  const [hRaw, mRaw] = (hhmm || "").split(":")
  const h = Number(hRaw)
  if (!Number.isFinite(h)) return hhmm
  const suffix = h < 12 ? "am" : "pm"
  const h12 = h % 12 === 0 ? 12 : h % 12
  return `${h12}.${(mRaw || "00").padStart(2, "0")}${suffix}`
}

function shortTeacher(name: string): string {
  const up = (name || "").trim().toUpperCase()
  return TEACHER_SHORT[up] || up
}

/**
 * bare：放进大屏幻灯片用 —— 去掉 Card 外壳和工具栏（分组/月份/打印），
 * 只留海报版式的两张表，并自动缩放铺满整屏。
 */
export default function GradeTimetableGrid({ bare = false, group: groupProp }: { bare?: boolean; group?: "primary" | "secondary" | "all" }) {
  const { t } = useLanguage()
  const [slots, setSlots] = useState<Slot[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState("")
  // 默认只看小学（Standard 1-6）—— 纸质海报就是这六张；中学另有一份
  // 大屏跟纸质海报一样：一屏放小学那六张（中学那份太长，塞进去字会缩到看不清）
  const [group, setGroup] = useState<"primary" | "secondary" | "all">(groupProp || "primary")
  // 月份：每个月一份课表；该月没改过就自动沿用上个月
  const [month, setMonth] = useState<string>(() => {
    const d = new Date()
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`
  })
  const [meta, setMeta] = useState<{ sourceMonth: string | null; inherited: boolean }>({ sourceMonth: null, inherited: false })

  const load = useCallback(async () => {
    setLoading(true); setError("")
    try {
      const [coursesRes, schedRes] = await Promise.all([
        fetch("/api/courses"),
        fetch(`/api/schedule/template?month=${month}`),
      ])
      const cd = await coursesRes.json()
      const courseList: Course[] = cd?.data?.items || cd?.items || (Array.isArray(cd) ? cd : [])
      const schedData = await schedRes.json()
      const items: any[] = schedData?.items || []
      setMeta({ sourceMonth: schedData?.sourceMonth || null, inherited: !!schedData?.inherited })
      const byId = new Map(courseList.map(c => [c.id, c]))

      const mapped: Slot[] = items.map((s: any) => {
        const course = byId.get(s.course_id || s.class_id || "")
        return {
          grade: gradeCanon(course?.grade_level || s.course_grade || ""),
          day: s.day_of_week || "",
          start: (s.start_time || "").slice(0, 5),
          end: (s.end_time || "").slice(0, 5),
          subject: course?.subject || "",
          teacher: s.teacher_name || "",
        }
      }).filter(s => s.day && s.grade)

      setSlots(mapped)
    } catch (e) {
      setError(e instanceof Error ? e.message : t("加载失败"))
    } finally {
      setLoading(false)
    }
  }, [month])

  useEffect(() => { load() }, [load])

  const shiftMonth = (delta: number) => {
    const [y, m] = month.split("-").map(Number)
    const d = new Date(y, m - 1 + delta, 1)
    setMonth(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`)
  }

  if (loading) {
    return <div className="flex h-40 items-center justify-center text-gray-500">
      <Loader2 className="mr-2 h-4 w-4 animate-spin" />{t("加载中...")}
    </div>
  }

  if (error) {
    return <Card className="border-red-200 bg-red-50"><CardContent className="flex items-center gap-3 p-4 text-red-700">
      <AlertCircle className="h-5 w-5" />{error}
      <Button variant="outline" size="sm" className="ml-auto" onClick={load}><RefreshCw className="mr-1 h-4 w-4" />{t("重试")}</Button>
    </CardContent></Card>
  }

  // 按年级分组，并按上课时间把年级分到 早上 / 下午 两栏
  const byGrade = new Map<string, Slot[]>()
  for (const s of slots) {
    if (!byGrade.has(s.grade)) byGrade.set(s.grade, [])
    byGrade.get(s.grade)!.push(s)
  }
  const isSecondary = (g: string) => (gradeLabel(g) || g).startsWith("\u4e2d")
  const grades = Array.from(byGrade.keys())
    .filter(g => group === "all" ? true : group === "secondary" ? isSecondary(g) : !isSecondary(g))
    .sort((a, b) => gradeRank(a) - gradeRank(b))
  if (!grades.length) {
    if (bare) return <div className="flex h-full items-center justify-center text-sm text-gray-400">{t("还没有排课")}</div>
    return <Card><CardContent className="p-6 text-center text-gray-500">{t("还没有排课")}</CardContent></Card>
  }

  const startOf = (g: string) => {
    const list = (byGrade.get(g) || []).map(s => s.start).sort()
    return list[0] || "08:00"
  }
  const morning = grades.filter(g => startOf(g) < "12:00")
  const afternoon = grades.filter(g => startOf(g) >= "12:00")

  // 海报上的「From」：所选月份的 1 号
  const [myYear, myMonth] = month.split("-").map(Number)
  const startFrom = `1/${myMonth}/${myYear}`

  const cell = (g: string, day: string) => (byGrade.get(g) || []).find(s => s.day === day)

  const renderGrade = (g: string) => {
    const idx = grades.indexOf(g)
    const st = styleFor(idx)
    const list = byGrade.get(g) || []
    const start = (list.map(s => s.start).sort()[0]) || ""
    const end = (list.map(s => s.end).sort().slice(-1)[0]) || ""
    const label = gradeLabel(g) || g

    return (
      <table key={g} className="w-full border-collapse" style={{ tableLayout: "fixed", border: "1px solid #111", fontFamily: "'Noto Serif SC', Georgia, 'Times New Roman', serif" }}>
        {/* 列宽写死：以前科目列自适应宽度，SCIENCE 科学 / GEO & SEJ 历史 长短不同，
            右边那栏的时间列就会左右漂移几个像素，看起来像错位。固定后六张表完全对齐。 */}
        <colgroup>
          <col style={{ width: "86px" }} />
          <col style={{ width: "88px" }} />
          <col />
          <col style={{ width: "92px" }} />
          <col style={{ width: "104px" }} />
        </colgroup>
        <thead>
          <tr>
            <th style={headCell(st.head)}>Standard{t("年级")}</th>
            <th style={headCell(st.head)}>Day{t("星期")}</th>
            <th style={headCell(st.head)}>Subject {t("科目")}</th>
            <th style={headCell(st.head)}>Time {t("时间")}</th>
            <th style={headCell(st.head)}>Teacher {t("老师")}</th>
          </tr>
        </thead>
        <tbody>
          {DAYS.map((day, di) => {
            const s = cell(g, day)
            const shaded = di % 2 === 0
            const bg = shaded ? st.tint : "#ffffff"
            const fg = shaded ? "#ffffff" : "#111111"
            return (
              <tr key={day}>
                {di === 0 && (
                  <>
                    <td rowSpan={5} style={{ ...bodyCell(st.day), textAlign: "center", verticalAlign: "middle" }}>
                      <div style={{ fontWeight: 700, fontSize: "12px" }}>{g}</div>
                      <div style={{ fontSize: "12px" }}>{label}</div>
                    </td>
                  </>
                )}
                <td style={{ ...bodyCell(st.day), textAlign: "center", fontWeight: 700 }}>{DAY_EN[day]}</td>
                <td style={{ ...bodyCell(bg), color: fg, fontWeight: 700 }}>
                  {s ? (
                    <>
                      <span style={{ letterSpacing: "0.02em" }}>{SUBJECT_CODE[s.subject] || s.subject || "—"}</span>
                      {s.subject ? <span style={{ fontWeight: 600 }}> {t(s.subject)}</span> : null}
                    </>
                  ) : null}
                </td>
                {di === 0 && (
                  <td rowSpan={5} style={{ ...bodyCell("#ffffff"), textAlign: "center", verticalAlign: "middle", lineHeight: 1.35 }}>
                    <div style={{ fontWeight: 700 }}>{clock(start)}</div>
                    <div>–</div>
                    <div style={{ fontWeight: 700 }}>{clock(end)}</div>
                  </td>
                )}
                <td style={{ ...bodyCell(bg), color: fg, fontWeight: 700, whiteSpace: "nowrap" }}>
                  {s ? shortTeacher(s.teacher) || t("待排教师") : null}
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
    )
  }

  const panel = (title: string, list: string[]) => (
    <div className="min-w-0 flex-1">
      <div className="mb-1.5 text-[13px] font-bold italic text-gray-900" style={{ fontFamily: "'Noto Serif SC', Georgia, serif" }}>
        {title}
      </div>
      <div className="flex flex-col gap-2">
        {list.length ? list.map(g => renderGrade(g))
          : <div className="rounded border border-dashed border-gray-300 p-4 text-center text-xs text-gray-400">{t("还没有排课")}</div>}
      </div>
    </div>
  )

  // 大屏：只留海报表，平均分配到两栏（不按早上/下午分 —— 全部课都在上午时
  // 一栏塞六张、另一栏空着，整版会被缩到看不清），再自动放大铺满整屏。
  if (bare) {
    // 三张以内竖排一栏（中学就三张，竖排才放大得起来），
    // 六张才分两栏；再按可用高度自动放大铺满。
    const cols = grades.length <= 3 ? 1 : 2
    // 单栏时表拉宽（466 太窄，右边会留一大条白）
    const colW = cols === 1 ? 900 : 466
    const perCol = Math.ceil(grades.length / cols)
    const columns = Array.from({ length: cols }, (_, i) => grades.slice(i * perCol, (i + 1) * perCol))
    return (
      <AutoFit>
        <div className="flex gap-4" style={{ width: cols * colW + (cols - 1) * 16 }}>
          {columns.map((list, ci) => (
            <div key={ci} className="flex flex-col gap-2" style={{ width: colW }}>
              {list.map(g => renderGrade(g))}
            </div>
          ))}
        </div>
      </AutoFit>
    )
  }

  return (
    <Card>
      <CardHeader className="pb-3">
        <div className="flex items-start justify-between gap-3">
          <div>
            <CardTitle className="text-base">{t("各年级课表")}</CardTitle>
            <CardDescription>{t("跟纸质海报一样的版式：左早上、右下午，一个年级一张表")}</CardDescription>
          </div>
          <div className="flex items-center gap-2">
            <div className="flex gap-1 rounded-lg border border-gray-200 bg-white p-1">
              {([["primary", "小学"], ["secondary", "中学"], ["all", "全部"]] as const).map(([k, label]) => (
                <button
                  key={k}
                  onClick={() => setGroup(k)}
                  className={`rounded-md px-2.5 py-1 text-xs ${group === k ? "bg-gray-900 text-white" : "text-gray-600 hover:bg-gray-50"}`}
                >{t(label)}</button>
              ))}
            </div>
            <div className="flex items-center gap-1 rounded-lg border border-gray-200 bg-white px-1 py-1">
              <button onClick={() => shiftMonth(-1)} className="rounded px-1.5 text-gray-500 hover:bg-gray-50" title={t("上个月")}>‹</button>
              <span className="min-w-[86px] text-center text-xs font-semibold text-gray-800">
                {myYear}{t("年")}{myMonth}{t("月")}
              </span>
              <button onClick={() => shiftMonth(1)} className="rounded px-1.5 text-gray-500 hover:bg-gray-50" title={t("下个月")}>›</button>
            </div>
            <span className="hidden text-[11px] text-gray-500 sm:inline">
              {t("开始日期")}: <b>{startFrom}</b>
            </span>
            <Button variant="outline" size="sm" onClick={() => window.print()}>
              <Printer className="mr-1 h-4 w-4" />{t("打印")}
            </Button>
          </div>
        </div>
      </CardHeader>
      <CardContent className="overflow-x-auto">
        {meta.inherited && meta.sourceMonth && (
          <div className="mb-2 rounded-md bg-amber-50 px-3 py-1.5 text-[11px] text-amber-800">
            {t("本月沿用")} {meta.sourceMonth.split("-")[0]}{t("年")}{Number(meta.sourceMonth.split("-")[1])}{t("月")}{t("的课表")}
          </div>
        )}
        <div className="flex min-w-[900px] gap-4">
          {panel(`${t("早上")}. Morning`, morning)}
          {panel(`${t("下午")}. Afternoon`, afternoon)}
        </div>
      </CardContent>
    </Card>
  )
}

/** 缩放套子：内容按自然尺寸排版，再等比缩到刚好铺满外层框（大屏固定 1920×1080）。 */
function AutoFit({ children }: { children: React.ReactNode }) {
  const box = useRef<HTMLDivElement>(null)
  const inner = useRef<HTMLDivElement>(null)
  const [scale, setScale] = useState(0)

  useLayoutEffect(() => {
    const fit = () => {
      if (!box.current || !inner.current) return
      const bw = box.current.clientWidth
      const bh = box.current.clientHeight
      const cw = inner.current.scrollWidth
      const ch = inner.current.scrollHeight
      if (!bw || !bh || !cw || !ch) return
      setScale(Math.min(bw / cw, bh / ch))
    }
    fit()
    const ro = new ResizeObserver(fit)
    if (box.current) ro.observe(box.current)
    if (inner.current) ro.observe(inner.current)
    return () => ro.disconnect()
  }, [])

  return (
    <div ref={box} className="relative min-h-0 flex-1 overflow-hidden">
      <div
        ref={inner}
        style={{ transform: `scale(${scale})`, transformOrigin: "top left", width: "max-content" }}
      >
        {children}
      </div>
    </div>
  )
}

function headCell(bg: string): CSSProperties {
  return {
    border: "1px solid #111",
    backgroundColor: bg,
    color: "#111",
    fontSize: "10.5px",
    fontWeight: 600,
    padding: "3px 4px",
    textAlign: "center",
    lineHeight: 1.2,
  }
}

function bodyCell(bg: string): CSSProperties {
  return {
    border: "1px solid #111",
    backgroundColor: bg,
    color: "#111",
    fontSize: "12px",
    padding: "3px 6px",
    lineHeight: 1.25,
  }
}
