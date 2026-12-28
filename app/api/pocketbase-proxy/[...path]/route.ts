import { roleHas } from '@/lib/role-perms'
import { getAdminTokenOrNull } from '@/lib/pb-admin-token'
import { rateLimit, clientIp } from '@/lib/rate-limit'
import { NextRequest, NextResponse } from 'next/server'
import { getParentScope } from '@/lib/parent-scope'
import { pbEsc } from '@/lib/pb-filter'

const POCKETBASE_URL = 'http://127.0.0.1:8090'

// 管理员 token 统一走 lib/pb-admin-token（凭据只在那里读；失败返回 null，不抛）
// Auth endpoints that must NOT be overridden with admin token
const AUTH_ENDPOINTS = [
  '/api/collections/users/auth-with-password',
  '/api/collections/users/auth-refresh',
  '/api/collections/users/request-password-reset',
  '/api/collections/users/confirm-password-reset',
  '/api/collections/users/request-verification',
  '/api/collections/users/confirm-verification',
  '/api/collections/users/request-email-change',
  '/api/collections/users/confirm-email-change',
  '/api/collections/_superusers/auth-with-password',
  '/api/collections/_superusers/auth-refresh',
]

function isAuthEndpoint(path: string): boolean {
  return AUTH_ENDPOINTS.some(ep => path.endsWith(ep) || path.includes(ep))
}

// ─── 守门：谁在调、能碰什么 ─────────────────────────────────────────────
// 原来所有请求都套 superuser token → 不带任何登录就能读工资表/学生/发票（公网实测 200）。
// 现在：除登录类接口与图片文件外，一律要求有效登录，并按角色挡敏感集合。
type Session = { id: string; role: string; studentId?: string; name?: string ; teacherId?: string; email?: string } | null
const sessionCache = new Map<string, { s: Session; exp: number }>()

async function getSession(request: NextRequest): Promise<Session> {
  const auth = request.headers.get('Authorization') || ''
  // PocketBase JS SDK 发的是裸 token（没有 "Bearer " 前缀），两种都认
  const m = auth.match(/^\s*(?:Bearer\s+)?(\S+)\s*$/i)
  if (!m) return null
  const token = m[1].trim()
  const hit = sessionCache.get(token)
  if (hit && Date.now() < hit.exp) return hit.s
  // token → 会话 的缓存没有自然淘汰，长跑几个月会一直涨；超过 2000 条就整体清一次
  if (sessionCache.size > 2000) sessionCache.clear()
  try {
    const r = await fetch(`${POCKETBASE_URL}/api/collections/users/auth-refresh`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
    })
    if (!r.ok) {
      sessionCache.set(token, { s: null, exp: Date.now() + 30_000 })
      return null
    }
    const d = await r.json()
    const s: Session = {
      id: d?.record?.id || '',
      role: String(d?.record?.role || ''),
      studentId: d?.record?.student_id || '',
      teacherId: d?.record?.teacher_id || '',
      name: String(d?.record?.name || d?.record?.username || d?.record?.email || ''),
      email: String(d?.record?.email || ''),
    }
    sessionCache.set(token, { s, exp: Date.now() + 60_000 })
    return s
  } catch { return null }
}

/**
 * 写一条代理层审计：补齐「谁改的」。
 *
 * 为什么在代理写：PB 0.39.6 的 pb_hooks 拿不到请求头，钩子里只能记「改了什么」，
 * 记不到人。代理这层既有登录态（id/姓名/角色），又有 IP 和 UA。
 * action 用 `proxy:<method>:<collection>` 前缀，跟钩子自己写的行区分开。
 */
async function writeProxyAudit(opts: {
  method: string
  collection: string
  recordId: string
  actor: { id: string; name: string; role: string }
  request: NextRequest
  changes?: Record<string, { from: any; to: any }>
  before?: any
}) {
  try {
    const tok = await getAdminTokenOrNull()
    if (!tok) return
    const { method, collection, recordId, actor, request, changes, before } = opts
    const verb = method === 'POST' ? 'create' : method === 'PATCH' ? 'update' : 'delete'
    const ip = String(request.headers.get('x-forwarded-for') || request.headers.get('x-real-ip') || '')
      .split(',')[0].trim().slice(0, 60)
    const who = actor.name || actor.id || '未知'
    await fetch(`${POCKETBASE_URL}/api/collections/audit_logs/records`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tok}` },
      body: JSON.stringify({
        action: `${verb}:${collection}`,
        description: changes
          ? `${collection} #${recordId || '-'} | ${method} | ${who} | ${JSON.stringify(changes).slice(0, 800)}`
          : `${collection} #${recordId || '-'} | ${method} | ${who}`,
        user_id: actor.id || '',
        user_name: actor.name || '',
        ip_address: ip,
        user_agent: String(request.headers.get('user-agent') || '').slice(0, 300),
        metadata: JSON.stringify({
          collection, record_id: recordId, action: verb, method, role: actor.role, via: 'proxy',
          ...(changes ? { changes } : {}),
          ...(before ? { snapshot: before } : {}),
        }),
      }),
    })
  } catch { /* 记日志失败不影响业务 */ }
}

/**
 * 钩子（pb_hooks/main.pb.js）是审计的**唯一写入者** —— 它覆盖所有写操作，
 * 包括服务端 API 直接写 PB 的那些（那些根本不经过代理）。但它拿不到请求头，
 * 记不到「谁」。所以代理在写成功后，把刚才钩子写的那条补上操作人/IP/UA，
 * 而不是再插一条新的 —— 否则同一笔改动两条记录，审计页翻倍、按人筛漏一半。
 *
 * 找不到（还没写完 / 钩子跳过该集合，如 schedules）就自己写一条兜底。
 */
/** pb_hooks/main.pb.js 里排除、不写审计的集合（排班改动由代理这条兜底记录提供） */
const HOOK_SKIPPED = new Set(['schedules', 'audit_logs'])

/** 已经补过操作人的审计行 id，防止同一行被补第二次 */
const PATCHED_AUDIT = new Set<string>()

async function attachActorToAudit(opts: {
  method: string
  collection: string
  recordId: string
  actor: { id: string; name: string; role: string }
  request: NextRequest
  changes?: Record<string, { from: any; to: any }>
  before?: any
}) {
  const verb = opts.method === 'POST' ? 'create' : opts.method === 'PATCH' ? 'update' : 'delete'
  try {
    const tok = await getAdminTokenOrNull()
    if (!tok) return
    const ip = String(opts.request.headers.get('x-forwarded-for') || opts.request.headers.get('x-real-ip') || '')
      .split(',')[0].trim().slice(0, 60)
    const ua = String(opts.request.headers.get('user-agent') || '').slice(0, 300)

    // 钩子根本不审计这些集合（pb_hooks 里排除了），等也没用 → 直接自己写，别拖慢接口
    if (HOOK_SKIPPED.has(opts.collection)) {
      await writeProxyAudit({ ...opts })
      return
    }

    // 钩子是 PB 保存成功后写的，实测 ~90ms 就落库（PB 0.39.6 JSVM）。
    // 2026-11-25：原来等 20×150ms=3 秒，且过滤只认 user_name=""，而钩子实际写「系统内部」
    // → 每次都白等满 3 秒才兜底自己写，一次写接口 4 秒多；学生费用分配保存 135 条 = 10 分钟。
    // 现在：过滤两种都认，最多等 6×120ms=0.7 秒，绝大多数情况 0.1 秒内就命中。
    for (let attempt = 0; attempt < 6; attempt++) {
      try {
        const filter = `action = "${verb}:${opts.collection}" && (user_name = "" || user_name = "系统内部")` +
          (opts.recordId ? ` && description ~ "${opts.recordId}"` : '')
        const url = `${POCKETBASE_URL}/api/collections/audit_logs/records?perPage=10&sort=-created&filter=${encodeURIComponent(filter)}`
        const r = await fetch(url, { headers: { Authorization: `Bearer ${tok}` } })
        if (r.ok) {
          const d = await r.json()
          // 同一条审计只补一次（连续两次改同一条记录时别都补到同一行）
          const row = (d.items || []).find((x: any) => !PATCHED_AUDIT.has(x.id))
          if (row) {
            PATCHED_AUDIT.add(row.id)
            if (PATCHED_AUDIT.size > 500) PATCHED_AUDIT.clear()
            await fetch(`${POCKETBASE_URL}/api/collections/audit_logs/records/${row.id}`, {
              method: 'PATCH',
              headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tok}` },
              body: JSON.stringify({
                user_id: opts.actor.id || '',
                user_name: opts.actor.name || opts.actor.id || '未知',
                ip_address: ip,
                user_agent: ua,
              }),
            })
            return
          }
        }
      } catch { /* 单次失败继续重试 */ }
      await new Promise(res => setTimeout(res, 120))
    }

    // 兜底：钩子没写（例如 schedules 被钩子排除）→ 自己写一条
    await writeProxyAudit({ ...opts })
  } catch { /* 审计失败绝不影响业务 */ }
}

/** 从 /api/collections/<name>/... 取出集合名 */
function collectionOf(pbPath: string): string {
  const m = pbPath.match(/\/api\/collections\/([^/]+)/)
  return m ? m[1] : ''
}

/** 只有 admin 能碰的集合：账号 / 审计 / 工资 / 月结 */
const ADMIN_ONLY = new Set([
  'users', 'audit_logs',
  'teacher_salary_records', 'teacher_salary_structures', 'salary_parameters',
  'monthly_closings',
])

/** 这些角色可以正常用系统（除 ADMIN_ONLY 之外） */
const STAFF_ROLES = new Set(['admin', 'teacher', 'office_admin'])

/**
 * 财务数据：只有这些角色能读。
 * 老师要带课、点名、看学生，但没理由看全中心的发票和收款
 * —— 之前老师账号 GET 是不设防的，能直接读 500 多张发票、300 多笔收款。
 */
const FINANCE_ROLES = new Set(['admin', 'office_admin', 'boss', 'accountant'])
const FINANCE_COLLECTIONS = new Set([
  'invoices', 'payments', 'receipts', 'refunds', 'expenses',
  'student_fees', 'student_credits', 'debts', 'debt_payments',
  'budgets', 'bank_accounts', 'bank_transactions',
  'utility_bills', 'reconciliation_runs', 'fee_packages', 'fee_package_items',
  'salary_parameters', 'teacher_salary_structures',
  'payslip_settings', 'receipt_settings', 'invoice_settings',
])

/**
 * 写操作守门：集合 → 权限 key（跟侧边栏开关同一张 role_permissions 表）。
 * 开关关掉的页面，对应集合也不能直接通过代理写（否则界面挡住、接口还能改）。
 */
const COLLECTION_PERM: Record<string, string> = {
  grades: 'education.grades',
  monthly_test_scores: 'education.monthly_tests',
  courses: 'education.courses',
  schedules: 'education.courses',
  schedule_logs: 'education.courses',
  course_time_slots: 'education.courses',
  student_leave_record: 'education.student_leave',
  contribution_items: 'education.contribution',
  contribution_logs: 'education.contribution',
  contribution_point_logs: 'education.contribution',
  contribution_settings: 'education.contribution',
  reward_items: 'education.contribution',
  reward_redemptions: 'education.contribution',
  item_requests: 'education.contribution',
  student_achievements: 'system.achievements',
  suggestions: 'system.suggestions',
}

/**
 * 学生账号：只读，且【只能看自己】。
 * 集合 → 用来判定「是不是他本人」的字段。
 * 请求里原本的 filter 会被 AND 上这个条件，学生改不掉（服务端拼的）。
 */
const STUDENT_SELF_FIELD: Record<string, string> = {
  students: 'id',
  student_reports: 'studentId',
  // 学生只看自己的成绩（2026-12-12：后台录入的学校成绩 + 安亲班月测）
  grades: 'studentId',
  monthly_test_scores: 'studentId',
  points: 'studentId',
  point_logs: 'student',
  student_attendance: 'student_id',
  exam_targets: 'student_id',
  codex_students: 'student_id',
}
/** 学生可以整表读的（不含个人数据） */
const STUDENT_OPEN_READ = new Set(['courses', 'centers', 'homework', 'report_settings'])

// ─── 家长范围（2026-11-27）──────────────────────────────────────────────
// 家长登录后曾经被 `!STAFF_ROLES.has(role)` 一律 403，整家长门户读不到任何数据。
// 这里给 parent 一条只读通道：先按登录邮箱找到 parents 记录，再经 student_parents
// 找到孩子，所有查询都 AND 上「只属于我孩子」的条件（服务端拼，前端改不掉）。
const PARENT_SCOPE_FIELD: Record<string, string> = {
  students: 'id',
  invoices: 'studentId',
  grades: 'studentId',
  student_reports: 'studentId',
  points: 'studentId',
  monthly_test_scores: 'studentId',
  student_leave_record: 'student_id',
  student_attendance: 'student_id',
}
/** 家长可以整表读的公共数据（课程/中心/活动这类不含个人隐私） */
const PARENT_OPEN_READ = new Set(['courses', 'centers', 'activities', 'report_settings', 'course_time_slots'])

// 家长账号 → 家长资料 → 孩子 → 发票，解析逻辑统一在 lib/parent-scope.ts
// （2026-12-02：以前只按 parents.email 查，而 117 个家长账号里有 75 个是
//  「手机号@parent.pjpc」、parents.email 是空的 → 查不到 → 全部 403。现在带手机号兜底。）

/** 把「属于我孩子」的条件拼进查询串 */
function withScopeFilter(pbPath: string, search: string, expr: string): string {
  const params = new URLSearchParams(search)
  const old = params.get('filter')
  params.set('filter', old ? `(${old}) && (${expr})` : `(${expr})`)
  const q = params.toString()
  return q ? `${pbPath}?${q}` : pbPath
}

/** 把「只看自己」的条件拼进查询串；返回新的 path+query */
function withStudentFilter(pbPath: string, search: string, field: string, sid: string): string {
  const params = new URLSearchParams(search)
  const mine = `${field} = "${sid.replace(/"/g, '')}"`
  const old = params.get('filter')
  params.set('filter', old ? `(${old}) && ${mine}` : mine)
  const q = params.toString()
  return q ? `${pbPath}?${q}` : pbPath
}

/** 老师角色只能碰自己名下的数据（读、改、删都限自己；新建时强制填自己的 id） */
const TEACHER_SELF_FIELD: Record<string, string> = {
  teacher_teaching_reports: 'teacher_id',
  teacher_leave_record: 'teacher_id',
  // 老师可以看自己的工资/工资单，但只能看自己的那几条
  teacher_salary_records: 'teacher_id',
}

async function proxyRequest(method: string, request: NextRequest) {
  let selfScope: { field: string; ownId: string } | null = null
  const url = new URL(request.url)
  const pbPath = url.pathname.replace('/api/pocketbase-proxy', '')
  let targetPath = pbPath
  let targetSearch = method === 'GET' ? url.search : ''

  // 密码登录限流：这是唯一能「试出口令」的入口，按真实来源 IP 挡爆破
  // （PocketBase 自带的限流全是本机来的，开了也没用，还会把内部调用一起限死）
  // auth-refresh 每个请求都会打，绝对不能进这里，否则全站掉线。
  if (method === 'POST' && /^\/api\/collections\/(users|_superusers)\/auth-with-password\/?$/.test(pbPath)) {
    const ik = process.env.PROXY_INTERNAL_KEY || ''
    const internal = !!ik && request.headers.get('x-pjpc-internal') === ik
    if (!internal) {
      // 30 次 / 10 分钟 / 每个来源 IP：
      // 中心所有老师通常共用一个出口 IP，阈值太紧会「一人打错、全办公室登不进」
      // 30 次够 3 个人各错几次，对爆破仍然是 4300 次/天 的硬上限
      const rl = rateLimit(`login:${clientIp(request)}`, 30, 10 * 60 * 1000)
      if (!rl.ok) {
        console.warn('[login-limit] 登录尝试过多:', clientIp(request))
        return NextResponse.json(
          { error: `登录尝试太多，请 ${Math.ceil(rl.retryAfter / 60)} 分钟后再试` },
          { status: 429, headers: { 'Retry-After': String(rl.retryAfter) } },
        )
      }
    }
  }

  const headers: Record<string, string> = {}
  let auditActor: { id: string; name: string; role: string } | null = null
  let body: any // string | ArrayBuffer（multipart 上传要用 arrayBuffer）
  let loginIdentity = ""

  if (!isAuthEndpoint(pbPath)) {
    // ★ 图片文件（<img> 标签不会带 Authorization）放行，其余必须登录
    const isPublicFile = method === 'GET' && pbPath.startsWith('/api/files/')
    // ★ 服务端自己的接口（/api/students 等）内部转发时没有用户 token → 用内部钥匙识别
    const internalKey = process.env.PROXY_INTERNAL_KEY || ''
    const isInternal = !!internalKey && request.headers.get('x-pjpc-internal') === internalKey
    const session = isInternal ? { id: 'internal', role: 'admin' } : await getSession(request)

    if (!session) {
      // ★ 注册：登录页「注册账户」是未登录状态，必须放行 —— 但只能建 users，且角色由服务端强制
      const isSignup = method === 'POST' && /^\/api\/collections\/users\/records\/?$/.test(pbPath)
      if (!isPublicFile && !isSignup) {
        return NextResponse.json({ error: '请先登录' }, { status: 401 })
      }
    } else {
      auditActor = { id: String(session.id || ''), name: String(session.name || ''), role: String(session.role || '') }
      if (isInternal) auditActor.name = '系统内部'
      const col = collectionOf(pbPath)
      // ★ 展示用图片（活动海报 / 相册 / 头像）：登录的家长、学生也要能看。
      //   以前这里按角色拼条件，家长拿 /api/files/activities/... 会直接 403 → 活动列表全是空框。
      const isPublicImage = method === 'GET' && pbPath.startsWith('/api/files/')
      if (isPublicImage) {
        // 放行
      } else if (session.role === 'student') {
        // ★ 学生：只读 + 只看自己（服务端拼条件，前端改不了）
        // 唯一例外：登录成功后前端要把自己的 loginAttempts/lockedUntil 归零（清失败次数），
        // 只允许改这两个字段，改别的一律 403。
        if (method === 'PATCH') {
          const selfUser = (pbPath.match(/^\/api\/collections\/users\/records\/([^/?#]+)\/?$/) || [])[1]
          const rawBody = await request.clone().text().catch(() => '')
          let keys: string[] = []
          try { keys = Object.keys(JSON.parse(rawBody || '{}')) } catch { keys = ['?'] }
          const onlyCounters = keys.length > 0 && keys.every((k) => k === 'loginAttempts' || k === 'lockedUntil')
          if (selfUser && selfUser === String(session.id || '') && onlyCounters) {
            // 放行（下面用超管转发）
          } else {
            return NextResponse.json({ error: '学生账号只能查看' }, { status: 403 })
          }
        } else if (method !== 'GET') {
          return NextResponse.json({ error: '学生账号只能查看' }, { status: 403 })
        }
        const sid = String(session.studentId || '')
        if (!sid) {
          return NextResponse.json({ error: '这个账号还没绑定学生资料，请联系老师' }, { status: 403 })
        }
        // 学生读自己账号资料 / 读页面权限表：只读放行（前端要用来渲染导航）
        const selfRid = (pbPath.match(/\/records\/([^/?#]+)/) || [])[1]
        if (col === 'users' && selfRid && selfRid === String(session.id || '')) {
          // 交给下面用超管转发
        } else if (col === 'role_permissions') {
          // 只读放行
        } else {
        const field = col ? STUDENT_SELF_FIELD[col] : undefined
        const rid = pbPath.match(/\/records\/([^/]+)$/)
        if (field) {
          if (rid) {
            // 单条详情：先确认这条是不是他本人
            const tok = await getAdminTokenOrNull()
            const chk = await fetch(`${POCKETBASE_URL}/api/collections/${col}/records/${rid[1]}`, {
              headers: { Authorization: `Bearer ${tok}` },
            })
            if (!chk.ok) return NextResponse.json({ error: '没有权限访问该数据' }, { status: chk.status === 404 ? 404 : 403 })
            const rec = await chk.json().catch(() => null)
            if (!rec || String(rec[field]) !== sid) {
              return NextResponse.json({ error: '没有权限访问该数据' }, { status: 403 })
            }
          } else {
            targetPath = withStudentFilter(pbPath, targetSearch, field, sid)
            targetSearch = ''
          }
        } else if (!col || !STUDENT_OPEN_READ.has(col)) {
          return NextResponse.json({ error: '没有权限访问该数据' }, { status: 403 })
        }
        }
      } else if (session.role === 'parent') {
        // ★ 家长：只读 + 只看自己的孩子（2026-11-27 新增，之前整段被 403）
        if (method !== 'GET') {
          return NextResponse.json({ error: '家长账号只能查看' }, { status: 403 })
        }
        const selfRid = (pbPath.match(/\/records\/([^/?#]+)/) || [])[1]
        if (col === 'users') {
          // 只允许读自己那条（前端要拿姓名/角色）
          if (!selfRid || selfRid !== String(session.id || '')) {
            const listSelf = pbPath.match(/\/records\/?$/)
            if (!listSelf) return NextResponse.json({ error: '没有权限' }, { status: 403 })
            targetPath = withScopeFilter(pbPath, targetSearch, `id="${String(session.id || '').replace(/"/g, '')}"`)
            targetSearch = ''
          }
        } else if (col === 'role_permissions') {
          // 只读放行（渲染导航用）
        } else {
          const scope = await getParentScope(String(session.email || ''))
          if (!scope) {
            return NextResponse.json({ error: '这个账号还没绑定家长资料，请联系中心' }, { status: 403 })
          }
          if (scope.childIds.length === 0) {
            return NextResponse.json({ error: '这个账号还没关联孩子，请联系中心' }, { status: 403 })
          }
          const childExpr = PARENT_SCOPE_FIELD[col] === 'id'
            ? scope.childIds.map((id) => `id="${id}"`).join('||')
            : scope.childIds.map((id) => `${PARENT_SCOPE_FIELD[col]}="${id}"`).join('||')

          if (col === 'parents') {
            // 只有自己那条家长资料
            if (selfRid) {
              if (selfRid !== scope.parentId) return NextResponse.json({ error: '没有权限访问该数据' }, { status: 403 })
            } else {
              targetPath = withScopeFilter(pbPath, targetSearch, `id="${scope.parentId}"`)
              targetSearch = ''
            }
          } else if (col === 'student_parents') {
            targetPath = withScopeFilter(pbPath, targetSearch, `parentId="${scope.parentId}"`)
            targetSearch = ''
          } else if (col === 'payments' || col === 'receipts') {
            // 收款/收据没有 studentId，只能按「我孩子的发票」限定
            if (scope.invoiceIds.length === 0) {
              return NextResponse.json({ items: [], totalItems: 0, page: 1, perPage: 50, totalPages: 0 })
            }
            const invExpr = scope.invoiceIds.map((id) => `invoiceId="${id}"`).join('||')
            targetPath = withScopeFilter(pbPath, targetSearch, invExpr)
            targetSearch = ''
          } else if (PARENT_SCOPE_FIELD[col]) {
            const field = PARENT_SCOPE_FIELD[col]
            if (selfRid) {
              // 单条详情：先核对这条是不是自己孩子的
              const tok = await getAdminTokenOrNull()
              const chk = await fetch(`${POCKETBASE_URL}/api/collections/${col}/records/${selfRid}`, {
                headers: { Authorization: `Bearer ${tok}` },
              })
              if (!chk.ok) return NextResponse.json({ error: '没有权限访问该数据' }, { status: chk.status === 404 ? 404 : 403 })
              const rec = await chk.json().catch(() => null)
              const owner = rec ? String(rec[field] || '') : ''
              const mine = field === 'id' ? scope.childIds.includes(owner) : scope.childIds.includes(owner)
              if (!mine) return NextResponse.json({ error: '没有权限访问该数据' }, { status: 403 })
            } else {
              targetPath = withScopeFilter(pbPath, targetSearch, childExpr)
              targetSearch = ''
            }
          } else if (PARENT_OPEN_READ.has(col)) {
            // 公共数据，放行
          } else {
            return NextResponse.json({ error: '没有权限访问该数据' }, { status: 403 })
          }
        }
      } else if (!STAFF_ROLES.has(session.role)) {
        // 未知/未开放角色
        return NextResponse.json({ error: '没有权限' }, { status: 403 })
      } else if (col && FINANCE_COLLECTIONS.has(col) && !FINANCE_ROLES.has(session.role)) {
        // 财务数据只给财务角色看：老师读发票/收款一律挡
        return NextResponse.json({ error: '没有权限查看财务数据' }, { status: 403 })
      } else if (session.role !== 'admin' && method !== 'GET' && col && COLLECTION_PERM[col] && !(await roleHas(session.role, COLLECTION_PERM[col]))) {
        // ★ 写操作按权限表拦（开关关了就不能改数据，不只是看不见菜单）
        return NextResponse.json(
          { error: `没有权限修改这个数据：${COLLECTION_PERM[col]}（请管理员到「用户管理 → 角色权限」开启）` },
          { status: 403 }
        )
      } else if (session.role === 'teacher' && col && TEACHER_SELF_FIELD[col]) {
        // ★ 老师只能碰自己的：读列表强制过滤、单条读写先核对归属
        const field = TEACHER_SELF_FIELD[col]
        const ownId = String(session.teacherId || '')
        if (!ownId) {
          return NextResponse.json({ error: '这个账号还没绑定教师资料，请联系管理员' }, { status: 403 })
        }
        selfScope = { field, ownId }
        const rid = (pbPath.match(/\/records\/([^/?#]+)\/?$/) || [])[1]
        if (rid) {
          const tok = await getAdminTokenOrNull()
          const chk = await fetch(`${POCKETBASE_URL}/api/collections/${col}/records/${rid}`, {
            headers: { Authorization: `Bearer ${tok}` },
          })
          const rec = chk.ok ? await chk.json().catch(() => null) : null
          if (!rec || String(rec[field]) !== ownId) {
            return NextResponse.json({ error: '只能查看和修改自己的资料' }, { status: 403 })
          }
        } else if (method === 'GET') {
          targetPath = withStudentFilter(pbPath, targetSearch, field, ownId)
          targetSearch = ''
        }
      } else if (session.role !== 'admin' && col && ADMIN_ONLY.has(col)) {
        // ★ 例外：任何人都能读「自己」的 users 记录（前端要拿姓名/角色/绑定信息）
        const selfId = (pbPath.match(/\/records\/([^/?#]+)/) || [])[1]
        const isSelf = col === 'users' && selfId && selfId === String(session.id || '')
        const isSelfRead = isSelf && method === 'GET'
        // 登录成功后前端把自己那条 users 的失败次数归零（loginAttempts/lockedUntil），只放这两个字段
        let isSelfCounterPatch = false
        if (isSelf && method === 'PATCH') {
          const raw = await request.clone().text().catch(() => '')
          try {
            const keys = Object.keys(JSON.parse(raw || '{}'))
            isSelfCounterPatch = keys.length > 0 && keys.every((k) => k === 'loginAttempts' || k === 'lockedUntil')
          } catch { isSelfCounterPatch = false }
        }
        if (!isSelfRead && !isSelfCounterPatch) {
          return NextResponse.json({ error: '没有权限访问该数据' }, { status: 403 })
        }
      }
    }

    // Non-auth endpoints: use admin token
    const token = await getAdminTokenOrNull()
    if (!token) return NextResponse.json({ error: 'Auth failed' }, { status: 500 })
    headers['Authorization'] = `Bearer ${token}`
  }
  // Auth endpoints: pass through WITHOUT admin token — client credentials flow through

  // ★ 操作人：所有方法都带（DELETE 也要 —— 下面记删除日志要用）；前端由 window.fetch 拦截器统一带上
  const actor = request.headers.get('x-actor') || request.headers.get('X-Actor')
  if (actor) headers['x-actor'] = actor.slice(0, 300)

  if (method !== 'GET' && method !== 'DELETE') {
    const ct = request.headers.get('Content-Type') || ''
    if (ct.includes('multipart/form-data')) {
      // Pass through multipart as-is (for file uploads)
      body = await request.arrayBuffer()
      headers['Content-Type'] = ct
    } else {
      headers['Content-Type'] = 'application/json'
      body = await request.text()
      // ★ 老师新建：强制 owner 字段 = 自己（不能替别人建）
      if (selfScope && method === 'POST' && typeof body === 'string' && body) {
        try {
          const parsed = JSON.parse(body)
          parsed[selfScope.field] = selfScope.ownId
          body = JSON.stringify(parsed)
        } catch { /* 非 JSON 就原样发 */ }
      }

      // ★ 匿名注册：不让前端决定角色（否则谁都能注册成管理员）
      const isAnonSignup = method === 'POST'
        && /^\/api\/collections\/users\/records\/?$/.test(pbPath)
        && !request.headers.get('authorization')
        && request.headers.get('x-pjpc-internal') !== (process.env.PROXY_INTERNAL_KEY || '')
      if (isAnonSignup) {
        try {
          const raw = JSON.parse(body || '{}')
          body = JSON.stringify({
            email: raw.email,
            password: raw.password,
            passwordConfirm: raw.passwordConfirm ?? raw.password,
            name: raw.name || raw.email,
            role: 'pending',            // 待审核：管理员在「用户管理」里改角色才生效
            emailVisibility: false,
          })
          headers['x-pjpc-signup'] = '1'
        } catch { /* 解析不了就原样发过去，让 PB 自己报错 */ }
      }
    }
  }

  // ★ 单点审计（2026-10-26 用户要求）：pb_hooks 不再写审计，全部在代理这层记「谁 + 改了什么」，
  //   否则同一笔改动会落两条（代理一条有操作人、钩子一条没操作人），审计页事件翻倍、按人筛漏一半。
  let auditBefore: any = null
  let auditChanges: Record<string, { from: any; to: any }> | undefined
  const auditCol = collectionOf(pbPath)
  const auditIdMatch = pbPath.match(/\/records\/([^/?#]+)/)
  if ((method === 'PATCH' || method === 'DELETE') && auditCol && auditIdMatch) {
    try {
      const tokForBefore = await getAdminTokenOrNull()
      if (tokForBefore) {
        const rBefore = await fetch(`${POCKETBASE_URL}/api/collections/${auditCol}/records/${auditIdMatch[1]}`, {
          headers: { Authorization: `Bearer ${tokForBefore}` },
        })
        if (rBefore.ok) auditBefore = await rBefore.json()
      }
    } catch { /* 取旧值失败就不记 changes，不影响业务 */ }
  }
  if (method === 'PATCH' && auditBefore && typeof body === 'string' && body) {
    try {
      const sent = JSON.parse(body)
      const ch: Record<string, { from: any; to: any }> = {}
      for (const k of Object.keys(sent)) {
        if (k === 'updated' || k === 'created' || k === 'id') continue
        if (JSON.stringify(auditBefore[k]) !== JSON.stringify(sent[k])) ch[k] = { from: auditBefore[k], to: sent[k] }
      }
      if (Object.keys(ch).length) auditChanges = ch
    } catch { /* multipart 或非 JSON 就跳过 */ }
  }

  const targetUrl = `${POCKETBASE_URL}${targetPath}${targetSearch}`
  const isUserLogin = method === 'POST' && /^\/api\/collections\/users\/auth-with-password\/?$/.test(pbPath)
  if (isUserLogin && typeof body === 'string' && body) {
    try { loginIdentity = String(JSON.parse(body)?.identity || '') } catch { /* ignore */ }
  }
  const response = await fetch(targetUrl, { method, headers, body })

  if (isUserLogin) {
    try {
      const d = await response.clone().json().catch(() => null)
      if (response.ok && d?.record?.id) {
        await recordLogin({ record: d.record, success: true, request })
      } else {
        await recordLogin({ identity: loginIdentity, success: false, note: d?.message || `HTTP ${response.status}`, request })
      }
    } catch { /* 登录日志失败不影响登录 */ }
  }

  // ★ 统一审计：PB 0.39.6 的 hooks 拿不到请求头，记不到「谁改的」→ 在代理这层补记
  if ((method === 'POST' || method === 'PATCH' || method === 'DELETE') && response.ok) {
    try {
      const col = collectionOf(pbPath)
      if (col && col !== 'audit_logs') {
        let rid = ''
        const m = pbPath.match(/\/records\/([^/?#]+)/)
        if (m) rid = m[1]
        if (!rid && method === 'POST') {
          const cloned = response.clone()
          const d = await cloned.json().catch(() => null)
          rid = d?.id || ''
        }
        await attachActorToAudit({
          method, collection: col, recordId: rid,
          actor: auditActor || { id: '', name: '', role: 'anonymous' },
          request,
          changes: auditChanges,
          before: method === 'DELETE' ? auditBefore : undefined,
        })
      }
    } catch { /* 审计失败绝不影响业务 */ }
  }

  if (response.status === 204) {
    return new NextResponse(null, { status: 204 })
  }

  // File/binary responses: pass through with correct content-type
  const contentType = response.headers.get('Content-Type') || 'application/octet-stream'
  const isFile = pbPath.includes('/api/files/')
  
  if (isFile || contentType.startsWith('image/') || contentType.startsWith('application/octet-stream')) {
    const blob = await response.arrayBuffer()
    return new NextResponse(blob, {
      status: response.status,
      headers: {
        'Content-Type': contentType,
        'Cache-Control': 'public, max-age=31536000, immutable',
      }
    })
  }

  const data = await response.text()

  return new NextResponse(data, {
    status: response.status,
    headers: { 'Content-Type': 'application/json' }
  })
}


async function recordLogin(opts: {
  record?: any
  identity?: string
  success: boolean
  note?: string
  request: NextRequest
}) {
  try {
    const tok = await getAdminTokenOrNull()
    if (!tok) return
    const r = opts.record || {}
    const ip = String(opts.request.headers.get('x-forwarded-for') || opts.request.headers.get('x-real-ip') || '')
      .split(',')[0].trim().slice(0, 60)
    const ua = String(opts.request.headers.get('user-agent') || '').slice(0, 300)
    const identity = String(opts.identity || '')
    await fetch(`${POCKETBASE_URL}/api/collections/login_logs/records`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tok}` },
      body: JSON.stringify({
        user_id: String(r.id || ''),
        user_name: String(r.name || r.username || ''),
        email: String(r.email || (identity.includes('@') ? identity : '')),
        role: String(r.role || ''),
        success: opts.success,
        ip_address: ip,
        user_agent: ua,
        note: String(opts.note || '').slice(0, 300),
      }),
    })
    if (opts.success && r.id) {
      await fetch(`${POCKETBASE_URL}/api/collections/users/records/${encodeURIComponent(r.id)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tok}` },
        body: JSON.stringify({ last_login: new Date().toISOString() }),
      })
    }
  } catch { /* 登录日志失败不影响登录 */ }
}

export async function GET(req: NextRequest)    { return proxyRequest('GET', req) }
export async function POST(req: NextRequest)   { return proxyRequest('POST', req) }
export async function PATCH(req: NextRequest)  { return proxyRequest('PATCH', req) }
export async function DELETE(req: NextRequest) { return proxyRequest('DELETE', req) }
