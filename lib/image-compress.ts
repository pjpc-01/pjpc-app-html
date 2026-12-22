/**
 * 浏览器端图片压缩（头像等上传用）。
 * 老板 2026-12-22：上传图片时写不能大于 2MB → 改成「超过 2MB 也可以选，前端自动压到 2MB 以内再上传」。
 *
 * 只压超过 maxBytes 的图；小图原样返回（不损失质量）。
 * 大幅图先缩到 maxDim 以内（默认 1200px），再逐步降 JPEG 质量 / 尺寸，直到 <= maxBytes。
 * 透明 PNG 会先铺白底再转 JPEG，避免透明区变黑。
 */
export async function compressImageToMaxBytes(
  file: File,
  maxBytes = 2 * 1024 * 1024,
  options: { maxDim?: number; quality?: number } = {}
): Promise<File> {
  if (file.size <= maxBytes) return file

  const maxDim = options.maxDim ?? 1200
  const quality = options.quality ?? 0.86

  const url = URL.createObjectURL(file)
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const image = new Image()
      image.onload = () => resolve(image)
      image.onerror = () => reject(new Error("无法读取图片"))
      image.src = url
    })

    let width = img.naturalWidth || img.width
    let height = img.naturalHeight || img.height
    if (!width || !height) throw new Error("无法读取图片尺寸")

    const scale = Math.min(1, maxDim / Math.max(width, height))
    if (scale < 1) {
      width = Math.max(1, Math.round(width * scale))
      height = Math.max(1, Math.round(height * scale))
    }

    const makeBlob = (w: number, h: number, q: number) =>
      new Promise<Blob | null>((resolve) => {
        const canvas = document.createElement("canvas")
        canvas.width = w
        canvas.height = h
        const ctx = canvas.getContext("2d")
        if (!ctx) { resolve(null); return }
        ctx.fillStyle = "#ffffff"
        ctx.fillRect(0, 0, w, h)
        ctx.drawImage(img, 0, 0, w, h)
        canvas.toBlob((b) => resolve(b), "image/jpeg", q)
      })

    let blob: Blob | null = null
    let attemptW = width
    let attemptH = height
    let attemptQ = quality

    // 最多 10 轮：先降质量，再缩尺寸，保证最终 <= maxBytes
    for (let i = 0; i < 10; i++) {
      blob = await makeBlob(attemptW, attemptH, attemptQ)
      if (blob && blob.size <= maxBytes) break
      if (attemptQ > 0.55) {
        attemptQ = Math.max(0.55, attemptQ - 0.08)
      } else {
        attemptW = Math.max(1, Math.round(attemptW * 0.8))
        attemptH = Math.max(1, Math.round(attemptH * 0.8))
      }
    }

    if (!blob || blob.size > maxBytes) {
      throw new Error("图片压缩后仍然超过大小限制")
    }

    const name = file.name.replace(/\.[^.]+$/, "") + ".jpg"
    return new File([blob], name, { type: "image/jpeg", lastModified: Date.now() })
  } finally {
    URL.revokeObjectURL(url)
  }
}
