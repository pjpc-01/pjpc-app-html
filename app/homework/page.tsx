"use client"

import React from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import PageLayout from "@/components/layouts/PageLayout"
import { usePersistedState } from "@/lib/use-persisted-filter"
import { useHomeworkList } from "@/hooks/useHomework"
import { GRADE_OPTIONS_ZH, gradeLabel } from "@/lib/grades"
import { useCenters } from "@/hooks/useCenters"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { useLanguage } from "@/contexts/language-context"
import { Plus, Search } from "lucide-react"

const SUBJECTS = ["数学", "英文", "华文", "马来文", "科学", "历史", "地理", "道德", "美术", "音乐", "体育", "其他"]
const GRADES = GRADE_OPTIONS_ZH

export default function HomeworkPage() {
  const { t } = useLanguage()
  const router = useRouter()
  const { homeworkList, loading, error } = useHomeworkList()
  const { centers } = useCenters()
  const [filterSubject, setFilterSubject] = usePersistedState<string>("hw.subject", "all")
  const [filterGrade, setFilterGrade] = usePersistedState<string>("hw.grade", "all")
  const [searchQuery, setSearchQuery] = usePersistedState("hw.search", "")

  const filtered = homeworkList.filter((hw) => {
    if (filterSubject !== "all" && hw.subject !== filterSubject) return false
    if (filterGrade !== "all" && hw.grade !== filterGrade) return false
    if (searchQuery && !hw.title.toLowerCase().includes(searchQuery.toLowerCase())) return false
    return true
  })

  const submittedTotal = filtered.reduce((sum, hw) => sum + (hw.submissionCount ?? 0), 0)

  const getCenterName = (centerId?: string) => {
    if (!centerId) return ""
    const c = centers?.find((c: any) => c.id === centerId)
    return c?.name || c?.code || ""
  }

  const dueText = (dueDate?: string) => {
    if (!dueDate) return "—"
    return new Date(dueDate).toLocaleDateString("zh-CN")
  }

  return (
    <PageLayout
      title={t('teacher.homework_management')}
      description={t("布置、查看和批改学生作业")}
      backUrl="/"
      userRole="admin"
    >
      <div className="space-y-3">
        {/* 一行：数量 + 筛选 + 布置作业 */}
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-sm text-gray-900 tabular-nums">{t("共")} {filtered.length} {t("份")}</span>
          <span className="text-xs text-gray-500 tabular-nums">{t("已提交")} {submittedTotal} {t("份")}</span>
          <div className="relative ml-auto w-full sm:w-48">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input
              placeholder={t("搜索作业...")}
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="pl-9 h-9"
            />
          </div>
          <Select value={filterSubject} onValueChange={setFilterSubject}>
            <SelectTrigger className="w-[120px] h-9">
              <SelectValue placeholder={t("科目")} />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">{t("全部科目")}</SelectItem>
              {SUBJECTS.map((s) => (
                <SelectItem key={s} value={s}>{s}</SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select value={filterGrade} onValueChange={setFilterGrade}>
            <SelectTrigger className="w-[110px] h-9">
              <SelectValue placeholder={t("年级")} />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">{t("全部年级")}</SelectItem>
              {GRADES.map((g) => (
                <SelectItem key={g} value={g}>{g}</SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Link href="/homework/new">
            <Button size="sm" className="h-9">
              <Plus className="h-4 w-4 mr-1" />
              {t("布置作业")}
            </Button>
          </Link>
        </div>

        {error && <p className="text-xs text-red-600">{error}</p>}

        {loading ? (
          <div className="space-y-2">
            {[0, 1, 2, 3, 4, 5, 6, 7].map(i => <div key={i} className="h-10 rounded bg-gray-100" />)}
          </div>
        ) : filtered.length === 0 ? (
          <p className="rounded border py-6 text-center text-sm text-gray-500">{t("还没有作业")}</p>
        ) : (
          <Card>
            <CardContent className="pt-2 pb-1">
              {/* 桌面表格 */}
              <div className="hidden md:block overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>{t("作业")}</TableHead>
                      <TableHead>{t("科目")}</TableHead>
                      <TableHead>{t("年级")}</TableHead>
                      <TableHead>{t("截止")}</TableHead>
                      <TableHead>{t("提交")}</TableHead>
                      <TableHead>{t("老师")}</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {filtered.map((hw) => (
                      <TableRow
                        key={hw.id}
                        className="cursor-pointer hover:bg-gray-50"
                        onClick={() => router.push(`/homework/${hw.id}`)}
                      >
                        <TableCell className="py-2">
                          <div className="flex items-baseline gap-2">
                            <span className="text-sm text-gray-900 max-w-[420px] truncate" title={hw.title}>{hw.title}</span>
                            {hw.description && (
                              <span className="hidden lg:inline text-xs text-gray-400 max-w-[320px] truncate" title={hw.description}>{hw.description}</span>
                            )}
                          </div>
                        </TableCell>
                        <TableCell className="py-2 whitespace-nowrap text-sm text-gray-700">{t(hw.subject)}</TableCell>
                        <TableCell className="py-2 whitespace-nowrap text-sm text-gray-700">{gradeLabel(hw.grade)}</TableCell>
                        <TableCell className="py-2 whitespace-nowrap text-sm text-gray-700 tabular-nums">{dueText(hw.dueDate)}</TableCell>
                        <TableCell className="py-2 whitespace-nowrap text-sm text-gray-700 tabular-nums">{hw.submissionCount ?? 0} {t("份")}</TableCell>
                        <TableCell className="py-2 whitespace-nowrap text-sm text-gray-500">
                          {[hw.expand?.teacherId?.name, getCenterName(hw.centerId)].filter(Boolean).join(" · ") || "—"}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>

              {/* 手机：一条一行 */}
              <div className="divide-y divide-gray-100 md:hidden">
                {filtered.map((hw) => (
                  <div
                    key={hw.id}
                    className="cursor-pointer py-2.5"
                    onClick={() => router.push(`/homework/${hw.id}`)}
                  >
                    <p className="text-sm text-gray-900 truncate">{hw.title}</p>
                    <p className="mt-0.5 text-xs text-gray-500 tabular-nums truncate">
                      {t(hw.subject)} · {gradeLabel(hw.grade)} · {dueText(hw.dueDate)} · {hw.submissionCount ?? 0} {t("份")}
                    </p>
                    {(hw.expand?.teacherId?.name || getCenterName(hw.centerId)) && (
                      <p className="mt-0.5 text-xs text-gray-400 truncate">
                        {[hw.expand?.teacherId?.name, getCenterName(hw.centerId)].filter(Boolean).join(" · ")}
                      </p>
                    )}
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>
        )}
      </div>
    </PageLayout>
  )
}
