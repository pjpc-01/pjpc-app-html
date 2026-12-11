import { NextRequest, NextResponse } from 'next/server'
import { requireRoles } from '@/lib/api-auth'
import { pbFetchRaw } from '@/lib/pb-fetch'
import { getAdminToken } from '@/lib/pb-admin-token'

/**
 * 学校期末成绩单（SMK PU1 的 Google Apps Script 查询站）代理，2026-12-11
 *
 * 学校那套是 GAS：?aksi=senarai 拿年级/班级、?aksi=semak 用 班级+IC后4位+名字连续4个字母 验身份、
 * ?aksi=slip 用 token+kunci 取 PDF（base64）。浏览器直连会被 CORS 挡，而且会暴露学校地址，
 * 所以统一从服务端走这一层。
 *
 * 铁律：
 *  - 只做「一次查询」，绝不自动穷举班级 —— 学校那边连续对不上会锁 10 分钟
 *    （"Terlalu banyak percubaan tidak berjaya"），穷举等于把全校锁死。
 *  - 限流：同一个人 8 秒内只能查一次、每小时最多 15 次。
 *  - slip 只认我们自己刚发出去的 token（15 分钟有效），不能拿别人的 token 乱取。
 *  - 我们这边不落库任何 IC / 姓名输入。
 */

const GAS_URL = 'https://script.google.com/macros/s/AKfycbwcKBGAoSxiXJXa6G-6PuIQXvGu5OVzcReg7WFsp-ZpQfuyARVokVFsuK3MBXISFKWtlQ/exec'
const UA = { 'User-Agent': 'Mozilla/5.0 (PJPC portal)' }

let classesCache: { at: number; data: any } | null = null
const hits = new Map<string, { last: number; hour: number; hourStart: number }>()
const issued = new Map<string, { at: number; who: string }>()

async function gas(params: Record<string, string>) {
  const url = `${GAS_URL}?${new URLSearchParams(params).toString()}`
  const r = await fetch(url, { cache: 'no-store', headers: UA })
  if (!r.ok) throw new Error(`学校系统 HTTP ${r.status}`)
  return r.json()
}

/** IC（130605-10-1695）→ 后 4 位数字 */
function ic4Of(nric: string): string {
  const digits = String(nric || '').replace(/\D/g, '')
  return digits.slice(-4)
}

/**
 * 从英文名里找连续 4 个字母（学校明说别用 MUHAMMAD / BINTI / NUR 这类常见词）
 * 名字里没有 4 个字母的单词（NG YI FEI）就把所有字母连起来取前 4 个（NGYI）——
 * 学校那边认的是「名字里连续 4 个字母」，跨空格也算。
 */
function nameHintOf(name: string): string {
  const latin = String(name || '').replace(/[^A-Za-z\s]/g, ' ').toUpperCase()
  const tokens = latin.split(/\s+/).filter(Boolean)
  const bad = ['MUHAM', 'BINTI', 'BIN', 'NUR']
  for (const tk of tokens) {
    if (tk.length < 4) continue
    if (bad.some((b) => tk.startsWith(b))) continue
    return tk.slice(0, 4)
  }
  const joined = tokens.join('')
  return joined.slice(0, 4)
}

/** "F1 Jasmine" / "1 JASMINE" / "Form 1 Jasmine" → 学校那边的班级名 "1 JASMINE"（对不上就空） */
function kelasGuess(classNames: string[], className: string, grade: string): { form?: string; kelas?: string } {
  const raw = String(className || '').toUpperCase().replace(/^F(ORM)?\s*/i, '').trim()
  const digits = raw.match(/(\d)/)
  const formNo = digits ? digits[1] : String(grade || '').match(/(\d)/)?.[1] || ''
  if (!formNo) return {}
  const tail = raw.replace(/^\d\s*/, '').trim()
  const want = tail ? `${formNo} ${tail}` : ''
  const hit = classNames.find((k) => k.toUpperCase() === want)
  return hit ? { form: formNo, kelas: hit } : { form: formNo }
}

export async function GET(request: NextRequest) {
  const gate = await requireRoles(request, ['parent', 'student', 'admin', 'teacher', 'office_admin'])
  if ('error' in gate) return gate.error

  const { searchParams } = new URL(request.url)
  const action = searchParams.get('action') || 'classes'
  const who = gate.session.id

  try {
    if (action === 'classes') {
      if (classesCache && Date.now() - classesCache.at < 6 * 3600_000) {
        return NextResponse.json({ success: true, ...classesCache.data, cached: true })
      }
      const d = await gas({ aksi: 'senarai' })
      if (!d?.ok) return NextResponse.json({ success: false, error: d?.mesej || '学校系统没有回班级清单' }, { status: 502 })
      classesCache = { at: Date.now(), data: d }
      return NextResponse.json({ success: true, ...d })
    }

    if (action === 'prefill') {
      const sid = String(searchParams.get('studentId') || '') || String(gate.session.studentId || '')
      if (!sid) return NextResponse.json({ success: true, prefill: null })
      const token = await getAdminToken()
      const r = await pbFetchRaw(
        `/api/collections/students/records/${encodeURIComponent(sid)}?fields=id,name,nric,grade,class_name,is_peralihan`,
        { token },
      )
      if (!r.ok) return NextResponse.json({ success: true, prefill: null })
      const s: any = await r.json()
      let classes: any[] = classesCache?.data?.tingkatan || []
      if (!classes.length) {
        const d = await gas({ aksi: 'senarai' })
        if (d?.ok) { classesCache = { at: Date.now(), data: d }; classes = d.tingkatan || [] }
      }
      const flat = classes.reduce((a: string[], g: any) => a.concat(g.kelas || []), [])
      const guess = kelasGuess(flat, s.class_name || '', s.grade || '')
      return NextResponse.json({
        success: true,
        prefill: {
          studentName: s.name || '',
          ic4: ic4Of(s.nric),
          nama: nameHintOf(s.name || ''),
          form: guess.form || '',
          kelas: guess.kelas || '',
          hasNric: !!String(s.nric || '').trim(),
        },
      })
    }

    if (action === 'check') {
      const kelas = String(searchParams.get('kelas') || '').trim()
      const ic4 = String(searchParams.get('ic4') || '').replace(/\D/g, '').slice(0, 4)
      const nama = String(searchParams.get('nama') || '').replace(/[^A-Za-z]/g, '').toUpperCase().slice(0, 30)
      if (!kelas) return NextResponse.json({ success: false, error: '先选班级' }, { status: 400 })
      if (ic4.length !== 4) return NextResponse.json({ success: false, error: 'IC 后 4 位要 4 个数字' }, { status: 400 })
      if (nama.length < 4) return NextResponse.json({ success: false, error: '名字至少要 4 个连续字母' }, { status: 400 })

      const now = Date.now()
      const h = hits.get(who) || { last: 0, hour: 0, hourStart: now }
      if (now - h.last < 8000) {
        return NextResponse.json({ success: false, error: '刚查过一次，等几秒再试（学校系统会锁）' }, { status: 429 })
      }
      if (now - h.hourStart > 3600_000) { h.hour = 0; h.hourStart = now }
      if (h.hour >= 15) {
        return NextResponse.json({ success: false, error: '这个小时查太多次了，过一会儿再试' }, { status: 429 })
      }
      hits.set(who, { last: now, hour: h.hour + 1, hourStart: h.hourStart })

      const d = await gas({ aksi: 'semak', kelas, ic4, nama })
      if (!d?.ok) {
        const msg = String(d?.mesej || '对不上')
        return NextResponse.json({ success: false, error: msg, locked: /Terlalu banyak/i.test(msg) }, { status: 200 })
      }
      if (d.token) issued.set(String(d.token), { at: now, who })
      return NextResponse.json({ success: true, token: d.token || '', slip: d.slip || [] })
    }

    if (action === 'slip') {
      const token = String(searchParams.get('token') || '')
      const kunci = String(searchParams.get('kunci') || '')
      const rec = issued.get(token)
      if (!token || !kunci) return NextResponse.json({ success: false, error: '缺少参数' }, { status: 400 })
      if (!rec || rec.who !== who || Date.now() - rec.at > 15 * 60_000) {
        return NextResponse.json({ success: false, error: '查询已过期，请重新查一次' }, { status: 403 })
      }
      const d = await gas({ aksi: 'slip', token, kunci })
      if (!d?.ok) return NextResponse.json({ success: false, error: d?.mesej || '取不到成绩单' }, { status: 502 })
      return NextResponse.json({ success: true, data: d.data, jenis: d.jenis || 'application/pdf', namaFail: d.namaFail || 'slip.pdf' })
    }

    return NextResponse.json({ success: false, error: '未知操作' }, { status: 400 })
  } catch (e: any) {
    return NextResponse.json({ success: false, error: e?.message || '学校系统连不上' }, { status: 502 })
  }
}
