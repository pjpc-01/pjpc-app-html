"use client"

import React, { useCallback, useEffect, useMemo, useState } from "react"
import PageLayout from "@/components/layouts/PageLayout"
import { Button } from "@/components/ui/button"
import { toast } from "sonner"
import { Loader2, Plus, Trash2 } from "lucide-react"
import { useLanguage } from "@/contexts/language-context";

/**
 * 假期 / 学校假期 / 停课（2026-12-06）
 *
 * 以前 public_holidays 只能靠脚本灌，后台没有入口，中心临时停课根本没地方记，
 * 家长端日历也就画不出「今天停课」。这里补一个最小维护页：一年一张表 + 新增 + 删除。
 */

type Row = { id: string; date: string; name: string; type: string; region: string; notes: string }

const TYPE_LABEL: Record<string, string> = {
  public: "公共假期",
  school: "学校假期",
  closure: "中心停课",
}

const TYPE_DOT: Record<string, string> = {
  public: "bg-rose-500",
  school: "bg-amber-500",
  closure: "bg-violet-500",
}

export default function HolidaysPage() {
  const { t } = useLanguage();
  const thisYear = new Date(Date.now() + 8 * 3600 * 1000).toISOString().slice(0, 4)
  const [year, setYear] = useState(thisYear)
  const [rows, setRows] = useState<Row[]>([])
  const [busy, setBusy] = useState(true)
  const [date, setDate] = useState("")
  const [name, setName] = useState("")
  const [type, setType] = useState("public")
  const [saving, setSaving] = useState(false)

  const load = useCallback(async (y: string) => {
    setBusy(true)
    try {
      const res = await fetch(`/api/holidays?year=${y}`)
      const d = await res.json()
      if (!res.ok || !d?.success) throw new Error(d?.error || "读取失败")
      setRows(d.rows || [])
    } catch (e: any) {
      toast.error(String(e?.message || e))
      setRows([])
    } finally {
      setBusy(false)
    }
  }, [])

  useEffect(() => { load(year) }, [year, load])

  const grouped = useMemo(() => {
    const m: Record<string, Row[]> = {}
    for (const r of rows) (m[r.date.slice(0, 7)] = m[r.date.slice(0, 7)] || []).push(r)
    return Object.entries(m).sort(([a], [b]) => (a < b ? -1 : 1))
  }, [rows])

  const add = async () => {
    if (!date || !name.trim()) { toast.error(t("日期和名称都要填")); return }
    setSaving(true)
    try {
      const res = await fetch("/api/holidays", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ date, name: name.trim(), type }),
      })
      const d = await res.json().catch(() => null)
      if (!res.ok || !d?.success) throw new Error(d?.error || "新增失败")
      toast.success(t("已添加"))
      setDate(""); setName("")
      load(year)
    } catch (e: any) {
      toast.error(String(e?.message || e))
    } finally {
      setSaving(false)
    }
  }

  const remove = async (id: string) => {
    try {
      const res = await fetch(`/api/holidays?id=${id}`, { method: "DELETE" })
      if (!res.ok) throw new Error("删除失败")
      setRows(rs => rs.filter(r => r.id !== id))
    } catch (e: any) {
      toast.error(String(e?.message || e))
    }
  }

  return (
    <PageLayout title={t("假期与停课")} description={t("公共假期、学校假期、中心停课都在这里维护")} userRole="admin" status="" background="bg-gray-50">
      <div className="space-y-5">
        <div className="rounded-xl bg-white p-4 ring-1 ring-gray-200">
          <div className="mb-3 text-sm font-medium text-gray-700">{t("新增一条")}</div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
            <div>
              <div className="mb-1 text-xs text-gray-400">{t("日期")}</div>
              <input type="date" value={date} onChange={e => setDate(e.target.value)}
                className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm" />
            </div>
            <div>
              <div className="mb-1 text-xs text-gray-400">{t("名称")}</div>
              <input value={name} onChange={e => setName(e.target.value)} placeholder={t("例如：年终停课")}
                className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm" />
            </div>
            <div>
              <div className="mb-1 text-xs text-gray-400">{t("类型")}</div>
              <select value={type} onChange={e => setType(e.target.value)}
                className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm">
                <option value="public">{t("公共假期")}</option>
                <option value="school">{t("学校假期")}</option>
                <option value="closure">{t("中心停课")}</option>
              </select>
            </div>
            <div className="flex items-end">
              <Button size="sm" onClick={add} disabled={saving} className="w-full">
                {saving ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : <Plus className="mr-1 h-4 w-4" />}
                {t("添加")}
              </Button>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <Button size="sm" variant="outline" onClick={() => setYear(String(Number(year) - 1))}>{t("上一年")}</Button>
          <div className="text-sm font-medium">{year} {t("年")}</div>
          <Button size="sm" variant="outline" onClick={() => setYear(String(Number(year) + 1))}>{t("下一年")}</Button>
          <div className="ml-auto text-xs text-gray-400">{t("共")} {rows.length} {t("条")}</div>
        </div>

        {busy ? (
          <div className="py-10 text-center"><Loader2 className="mx-auto h-6 w-6 animate-spin text-gray-400" /></div>
        ) : grouped.length === 0 ? (
          <div className="rounded-xl bg-white py-12 text-center text-sm text-gray-400 ring-1 ring-gray-200">{t("这一年还没有记录")}</div>
        ) : (
          <div className="space-y-4">
            {grouped.map(([m, list]) => (
              <div key={m} className="overflow-hidden rounded-xl bg-white ring-1 ring-gray-200">
                <div className="border-b border-gray-100 px-4 py-2 text-xs font-medium text-gray-500">{m}</div>
                {list.map(r => (
                  <div key={r.id} className="flex items-center gap-3 border-b border-gray-50 px-4 py-2.5 last:border-0">
                    <span className={"h-2 w-2 shrink-0 rounded-full " + (TYPE_DOT[r.type] || "bg-gray-300")} />
                    <span className="w-12 shrink-0 text-xs tabular-nums text-gray-400">{r.date.slice(8)}</span>
                    <span className="min-w-0 flex-1 truncate text-sm text-gray-900">{r.name}</span>
                    <span className="shrink-0 text-xs text-gray-500">{TYPE_LABEL[r.type] || r.type}</span>
                    <button type="button" onClick={() => remove(r.id)} className="shrink-0 p-1 text-gray-300 hover:text-rose-500">
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                ))}
              </div>
            ))}
          </div>
        )}
      </div>
    </PageLayout>
  )
}
