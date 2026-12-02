#!/usr/bin/env node
/**
 * 交付前自检：把生成的 PDF 抽成文字，按「机器能查的」逐条核对，过不了就不交付。
 *
 * 为什么要有它：发票 / 收据 / 学生报告 / 薪资单这类东西，出错了不是难看，
 * 是钱错了或者家长拿着错数来问。以前全靠人眼扫一遍，扫漏一次就是一次事故。
 * 这里只查确定性的事（占位符、必填文本、页数、数字对不上），判断类的不在这里做。
 *
 * 用法：
 *   node scripts/review-pdf.mjs 文件.pdf
 *   node scripts/review-pdf.mjs 文件.pdf --expect "INV-202612-131" --expect "4,292.50"
 *   node scripts/review-pdf.mjs 文件.pdf --min-pages 1 --json
 *
 * 退出码：0 = 通过，1 = 有问题（stdout 会列出具体哪条没过）
 */

import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'

const PLACEHOLDER_PATTERNS = [
  { re: /\bundefined\b/, label: '出现 undefined' },
  { re: /\bNaN\b/, label: '出现 NaN（数字算错）' },
  { re: /Invalid Date/i, label: '出现 Invalid Date（日期没解析）' },
  { re: /\bnull\b/, label: '出现 null' },
  { re: /\{\{.*?\}\}/, label: '出现未替换的模板占位符 {{ }}' },
  { re: /\$\{.*?\}/, label: '出现未替换的模板占位符 ${ }' },
]

function parseArgs(argv) {
  const out = { file: null, expect: [], minPages: 1, json: false }
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]
    if (a === '--expect') out.expect.push(argv[++i])
    else if (a === '--min-pages') out.minPages = Number(argv[++i] || 1)
    else if (a === '--json') out.json = true
    else if (!a.startsWith('--')) out.file = a
  }
  return out
}

async function extractText(path) {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs')
  const data = new Uint8Array(await readFile(path))
  const doc = await pdfjs.getDocument({ data, useSystemFonts: true }).promise
  const pages = []
  for (let p = 1; p <= doc.numPages; p++) {
    const page = await doc.getPage(p)
    const content = await page.getTextContent()
    pages.push(content.items.map((i) => ('str' in i ? i.str : '')).join(' '))
  }
  return { numPages: doc.numPages, text: pages.join('\n'), pages }
}

const args = parseArgs(process.argv.slice(2))
if (!args.file) {
  console.error('用法：node scripts/review-pdf.mjs 文件.pdf [--expect 文本] [--min-pages N] [--json]')
  process.exit(2)
}

const path = resolve(args.file)
const problems = []
const passes = []

let extracted
try {
  extracted = await extractText(path)
} catch (e) {
  console.error(`读不了这个 PDF：${e?.message || e}`)
  process.exit(1)
}

// 1) 页数
if (extracted.numPages < args.minPages) {
  problems.push(`页数 ${extracted.numPages}，少于要求的 ${args.minPages}`)
} else {
  passes.push(`页数 ${extracted.numPages}`)
}

// 2) 有文字层（矢量/可搜索，不是整页截图）
const compact = extracted.text.replace(/\s+/g, '')
if (compact.length < 40) {
  problems.push(`文字层只有 ${compact.length} 个字符 —— 可能是整页截图贴图，家长复制不了也搜不了`)
} else {
  passes.push(`文字层 ${compact.length} 字符`)
}

// 3) 占位符 / 计算失败痕迹
for (const { re, label } of PLACEHOLDER_PATTERNS) {
  if (re.test(extracted.text)) problems.push(label)
}
if (!problems.some((p) => p.startsWith('出现'))) passes.push('无占位符与计算失败痕迹')

// 4) 必填文本（票号、金额、学生名…）
for (const needle of args.expect) {
  const hit = extracted.text.includes(needle) || compact.includes(String(needle).replace(/\s+/g, ''))
  if (hit) passes.push(`含「${needle}」`)
  else problems.push(`缺「${needle}」`)
}

const ok = problems.length === 0
if (args.json) {
  console.log(JSON.stringify({ ok, file: path, numPages: extracted.numPages, problems, passes }, null, 2))
} else {
  console.log(`${ok ? '通过' : '不通过'}  ${path}（${extracted.numPages} 页）`)
  for (const p of passes) console.log(`  ok   ${p}`)
  for (const p of problems) console.log(`  问题 ${p}`)
  if (!ok) console.log('  → 不要交付，先修内容再重出')
}
process.exit(ok ? 0 : 1)
