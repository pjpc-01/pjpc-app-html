/**
 * 银行月结单 → 交易行（2026-12-19）
 *
 * 从 PB 取回 bank_statements 记录和文件 → 调 scripts/parse-bank-statement.py
 * （PDF 文字层用 pymupdf；扫描版用 RapidOCR，venv 在 /home/pjpc/ocr-venv）
 * → 把 transactions JSON 写回记录，parse_error 记失败原因。
 *
 * 只被 /api/finance/bank-statements（上传后自动读）和 .../parse（重新读取）调用。
 */
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { randomUUID } from 'node:crypto'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { getAdminToken } from './pb-admin-token'
import { pbFetchRaw } from './pb-fetch'

export type BankTransaction = {
  date: string
  description: string
  amount: number
  direction: 'in' | 'out'
  balance: number | null
  category: string
}

export type ParseResult = {
  transactions: BankTransaction[]
  parse_error: string
  engine?: string
  pages?: number
  ms?: number
}

const execFileAsync = promisify(execFile)
const OCR_PYTHON = process.env.OCR_PYTHON || '/home/pjpc/ocr-venv/bin/python'
const SCRIPT = path.join(process.cwd(), 'scripts', 'parse-bank-statement.py')

/** 普通文件扩展名：PB 存的文件名是 {随机}.{ext}，直接拿后缀用 */
function extOf(name: string) {
  const m = /\.([a-z0-9]+)$/i.exec(name || '')
  return (m ? m[1] : 'pdf').toLowerCase()
}

export async function parseBankStatementRecord(id: string): Promise<ParseResult> {
  let existing: BankTransaction[] = []
  const token = await getAdminToken()
  const recRes = await pbFetchRaw(`/api/collections/bank_statements/records/${encodeURIComponent(id)}`, { token })
  if (!recRes.ok) throw new Error(`找不到这份月结单（HTTP ${recRes.status}）`)
  const rec: any = await recRes.json()
  existing = Array.isArray(rec.transactions) ? rec.transactions : []
  const month = String(rec.month || '')
  const fileName = String(rec.file || '')
  if (!fileName) throw new Error('这份月结单没有文件')

  const fileRes = await pbFetchRaw(
    `/api/files/bank_statements/${encodeURIComponent(id)}/${encodeURIComponent(fileName)}`,
    { token, timeoutMs: 60_000 }
  )
  if (!fileRes.ok) throw new Error(`取月结单文件失败（HTTP ${fileRes.status}）`)
  const buf = Buffer.from(await fileRes.arrayBuffer())

  const tmp = path.join(os.tmpdir(), `pjpc-stmt-${randomUUID()}.${extOf(fileName)}`)
  try {
    await fs.writeFile(tmp, buf)
    const { stdout } = await execFileAsync(OCR_PYTHON, [SCRIPT, tmp, '--month', month], {
      timeout: 150_000,
      maxBuffer: 20 * 1024 * 1024,
    })
    const last = String(stdout || '').trim().split('\n').pop() || '{}'
    const data: any = JSON.parse(last)
    if (!data?.ok) throw new Error(String(data?.error || '读取失败'))
    const transactions: BankTransaction[] = Array.isArray(data.transactions) ? data.transactions : []
    const notice = String(data.notice || '')
    await pbFetchRaw(`/api/collections/bank_statements/records/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      token,
      body: { transactions, parse_error: notice },
    })
    return {
      transactions,
      parse_error: notice,
      engine: String(data.engine || ''),
      pages: Number(data.pages || 1),
      ms: Number(data.ms || 0),
    }
  } catch (e: any) {
    const msg = String(e?.message || e).slice(0, 400)
    // 记下失败原因，前端能显示并让人点「重新读取」
    await pbFetchRaw(`/api/collections/bank_statements/records/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      token,
      body: { parse_error: msg },
    }).catch(() => {})
    return { transactions: existing, parse_error: msg || '读取失败' }
  } finally {
    await fs.unlink(tmp).catch(() => {})
  }
}
