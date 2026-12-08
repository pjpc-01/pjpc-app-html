# 老师端差距清单（2026-12-06 建，照家长端那套做）

> 老师端现在是「后台」：`/teacher-workspace` 五页 + 一整套教务菜单（学生、作业、成绩、月测、建议箱…）。
> 老师在课室里用手机，不是坐在电脑前。跟家长端一样，先做手机壳，再补缺的入口。
> 规则同财务清单：只增不删，做完标「已做 + 提交号 + 实测证据」。
> 状态：`待做` / `做中` / `已做` / `要新功能` / `不做`（写理由）

---

## 一、现状（2026-12-06 盘过一遍）

- `/teacher-workspace`（概览，TabbedPage + 一堆 Card，桌面布局）
- `/teacher-workspace/students`、`/courses`、`/attendance`、`/leave`、`/claim`
- 侧边菜单：教师工作台、积分（操作/排行/贡献兑换/成就）、教务（学生/教学/建议箱）
- 接口：`/api/teacher/*`（profile、today、attendance、leave、claim、performance、salary）、
  `/api/daily-logs`、`/api/activities/*`、`/api/messages/*`

---

## 一之二、版式口径（照家长端，2026-12-07 补）

家长端 15 个页面 = **0 个** `PageLayout`、**0 个** `Card`：标题写页面第一行（`text-[17px] font-semibold`）+ 纯列表 `divide-y`。
学生端 13 个页面 = **13 个**都还在用 `PageLayout` + `Card`（外壳像家长端、点进去变回后台）。
老师端 `/teacher-workspace` 也是桌面 Card 堆叠。**做老师端外壳时内页一起按家长端版式写，不要只换外壳。**

**2026-12-08 更新**：`WorkspaceShell` 已改成手机版式（标题第一行 + 说明一行，不再套 `PageLayout`/`Card`），
`/teacher-workspace` 五个子页（学生 / 课程 / 出勤 / 请假 / 报销）现在都是单层标题。
实测 390×844：五页底栏 bottom 全部 = 844，无横向溢出。

## 二、P0 手机壳（最影响日常使用）

- [x] **老师端独立外壳 + 底栏**（2026-12-08 已做）：`app/teacher-workspace/layout.tsx`。
      `h-[100dvh] flex-col`、header/main/nav 三段 shrink-0、底栏四项（工作台 / 学生 / 日志 / 积分），
      `DashboardLayout` 加 `isTeacherPortal` 让 `/teacher-workspace*` 不套后台侧栏（家长端、学生端同一处理）。
      实测 390×844：底栏 bottom = 844 = innerHeight，无横向溢出。
- [x] **顶栏**（2026-12-08 已做）：PJPC + 温馨小屋、铃铛（待批作业数作为角标）、头像开抽屉
      （抽屉：我的出勤 / 请假 / 活动照片 / 家长消息 / 报销单 / 设置 / 退出登录）。
- [x] **`/teacher-workspace` 概览改成大卡片**（2026-12-08 已做）：三块数字（今天课 / 待批作业 / 今天缺勤）
      + 下一节黑条 + 今天课表 + 六个快捷入口 + 我的学生 + 公告，一屏看完；数据仍走 `/api/teacher/today`。
      顺带修「同课同时段显示两次」（每周模板行 + 真实日期行）：在接口里按 课程|开始|结束|教室 去重。

## 三、P0 缺的入口（功能都在，入口不在老师手边）

- [x] **教师工作台快速操作加了三个入口**（2026-12-06）：每日日志 `/daily-logs`、活动照片 `/activities`、家长消息 `/parent-messages`。
      仍待做的是「概览里显示今天日志写了没」那块（点了才知道今天空着）。
- [x] ⛔→✅ **三个入口死链已修（2026-12-08）**：给 teacher 补了 `education.logs`、`education.activities`、
      `education.parent_chat`（22 → 25 个权限）。实测老师账号点「每日日志」`/daily-logs`、活动照片、家长消息都能进。
      原记录：`role_permissions` 里 teacher 只有 25 个权限，
      **没有 `education.logs`（每日日志）、`education.activities`（活动照片）、`education.parent_chat`（家长消息）**，
      而 `lib/perm-keys.ts` 正是按这三个 key 白名单控页 → 老师点进去会被隐藏/挡回。
      要么给 teacher 补这三个权限，要么把这三个入口撤掉；不能留着点不动。
- [x] **活动相册上传**（2026-12-08）：权限 `education.activities` 已补，老师现在能进 `/activities` 传相册。
- [ ] **家长沟通**：`teachers.parentChatEnabled` 是逐人开关，页面 `/parent-messages` 是后台桌面版；
      老师手机上还缺一个会话页（要等老师端外壳先做，否则又是一套侧栏）。
- [ ] **我的学生**卡片要有「今天没来 / 没写日志 / 积分异常」三个快捷筛选。

## 四、P1 能自己补

- [ ] **成绩/月测快速录入**：`/grades`、`/monthly-tests` 是桌面表格，手机录一个学生要横向滚。
      改成「选学生 → 一行一项 → 存」的表单（复用后台同一套接口，不新建表）。
- [ ] **作业布置**：`/homework` 表单在后台，老师端要能直接布置（含附件、截止日）。
- [ ] **考勤补录**：`/teacher-workspace/attendance` 已有，但要支持「刷卡漏了手动补」并留审计。
- [ ] **报销单手机化**：`/teacher-workspace/claim` 现在要上传 PDF 再转图，手机上传体验差；
      改成手机直接拍照 → 后端压图（`lib/pdf-raster.ts` 已有超时保护，别再用 iframe 卡死）。

## 五、不做（写理由）

- [x] **老师看工资条**：`/api/teacher-salary` 有数据，但院长要求工资只在后台财务看，老师端不放。
- [x] **老师改学生费用/发票**：财务锁在库层（`pb_hooks/finance-guard.pb.js`），老师端永远不给入口。
- [x] **老师删学生**：只能标记停学，删除走后台并留审计。

---

## 跟家长端共用的三条铁律（照抄，别再踩）

1. 外壳用 `h-[100dvh]` + flex 三段（header / main `min-h-0 flex-1 overflow-y-auto` / nav `shrink-0`），
   **不要**再套带 `transform` 的动画容器 —— 家长端为这个 bug 修了三次。
2. 所有跨角色读数据都走服务端代取（PB 规则只开给管理员），前端不直连集合。
3. 一个功能只允许一个出口：PDF 走 `lib/invoice-pdf.ts`，课表走 `lib/timetable-week.ts`，日历走 `lib/calendar-grid.ts`。

## 上班时段排班（助教 / 值班老师）—— 2026-12-07 加

- 问题：排课管理只能排「课程」，assistant 没教书 → 永远排不进 `schedules` → 时薪工时算不出来
  （`/api/salary/auto-generate` 就是 `hourly_rate × schedules 累计工时`）。
- 现在：教师排班页右上角多一个「加上班时段」，选老师 + 起止日期 + 每天时段 + 排哪几天 + 跳过公假，
  批量写没有 `course_id` 的 `schedules` 行（`schedule_type=regular`，备注「上班时段（助教/值班）」）。
  已存在的「同一天同一时段」会跳过，不会重复插。
- 接口 `POST /api/schedule/staff-shift`（admin/office_admin）。也支持直接给 `dates: []` 补历史某几天。
- 实测：THIVIYA 11 月排了 17 天（3/11 08:30–18:30，其余 16 天 12:30–18:30），合计 **106 h**；
  教师排班页「教师本月教学工时（2026 年 11 月）」第一行就是 THIVIYA 106 h。
- 还缺一步（要老板给数）：她没有 `teacher_salary_structures` 记录，时薪空白 → 薪资还是算不出来。
  建一条 `salary_type=hourly` + `hourly_rate` 就能跑。
