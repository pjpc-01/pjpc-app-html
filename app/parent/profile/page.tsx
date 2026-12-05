"use client"

import React, { useEffect, useState } from "react"
import { useParentChild } from "@/hooks/useParentChild"
import { ChildSwitcher } from "@/components/parent/ChildSwitcher"
import { useLanguage } from "@/contexts/language-context"
import { formatGrade } from "@/lib/utils"

/**
 * 家长端「学生资料」（2026-12-05）
 * 数据走 /api/parent/student?id=…：服务端校验归属，只回白名单字段。
 * 只读 —— 家长端不提供修改，改资料要走中心。
 */

type Student = {
  id: string
  name?: string
  student_id?: string
  grade?: string
  class_name?: string
  school?: string
  center?: string
  status?: string
  gender?: string
  dob?: string
  nric?: string
  address?: string
  fatherName?: string
  fatherPhone?: string
  motherName?: string
  motherPhone?: string
  parentPhone?: string
  emergency_contacts?: any
  pickup_persons?: any
  healthInfo?: string
  is_peralihan?: boolean
}

function initials(name?: string) {
  const raw = String(name || "").trim()
  if (!raw) return "·"
  const han = raw.replace(/[^\u4e00-\u9fa5]/g, "")
  if (han) return han.slice(-2)
  const p = raw.split(/\s+/)
  return p.length === 1 ? p[0].slice(0, 2).toUpperCase() : (p[0][0] + p[p.length - 1][0]).toUpperCase()
}

function people(v: any): { name: string; phone: string }[] {
  if (!Array.isArray(v)) return []
  return v
    .map((x) => ({
      name: String(x?.name || x?.contact || "").trim(),
      phone: String(x?.phone || x?.number || "").trim(),
    }))
    .filter((x) => x.name || x.phone)
}

function Row({ label, value }: { label: string; value?: React.ReactNode }) {
  if (value === undefined || value === null || value === "" || value === "—") return null
  return (
    <div className="flex items-start gap-3 py-2.5">
      <span className="w-[76px] shrink-0 text-[12.5px] text-neutral-400">{label}</span>
      <span className="min-w-0 flex-1 text-[13.5px] leading-snug text-neutral-900">{value}</span>
    </div>
  )
}

export default function ParentProfilePage() {
  const { kids, kid, select, multi, loading } = useParentChild()
  const { t } = useLanguage()
  const [s, setS] = useState<Student | null>(null)
  const [busy, setBusy] = useState(true)
  const [err, setErr] = useState("")

  useEffect(() => {
    if (!kid?.id) { setBusy(false); return }
    let alive = true
    ;(async () => {
      setBusy(true)
      setErr("")
      try {
        const res = await fetch(`/api/parent/student?id=${encodeURIComponent(kid.id)}`)
        const data = await res.json()
        if (!alive) return
        if (data?.success) setS(data.student)
        else setErr(data?.error || t("加载失败"))
      } catch {
        if (alive) setErr(t("加载失败"))
      } finally {
        if (alive) setBusy(false)
      }
    })()
    return () => { alive = false }
  }, [kid?.id])

  if (loading || busy) {
    return (
      <div className="pt-3">
        <div className="text-[17px] font-semibold text-neutral-900">{t("学生资料")}</div>
        <div className="mt-4 space-y-3">
          {[1, 2, 3, 4].map((i) => <div key={i} className="h-12 animate-pulse rounded-xl bg-neutral-200/50" />)}
        </div>
      </div>
    )
  }

  const em = people(s?.emergency_contacts)
  const pick = people(s?.pickup_persons)

  return (
    <div className="pt-3">
      <div className="text-[17px] font-semibold text-neutral-900">{t("学生资料")}</div>
      {multi && <ChildSwitcher kids={kids} current={kid?.id} onSelect={select} />}

      {err ? (
        <div className="py-12 text-center text-[13px] text-neutral-500">{err}</div>
      ) : (
        <>
          <div className="mt-4 flex items-center gap-3">
            <div className="flex h-14 w-14 items-center justify-center rounded-full bg-white text-[15px] font-semibold text-neutral-700 ring-1 ring-neutral-200">
              {initials(s?.name)}
            </div>
            <div className="min-w-0">
              <div className="truncate text-[16px] font-semibold text-neutral-900">{s?.name || "—"}</div>
              <div className="mt-0.5 text-[12px] text-neutral-500">
                {[s?.student_id, formatGrade(s?.grade || ""), s?.school].filter(Boolean).join(" · ")}
              </div>
            </div>
          </div>

          <div className="mt-5 text-[12px] font-medium text-neutral-400">{t("基本资料")}</div>
          <div className="mt-1 divide-y divide-neutral-100">
            <Row label={t("学号")} value={s?.student_id} />
            <Row label={t("年级")} value={formatGrade(s?.grade || "")} />
            <Row label={t("班级")} value={s?.class_name} />
            <Row label={t("学校")} value={s?.school} />
            <Row label={t("中心")} value={s?.center} />
            <Row
              label={t("性别")}
              value={s?.gender === "male" ? t("男") : s?.gender === "female" ? t("女") : s?.gender}
            />
            <Row label={t("生日")} value={s?.dob ? String(s.dob).slice(0, 10) : ""} />
            <Row label={t("身份证")} value={s?.nric} />
            <Row label={t("地址")} value={s?.address} />
            <Row
              label={t("状态")}
              value={s?.status === "active" ? t("在读") : s?.status === "withdrawn" ? t("已离校") : s?.status}
            />
          </div>

          <div className="mt-5 text-[12px] font-medium text-neutral-400">{t("家庭联系")}</div>
          <div className="mt-1 divide-y divide-neutral-100">
            <Row label={t("父亲")} value={[s?.fatherName, s?.fatherPhone].filter(Boolean).join(" · ")} />
            <Row label={t("母亲")} value={[s?.motherName, s?.motherPhone].filter(Boolean).join(" · ")} />
            <Row label={t("家长电话")} value={s?.parentPhone} />
            {em.length > 0 && (
              <Row label={t("紧急联系人")} value={em.map((x) => [x.name, x.phone].filter(Boolean).join(" ")).join("；")} />
            )}
            {pick.length > 0 && (
              <Row label={t("接送人")} value={pick.map((x) => [x.name, x.phone].filter(Boolean).join(" ")).join("；")} />
            )}
          </div>

          {s?.healthInfo ? (
            <>
              <div className="mt-5 text-[12px] font-medium text-neutral-400">{t("健康备注")}</div>
              <div className="mt-1 whitespace-pre-wrap text-[13.5px] leading-relaxed text-neutral-900">{s.healthInfo}</div>
            </>
          ) : null}

          <div className="mt-6 text-[11.5px] text-neutral-400">{t("资料要改请直接联络中心。")}</div>
        </>
      )}
    </div>
  )
}
