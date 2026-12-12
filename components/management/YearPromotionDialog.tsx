"use client"

import { useCallback, useEffect, useState } from "react"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { ArrowUpRight, Loader2, RefreshCw } from "lucide-react"
import { useLanguage } from "@/contexts/language-context"

/**
 * 年末升级（2026-12-12）
 *
 * 老板口径：小学 1–5 自动 +1；六年级勾 peralihan → 预备班、没勾 → 中一；预备班 → 中一；
 * 中一~中三 +1；中四以上不动（人工决定）；明年新生按生日进级；停学日期到的不升级直接停学。
 *
 * 这个弹窗只负责「看清楚 + 点一下执行」：
 *   预览 GET /api/admin/year-transition?year=YYYY        （纯计算，不写库）
 *   执行 POST /api/admin/year-transition {action:'apply', year}
 *   重复执行会被 system_flags.last_promotion_year 挡住（要重做得加 ?force=1）
 */

type Row = {
  id: string
  name: string
  student_id: string
  center: string
  from: string
  to: string
  action: 'promote' | 'stop' | 'skip'
  reason: string
  is_peralihan?: boolean
  leave_date?: string
}

export default function YearPromotionDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (v: boolean) => void }) {
  const { t } = useLanguage()
  const [year] = useState(() => new Date().getFullYear() + 1)
  const [rows, setRows] = useState<Row[]>([])
  const [stats, setStats] = useState<any>(null)
  const [applied, setApplied] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState("")
  const [showSkip, setShowSkip] = useState(false)

  const load = useCallback(async () => {
    setBusy(true); setMsg("")
    try {
      const r = await fetch(`/api/admin/year-transition?year=${year}`, { cache: "no-store" })
      const d = await r.json()
      if (!d.success) { setMsg(d.error || t("读取失败")); return }
      setRows(d.rows || [])
      setStats(d.stats)
      setApplied(d.already_applied ? String(d.last_promotion_year) : null)
    } catch (e: any) {
      setMsg(e?.message || t("读取失败"))
    } finally {
      setBusy(false)
    }
  }, [year, t])

  useEffect(() => { if (open) load() }, [open, load])

  const apply = async () => {
    if (!confirm(t("确定执行升级？会先自动备份一份 JSON，改完不能一键撤回。"))) return
    setBusy(true); setMsg("")
    try {
      const r = await fetch(`/api/admin/year-transition?year=${year}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "apply", year }),
      })
      const d = await r.json()
      if (!d.success && d.failed?.length) {
        setMsg(`${t("部分失败")}：${d.failed.length} 条，见返回详情`)
      } else if (!d.success) {
        setMsg(d.error || t("执行失败"))
      } else {
        setMsg(`${t("完成")}：${d.changed} ${t("人已更新")}${d.backup ? ` · ${t("备份")} ${d.backup}` : ""}`)
      }
      await load()
    } catch (e: any) {
      setMsg(e?.message || t("执行失败"))
    } finally {
      setBusy(false)
    }
  }

  const promote = rows.filter(r => r.action === 'promote')
  const stops = rows.filter(r => r.action === 'stop')
  const skips = rows.filter(r => r.action === 'skip')

  const Table = ({ list }: { list: Row[] }) => (
    <div className="overflow-hidden rounded-lg border border-neutral-200">
      <table className="w-full table-fixed border-collapse text-[12.5px]">
        <colgroup>
          <col style={{ width: "30%" }} /><col style={{ width: "30%" }} /><col />
        </colgroup>
        <tbody>
          {list.map(r => (
            <tr key={r.id} className="border-b border-neutral-100 last:border-b-0">
              <td className="px-2 py-1.5">
                <div className="truncate font-medium text-neutral-900">{r.name}</div>
                <div className="truncate text-[11px] text-neutral-400">{r.student_id} · {r.center}</div>
              </td>
              <td className="px-2 py-1.5 text-neutral-600">
                {r.action === 'skip' ? r.from || '—' : (
                  <span className="inline-flex items-center gap-1">
                    {r.from || '—'} <ArrowUpRight className="h-3 w-3 text-neutral-400" /> {r.to}
                  </span>
                )}
              </td>
              <td className="px-2 py-1.5 text-[11px] text-neutral-500">{r.reason}</td>
            </tr>
          ))}
          {list.length === 0 && (
            <tr><td className="px-2 py-3 text-center text-[12px] text-neutral-400" colSpan={3}>{t("没有")}</td></tr>
          )}
        </tbody>
      </table>
    </div>
  )

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[88vh] max-w-2xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{t("年末升级")} · {year}</DialogTitle>
          <DialogDescription>
            {t("小学 1–5 → 加一级；六年级 → 中一（勾了 peralihan 走预备班）；预备班 → 中一；中一~中三 → 加一级；明年新生按生日算；中四以上不动；停学日期到的不升级、直接停学。")}
          </DialogDescription>
        </DialogHeader>

        <div className="flex flex-wrap items-center gap-2 text-[12.5px] text-neutral-600">
          <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-emerald-700">{t("升级")} {stats?.promote ?? promote.length}</span>
          <span className="rounded-full bg-amber-50 px-2 py-0.5 text-amber-700">{t("到期停学")} {stats?.stop ?? stops.length}</span>
          <span className="rounded-full bg-neutral-100 px-2 py-0.5">{t("不动")} {stats?.skip ?? skips.length}</span>
          <button className="ml-auto inline-flex items-center gap-1 text-neutral-500 hover:text-neutral-800" onClick={load} disabled={busy}>
            <RefreshCw className={`h-3.5 w-3.5 ${busy ? 'animate-spin' : ''}`} /> {t("重新预览")}
          </button>
        </div>

        {msg && <div className="rounded-md bg-neutral-50 px-3 py-2 text-[12.5px] text-neutral-700">{msg}</div>}

        <div className="space-y-1.5">
          <div className="text-[12px] font-medium text-neutral-700">{t("要升级 / 要停学的")}{t("（")}{promote.length + stops.length}{t("）")}</div>
          <Table list={[...promote, ...stops]} />
        </div>

        <div className="space-y-1.5">
          <button className="text-[12px] font-medium text-neutral-700 underline-offset-2 hover:underline" onClick={() => setShowSkip(v => !v)}>
            {t("不动的")}{t("（")}{skips.length}{t("）")}{showSkip ? t("收起") : t("展开")}
          </button>
          {showSkip && <Table list={skips} />}
        </div>

        {applied && (
          <div className="rounded-md bg-amber-50 px-3 py-2 text-[12.5px] text-amber-800">
            {applied} {t("年的升级已经执行过了。再点会被告知已做过（要重做需要强制）。")}
          </div>
        )}

        <div className="flex items-center justify-end gap-2">
          <Button variant="outline" onClick={() => onOpenChange(false)}>{t("关闭")}</Button>
          <Button onClick={apply} disabled={busy || promote.length + stops.length === 0}>
            {busy ? <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" /> : null}
            {t("确认执行")}{t("（")}{promote.length + stops.length}{t("）")}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}
