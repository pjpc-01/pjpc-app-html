"use client"

import { useEffect, useRef, useState } from "react"

/**
 * 数字滚动（2026-12-04）
 *
 * 用途：看板/发票页的金额、人数从旧值滚到新值，让人看见「数变了」。
 * 为什么不用 rAF：后台标签页/无头浏览器里 rAF 会被节流甚至不跑（文字动效踩过这个坑），
 * 这里用 16ms 的 setTimeout 自己算进度，任何环境都能走完。
 *
 * 规矩：
 *   - 只动显示的文字，不动布局（不碰 width/height）
 *   - `prefers-reduced-motion: reduce` 直接给终值，不做动画
 *   - 时长默认 600ms；小数字（<100）用 400ms 就够，别让 3 个计数同时滚 1 秒
 *
 * 用法：<CountUp value="RM 12,345.67" />  —— 前缀/单位/小数位原样保留
 */

type Props = {
  value: string
  duration?: number
  className?: string
}

/** 从 "RM 12,345.67 笔" 里拆出 前缀 / 数字 / 后缀 */
function splitValue(raw: string): { prefix: string; num: number | null; decimals: number; suffix: string } {
  const m = String(raw).match(/^(.*?)(\d[\d,]*(?:\.\d+)?)(.*)$/)
  if (!m) return { prefix: String(raw), num: null, decimals: 0, suffix: "" }
  const [, prefix, digits, suffix] = m
  const clean = digits.replace(/,/g, "")
  const dot = clean.indexOf(".")
  return {
    prefix,
    num: Number(clean),
    decimals: dot >= 0 ? clean.length - dot - 1 : 0,
    suffix,
  }
}

function format(n: number, decimals: number): string {
  return n.toLocaleString("en-MY", {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  })
}

export default function CountUp({ value, duration = 600, className }: Props) {
  const { prefix, num, decimals, suffix } = splitValue(value)
  const [shown, setShown] = useState<string>(value)
  const fromRef = useRef<number>(0)
  const rafOk = useRef<boolean>(true)

  useEffect(() => {
    if (num === null || !Number.isFinite(num)) {
      setShown(value)
      return
    }

    const reduce =
      typeof window !== "undefined" &&
      window.matchMedia &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches

    if (reduce || duration <= 0) {
      setShown(value)
      fromRef.current = num
      return
    }

    const from = fromRef.current
    const to = num
    if (from === to) {
      setShown(value)
      return
    }

    const started = Date.now()
    // ease-out：前段快、后段收，读起来像「停下来」而不是「弹一下」
    const ease = (p: number) => 1 - Math.pow(1 - p, 3)

    const tick = () => {
      const p = Math.min(1, (Date.now() - started) / duration)
      const current = from + (to - from) * ease(p)
      setShown(`${prefix}${format(current, decimals)}${suffix}`)
      if (p < 1) {
        window.setTimeout(tick, 16)
      } else {
        fromRef.current = to
        setShown(value)
      }
    }
    tick()
    // 值在动画中途又变了：直接以旧终值为起点重新滚（不叠加）
    return () => {
      fromRef.current = to
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value, duration])

  return <span className={className}>{shown}</span>
}
