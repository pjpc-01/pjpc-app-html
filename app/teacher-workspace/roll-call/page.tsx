"use client"

import { useLanguage } from "@/contexts/language-context"
import WorkspaceShell from "@/components/teacher/WorkspaceShell"
import ManualAttendanceView from "@/components/attendance/ManualAttendanceView"

/**
 * 老师端 · 点名（2026-12-15 老板：点名放老师端）
 * 和后台 /attendance/manual 用同一份 ManualAttendanceView（点名 = roll_call，只记录，不动积分）。
 */
export default function TeacherRollCallPage() {
  const { t } = useLanguage()

  return (
    <WorkspaceShell title={t("点名")} description={t("一格一天，看整月出席")}>
      {() => <ManualAttendanceView />}
    </WorkspaceShell>
  )
}
