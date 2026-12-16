/**
 * 权限 key 的映射表 —— 客户端与服务端共用的一张「页面 → 开关 key」对照。
 *
 * 为什么单独一个文件：
 *   1. `lib/role-perms.ts` 是**服务端**守门（import next/server），客户端不能引；
 *   2. 以前「页面属于哪个开关」这张表写在 `components/layouts/AppShell.tsx` 里面，
 *      别的地方要用只能照抄，抄漏就是「关掉了还能点进去」；
 *   3. `lib/permissions.ts` 那张写死的角色矩阵是第三套口径，已删（2026-12-04）。
 *
 * 唯一事实源仍然是数据库 `role_permissions` 表（每个角色一条记录，permissions 是
 * { key: boolean }）。这里只负责「哪个页面 / 哪个动作 → 哪个 key」。
 */

export type UserRole = 'admin' | 'teacher' | 'accountant' | 'parent' | 'student' | 'office_admin' | 'boss' | 'supervisor' | (string & {})

/** 顶栏分组（父菜单标题）→ 开关 key */
export const PARENT_PERM: Record<string, string> = {
  '概览': 'overview', '教务': 'education', '财务': 'finance', '系统': 'system',
  '我的工作台': 'education.workspace', '学生签到': 'system.attendance',
  '每日日志': 'education.logs', '我的学生': 'education.students',
  '教学评估': 'education.teaching_report',
}

/** 页面路径 → 开关 key（没映射 = 该页面不受权限控制，或者根本不在菜单里） */
export const CHILD_PERM: Record<string, string> = {
  '/my': 'my.home', '/my/timetable': 'my.timetable', '/my/homework': 'my.homework',
  '/my/points': 'my.points', '/my/codex': 'my.codex', '/my/notices': 'my.notices', '/my/leave': 'my.leave',
  '/my/reports': 'my.reports', '/my/grades': 'my.grades', '/my/contribution': 'my.contribution',
  '/my/suggestions': 'my.suggestions', '/suggestions': 'system.suggestions',
  '/my/activities': 'my.activities',
  '/my/cafe': 'my.cafe',
  '/my/achievements': 'my.achievements',
  '/': 'overview.dashboard', '/dashboard/slideshow': 'overview.slideshow',
  '/education': 'education.overview', '/student-management': 'education.students',
  '/student-reports': 'education.reports', '/student-codex': 'education.codex', '/parent-management': 'education.parents', '/parent-messages': 'education.parent_chat',
  '/homework': 'education.homework', '/grades': 'education.grades', '/study-plans': 'education.homework',
  '/monthly-tests': 'education.monthly_tests',
  '/pickup': 'education.pickup', '/daily-logs': 'education.logs', '/phone-logs': 'education.phone_logs',
  '/student-leave': 'education.student_leave', // 请假审批独立开关（原来跟学生管理共用，导致有学生列表就能批请假）
  '/teacher-management': 'education.teachers', '/teacher-attendance-reports': 'education.teacher_attendance',
  '/activities': 'education.activities',
  '/teacher-performance': 'education.performance',
  '/course-management': 'education.courses',
  '/finance/overview': 'finance.overview', '/finance/fees': 'finance.fees',
  '/finance/student-fees': 'finance.student_fees', '/finance/invoices': 'finance.invoices',
  '/finance/payments': 'finance.payments',
  '/finance/payroll': 'finance.payroll', '/finance/expenses': 'finance.expenses',
  '/finance/bank': 'finance.bank', '/finance/budget': 'finance.budget',
  '/finance/debts': 'finance.debts',
  '/finance/reports': 'finance.reports', '/inventory': 'finance.inventory',
  '/finance/check': 'finance.check',
  '/attendance': 'system.attendance', '/attendance/manual': 'system.attendance',
  '/card-management': 'system.cards',
  '/points': 'system.points', '/points/rules': 'system.points_rules',
  '/points/leaderboard': 'system.points_leaderboard',
  '/user-management': 'system.users', '/center-management': 'system.centers',
  '/settings': 'system.settings',
  '/teacher-workspace': 'education.workspace',
  '/teacher-workspace/students': 'education.workspace', '/teacher-workspace/courses': 'education.workspace',
  '/teacher-workspace/attendance': 'education.workspace', '/teacher-workspace/leave': 'education.workspace',
  '/teacher-workspace/claim': 'education.workspace',
  '/teacher-workspace/cafe': 'education.workspace', '/teacher-workspace/roll-call': 'education.workspace',
  '/contribution-management': 'education.contribution',
  '/achievement-management': 'system.achievements',
  '/teacher-teaching-report': 'education.teaching_report',
  '/resource-library': 'education.resources',
  '/tv-board': 'system.tv_board',
  '/admin': 'overview.admin_panel',
}

/**
 * 按钮级动作 → 页面开关 key。
 *
 * 数据库里没有「students.delete」这种动作级开关（role_permissions 只有页面级 key），
 * 所以按钮显隐一律**跟随所在页面的开关**：能进学生管理页，就能用页面上的按钮。
 * 真要细分「能看不能删」，得先在权限页加动作级开关，属于新功能，不在这次范围里。
 */
export const ACTION_TO_PAGE: Record<string, string> = {
  'students.view': 'education.students',
  'students.create': 'education.students',
  'students.edit': 'education.students',
  'students.delete': 'education.students',
  'students.import': 'education.students',
  'students.export': 'education.students',
  'teachers.view': 'education.teachers',
  'teachers.create': 'education.teachers',
  'teachers.edit': 'education.teachers',
  'teachers.delete': 'education.teachers',
  'finance.view': 'finance.overview',
  'finance.create': 'finance.invoices',
  'finance.edit': 'finance.invoices',
  'finance.delete': 'finance.invoices',
  'finance.export': 'finance.reports',
  'courses.view': 'education.courses',
  'courses.create': 'education.courses',
  'courses.edit': 'education.courses',
  'courses.delete': 'education.courses',
  'attendance.view': 'system.attendance',
  'attendance.create': 'system.attendance',
  'attendance.edit': 'system.attendance',
  'schedule.view': 'education.courses',
  'schedule.create': 'education.courses',
  'schedule.edit': 'education.courses',
  'schedule.delete': 'education.courses',
  'settings.view': 'system.settings',
  'settings.edit': 'system.settings',
  'points.view': 'system.points',
  'points.create': 'system.points',
  'points.edit': 'system.points',
}

/** 旧的按钮级动作名（保留给调用点写的字面量做类型约束） */
export type Permission = keyof typeof ACTION_TO_PAGE

/** 路径 → 开关 key；带 query 的会被剥掉，末尾斜杠也算同一个页面 */
export function permKeyForPath(pathname: string): string | undefined {
  if (!pathname) return undefined
  const clean = pathname.split('?')[0].split('#')[0]
  if (CHILD_PERM[clean]) return CHILD_PERM[clean]
  const noSlash = clean.length > 1 && clean.endsWith('/') ? clean.slice(0, -1) : clean
  return CHILD_PERM[noSlash]
}

/** 按钮级动作 → 开关 key（没登记的动作用不到，返回 undefined = 不放行） */
export function permKeyForAction(action: string): string | undefined {
  return ACTION_TO_PAGE[action]
}
