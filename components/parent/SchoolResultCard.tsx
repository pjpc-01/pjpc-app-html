"use client"

import { useEffect, useMemo, useState } from "react"
import { ExternalLink, FileText, GraduationCap, Loader2, Search } from "lucide-react"
import { useLanguage } from "@/contexts/language-context"
import { SCHOOL_RESULT_SITE } from "@/lib/portal-links"

/**
 * 学校期末成绩单（2026-12-11 改成「直接在 PJPC 里查」）
 *
 * 学校那套在 Google Apps Script 上：选年级 → 选班级 → 填 IC 后 4 位 + 名字连续 4 个字母，
 * 对上了才给 PDF 成绩单。这里做成同样三步，查完就能在 PJPC 里打开 PDF。
 * 学生档案里已有 NRIC / 名字，进来自动填好，家长只要选班级。
 *
 * 前台永远只查一次：学校系统连续对不上会锁 10 分钟，所以不做任何「自动试班级」。
 */
type TForm = { kod: string; label: string; kelas: string[] }
type Slip = { tajuk: string; ada: boolean; berkenaan?: boolean; kunci: string }

export default function SchoolResultCard({ studentId }: { studentId?: string }) {
  const { t } = useLanguage()
  const [forms, setForms] = useState<TForm[]>([])
  const [formIdx, setFormIdx] = useState("")
  const [kelas, setKelas] = useState("")
  const [ic4, setIc4] = useState("")
  const [nama, setNama] = useState("")
  const [token, setToken] = useState("")
  const [slips, setSlips] = useState<Slip[]>([])
  const [msg, setMsg] = useState("")
  const [busy, setBusy] = useState(false)
  const [loading, setLoading] = useState(true)
  const [prefillMissing, setPrefillMissing] = useState(false)

  const kelasList = useMemo(() => {
    const f = forms[Number(formIdx)]
    return f ? f.kelas : []
  }, [forms, formIdx])

  useEffect(() => {
    let alive = true
    ;(async () => {
      try {
        const q = studentId ? `&studentId=${encodeURIComponent(studentId)}` : ""
        const [c, p] = await Promise.all([
          fetch("/api/school-result?action=classes", { cache: "no-store" }).then((r) => r.json()),
          fetch(`/api/school-result?action=prefill${q}`, { cache: "no-store" }).then((r) => r.json()).catch(() => ({})),
        ])
        if (!alive) return
        if (c?.success && Array.isArray(c.tingkatan)) {
          setForms(c.tingkatan)
          const pf = p?.prefill
          if (pf) {
            setIc4(pf.ic4 || "")
            setNama(pf.nama || "")
            const idx = c.tingkatan.findIndex((x: TForm) => String(x.kod) === String(pf.form || ""))
            if (idx >= 0) {
              setFormIdx(String(idx))
              if (pf.kelas) setKelas(pf.kelas)
            }
            if (!pf.hasNric) setPrefillMissing(true)
          }
        } else if (c?.error) {
          setMsg(String(c.error))
        }
      } catch {
        if (alive) setMsg(t("学校系统连不上，等一下再试"))
      } finally {
        if (alive) setLoading(false)
      }
    })()
    return () => { alive = false }
  }, [studentId, t])

  async function check() {
    setBusy(true)
    setMsg("")
    setSlips([])
    setToken("")
    try {
      const q = new URLSearchParams({ action: "check", kelas, ic4, nama })
      const r = await fetch(`/api/school-result?${q}`, { cache: "no-store" })
      const d = await r.json().catch(() => ({}))
      if (!d?.success) {
        setMsg(String(d?.error || t("查不到，请核对班级、IC 后 4 位和名字")))
        return
      }
      setToken(d.token || "")
      setSlips(Array.isArray(d.slip) ? d.slip : [])
      if (!d.slip?.length) setMsg(t("对上了，但学校还没上载成绩单"))
    } catch {
      setMsg(t("查询失败，等一下再试"))
    } finally {
      setBusy(false)
    }
  }

  async function openSlip(s: Slip) {
    setMsg("")
    try {
      const q = new URLSearchParams({ action: "slip", token, kunci: s.kunci })
      const r = await fetch(`/api/school-result?${q}`, { cache: "no-store" })
      const d = await r.json().catch(() => ({}))
      if (!d?.success) { setMsg(String(d?.error || t("打不开成绩单"))); return }
      const bytes = Uint8Array.from(atob(d.data), (c) => c.charCodeAt(0))
      const url = URL.createObjectURL(new Blob([bytes], { type: d.jenis || "application/pdf" }))
      window.open(url, "_blank")
      setTimeout(() => URL.revokeObjectURL(url), 60_000)
    } catch {
      setMsg(t("打不开成绩单"))
    }
  }

  const canCheck = !!kelas && ic4.length === 4 && nama.replace(/[^A-Za-z]/g, "").length >= 4 && !busy

  return (
    <div className="mt-3 rounded-2xl bg-white p-3 ring-1 ring-neutral-200/70">
      <div className="flex items-start gap-2">
        <GraduationCap className="mt-0.5 h-4 w-4 shrink-0 text-neutral-400" strokeWidth={1.8} />
        <div className="min-w-0 flex-1">
          <div className="text-[13px] font-medium text-neutral-900">{t("学校成绩单（期末）")}</div>
          <div className="mt-0.5 text-[11.5px] text-neutral-400">
            {SCHOOL_RESULT_SITE.school} · {t("选班级 → 填 IC 后 4 位 + 名字连续 4 个字母")}
          </div>
        </div>
      </div>

      {loading ? (
        <div className="mt-3 flex items-center gap-2 text-[12px] text-neutral-400">
          <Loader2 className="h-3.5 w-3.5 animate-spin" />{t("读取班级清单...")}
        </div>
      ) : (
        <>
          <div className="mt-3 grid grid-cols-2 gap-2">
            <select
              value={formIdx}
              onChange={(e) => { setFormIdx(e.target.value); setKelas(""); setSlips([]); setMsg("") }}
              className="rounded-xl bg-neutral-50 px-2.5 py-2 text-[12.5px] ring-1 ring-neutral-200"
            >
              <option value="">{t("年级")}</option>
              {forms.map((f, i) => <option key={f.kod} value={String(i)}>{f.label}</option>)}
            </select>
            <select
              value={kelas}
              onChange={(e) => { setKelas(e.target.value); setSlips([]); setMsg("") }}
              disabled={!kelasList.length}
              className="rounded-xl bg-neutral-50 px-2.5 py-2 text-[12.5px] ring-1 ring-neutral-200 disabled:opacity-50"
            >
              <option value="">{t("班级")}</option>
              {kelasList.map((k) => <option key={k} value={k}>{k}</option>)}
            </select>
            <input
              value={ic4}
              onChange={(e) => setIc4(e.target.value.replace(/\D/g, "").slice(0, 4))}
              inputMode="numeric"
              maxLength={4}
              placeholder={t("IC 后 4 位")}
              className="rounded-xl bg-neutral-50 px-2.5 py-2 text-[12.5px] ring-1 ring-neutral-200"
            />
            <input
              value={nama}
              onChange={(e) => setNama(e.target.value.replace(/[^A-Za-z]/g, "").toUpperCase().slice(0, 30))}
              maxLength={30}
              placeholder={t("名字连续 4 个字母")}
              className="rounded-xl bg-neutral-50 px-2.5 py-2 text-[12.5px] uppercase ring-1 ring-neutral-200"
            />
          </div>

          {prefillMissing && (
            <div className="mt-2 text-[11px] text-amber-700">{t("档案里没有 NRIC，IC 后 4 位要自己填（填了告诉老师补档）")}</div>
          )}

          <button
            type="button"
            onClick={check}
            disabled={!canCheck}
            className="mt-2 inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-neutral-900 px-3 py-2 text-[12.5px] text-white active:bg-neutral-800 disabled:opacity-40"
          >
            {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Search className="h-3.5 w-3.5" />}
            {busy ? t("查询中...") : t("查成绩单")}
          </button>

          {msg && <div className="mt-2 text-[11.5px] leading-relaxed text-neutral-600">{msg}</div>}

          {slips.length > 0 && (
            <div className="mt-2 divide-y divide-neutral-100">
              {slips.map((s) => (
                <div key={s.kunci} className="flex items-center justify-between gap-2 py-2">
                  <div className="min-w-0">
                    <div className="truncate text-[12.5px] text-neutral-900">{s.tajuk}</div>
                    <div className="text-[10.5px] text-neutral-400">
                      {s.ada ? t("可以打开") : s.berkenaan ? t("学校还没上载") : t("不适用")}
                    </div>
                  </div>
                  {s.ada ? (
                    <button type="button" onClick={() => openSlip(s)} className="inline-flex shrink-0 items-center gap-1 rounded-full bg-neutral-900 px-2.5 py-1 text-[11.5px] text-white">
                      <FileText className="h-3 w-3" />{t("打开")}
                    </button>
                  ) : (
                    <span className="shrink-0 rounded-full bg-neutral-100 px-2.5 py-1 text-[11.5px] text-neutral-400">{t("暂无")}</span>
                  )}
                </div>
              ))}
            </div>
          )}

          <div className="mt-2 flex items-center justify-between">
            <span className="text-[10.5px] text-neutral-400">{t("我们自己这里不存 IC 和学号。")}</span>
            <a href={SCHOOL_RESULT_SITE.url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-[11px] text-neutral-500">
              {t("学校原站")}<ExternalLink className="h-3 w-3" />
            </a>
          </div>
        </>
      )}
    </div>
  )
}
