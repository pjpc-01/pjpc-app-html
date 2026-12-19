"use client"

/**
 * 银行月结单（2026-12-17 老板：经营支出页加了放 bank statement 的地方）
 * 每月上传一张 PDF/照片；列表按月倒序，可看原文件、可删。
 * 数据：/api/finance/bank-statements（GET / POST multipart / DELETE）。
 */
import { useCallback, useEffect, useRef, useState } from "react"
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Badge } from "@/components/ui/badge"
import { Landmark, Upload, FileText, Trash2, Loader2, Eye } from "lucide-react"
import { useLanguage } from "@/contexts/language-context"

type Statement = {
  id: string
  month: string
  title: string
  note: string
  uploaded_by: string
  created: string
  file_name: string
  url: string
}

const MAX_MB = 15

function monthLabel(m: string) {
  const [y, mo] = String(m || "").split("-")
  return y && mo ? `${y} 年 ${Number(mo)} 月` : m
}

export default function BankStatementsCard() {
  const { t } = useLanguage()
  const [items, setItems] = useState<Statement[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState("")
  const [busy, setBusy] = useState(false)
  const [month, setMonth] = useState(() => new Date(Date.now() + 8 * 3600 * 1000).toISOString().slice(0, 7))
  const [title, setTitle] = useState("")
  const [note, setNote] = useState("")
  const [file, setFile] = useState<File | null>(null)
  const fileRef = useRef<HTMLInputElement>(null)
  const [okMsg, setOkMsg] = useState("")

  const load = useCallback(async () => {
    setLoading(true)
    setError("")
    try {
      const r = await fetch("/api/finance/bank-statements", { cache: "no-store" })
      const d = await r.json().catch(() => ({}))
      if (!r.ok || !d?.success) throw new Error(String(d?.error || `HTTP ${r.status}`))
      setItems(Array.isArray(d.items) ? d.items : [])
    } catch (e: any) {
      setError(String(e?.message || e))
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => { void load() }, [load])

  const upload = async () => {
    if (!file) { setError(t("要选一个文件")); return }
    if (file.size > MAX_MB * 1024 * 1024) { setError(t("文件太大（最大 15MB）")); return }
    setBusy(true)
    setError("")
    setOkMsg("")
    try {
      const form = new FormData()
      form.append("month", month)
      form.append("title", title.trim())
      form.append("note", note.trim())
      form.append("file", file)
      const r = await fetch("/api/finance/bank-statements", { method: "POST", body: form })
      const d = await r.json().catch(() => ({}))
      if (!r.ok || !d?.success) throw new Error(String(d?.error || `HTTP ${r.status}`))
      setOkMsg(t("已上传"))
      setFile(null)
      setTitle("")
      setNote("")
      if (fileRef.current) fileRef.current.value = ""
      await load()
    } catch (e: any) {
      setError(String(e?.message || e))
    } finally {
      setBusy(false)
    }
  }

  const remove = async (s: Statement) => {
    if (!confirm(`${t("删除这份月结单？")}（${s.month}${s.title ? " · " + s.title : ""}）`)) return
    setBusy(true)
    setError("")
    try {
      const r = await fetch(`/api/finance/bank-statements?id=${encodeURIComponent(s.id)}`, { method: "DELETE" })
      const d = await r.json().catch(() => ({}))
      if (!r.ok || !d?.success) throw new Error(String(d?.error || `HTTP ${r.status}`))
      await load()
    } catch (e: any) {
      setError(String(e?.message || e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-lg">
          <Landmark className="h-5 w-5" />
          {t("银行月结单")}
        </CardTitle>
        <CardDescription>{t("放每个月的银行结单（PDF 或照片），方便对账、报税")}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {/* 上传 */}
        <div className="rounded-lg border bg-slate-50/70 p-3">
          <div className="grid grid-cols-1 gap-2 md:grid-cols-12">
            <div className="md:col-span-2">
              <div className="mb-1 text-[11.5px] text-slate-500">{t("月份")}</div>
              <Input type="month" value={month} onChange={(e) => setMonth(e.target.value)} className="h-9" />
            </div>
            <div className="md:col-span-3">
              <div className="mb-1 text-[11.5px] text-slate-500">{t("标题（可选）")}</div>
              <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder={t("例如：Public Bank")} className="h-9" />
            </div>
            <div className="md:col-span-3">
              <div className="mb-1 text-[11.5px] text-slate-500">{t("备注（可选）")}</div>
              <Input value={note} onChange={(e) => setNote(e.target.value)} placeholder={t("账户尾号 / 期初结余")} className="h-9" />
            </div>
            <div className="md:col-span-4">
              <div className="mb-1 text-[11.5px] text-slate-500">{t("文件")}</div>
              <div className="flex items-center gap-2">
                <input
                  ref={fileRef}
                  type="file"
                  accept="application/pdf,image/jpeg,image/png,image/webp"
                  className="hidden"
                  onChange={(e) => { setFile(e.target.files?.[0] || null); setOkMsg("") }}
                />
                <Button type="button" variant="outline" className="h-9 flex-1 justify-start" onClick={() => fileRef.current?.click()}>
                  <FileText className="mr-1.5 h-4 w-4" />
                  <span className="truncate">{file ? file.name : t("选择文件")}</span>
                </Button>
                <Button type="button" onClick={() => { void upload() }} disabled={busy || !file} className="h-9">
                  {busy ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : <Upload className="mr-1 h-4 w-4" />}
                  {busy ? t("上传中...") : t("上传月结单")}
                </Button>
              </div>
            </div>
          </div>
          <p className="mt-2 text-[11.5px] text-slate-400">{t("格式：PDF / JPG / PNG / WebP，最大 15MB")}</p>
        </div>

        {error && <div className="rounded-lg bg-red-50 px-3 py-2 text-[12.5px] text-red-600">{error}</div>}
        {okMsg && <div className="rounded-lg bg-emerald-50 px-3 py-2 text-[12.5px] text-emerald-700">{okMsg}</div>}

        {/* 列表 */}
        {loading ? (
          <div className="py-6 text-center text-sm text-slate-400">{t("加载中...")}</div>
        ) : items.length === 0 ? (
          <div className="py-6 text-center text-sm text-slate-400">{t("还没有放月结单")}</div>
        ) : (
          <div className="divide-y rounded-lg border">
            {items.map((s) => (
              <div key={s.id} className="flex flex-wrap items-center gap-2 px-3 py-2.5">
                <Badge variant="secondary" className="shrink-0 tabular-nums">{monthLabel(s.month)}</Badge>
                <div className="min-w-0 flex-1">
                  <div className="truncate text-[13.5px] font-medium text-slate-800">
                    {s.title || s.file_name || "—"}
                    {s.note ? <span className="ml-2 text-[11.5px] font-normal text-slate-400">{s.note}</span> : null}
                  </div>
                  <div className="truncate text-[11px] text-slate-400">
                    {s.file_name}
                    {s.uploaded_by ? ` · ${s.uploaded_by}` : ""}
                  </div>
                </div>
                <a
                  href={s.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex h-8 items-center gap-1 rounded-md px-2 text-[12.5px] text-blue-600 hover:bg-blue-50"
                >
                  <Eye className="h-3.5 w-3.5" />{t("查看")}
                </a>
                <button
                  type="button"
                  onClick={() => { void remove(s) }}
                  disabled={busy}
                  className="inline-flex h-8 w-8 items-center justify-center rounded-md text-slate-400 hover:bg-red-50 hover:text-red-600 disabled:opacity-50"
                  title={t("删除")}
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  )
}
