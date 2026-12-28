"use client"

import { useEffect, useState } from "react"

/**
 * 聊天照片：接口要 Authorization，<img src> 不会带 token，直接放会 401 变空图。
 * 这里用 fetch + blob() 拿图，再用 object URL 渲染；卸载时释放。
 */
export default function AuthImage({
  src,
  alt = "",
  className = "",
}: {
  src: string
  alt?: string
  className?: string
}) {
  const [url, setUrl] = useState("")

  useEffect(() => {
    let alive = true
    let objectUrl = ""
    ;(async () => {
      try {
        let token = ""
        try {
          const raw = localStorage.getItem("pocketbase_auth")
          token = raw ? String(JSON.parse(raw)?.token || "") : ""
        } catch { /* ignore */ }
        const res = await fetch(src, {
          headers: token ? { Authorization: `Bearer ${token}` } : {},
          cache: "no-store",
        })
        if (!res.ok) return
        const blob = await res.blob()
        if (!alive) return
        objectUrl = URL.createObjectURL(blob)
        setUrl(objectUrl)
      } catch { /* 拿不到就显示占位 */ }
    })()
    return () => {
      alive = false
      if (objectUrl) URL.revokeObjectURL(objectUrl)
    }
  }, [src])

  if (!url) return <div className={`${className} animate-pulse bg-slate-100`} aria-hidden="true" />
  return <img src={url} alt={alt} className={className} />
}
