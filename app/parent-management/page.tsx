"use client"

import React, { useState, useEffect } from "react"
import Link from "next/link"
import PageLayout from "@/components/layouts/PageLayout"
import { useParents, Parent } from "@/hooks/useParents"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { Input } from "@/components/ui/input"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription,
} from "@/components/ui/dialog"
import { RowActions } from "@/components/ui/row-actions"
import { useLanguage } from "@/contexts/language-context"
import { Label } from "@/components/ui/label"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { toast } from "sonner"
import {
  Search,
  Plus,
  Edit,
  Trash2,
  Users,
  User,
  Phone,
  Mail,
  GraduationCap,
  Eye,
  KeyRound,
  Copy,
} from "lucide-react"

export default function ParentManagementPage() {
  const { t } = useLanguage()
  const { parents, loading, refetch } = useParents()
  const [search, setSearch] = useState("")
  const [showForm, setShowForm] = useState(false)
  const [editing, setEditing] = useState<Parent | null>(null)
  const [saving, setSaving] = useState(false)
  const [showStudents, setShowStudents] = useState<Parent | null>(null)

  // 家长登录账号：以前这一页只有家长资料，看不出谁有账号、账号是什么，
  // 院长发不出账号 → 家长永远进不了家长端。现在按邮箱把 users(role=parent) 对上来。
  const [accounts, setAccounts] = useState<Record<string, { id: string; email: string }>>({})
  const [credential, setCredential] = useState<{ name: string; email: string; password: string } | null>(null)
  const [accountBusy, setAccountBusy] = useState<string>("")

  const accountEmailFor = (p: Parent) => {
    const email = String(p.email || "").trim()
    if (email && email.includes("@")) return email.toLowerCase()
    const digits = String(p.phone || "").replace(/\D/g, "")
    return digits ? `${digits}@parent.pjpc` : ""
  }

  const loadAccounts = async () => {
    try {
      const res = await fetch("/api/pocketbase-proxy/api/collections/users/records?perPage=500&filter=" + encodeURIComponent('role="parent"'))
      const data = await res.json().catch(() => null)
      const map: Record<string, { id: string; email: string }> = {}
      for (const u of data?.items || []) map[String(u.email || "").toLowerCase()] = { id: u.id, email: u.email }
      setAccounts(map)
    } catch {
      setAccounts({})
    }
  }

  useEffect(() => { loadAccounts() }, [])

  const handleAccount = async (p: Parent, action: "create" | "reset") => {
    setAccountBusy(p.id)
    try {
      const res = await fetch("/api/parents/account", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ parentId: p.id, action }),
      })
      const data = await res.json().catch(() => null)
      if (!res.ok || !data?.success) {
        toast.error(data?.error || t("操作失败"))
        return
      }
      if (data.existed && !data.reset) {
        toast.info(data.message || t("这个家长已经有账号了"))
        await loadAccounts()
        return
      }
      setCredential({ name: p.name, email: data.email, password: data.password })
      await loadAccounts()
    } catch {
      toast.error(t("操作失败"))
    } finally {
      setAccountBusy("")
    }
  }

  // Form state
  const [form, setForm] = useState({
    name: "",
    nric: "",
    phone: "",
    email: "",
    address: "",
    relationship: "父亲",
    occupation: "",
    notes: "",
    status: "active",
  })

  const filtered = parents.filter((p) => {
    const q = search.toLowerCase()
    return (
      p.name.toLowerCase().includes(q) ||
      p.phone.includes(q) ||
      p.nric?.toLowerCase().includes(q)
    )
  })

  const openNew = () => {
    setEditing(null)
    setForm({ name: "", nric: "", phone: "", email: "", address: "", relationship: "父亲", occupation: "", notes: "", status: "active" })
    setShowForm(true)
  }

  const openEdit = (p: Parent) => {
    setEditing(p)
    setForm({
      name: p.name,
      nric: p.nric || "",
      phone: p.phone,
      email: p.email || "",
      address: p.address || "",
      relationship: p.relationship,
      occupation: p.occupation || "",
      notes: p.notes || "",
      status: p.status,
    })
    setShowForm(true)
  }

  const handleSave = async () => {
    if (!form.name || !form.phone) {
      toast.error(t("姓名和电话是必填项"))
      return
    }
    setSaving(true)
    try {
      const url = editing
        ? `/api/pocketbase-proxy/api/collections/parents/records/${editing.id}`
        : "/api/pocketbase-proxy/api/collections/parents/records"
      const method = editing ? "PATCH" : "POST"

      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form),
      })
      if (!res.ok) throw new Error("Save failed")
      toast.success(editing ? "家长信息已更新" : "家长已添加")
      setShowForm(false)
      refetch()
    } catch {
      toast.error(t("保存失败"))
    } finally {
      setSaving(false)
    }
  }

  const handleDelete = async (id: string) => {
    const target = parents.find((x) => x.id === id)
    if (target && (target.studentCount || 0) > 0) {
      toast.error(t("这位家长还关联着") + " " + (target.studentCount || 0) + " " + t("个学生，先解除关联再删"))
      return
    }
    if (!confirm(t("确定删除此家长记录？"))) return
    try {
      await fetch(`/api/pocketbase-proxy/api/collections/parents/records/${id}`, { method: "DELETE" })
      toast.success(t("家长已删除"))
      refetch()
    } catch {
      toast.error(t("删除失败"))
    }
  }

  return (
    <PageLayout title={t("家长管理")} description={t("管理家长信息和关联学生")} backUrl="/" userRole="admin">
      {/* Toolbar */}
      <div className="flex flex-col md:flex-row gap-4 mb-6">
        <div className="flex-1 relative">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input placeholder={t("搜索家长姓名、电话、NRIC...")} value={search} onChange={(e) => setSearch(e.target.value)} className="pl-9" />
        </div>
        <Button onClick={openNew}>
          <Plus className="h-4 w-4 mr-2" />
          {t("添加家长")}
        </Button>
      </div>

      {/* Table */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Users className="h-5 w-5" />
            {t("家长列表 (")}{filtered.length})
          </CardTitle>
        </CardHeader>
        <CardContent>
          {loading ? (
            <div className="text-center py-8 text-muted-foreground">{t('teacher.loading')}</div>
          ) : filtered.length === 0 ? (
            <div className="text-center py-8 text-muted-foreground">
              <User className="h-12 w-12 mx-auto mb-4 opacity-30" />
              <p>{t("暂无家长数据")}{search ? "（匹配搜索条件）" : ""}</p>
            </div>
          ) : (
            <div className="border rounded-lg">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>{t('student.name')}</TableHead>
                    <TableHead className="whitespace-nowrap">{t('student.relationship')}</TableHead>
                    <TableHead>{t('report.phone')}</TableHead>
                    <TableHead>{t("职业")}</TableHead>
                    <TableHead className="whitespace-nowrap">{t("学生数")}</TableHead>
                    <TableHead>{t("登录账号")}</TableHead>
                    <TableHead>{t('teacher.status')}</TableHead>
                    <TableHead className="text-right">{t('teacher.actions')}</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filtered.map((p) => (
                    <TableRow key={p.id}>
                      <TableCell className="font-medium">{p.name}</TableCell>
                      <TableCell className="whitespace-nowrap">{p.relationship}</TableCell>
                      <TableCell className="font-mono text-sm">{p.phone}</TableCell>
                      <TableCell className="text-sm">{p.occupation || "-"}</TableCell>
                      <TableCell>
                        <span className="inline-flex items-center gap-1 text-amber-700">
                          <GraduationCap className="h-3.5 w-3.5" />
                          {p.studentCount || 0}
                        </span>
                      </TableCell>
                      <TableCell className="text-xs whitespace-nowrap">
                        {(() => {
                          const em = accountEmailFor(p)
                          const acc = accounts[em]
                          const shared = parents.filter((x) => accountEmailFor(x) === em).length > 1
                          return acc ? (
                            <span className="font-mono text-emerald-700">
                              {acc.email}
                              {shared && <span className="text-gray-400 font-sans"> · {t("家庭共用")}</span>}
                            </span>
                          ) : (
                            <span className="text-gray-400">{em ? t("未建账号") : t("缺电话")}</span>
                          )
                        })()}
                      </TableCell>
                      <TableCell>
                        <Badge variant={p.status === "active" ? "default" : "secondary"}>
                          {p.status === "active" ? "活跃" : "停用"}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-right">
                        <RowActions
                          actions={[
                            { label: t("编辑"), icon: Edit, onClick: () => openEdit(p) },
                            { label: t("关联学生"), icon: GraduationCap, onClick: () => setShowStudents(p) },
                            accounts[accountEmailFor(p)]
                              ? { label: t("重设密码"), icon: KeyRound, onClick: () => handleAccount(p, "reset") }
                              : { label: t("建账号"), icon: KeyRound, onClick: () => handleAccount(p, "create") },
                            { label: t("删除"), icon: Trash2, onClick: () => handleDelete(p.id), destructive: true },
                          ]}
                        />
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Add/Edit Dialog */}
      <Dialog open={showForm} onOpenChange={setShowForm}>
        <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{editing ? "编辑家长" : "添加家长"}</DialogTitle>
            <DialogDescription>{t("填写家长基本信息")}</DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-3">
              <div className="col-span-2">
                <Label>{t("姓名 *")}</Label>
                <Input value={form.name} onChange={(e) => setForm(f => ({...f, name: e.target.value}))} placeholder={t('parent.parent_name')} />
              </div>
              <div>
                <Label>{t("关系 *")}</Label>
                <Select value={form.relationship} onValueChange={(v) => setForm(f => ({...f, relationship: v}))}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="父亲">{t('student.father')}</SelectItem>
                    <SelectItem value="母亲">{t('student.mother')}</SelectItem>
                    <SelectItem value="监护人">{t('parent.guardian')}</SelectItem>
                    <SelectItem value="其他">{t('parent.other')}</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label>{t('teacher.status')}</Label>
                <Select value={form.status} onValueChange={(v) => setForm(f => ({...f, status: v}))}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="active">{t('common.active')}</SelectItem>
                    <SelectItem value="inactive">{t('common.disabled')}</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label>{t("电话 *")}</Label>
                <Input value={form.phone} onChange={(e) => setForm(f => ({...f, phone: e.target.value}))} placeholder="012-3456789" />
              </div>
              <div>
                <Label>Email</Label>
                <Input value={form.email} onChange={(e) => setForm(f => ({...f, email: e.target.value}))} placeholder="email@example.com" />
              </div>
              <div>
                <Label>NRIC</Label>
                <Input value={form.nric} onChange={(e) => setForm(f => ({...f, nric: e.target.value}))} placeholder={t("身份证号码")} />
              </div>
              <div>
                <Label>{t("职业")}</Label>
                <Input value={form.occupation} onChange={(e) => setForm(f => ({...f, occupation: e.target.value}))} placeholder={t("职业")} />
              </div>
              <div className="col-span-2">
                <Label>{t('teacher.address')}</Label>
                <Input value={form.address} onChange={(e) => setForm(f => ({...f, address: e.target.value}))} placeholder={t('parent.home_address')} />
              </div>
              <div className="col-span-2">
                <Label>{t('teacher.notes')}</Label>
                <Input value={form.notes} onChange={(e) => setForm(f => ({...f, notes: e.target.value}))} placeholder={t("备注信息")} />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button variant="outline" onClick={() => setShowForm(false)}>{t('report.cancel')}</Button>
              <Button onClick={handleSave} disabled={saving}>
                {saving ? "保存中..." : editing ? "更新" : "添加"}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* 关联学生弹窗 */}
      <Dialog open={!!showStudents} onOpenChange={(o) => !o && setShowStudents(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <GraduationCap className="h-5 w-5" />
              {showStudents?.name} {t("的关联学生")}
            </DialogTitle>
          </DialogHeader>
          {showStudents?.expand?.students && showStudents.expand.students.length > 0 ? (
            <div className="space-y-2">
              {showStudents.expand.students.map((s) => (
                <div key={s.id} className="flex items-center gap-3 p-3 rounded-lg bg-amber-50 border">
                  <div className="w-8 h-8 rounded-full bg-gradient-to-r from-amber-500 to-orange-500 flex items-center justify-center text-white text-xs font-bold">
                    {s.name?.charAt(0) || "S"}
                  </div>
                  <div>
                    <p className="font-medium text-sm">{s.name}</p>
                    <p className="text-xs text-muted-foreground">{s.grade || "未设置年级"}</p>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-center text-muted-foreground py-4">{t("暂未关联学生")}</p>
          )}
        </DialogContent>
      </Dialog>
      {/* 账号/密码结果弹窗 —— 密码只在这一次显示，库里是哈希，关掉就没了 */}
      <Dialog open={!!credential} onOpenChange={(o) => !o && setCredential(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <KeyRound className="h-5 w-5" />
              {t("家长登录账号")}
            </DialogTitle>
            <DialogDescription>
              {t("这串密码只显示这一次，关掉就看不到了。请复制后发给家长。")}
            </DialogDescription>
          </DialogHeader>
          {credential && (
            <div className="space-y-3">
              <div>
                <Label className="text-xs text-muted-foreground">{t("家长")}</Label>
                <p className="font-medium">{credential.name}</p>
              </div>
              <div>
                <Label className="text-xs text-muted-foreground">{t("账号")}</Label>
                <p className="font-mono text-sm break-all">{credential.email}</p>
              </div>
              <div>
                <Label className="text-xs text-muted-foreground">{t("密码")}</Label>
                <div className="flex items-center gap-2">
                  <p className="font-mono text-lg tracking-wider">{credential.password}</p>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      navigator.clipboard?.writeText(`${credential.email} / ${credential.password}`)
                      toast.success(t("已复制"))
                    }}
                  >
                    <Copy className="h-3.5 w-3.5 mr-1" />
                    {t("复制")}
                  </Button>
                </div>
              </div>
              <p className="text-xs text-muted-foreground">
                {t("家长打开 pjpcapp.com 登录后即可查看孩子的缴费、成绩、出勤。")}
              </p>
              <div className="flex justify-end">
                <Button onClick={() => setCredential(null)}>{t("完成")}</Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </PageLayout>
  )
}
