import { NextRequest, NextResponse } from 'next/server'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { randomUUID } from 'node:crypto'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { requireRoles } from '@/lib/api-auth'

/**
 * 收据 OCR 预填（2026-12-19）
 *
 * POST multipart: file（JPG / PNG / WebP / PDF，≤20MB）
 * → 本地 RapidOCR（/home/pjpc/ocr-venv）+ scripts/ocr-receipt.py
 * → 回 { fields: { date, amount, vendor, category }, engine, ms }
 *
 * 只识别不写库。会计在前端核对/修改后才点「确认添加」。
 */

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 120

const ROLES = ['admin', 'office_admin']
const MAX_MB = 20
const ALLOWED = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf']

const execFileAsync = promisify(execFile)
const OCR_PYTHON = process.env.OCR_PYTHON || '/home/pjpc/ocr-venv/bin/python'
const SCRIPT = path.join(process.cwd(), 'scripts', 'ocr-receipt.py')

export async function POST(request: NextRequest) {
  const gate = await requireRoles(request, ROLES)
  if ('error' in gate) return gate.error

  const form = await request.formData().catch(() => null)
  if (!form) return NextResponse.json({ success: false, error: '请求格式不对' }, { status: 400 })
  const file = form.get('file')
  if (!(file instanceof File)) return NextResponse.json({ success: false, error: '要选一个收据文件' }, { status: 400 })
  if (file.size > MAX_MB * 1024 * 1024) {
    return NextResponse.json({ success: false, error: `文件太大（最大 ${MAX_MB}MB）` }, { status: 400 })
  }
  const type = String(file.type || '')
  if (!ALLOWED.includes(type)) {
    return NextResponse.json({ success: false, error: '只收 JPG / PNG / WebP / PDF' }, { status: 400 })
  }

  const ext = type === 'application/pdf' ? 'pdf' : type === 'image/png' ? 'png' : type === 'image/webp' ? 'webp' : 'jpg'
  const tmp = path.join(os.tmpdir(), `pjpc-ocr-${randomUUID()}.${ext}`)
  try {
    await fs.writeFile(tmp, Buffer.from(await file.arrayBuffer()))
    const { stdout } = await execFileAsync(OCR_PYTHON, [SCRIPT, tmp], {
      timeout: 100_000,
      maxBuffer: 8 * 1024 * 1024,
    })
    let data: any = null
    try {
      data = JSON.parse(String(stdout || '').trim().split('\n').pop() || '{}')
    } catch {
      data = null
    }
    if (!data?.ok) {
      return NextResponse.json(
        { success: false, error: String(data?.error || '识别失败，可手动填写') },
        { status: 500 }
      )
    }
    return NextResponse.json({
      success: true,
      fields: data.fields || {},
      engine: data.engine || '',
      pages: data.pages || 1,
      ms: data.ms || 0,
    })
  } catch (e: any) {
    const msg = String(e?.message || e)
    return NextResponse.json(
      { success: false, error: msg.includes('ETIMEDOUT') || msg.includes('killed') ? '识别超时，可手动填写' : '识别失败，可手动填写' },
      { status: 500 }
    )
  } finally {
    fs.unlink(tmp).catch(() => {})
  }
}
