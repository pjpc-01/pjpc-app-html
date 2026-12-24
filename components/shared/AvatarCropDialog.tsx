"use client"

import { useCallback, useEffect, useRef, useState } from "react"
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"
import { Minus, Plus, RotateCcw } from "lucide-react"
import { useLanguage } from "@/contexts/language-context"

const CROP_PX = 280
const MIN_ZOOM = 1
const MAX_ZOOM = 3

type Props = {
  file: File | null
  open: boolean
  onClose: () => void
  onConfirm: (file: File) => void
  outputSize?: number
}

function clamp(v: number, min: number, max: number) {
  return Math.min(max, Math.max(min, v))
}

/**
 * 头像裁剪 / 调位置弹窗：上传后拖动图片 + 滑块缩放，可以选想要的裁切位置。
 * 老板 2026-12-22：「上传后不能调整位置显示吗」→ 头像上传都走这个弹窗。
 */
export default function AvatarCropDialog({ file, open, onClose, onConfirm, outputSize = 512 }: Props) {
  const { t } = useLanguage()
  const [url, setUrl] = useState("")
  const [imgW, setImgW] = useState(0)
  const [imgH, setImgH] = useState(0)
  const [zoom, setZoom] = useState(1)
  const [pos, setPos] = useState({ x: 0, y: 0 })
  const [dragging, setDragging] = useState(false)
  const [busy, setBusy] = useState(false)
  const dragRef = useRef({ startX: 0, startY: 0, originX: 0, originY: 0 })

  useEffect(() => {
    if (!open || !file) return
    const objectUrl = URL.createObjectURL(file)
    setUrl(objectUrl)
    setImgW(0)
    setImgH(0)
    setZoom(1)
    setPos({ x: 0, y: 0 })
    const image = new Image()
    image.onload = () => {
      setImgW(image.naturalWidth || image.width || 1)
      setImgH(image.naturalHeight || image.height || 1)
    }
    image.src = objectUrl
    return () => URL.revokeObjectURL(objectUrl)
  }, [file, open])

  const baseScale = imgW && imgH ? Math.max(CROP_PX / imgW, CROP_PX / imgH) : 1
  const scale = baseScale * zoom
  const displayW = imgW * scale
  const displayH = imgH * scale
  const maxOffsetX = Math.max(0, (displayW - CROP_PX) / 2)
  const maxOffsetY = Math.max(0, (displayH - CROP_PX) / 2)

  const clampPos = useCallback((x: number, y: number, z = zoom) => {
    const s = baseScale * z
    const dw = imgW * s
    const dh = imgH * s
    const mx = Math.max(0, (dw - CROP_PX) / 2)
    const my = Math.max(0, (dh - CROP_PX) / 2)
    return { x: clamp(x, -mx, mx), y: clamp(y, -my, my) }
  }, [baseScale, imgW, imgH, zoom])

  const changeZoom = (next: number) => {
    const z = clamp(next, MIN_ZOOM, MAX_ZOOM)
    setZoom(z)
    setPos((p) => clampPos(p.x, p.y, z))
  }

  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!imgW || !imgH) return
    e.currentTarget.setPointerCapture(e.pointerId)
    setDragging(true)
    dragRef.current = { startX: e.clientX, startY: e.clientY, originX: pos.x, originY: pos.y }
  }

  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragging || !imgW || !imgH) return
    const dx = e.clientX - dragRef.current.startX
    const dy = e.clientY - dragRef.current.startY
    setPos(clampPos(dragRef.current.originX + dx, dragRef.current.originY + dy))
  }

  const onPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId)
    setDragging(false)
  }

  const reset = () => {
    setZoom(1)
    setPos({ x: 0, y: 0 })
  }

  const confirm = async () => {
    if (!file || !imgW || !imgH) return
    setBusy(true)
    try {
      const image = await new Promise<HTMLImageElement>((resolve, reject) => {
        const im = new Image()
        im.onload = () => resolve(im)
        im.onerror = () => reject(new Error("image"))
        im.src = url
      })
      const s = baseScale * zoom
      // 图片左上角在裁剪框坐标系里的位置
      const imageLeft = (CROP_PX - imgW * s) / 2 + pos.x
      const imageTop = (CROP_PX - imgH * s) / 2 + pos.y
      const sx = (0 - imageLeft) / s
      const sy = (0 - imageTop) / s
      const sourceSize = CROP_PX / s

      const canvas = document.createElement("canvas")
      canvas.width = outputSize
      canvas.height = outputSize
      const ctx = canvas.getContext("2d")
      if (!ctx) throw new Error("canvas")
      ctx.fillStyle = "#ffffff"
      ctx.fillRect(0, 0, outputSize, outputSize)
      ctx.drawImage(image, sx, sy, sourceSize, sourceSize, 0, 0, outputSize, outputSize)

      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob((b) => resolve(b), "image/jpeg", 0.88))
      if (!blob) throw new Error("blob")
      const name = (file.name.replace(/\.[^.]+$/, "") || "avatar") + ".jpg"
      onConfirm(new File([blob], name, { type: "image/jpeg", lastModified: Date.now() }))
    } catch {
      // 理论上不会失败；失败就保持弹窗让用户再试
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={(v) => { if (!v) onClose() }}>
      <DialogContent className="z-[1200] max-w-[340px] rounded-2xl p-4">
        <DialogHeader>
          <DialogTitle className="text-[15px]">{t("调整头像")}</DialogTitle>
        </DialogHeader>

        <div className="mt-1 flex justify-center">
          <div
            className="relative h-[280px] w-[280px] cursor-grab overflow-hidden rounded-full bg-neutral-900 touch-none select-none active:cursor-grabbing"
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
            onPointerCancel={onPointerUp}
          >
            {url && imgW > 0 && (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={url}
                alt=""
                draggable={false}
                className="pointer-events-none absolute left-1/2 top-1/2 max-w-none"
                style={{
                  width: displayW,
                  height: displayH,
                  transform: `translate(calc(-50% + ${pos.x}px), calc(-50% + ${pos.y}px))`,
                }}
              />
            )}
            <div className="pointer-events-none absolute inset-0 rounded-full ring-2 ring-white/70" />
          </div>
        </div>

        <p className="mt-2 text-center text-[12px] text-neutral-500">{t("拖动图片调整位置，用滑块缩放")}</p>

        <div className="mt-3 flex items-center gap-2">
          <button
            type="button"
            onClick={() => changeZoom(zoom - 0.1)}
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-neutral-100 text-neutral-700"
            aria-label={t("缩小")}
          >
            <Minus className="h-4 w-4" />
          </button>
          <input
            type="range"
            min={MIN_ZOOM}
            max={MAX_ZOOM}
            step={0.01}
            value={zoom}
            onChange={(e) => changeZoom(Number(e.target.value))}
            className="h-2 w-full accent-neutral-900"
            aria-label={t("缩放")}
          />
          <button
            type="button"
            onClick={() => changeZoom(zoom + 0.1)}
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-neutral-100 text-neutral-700"
            aria-label={t("放大")}
          >
            <Plus className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={reset}
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-neutral-100 text-neutral-700"
            aria-label={t("重置位置")}
          >
            <RotateCcw className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-4 flex gap-2">
          <Button type="button" variant="outline" className="h-10 flex-1" onClick={onClose} disabled={busy}>
            {t("取消")}
          </Button>
          <Button type="button" className="h-10 flex-[2]" onClick={() => { void confirm() }} disabled={busy || !imgW}>
            {busy ? t("处理中...") : t("确认使用")}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}
