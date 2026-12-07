"use client"

import { useCallback, useEffect, useState } from "react"
import { AlertCircle, Send } from "lucide-react"
import { useLanguage } from "@/contexts/language-context"

/**
 * 我的建议（2026-12-07 改版：照家长端版式）
 * 圆角白块写建议 + 纯列表看回复，去掉 PageLayout / Card / Button。
 */
const STATUS_LABEL: Record<string, string> = { new: "待处理", reading: "处理中", done: "已完成" }
const STATUS_STYLE: Record<string, string> = {
  new: "bg-amber-50 text-amber-700",
  reading: "bg-blue-50 text-blue-700",
  done: "bg-neutral-100 text-neutral-600",
}

type Item = { id: string; target: string; content: string; status: string; reply: string; created: string; replied_by: string }

export default function MySuggestionsPage() {
  const { t } = useLanguage()
  const [items, setItems] = useState<Item[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState("")
  const [msg, setMsg] = useState("")
  const [target, setTarget] = useState("center")
  const [content, setContent] = useState("")
  const [busy, setBusy] = useState(false)

  const load = useCallback(async () => {
    setLoading(true); setError("")
    try {
      const r = await fetch("/api/suggestions?mine=1")
      const d = await r.json().catch(() => ({}))
      if (!r.ok || !d?.success) throw new Error(d?.error || `加载失败（HTTP ${r.status}）`)
      setItems(d.items || [])
    } catch (e: any) {
      setError(String(e?.message || e))
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => { load() }, [load])

  const submit = async () => {
    if (content.trim().length < 2) { setError(t("请写下你的建议")); return }
    setBusy(true); setError(""); setMsg("")
    try {
      const r = await fetch("/api/suggestions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ target, content }),
      })
      const d = await r.json().catch(() => ({}))
      if (!r.ok || !d?.success) throw new Error(d?.error || `提交失败（HTTP ${r.status}）`)
      setContent("")
      setMsg(t("已提交，谢谢你的建议"))
      await load()
    } catch (e: any) {
      setError(String(e?.message || e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="pb-8">
      <div className="pt-3 text-[17px] font-semibold text-neutral-900">{t("我的建议")}</div>
      <div className="mt-0.5 text-[12.5px] text-neutral-500">{t("觉得中心或系统哪里可以做得更好，直接写下来")}</div>

      <div className="mt-3 rounded-2xl bg-white p-4 ring-1 ring-neutral-200/70">
        <div className="flex gap-2">
          {[
            { k: "center", label: t("给中心") },
            { k: "app", label: t("给 PJPC 系统") },
          ].map((x) => (
            <button
              key={x.k}
              type="button"
              onClick={() => setTarget(x.k)}
              className={
                "rounded-full px-3 py-1.5 text-[12.5px] " +
                (target === x.k ? "bg-neutral-900 text-white" : "bg-white text-neutral-600 ring-1 ring-neutral-200")
              }
            >
              {x.label}
            </button>
          ))}
        </div>

        <textarea
          className="mt-3 min-h-[110px] w-full resize-y rounded-xl bg-neutral-50 px-3 py-2 text-[13px] leading-relaxed text-neutral-900 ring-1 ring-neutral-200 placeholder:text-neutral-400 focus:outline-none"
          placeholder={target === "center" ? t("比如：希望中心多办点活动、桌椅太旧、想加什么科目") : t("比如：哪个页面不好用、想加什么功能")}
          value={content}
          onChange={(e) => setContent(e.target.value)}
        />

        <div className="mt-2.5 flex items-center gap-3">
          <button
            type="button"
            disabled={busy}
            onClick={submit}
            className="inline-flex items-center gap-1.5 rounded-full bg-neutral-900 px-4 py-2 text-[12.5px] font-medium text-white disabled:opacity-50"
          >
            <Send className="h-3.5 w-3.5" />
            {busy ? t("提交中…") : t("提交")}
          </button>
          {msg && <span className="text-[12px] text-emerald-600">{msg}</span>}
        </div>

        {error && (
          <div className="mt-2 flex items-center gap-1.5 rounded-xl bg-red-50 px-3 py-2 text-[12px] text-red-600">
            <AlertCircle className="h-3.5 w-3.5" />{error}
          </div>
        )}
      </div>

      <div className="mt-4 text-[13px] font-medium text-neutral-900">
        {t("我提过的")} <span className="text-[11.5px] font-normal text-neutral-400">({items.length})</span>
      </div>

      {loading ? (
        <div className="mt-2 space-y-2">
          {[1, 2].map((i) => <div key={i} className="h-20 animate-pulse rounded-2xl bg-neutral-200/50" />)}
        </div>
      ) : items.length === 0 ? (
        <div className="py-10 text-center text-[13px] text-neutral-400">{t("还没提过建议")}</div>
      ) : (
        <div className="mt-2 space-y-2.5">
          {items.map((x) => (
            <div key={x.id} className="rounded-2xl bg-white p-3.5 ring-1 ring-neutral-200/70">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[12.5px] font-medium text-neutral-900">{x.target === "app" ? t("PJPC 系统") : t("中心")}</span>
                <span className={"rounded-full px-2 py-0.5 text-[10.5px] " + (STATUS_STYLE[x.status] || STATUS_STYLE.new)}>
                  {t(STATUS_LABEL[x.status] || STATUS_LABEL.new)}
                </span>
                <span className="ml-auto text-[11px] tabular-nums text-neutral-400">{(x.created || "").slice(0, 16).replace("T", " ")}</span>
              </div>
              <p className="mt-1.5 whitespace-pre-wrap text-[12.5px] leading-relaxed text-neutral-600">{x.content}</p>
              {x.reply && (
                <p className="mt-2 whitespace-pre-wrap rounded-xl bg-neutral-50 px-3 py-2 text-[12.5px] leading-relaxed text-neutral-700">
                  <span className="text-[11px] text-neutral-400">{t("回复")}{x.replied_by ? ` · ${x.replied_by}` : ""}{t("：")}</span>
                  <br />{x.reply}
                </p>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
