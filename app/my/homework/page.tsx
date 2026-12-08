"use client"

import { useState } from "react"
import { useLanguage } from "@/contexts/language-context"
import { useStudentHome } from "@/hooks/useStudentHome"
import { AlertCircle, CheckCircle2, X, Upload, Loader2 } from "lucide-react"

/**
 * 我的作业（2026-12-07 改版：照家长端版式；同日加「交作业」）
 *
 * 家长端约定：标题写第一行（text-[17px] font-semibold）、纯列表 divide-y、
 * 不用 PageLayout、不用 Card —— 外壳已经有顶栏，页面里再套一层卡片就是后台味。
 *
 * 交作业走 /api/student/homework/submit（服务端校验年级 + 会不会覆盖）。
 * 已交没批的可以重交；老师批了就不能改。
 */
export default function MyHomeworkPage() {
  const { t } = useLanguage()
  const { data, loading, error, reload } = useStudentHome()

  const hw: any[] = data?.homework || []
  const pending = hw.filter((h) => !h.submitted)
  const done = hw.filter((h) => h.submitted)

  const [open, setOpen] = useState<any | null>(null)
  const [text, setText] = useState("")
  const [files, setFiles] = useState<File[]>([])
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState("")

  function openSheet(h: any) {
    setOpen(h)
    setText("")
    setFiles([])
    setMsg("")
  }

  function pickFiles(list: FileList | null) {
    const arr = Array.from(list || [])
    if (arr.length > 3) { setMsg(t("一次最多 3 张")); return }
    for (const f of arr) {
      if (f.size > 10 * 1024 * 1024) { setMsg(t("单个文件不能超过 10MB")); return }
    }
    setMsg("")
    setFiles(arr)
  }

  async function submit() {
    if (!open) return
    if (!text.trim() && files.length === 0) { setMsg(t("写点内容或传张照片吧")); return }
    setBusy(true)
    setMsg("")
    try {
      const fd = new FormData()
      fd.set("homeworkId", open.id)
      fd.set("content", text.trim())
      for (const f of files) fd.append("attachments", f, f.name)
      const res = await fetch("/api/student/homework/submit", { method: "POST", body: fd })
      const d = await res.json().catch(() => ({}))
      if (!res.ok || !d?.success) {
        setMsg(String(d?.error || t("交作业失败")))
        return
      }
      setOpen(null)
      reload()
    } catch {
      setMsg(t("交作业失败"))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="pt-3">
      <div className="text-[17px] font-semibold text-neutral-900">{t("我的作业")}</div>
      <div className="mt-0.5 text-[12px] text-neutral-400">
        {t("未交")} {pending.length} {t("项")} · {t("已交")} {done.length} {t("项")}
      </div>

      {loading ? (
        <div className="mt-4 space-y-3">
          {[1, 2, 3].map((i) => <div key={i} className="h-14 animate-pulse rounded-xl bg-neutral-200/50" />)}
        </div>
      ) : error ? (
        <div className="pt-8 text-center text-[13px] text-neutral-500">
          <p className="flex items-center justify-center gap-1.5"><AlertCircle className="h-4 w-4" />{error}</p>
          <button type="button" className="mt-3 rounded-full bg-neutral-900 px-4 py-1.5 text-[12.5px] text-white" onClick={reload}>
            {t("重新加载")}
          </button>
        </div>
      ) : hw.length === 0 ? (
        <div className="py-12 text-center text-[13px] text-neutral-400">{t("暂时没有作业")}</div>
      ) : (
        <div className="mt-2 divide-y divide-neutral-100">
          {hw.map((h) => {
            const graded = h.submitted && h.submissionStatus === "graded"
            return (
              <div key={h.id} className="py-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="text-[14px] leading-snug text-neutral-900">{h.title}</div>
                    <div className="mt-0.5 text-[11.5px] text-neutral-400">
                      {t(h.subject || "")}
                      {h.dueDate ? ` · ${t("截止")} ${String(h.dueDate).slice(0, 10)}` : ""}
                    </div>
                    {h.description && (
                      <p className="mt-1 line-clamp-3 whitespace-pre-wrap text-[12px] leading-relaxed text-neutral-500">{h.description}</p>
                    )}
                  </div>
                  <div className="shrink-0 pt-0.5 text-[12px]">
                    {h.submitted ? (
                      <span className="inline-flex items-center gap-1 text-emerald-600">
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        {graded ? `${t("已批")} ${h.score ?? ""}` : t("已交")}
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-orange-600">
                        <AlertCircle className="h-3.5 w-3.5" />{t("未交")}
                      </span>
                    )}
                  </div>
                </div>

                {!graded && (
                  <button
                    type="button"
                    onClick={() => openSheet(h)}
                    className="mt-2 inline-flex items-center gap-1 rounded-full bg-neutral-100 px-3 py-1.5 text-[11.5px] text-neutral-700 active:bg-neutral-200"
                  >
                    <Upload className="h-3.5 w-3.5" />
                    {h.submitted ? t("重交") : t("交作业")}
                  </button>
                )}
              </div>
            )
          })}
        </div>
      )}

      {/* 交作业面板 */}
      {open && (
        <div className="fixed inset-0 z-50 flex flex-col justify-end bg-black/30" onClick={() => !busy && setOpen(null)}>
          <div className="max-h-[85dvh] overflow-y-auto rounded-t-2xl bg-white p-4" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="text-[14px] font-semibold text-neutral-900">{t("交作业")}</div>
                <div className="mt-0.5 truncate text-[11.5px] text-neutral-400">{open.title}</div>
              </div>
              <button type="button" onClick={() => !busy && setOpen(null)} className="shrink-0 rounded-full p-1 text-neutral-400">
                <X className="h-4 w-4" />
              </button>
            </div>

            <textarea
              value={text}
              onChange={(e) => setText(e.target.value)}
              rows={4}
              placeholder={t("写一下完成情况（可选）")}
              className="mt-3 w-full resize-none rounded-xl border border-neutral-200 px-3 py-2 text-[13px] outline-none focus:border-neutral-400"
            />

            <label className="mt-2 flex items-center justify-between rounded-xl border border-dashed border-neutral-300 px-3 py-2.5 text-[12px] text-neutral-600">
              <span className="inline-flex items-center gap-1.5"><Upload className="h-3.5 w-3.5" />{t("拍照或选文件")}</span>
              <span className="text-neutral-400">{files.length ? `${files.length} ${t("个")}` : t("最多 3 个")}</span>
              <input type="file" multiple accept="image/*,application/pdf" className="hidden" onChange={(e) => pickFiles(e.target.files)} />
            </label>

            {files.length > 0 && (
              <div className="mt-1.5 space-y-1">
                {files.map((f, i) => (
                  <div key={i} className="flex items-center justify-between text-[11.5px] text-neutral-500">
                    <span className="truncate">{f.name}</span>
                    <button type="button" onClick={() => setFiles(files.filter((_, j) => j !== i))} className="ml-2 shrink-0 text-neutral-400">
                      {t("删")}
                    </button>
                  </div>
                ))}
              </div>
            )}

            {msg && <div className="mt-2 rounded-xl bg-neutral-900 px-3 py-2 text-[12px] text-white">{msg}</div>}

            <button
              type="button"
              onClick={submit}
              disabled={busy}
              className="mt-3 flex w-full items-center justify-center gap-1.5 rounded-xl bg-neutral-900 py-2.5 text-[13.5px] font-medium text-white disabled:opacity-50"
            >
              {busy && <Loader2 className="h-4 w-4 animate-spin" />}
              {busy ? t("提交中") : t("提交")}
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
