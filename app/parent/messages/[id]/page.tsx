"use client"

import React, { useCallback, useEffect, useRef, useState } from "react"
import { useParams, useRouter } from "next/navigation"
import { ChevronLeft, ImagePlus, Send, X } from "lucide-react"
import { useParentPortal } from "@/hooks/useParentPortal"
import { useLanguage } from "@/contexts/language-context"

/**
 * 家长端一个会话的聊天（2026-12-07）
 * 路由 /parent/messages/<sessionId>，历史跟着会话走，翻旧会话还能看到那天说的话。
 */

type Msg = {
  id: string
  role: "parent" | "staff"
  name: string
  body: string
  photos: string[]
  createdAt: string
}

function fmt(iso: string) {
  if (!iso) return ""
  const t = new Date(new Date(iso).getTime() + 8 * 3600 * 1000)
  const hh = String(t.getUTCHours()).padStart(2, "0")
  const mm = String(t.getUTCMinutes()).padStart(2, "0")
  return `${t.getUTCMonth() + 1}/${t.getUTCDate()} ${hh}:${mm}`
}

export default function ParentChatPage() {
  const { t } = useLanguage()
  const router = useRouter()
  const params = useParams<{ id: string }>()
  const sessionId = String(params?.id || "")
  const { loading } = useParentPortal()
  const [rows, setRows] = useState<Msg[]>([])
  const [meta, setMeta] = useState<{ title: string; date: string }>({ title: "", date: "" })
  const [text, setText] = useState("")
  const [files, setFiles] = useState<File[]>([])
  const [busy, setBusy] = useState(false)
  const [hint, setHint] = useState("")
  const endRef = useRef<HTMLDivElement | null>(null)

  const load = useCallback(async () => {
    if (!sessionId) return
    const res = await fetch(`/api/parent/messages?session=${encodeURIComponent(sessionId)}`, { cache: "no-store" }).catch(() => null)
    const d = res ? await res.json().catch(() => null) : null
    if (d?.success) {
      setRows(Array.isArray(d.messages) ? d.messages : [])
      if (d.session) setMeta({ title: d.session.title || "", date: d.session.date || "" })
    }
  }, [sessionId])

  useEffect(() => {
    if (loading) return
    load()
    const timer = setInterval(load, 15000)
    return () => clearInterval(timer)
  }, [loading, load])

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: "end" })
  }, [rows.length])

  const send = async () => {
    if (busy) return
    if (!text.trim() && files.length === 0) return
    setBusy(true)
    setHint("")
    try {
      const fd = new FormData()
      fd.append("sessionId", sessionId)
      fd.append("body", text.trim())
      for (const f of files) fd.append("photos", f, f.name)
      const res = await fetch("/api/parent/messages", { method: "POST", body: fd })
      const d = await res.json().catch(() => null)
      if (!d?.success) {
        setHint(d?.error || t("发送失败"))
        return
      }
      setText("")
      setFiles([])
      await load()
    } catch {
      setHint(t("发送失败"))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="fixed left-1/2 top-14 bottom-[calc(3.6rem+env(safe-area-inset-bottom))] z-20 flex w-full max-w-md -translate-x-1/2 flex-col bg-[#faf9f6]">
      <div className="shrink-0 flex items-center gap-2 border-b border-slate-200 bg-white px-3 py-2.5">
        <button onClick={() => router.push("/parent/messages")} className="p-1 -ml-1 text-slate-600" aria-label={t("返回")}>
          <ChevronLeft className="h-5 w-5" />
        </button>
        <div className="min-w-0">
          <p className="truncate text-[16px] font-semibold text-slate-900">{meta.title || t("联系中心")}</p>
          <p className="text-[11px] text-slate-400">{meta.date || t("工作日会尽快回你")}</p>
        </div>
      </div>

      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-3 py-4">
        {rows.length === 0 && <p className="pt-10 text-center text-[13px] text-slate-400">{t("写第一句吧")}</p>}
        {rows.map((m) => {
          const mine = m.role === "parent"
          return (
            <div key={m.id} className={`flex ${mine ? "justify-end" : "justify-start"}`}>
              <div className={`max-w-[80%] ${mine ? "items-end" : "items-start"} flex flex-col gap-1`}>
                {!mine && <span className="px-1 text-[11px] text-slate-400">{m.name || t("中心")}</span>}
                <div
                  className={`rounded-2xl px-3 py-2 text-[14px] leading-relaxed ${
                    mine ? "bg-orange-500 text-white" : "border border-slate-200 bg-white text-slate-800"
                  }`}
                >
                  {m.body && <p className="whitespace-pre-wrap break-words">{m.body}</p>}
                  {m.photos.map((f, i) => (
                    <img
                      key={i}
                      src={`/api/parent/messages/file?id=${m.id}&f=${encodeURIComponent(f)}`}
                      alt=""
                      className="mt-1 max-h-56 w-auto rounded-lg"
                    />
                  ))}
                </div>
                <span className="px-1 text-[10px] text-slate-400">{fmt(m.createdAt)}</span>
              </div>
            </div>
          )
        })}
        <div ref={endRef} />
      </div>

      {files.length > 0 && (
        <div className="flex shrink-0 gap-2 border-t border-slate-200 bg-white px-3 py-2">
          {files.map((f, i) => (
            <div key={i} className="relative">
              <img src={URL.createObjectURL(f)} alt="" className="h-14 w-14 rounded-md object-cover" />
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

      <div className="shrink-0 flex items-end gap-2 border-t border-slate-200 bg-white px-3 py-2">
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
          placeholder={t("写点什么…")}
          className="max-h-28 min-h-[38px] flex-1 resize-none rounded-xl border border-slate-200 px-3 py-2 text-[14px] outline-none focus:border-orange-400"
        />
        <button
          onClick={send}
          disabled={busy}
          className="rounded-xl bg-orange-500 p-2.5 text-white disabled:opacity-50"
          aria-label={t("发送")}
        >
          <Send className="h-4 w-4" />
        </button>
      </div>
    </div>
  )
}
