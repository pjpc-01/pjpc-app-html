"use client"

import React, { useCallback, useEffect, useRef, useState } from "react"
import { Loader2, Send, ImagePlus, X } from "lucide-react"
import PageLayout from "@/components/layouts/PageLayout"
import { useLanguage } from "@/contexts/language-context"
import AuthImage from "@/components/common/AuthImage"

/**
 * 后台「家长沟通」（2026-12-07，会话制）
 *
 * 一行 = 一个会话（家长 + 日期 + 主题），不再按家长堆成一条长线。
 * 家长同一天的消息自动归到同一条；家长也能手动开一条谈别的事。
 * 特定老师：teachers.parentChatEnabled，没勾的进不来。
 */

type Thread = {
  id: string
  parentId: string
  parentName: string
  title: string
  date: string
  auto: boolean
  lastBody: string
  lastRole: string
  lastAt: string
  unread: number
}

type Msg = {
  id: string
  role: "parent" | "staff"
  name: string
  body: string
  photos: string[]
  studentName: string
  createdAt: string
}

function fmtTime(iso: string) {
  if (!iso) return ""
  const t = new Date(new Date(iso).getTime() + 8 * 3600 * 1000)
  const pad = (n: number) => String(n).padStart(2, "0")
  return `${pad(t.getUTCMonth() + 1)}/${pad(t.getUTCDate())} ${pad(t.getUTCHours())}:${pad(t.getUTCMinutes())}`
}

export default function ParentMessagesPage() {
  const { t } = useLanguage()
  const [threads, setThreads] = useState<Thread[]>([])
  const [active, setActive] = useState("")
  const [rows, setRows] = useState<Msg[]>([])
  const [text, setText] = useState("")
  const [files, setFiles] = useState<File[]>([])
  const [busy, setBusy] = useState(false)
  const [denied, setDenied] = useState(false)
  const [hint, setHint] = useState("")
  const [showPerms, setShowPerms] = useState(false)
  const [teachers, setTeachers] = useState<{ id: string; name: string; email: string; status: string; enabled: boolean }[]>([])
  const [permBusy, setPermBusy] = useState("")
  const endRef = useRef<HTMLDivElement | null>(null)

  const loadThreads = useCallback(async () => {
    const res = await fetch("/api/messages?view=threads", { cache: "no-store" }).catch(() => null)
    if (res && res.status === 403) {
      setDenied(true)
      return
    }
    const d = res ? await res.json().catch(() => null) : null
    if (d?.success) setThreads(Array.isArray(d.threads) ? d.threads : [])
  }, [])

  const loadThread = useCallback(async (sid: string) => {
    if (!sid) return
    const res = await fetch(`/api/messages?session=${encodeURIComponent(sid)}`, { cache: "no-store" }).catch(() => null)
    const d = res ? await res.json().catch(() => null) : null
    if (d?.success) setRows(Array.isArray(d.messages) ? d.messages : [])
  }, [])

  const loadTeachers = useCallback(async () => {
    const res = await fetch("/api/messages/teachers", { cache: "no-store" }).catch(() => null)
    if (!res || res.status === 403) return
    const d = await res.json().catch(() => null)
    if (d?.success) setTeachers(Array.isArray(d.teachers) ? d.teachers : [])
  }, [])

  const toggleTeacher = async (id: string, enabled: boolean) => {
    setPermBusy(id)
    setTeachers((list) => list.map((x) => (x.id === id ? { ...x, enabled } : x)))
    await fetch("/api/messages/teachers", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, enabled }),
    }).catch(() => {})
    setPermBusy("")
  }

  useEffect(() => {
    loadThreads()
    loadTeachers()
    const timer = setInterval(loadThreads, 20000)
    return () => clearInterval(timer)
  }, [loadThreads, loadTeachers])

  useEffect(() => {
    if (!active) return
    loadThread(active)
    const timer = setInterval(() => loadThread(active), 15000)
    return () => clearInterval(timer)
  }, [active, loadThread])

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: "end" })
  }, [rows.length])

  const send = async () => {
    if (!active || busy) return
    if (!text.trim() && files.length === 0) return
    setBusy(true)
    setHint("")
    try {
      const fd = new FormData()
      fd.append("sessionId", active)
      fd.append("body", text.trim())
      for (const f of files) fd.append("photos", f, f.name)
      const res = await fetch("/api/messages", { method: "POST", body: fd })
      const d = await res.json().catch(() => null)
      if (!d?.success) {
        setHint(d?.error || t("回复失败"))
        return
      }
      setText("")
      setFiles([])
      await loadThread(active)
      await loadThreads()
    } catch {
      setHint(t("回复失败"))
    } finally {
      setBusy(false)
    }
  }

  const current = threads.find((x) => x.id === active)

  return (
    <PageLayout title={t("家长沟通")} description={t("和家长的对话都在这")} userRole="admin">
      {denied ? (
        <div className="rounded-lg border border-amber-200 bg-amber-50 p-6 text-[14px] text-amber-800">
          {t("你还没有家长沟通权限，请找管理员开")}
        </div>
      ) : (
        <>
        <div className="mb-3 rounded-lg border border-slate-200 bg-white">
          <button
            type="button"
            onClick={() => setShowPerms((v) => !v)}
            className="flex w-full items-center justify-between px-3 py-2 text-left text-[13px] font-medium text-slate-700"
          >
            <span>{t("谁能回家长")} · {teachers.filter((x) => x.enabled).length}</span>
            <span className="text-[12px] text-slate-400">{showPerms ? t("收起") : t("设置")}</span>
          </button>
          {showPerms && (
            <div className="max-h-64 overflow-y-auto border-t border-slate-100">
              {teachers.length === 0 && <p className="px-3 py-4 text-[12px] text-slate-400">{t("拿不到老师名单（权限不够）")}</p>}
              {teachers.map((tc) => (
                <label key={tc.id} className="flex items-center gap-2 border-b border-slate-50 px-3 py-2 text-[13px]">
                  <input
                    type="checkbox"
                    checked={tc.enabled}
                    disabled={permBusy === tc.id}
                    onChange={(e) => toggleTeacher(tc.id, e.target.checked)}
                    className="h-4 w-4 accent-orange-500"
                  />
                  <span className="min-w-0 flex-1 truncate text-slate-700">{tc.name}</span>
                  <span className="shrink-0 text-[11px] text-slate-400">{tc.status === "inactive" ? t("已停用") : ""}</span>
                </label>
              ))}
            </div>
          )}
        </div>

        <div className="grid gap-4 lg:grid-cols-[320px_1fr]">
          <div className="rounded-lg border border-slate-200 bg-white">
            <div className="border-b border-slate-100 px-3 py-2 text-[13px] font-medium text-slate-500">
              {t("会话")} · {threads.length}
            </div>
            <div className="max-h-[560px] overflow-y-auto">
              {threads.length === 0 && <p className="px-3 py-8 text-center text-[13px] text-slate-400">{t("还没有人发消息")}</p>}
              {threads.map((th) => (
                <button
                  key={th.id}
                  onClick={() => setActive(th.id)}
                  className={`flex w-full items-start gap-2 border-b border-slate-50 px-3 py-2.5 text-left hover:bg-slate-50 ${
                    active === th.id ? "bg-orange-50" : ""
                  }`}
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="truncate text-[13px] font-medium text-slate-800">{th.parentName}</span>
                      {th.unread > 0 && (
                        <span className="rounded-full bg-rose-500 px-1.5 text-[10px] font-bold text-white">{th.unread}</span>
                      )}
                      <span className="ml-auto shrink-0 text-[10px] text-slate-400">{th.date}</span>
                    </div>
                    {th.title && <p className="truncate text-[11px] text-orange-600">{th.title}</p>}
                    <p className="truncate text-[12px] text-slate-500">
                      {th.lastBody ? `${th.lastRole === "parent" ? th.parentName : t("我")}: ${th.lastBody}` : t("还没有消息")}
                    </p>
                  </div>
                </button>
              ))}
            </div>
          </div>

          <div className="flex min-h-[560px] flex-col rounded-lg border border-slate-200 bg-white">
            <div className="border-b border-slate-100 px-3 py-2">
              <p className="text-[13px] font-medium text-slate-700">{current ? current.parentName : t("选一条会话")}</p>
              {current && (
                <p className="text-[11px] text-slate-400">
                  {current.date} · {current.title || t("当天对话")}
                </p>
              )}
            </div>
            <div className="flex-1 space-y-3 overflow-y-auto px-3 py-3">
              {rows.length === 0 && <p className="pt-10 text-center text-[13px] text-slate-400">{t("还没有消息")}</p>}
              {rows.map((m) => {
                const mine = m.role === "staff"
                return (
                  <div key={m.id} className={`flex ${mine ? "justify-end" : "justify-start"}`}>
                    <div className={`max-w-[70%] ${mine ? "items-end" : "items-start"} flex flex-col gap-1`}>
                      {!mine && <span className="px-1 text-[11px] text-slate-400">{m.name || current?.parentName}</span>}
                      <div
                        className={`rounded-2xl px-3 py-2 text-[13px] leading-relaxed ${
                          mine ? "bg-orange-500 text-white" : "border border-slate-200 bg-slate-50 text-slate-800"
                        }`}
                      >
                        {m.body && <p className="whitespace-pre-wrap break-words">{m.body}</p>}
                        {m.photos.map((f, i) => (
                          <AuthImage
                            key={i}
                            src={`/api/messages/file?id=${m.id}&f=${encodeURIComponent(f)}`}
                            className="mt-1 max-h-64 w-auto rounded-lg"
                          />
                        ))}
                      </div>
                      <span className="px-1 text-[10px] text-slate-400">{fmtTime(m.createdAt)}</span>
                    </div>
                  </div>
                )
              })}
              <div ref={endRef} />
            </div>

            {files.length > 0 && (
              <div className="flex gap-2 border-t border-slate-100 px-3 py-2">
                {files.map((f, i) => (
                  <div key={i} className="relative">
                    <img src={URL.createObjectURL(f)} alt="" className="h-12 w-12 rounded object-cover" />
                    <button
                      onClick={() => setFiles(files.filter((_, k) => k !== i))}
                      className="absolute -right-1.5 -top-1.5 rounded-full bg-slate-800 p-0.5 text-white"
                      aria-label={t("移除")}
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </div>
                ))}
              </div>
            )}

            {hint && <p className="px-3 pb-1 text-[12px] text-rose-600">{hint}</p>}

            <div className="flex items-end gap-2 border-t border-slate-100 px-3 py-2">
              <label className="p-2 text-slate-500" aria-label={t("加照片")}>
                <ImagePlus className="h-5 w-5" />
                <input
                  type="file"
                  accept="image/*"
                  multiple
                  className="hidden"
                  onChange={(e) => {
                    setFiles(Array.from(e.target.files || []).slice(0, 3))
                    e.currentTarget.value = ""
                  }}
                />
              </label>
              <textarea
                value={text}
                onChange={(e) => setText(e.target.value)}
                rows={1}
                placeholder={active ? t("回复家长…") : t("先选一条会话")}
                disabled={!active}
                className="max-h-28 min-h-[38px] flex-1 resize-none rounded-xl border border-slate-200 px-3 py-2 text-[13px] outline-none focus:border-orange-400 disabled:bg-slate-50"
              />
              <button
                onClick={send}
                disabled={busy || !active}
                className="rounded-xl bg-orange-500 p-2.5 text-white disabled:opacity-50"
                aria-label={t("发送")}
              >
                {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
              </button>
            </div>
          </div>
        </div>
        </>
      )}
    </PageLayout>
  )
}
