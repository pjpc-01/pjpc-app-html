"use client"

import Link from "next/link"
import { useAuth } from "@/contexts/pocketbase-auth-context"
import { useCurrentTeacher } from "@/hooks/useCurrentTeacher"
import { useLanguage } from "@/contexts/language-context"
import { Info, Users, FileEdit, ClipboardCheck, BookOpen, Calendar } from "lucide-react"

/**
 * 教师各页共用的外壳：处理登录态、教师档案、没绑档案的兜底。
 *
 * 2026-12-08 改：不再套 PageLayout（后台味的标题栏 + 卡片），
 * 因为 /teacher-workspace/* 现在有手机外壳（顶栏 + 底栏），再套一层 PageLayout 就是双层标题。
 * 版式照家长端：标题写第一行（text-[17px] font-semibold）+ 说明一行，内容直接铺开。
 */
export default function WorkspaceShell({
  title,
  description,
  children,
}: {
  title: string
  description?: string
  children: (teacher: any) => React.ReactNode
}) {
  const { t } = useLanguage()
  const { user } = useAuth()
  const { teacher, loading, error } = useCurrentTeacher()

  if (loading) {
    return (
      <div className="pt-4 space-y-3">
        <div className="h-7 w-36 animate-pulse rounded-lg bg-neutral-200/60" />
        <div className="h-4 w-52 animate-pulse rounded bg-neutral-200/40" />
        <div className="mt-2 space-y-2">
          {[1, 2, 3].map((i) => <div key={i} className="h-14 animate-pulse rounded-2xl bg-neutral-200/40" />)}
        </div>
      </div>
    )
  }

  if (error || !teacher) {
    const links = [
      { href: "/student-management", label: t("学生列表"), icon: Users },
      { href: "/homework", label: t("作业管理"), icon: FileEdit },
      { href: "/grades", label: t("成绩管理"), icon: ClipboardCheck },
      { href: "/course-management", label: t("课程管理"), icon: BookOpen },
      { href: "/student-leave", label: t("学生请假"), icon: Calendar },
    ]
    return (
      <div className="pt-3">
        <div className="text-[17px] font-semibold text-neutral-900">{title}</div>
        <div className="mt-2 rounded-2xl bg-amber-50 p-3 text-[12.5px] leading-relaxed text-amber-900 ring-1 ring-amber-200">
          <p className="flex items-center gap-1.5 font-medium"><Info className="h-4 w-4" />{t("这个账号还没有绑定教师档案")}</p>
          <p className="mt-1 text-amber-800">
            {t("所以看不到课表、学生和考勤。请管理员到「用户管理 → 绑定档案」给你选一位教师；绑定后刷新即可。")}
          </p>
          {error ? <p className="mt-1 text-[11px] text-amber-700">{error}</p> : null}
        </div>

        <div className="mt-3 text-[13px] font-semibold text-neutral-900">{t("我的账号")}</div>
        <div className="mt-1 divide-y divide-neutral-100 text-[12.5px]">
          <div className="flex justify-between py-2"><span className="text-neutral-400">{t("姓名")}</span><span>{user?.name || "-"}</span></div>
          <div className="flex justify-between py-2"><span className="text-neutral-400">{t("邮箱")}</span><span className="truncate pl-3">{user?.email || "-"}</span></div>
          <div className="flex justify-between py-2"><span className="text-neutral-400">{t("角色")}</span><span>{t("教师")}</span></div>
        </div>

        <div className="mt-3 text-[13px] font-semibold text-neutral-900">{t("可以先用的页面")}</div>
        <div className="mt-1 divide-y divide-neutral-100">
          {links.map((l) => (
            <Link key={l.href} href={l.href} className="flex items-center gap-2 py-2.5 text-[13px] text-neutral-800">
              <l.icon className="h-4 w-4 text-neutral-400" strokeWidth={1.8} />
              {l.label}
            </Link>
          ))}
        </div>
      </div>
    )
  }

  return (
    <div className="pt-3 pb-4">
      <div className="text-[17px] font-semibold text-neutral-900">{title}</div>
      <div className="mt-0.5 text-[12px] text-neutral-400">
        {description || `${t("欢迎回来")}，${teacher.name || ""}`}
      </div>
      <div className="mt-2">{children(teacher)}</div>
    </div>
  )
}
