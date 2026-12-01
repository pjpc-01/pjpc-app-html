"use client"
import { localDateKey } from '@/lib/date-utils'

import React, { useState, useEffect } from "react"
import { useRouter, useSearchParams } from "next/navigation"
import PageLayout from "@/components/layouts/PageLayout"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { Label } from "@/components/ui/label"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { useLanguage } from "@/contexts/language-context"
import { GRADE_OPTIONS_ZH } from "@/lib/grades"
import { toast } from "sonner"
import { ArrowLeft, Save } from "lucide-react"

const SUBJECTS = ["数学", "英文", "华文", "马来文", "科学", "历史", "地理", "道德", "美术", "音乐", "体育", "其他"]
// 年级选项统一走 @/lib/grades
const GRADES = GRADE_OPTIONS_ZH

export default function NewHomeworkPage() {
  const { t } = useLanguage()
  const router = useRouter()
  const searchParams = useSearchParams()
  const centerFromUrl = searchParams?.get("center")

  const [centers, setCenters] = useState<{ id: string; name: string; code: string }[]>([])
  const [teachers, setTeachers] = useState<{ id: string; name: string }[]>([])
  const [saving, setSaving] = useState(false)

  const [form, setForm] = useState({
    title: "",
    description: "",
    subject: "",
    grade: "",
    centerId: centerFromUrl && centerFromUrl !== "all" ? centerFromUrl : "",
    teacherId: "",
    assignedDate: localDateKey(),
    dueDate: "",
    status: "active",
  })

  useEffect(() => {
    fetch("/api/pocketbase-proxy/api/collections/centers/records?perPage=20")
      .then((r) => r.json())
      .then((d) => setCenters(d?.items || []))
      .catch(() => {})

    fetch("/api/pocketbase-proxy/api/collections/teachers/records?perPage=50")
      .then((r) => r.json())
      .then((d) => setTeachers(d?.items || []))
      .catch(() => {})
  }, [])

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!form.title || !form.subject || !form.grade || !form.teacherId || !form.dueDate) {
      toast.error(t("请填写必填字段"))
      return
    }
    setSaving(true)
    try {
      const payload = {
        ...form,
        assignedDate: new Date(form.assignedDate).toISOString(),
        dueDate: new Date(form.dueDate).toISOString(),
      }
      const res = await fetch("/api/pocketbase-proxy/api/collections/homework/records", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      })
      if (!res.ok) throw new Error("Failed to create")
      toast.success(t("作业已发布"))
      router.push("/homework")
      router.refresh()
    } catch (err) {
      toast.error(t("发布失败，请重试"))
    } finally {
      setSaving(false)
    }
  }

  return (
    <PageLayout title={t("布置作业")} description={t("为学生布置新的作业")} backUrl="/homework" userRole="admin">
      <form onSubmit={handleSubmit}>
        <Card>
          <CardHeader>
            <CardTitle>{t("作业信息")}</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {/* Title */}
              <div className="md:col-span-2">
                <Label htmlFor="title">{t("作业标题 *")}</Label>
                <Input
                  id="title"
                  value={form.title}
                  onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))}
                  placeholder={t("例如：单元练习一")}
                  required
                />
              </div>

              {/* Subject */}
              <div>
                <Label>{t("科目 *")}</Label>
                <Select
                  value={form.subject || ""}
                  onValueChange={(v) => setForm((f) => ({ ...f, subject: v }))}
                >
                  <SelectTrigger>
                    <SelectValue placeholder={t('assignment.select_subject')} />
                  </SelectTrigger>
                  <SelectContent>
                    {SUBJECTS.map((s) => (
                      <SelectItem key={s} value={s}>{s}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              {/* Grade */}
              <div>
                <Label>{t("年级 *")}</Label>
                <Select
                  value={form.grade || ""}
                  onValueChange={(v) => setForm((f) => ({ ...f, grade: v }))}
                >
                  <SelectTrigger>
                    <SelectValue placeholder={t("选择年级")} />
                  </SelectTrigger>
                  <SelectContent>
                    {GRADES.map((g) => (
                      <SelectItem key={g} value={g}>{g}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              {/* Center */}
              <div>
                <Label>{t('teacher.center')}</Label>
                <Select
                  value={form.centerId}
                  onValueChange={(v) => setForm((f) => ({ ...f, centerId: v }))}
                >
                  <SelectTrigger>
                    <SelectValue placeholder={t('teacher.all_centers')} />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">{t('teacher.all_centers')}</SelectItem>
                    {centers.map((c) => (
                      <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              {/* Teacher */}
              <div>
                <Label>{t("布置教师 *")}</Label>
                <Select
                  value={form.teacherId}
                  onValueChange={(v) => setForm((f) => ({ ...f, teacherId: v }))}
                >
                  <SelectTrigger>
                    <SelectValue placeholder={t('teacher.select_teacher')} />
                  </SelectTrigger>
                  <SelectContent>
                    {teachers.map((t) => (
                      <SelectItem key={t.id} value={t.id}>{t.name}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              {/* Dates */}
              <div>
                <Label>{t("布置日期")}</Label>
                <Input
                  type="date"
                  value={form.assignedDate}
                  onChange={(e) => setForm((f) => ({ ...f, assignedDate: e.target.value }))}
                />
              </div>
              <div>
                <Label>{t("截止日期 *")}</Label>
                <Input
                  type="date"
                  value={form.dueDate}
                  onChange={(e) => setForm((f) => ({ ...f, dueDate: e.target.value }))}
                  required
                />
              </div>

              {/* Description */}
              <div className="md:col-span-2">
                <Label htmlFor="description">{t("作业描述")}</Label>
                <Textarea
                  id="description"
                  value={form.description}
                  onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))}
                  placeholder={t("作业内容和要求...")}
                  rows={4}
                />
              </div>
            </div>

            {/* Actions */}
            <div className="flex gap-2 justify-end pt-4">
              <Button type="button" variant="outline" onClick={() => router.back()}>
                {t("取消")}
              </Button>
              <Button type="submit" disabled={saving}>
                <Save className="h-4 w-4 mr-2" />
                {saving ? "发布中..." : "发布作业"}
              </Button>
            </div>
          </CardContent>
        </Card>
      </form>
    </PageLayout>
  )
}
