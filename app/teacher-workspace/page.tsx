"use client"

import { useEffect, useState } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import {
  AlertCircle, BookOpen, CalendarCheck, ChevronRight, FileEdit, Megaphone,
  MessageSquare, Users, Wallet, Clock, Trophy, BookMarked, Coffee, UserCheck,
} from "lucide-react"
import { useAuth } from "@/contexts/pocketbase-auth-context"
import { useLanguage } from "@/contexts/language-context"

/**
 * 老师工作台（2026-12-08 改成手机版式）
 *
 * 原来这一页是桌面 TabbedPage + 十几个小组件堆叠，手机上要滑很久。
 * 现在照家长端：标题第一行 + 三块大数字 + 今天课表 + 快捷入口，一屏看完。
 * 数据仍走 /api/teacher/today（一次取全：课表、待批、缺勤、我的学生、公告）。
 */

type Today = {
  success?: boolean
  teacher?: { id: string; name: string; center?: string }
  today?: { date: string; weekday_zh: string; classes: any[]; next: any | null }
  pending_grading?: number
  absent_today?: any[]
  my_students?: any[]
  notices?: any[]
  error?: string
}

const QUICK = [
  { href: "/teacher-workspace/roll-call", label: "点名", icon: UserCheck },
  { href: "/teacher-workspace/cafe", label: "咖啡馆", icon: Coffee },
  { href: "/daily-logs", label: "每日日志", icon: FileEdit },
  { href: "/teacher-workspace/grades", label: "月测成绩", icon: Trophy },
  { href: "/homework", label: "作业", icon: BookOpen },
  { href: "/activities", label: "活动照片", icon: Megaphone },
  { href: "/parent-messages", label: "家长消息", icon: MessageSquare },
  { href: "/teacher-workspace/attendance", label: "我的出勤", icon: CalendarCheck },
  { href: "/teacher-workspace/leave", label: "请假", icon: BookMarked },
  { href: "/teacher-workspace/claim", label: "报销单", icon: Wallet },
]

export default function TeacherWorkspaceHome() {
  const { t } = useLanguage()
  const router = useRouter()
  const { user } = useAuth()
  const [data, setData] = useState<Today | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState("")

  useEffect(() => {
    if (user && user.role === "admin") { router.push("/dashboard"); return }
  }, [user, router])

  useEffect(() => {
    let alive = true
    setLoading(true)
    fetch("/api/teacher/today", { cache: "no-store" })
      .then((r) => r.json())
      .then((d) => {
        if (!alive) return
        if (!d?.success) { setError(String(d?.error || t("加载失败"))); return }
        setData(d)
      })
      .catch(() => alive && setError(t("加载失败")))
      .finally(() => alive && setLoading(false))
    return () => { alive = false }
  }, [t])

  if (loading) {
    return (
      <div className="pt-4 space-y-3">
        <div className="h-8 w-40 animate-pulse rounded-lg bg-neutral-200/60" />
        <div className="grid grid-cols-3 gap-2">
          {[1, 2, 3].map((i) => <div key={i} className="h-20 animate-pulse rounded-2xl bg-neutral-200/50" />)}
        </div>
        <div className="h-40 animate-pulse rounded-2xl bg-neutral-200/40" />
      </div>
    )
  }

  if (error) {
    return (
      <div className="pt-10 text-center text-[13px] text-neutral-500">
        <p className="flex items-center justify-center gap-1.5"><AlertCircle className="h-4 w-4" />{error}</p>
        <Link href="/" className="mt-3 inline-block rounded-full bg-neutral-900 px-4 py-1.5 text-[12.5px] text-white">
          {t("回首页")}
        </Link>
      </div>
    )
  }

  const classes = data?.today?.classes || []
  const next = data?.today?.next || null
  const pending = Number(data?.pending_grading || 0)
  const absent = data?.absent_today?.length || 0
  const students = data?.my_students?.length || 0

  return (
    <div className="pb-4">
      <div className="pt-3 text-[17px] font-semibold text-neutral-900">
        {data?.teacher?.name || t("工作台")}
      </div>
      <div className="mt-0.5 text-[12px] text-neutral-400">
        {data?.today?.date} · {data?.today?.weekday_zh || ""}
        {data?.teacher?.center ? ` · ${data.teacher.center}` : ""}
      </div>

      {/* 三块大数字 */}
      <div className="mt-3 grid grid-cols-3 gap-2">
        <div className="rounded-2xl bg-white p-3 ring-1 ring-neutral-200/70">
          <div className="text-[22px] font-semibold leading-none text-neutral-900">{classes.length}</div>
          <div className="mt-1 text-[11px] text-neutral-400">{t("今天课")}</div>
        </div>
        <Link href="/homework" className="rounded-2xl bg-white p-3 ring-1 ring-neutral-200/70">
          <div className={"text-[22px] font-semibold leading-none " + (pending ? "text-amber-600" : "text-neutral-900")}>{pending}</div>
          <div className="mt-1 text-[11px] text-neutral-400">{t("待批作业")}</div>
        </Link>
        <Link href="/teacher-workspace/students" className="rounded-2xl bg-white p-3 ring-1 ring-neutral-200/70">
          <div className={"text-[22px] font-semibold leading-none " + (absent ? "text-red-600" : "text-neutral-900")}>{absent}</div>
          <div className="mt-1 text-[11px] text-neutral-400">{t("今天缺勤")}</div>
        </Link>
      </div>

      {/* 下一节 */}
      {next && (
        <div className="mt-2 flex items-center gap-2 rounded-2xl bg-neutral-900 px-3 py-2.5 text-white">
          <Clock className="h-4 w-4 shrink-0" />
          <div className="min-w-0 flex-1">
            <div className="truncate text-[12.5px]">
              {t("下一节")} {next.start_time}–{next.end_time} · {next.course || t("课程")}
            </div>
            <div className="text-[11px] text-white/60">
              {next.grade || ""}{next.room ? ` · ${next.room}` : ""}
            </div>
          </div>
        </div>
      )}

      {/* 今天课表 */}
      <div className="mt-4 flex items-center justify-between">
        <div className="text-[13.5px] font-semibold text-neutral-900">{t("今天的课")}</div>
        <Link href="/teacher-workspace/courses" className="text-[11.5px] text-neutral-400">{t("全部")}</Link>
      </div>
      {classes.length === 0 ? (
        <div className="py-6 text-center text-[12.5px] text-neutral-400">{t("今天没有课")}</div>
      ) : (
        <div className="mt-1 divide-y divide-neutral-100">
          {classes.map((c: any) => (
            <div key={c.id} className="flex items-center justify-between gap-3 py-2.5">
              <div className="min-w-0">
                <div className="truncate text-[13px] text-neutral-900">{c.course || t("课程")}</div>
                <div className="mt-0.5 text-[11px] text-neutral-400">
                  {c.grade || ""}{c.room ? ` · ${c.room}` : ""}
                </div>
              </div>
              <div className="shrink-0 text-[11.5px] tabular-nums text-neutral-500">
                {c.start_time}–{c.end_time}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* 快捷入口 */}
      <div className="mt-4 text-[13.5px] font-semibold text-neutral-900">{t("常用")}</div>
      <div className="mt-1.5 grid grid-cols-4 gap-2">
        {QUICK.map((q) => {
          const Icon = q.icon
          return (
            <Link key={q.href} href={q.href} className="flex flex-col items-center gap-1 rounded-2xl bg-white py-3 ring-1 ring-neutral-200/70 active:bg-neutral-50">
              <Icon className="h-[18px] w-[18px] text-neutral-700" strokeWidth={1.8} />
              <span className="text-[11px] text-neutral-600">{t(q.label)}</span>
            </Link>
          )
        })}
      </div>

      {/* 我的学生 */}
      <Link href="/teacher-workspace/students" className="mt-3 flex items-center justify-between rounded-2xl bg-white px-3 py-3 ring-1 ring-neutral-200/70">
        <span className="flex items-center gap-2 text-[13px] text-neutral-800">
          <Users className="h-4 w-4 text-neutral-400" strokeWidth={1.8} />
          {t("我的学生")} · {students}
        </span>
        <ChevronRight className="h-4 w-4 text-neutral-300" />
      </Link>

      {/* 公告 */}
      {(data?.notices?.length || 0) > 0 && (
        <>
          <div className="mt-4 text-[13.5px] font-semibold text-neutral-900">{t("公告")}</div>
          <div className="mt-1 divide-y divide-neutral-100">
            {(data?.notices || []).slice(0, 4).map((n: any) => (
              <div key={n.id} className="py-2.5">
                <div className="truncate text-[12.5px] text-neutral-800">{n.title}</div>
                <div className="mt-0.5 text-[11px] text-neutral-400">{String(n.date || "").slice(0, 10)}</div>
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  )
}
