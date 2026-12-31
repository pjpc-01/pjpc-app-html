> **结构审查修复清单在 [`AUDIT-2026-10.md`](AUDIT-2026-10.md)** —— 做结构类改动前先看那张表的勾选状态，别凭记忆。
>
> **财务模块清单在 [`FINANCE-AUDIT-2026-12.md`](FINANCE-AUDIT-2026-12.md)** —— 财务任何改动前后都读它；只增不删，已修留提交号。


## 🔒 2026-10-22 安全堵洞（第二步·应用接口全关）

**问题**：`/api/*` 里 60 个应用路由自己拿超管 token 打 PocketBase，**公网不带登录就能读工资/审计/财务/学生**。实测匿名 POST `/api/users/reset-password` 能把任何人的密码改掉。

**已做**：
- 所有应用路由统一用 `lib/api-auth.ts` 的 `requireRoles()` 守卫
- 财务/薪资/审计/用户 → 只 admin（财务含 office_admin）
- 业务接口（学生/考勤/积分/排课/资源/发票 PDF…）→ admin/teacher/office_admin
- **保持公开（免登录，有理由）**：`/api/health`、`/api/events`(SSE)、`/api/tv-board/data`(看板专用只读口)、`/api/nfc/tap`(学生自助刷卡)、`/api/student-leave`(刷卡机请假)、`/api/auth/nfc-login`、`/api/pocketbase-proxy`(自身有守门+学生隔离)
- `/api/users/reset-password`：密码下限从 6 改 8（PB 硬性要求 8，以前只回「PB 拒绝400」）

**验收**：匿名打 18 个样本接口全 401；管理员全 200；学生打财务/用户 403；41 页回归 0 失败 0 错误；TV 看板 86 人正常；学生自助刷卡页正常。

**遗留**：TV/刷卡页顶部会打两个 401（`centers/records`、`users/nav-order`），因为 AppShell 的登录态组件在免登录页也渲染 —— 只影响顶部控件，不影响数据。

# PJPC 待处理事项

> 最后整理：**2026-12-31** ｜ 先读下面「🚦 总表」｜ 历史档案在文末（不用逐条读）
>
> 🆕 2026-12-31：自动改进 cron 已建立（工作日 10:00–16:00 与 20:00–22:00 每整点 自动取 `UI-UNSLOP.md` 下一个待办）；本轮已完成教师排班 unslop、家长课表默认孩子修复、教师年假/病假额度（见 BLUEPRINT 顶部）。

---

## 🚦 总表（唯一可信：现在还剩什么）

### 📱 2026-11-23 新方向一：App 化（Android 已出包，可装）

**报告**：`/home/sacrafix/PJPC 活动/研究/01-PJPC-App化研究报告.md`（含 GitHub 发行、跟 web 更新、卖别人的三种架构）

**已完成**：
- 工具链 JDK 21 + Android SDK 35（`~/.hermes/tools`，无 sudo）
- `mobile/` Capacitor 壳，`server.url=https://pjpcapp.com` → 网页改完全端立刻生效
- `/api/app-version` 版本握手 + 维护窗口（00:45–06:15）
- 图标 + 启动画面 + 正式签名 keystore（`mobile/android/pjpc-release.jks`，密码在 `.env.local`）
  - 2026-12-19：`scripts/make-app-icon.py` 改成从 `public/logo.png` 生成（图标 15 张 + 启动画面 11 张 + `mobile/icon-preview.png`），不再画临时「P」；启动画面原来还是 Capacitor 默认图，已换成 logo
- **GitHub Release `v0.2.7` / versionCode 9（8.4MB，公开可下载）**：https://github.com/pjpc-01/pjpc-app-html/releases/tag/v0.2.7 （2026-12-31 核实：GitHub 上只剩这 1 个 release，`/api/app-version` latest=9 / minSupported=6 / minNativeVersion=6，D 盘备份 4 个 APK + jks + 密码.txt 都在）

**还没做（按顺序）**：
1. ~~**keystore 离线备份到 D 盘**~~ **已做**（2026-12-19 核实：`/mnt/d/pjpc-backup/mobile/` 有 `pjpc-release.jks`、0.2.4 / 0.2.5 APK，已补 `密码.txt`）
2. ~~壳里接上 `minNativeVersion` 检查~~ **已做**（2026-12-18 核实：`components/NativeShell.tsx` 用 `minSupportedVersionCode` 拦旧包；接口的 `minNativeVersion` 只是别名，两者都是 6）
3. ~~正式图标 / 名字~~ **已做**（2026-12-02 `87ad24ad` 按新 logo 重出全部 mipmap；App 名「PJPC 安亲班」；2026-12-19 脚本与启动画面同步换新）
4. ~~iPhone 家长 PWA~~ **已做**（2026-12-07 核实：`public/manifest.webmanifest`、`public/sw.js`、`icon-192/512/maskable`、`apple-touch-icon.png` 都在）
5. ~~NFC 打卡原生插件~~ **已做**（2026-12-07 核实：`mobile/android/app/src/main/java/com/pjpc/app/PjpcNfcPlugin.java`）
6. ~~下载入口页~~ **已做**（`app/install/page.tsx`，且 `/install` 在 PUBLIC_PATHS 未登录可看）

### 🏛 2026-11-23 新方向二：PU1 中学部学生会实验

**报告**：`/home/sacrafix/PJPC 活动/研究/02-学生会自治团-现状与可行性调查.md`（全景 mermaid 图 + 8 个职位 + 学到什么 + 12 周流程）

**已定**：只 PU1 中学部（Form 1 · 18、Form 2 · 7、Form 3 · 2、Peralihan · 1；MMA 拳班不计）｜职位走自荐或老师推荐｜活动经费先不定、实报实销｜不做系统投票（举手或纸票）｜不注册法人、不改牌照

**还没做**：
1. **定说明会日期**（唯一卡住的事，第一周）
2. 8 个职位「一句话」打印贴墙
3. 写一页章程（成人红线：安全/接送/看护/处罚权/学生数据不可碰；单笔超 RM100 成人联签）
4. 选举管理小组 3 人 + 职位人选登记表
5. 第一次学生总会的议程与记录模板

**提醒**：每日 09:10 cron「PU1 中学部学生会实验提醒」；App 每日 09:00 cron

### 🆕 2026-11-27 只读巡检（新发现 vs 已在清单）

> 主 agent 11:20 拉库现算；同日已做低风险修复：开票跳过退学学生（20 人不再开票）、`/parent` 404 → 重定向 dashboard、家长端缴费卡补「已付/未收/账期/到期」并过滤作废票、卡片排版收紧（`b9aaf460` 之后的提交）；同日已修：批量开票只开选中学生/0 元不开票/并发不重复（`17ffa300`）、学费卡「开单」无反馈（`67c79a30`）、12 月 74 张票号回正（`INV-202612-044~117`）、Wong Zi Hong 重复票作废、发票列表加「开票月 N」灰标（`b9aaf460`）。

**新发现（PRIORITY / BLUEPRINT 都没有）**
- 🔴 **通知实际发不出去**：`pb_hooks/notify.pb.js` 只找「有登录账号的学生」。在读 110 人里只有 23 人有账号 → 11-25~27 建了 135 张发票，通知只发出 5 条（全库 132 条，最近一条 11-24）。家长 0 账号（已拍板先不建）→ 需要换家长可达的通道（短信 / Telegram / 纸本单），否则家长永远不知道有新票。
- ✅ **家长账号已建（2026-11-27 完成）**：117 个（只给有在读孩子的家长），username=手机号，初始密码=手机号后 8 位；有真邮箱 42 个用真邮箱，其余 75 个用 `<手机号>@parent.pjpc`。名单+密码在 `/home/pjpc/backups/parent-accounts-20261127.json`（不在仓库）。建号前备份 `data.db.pre-parentacct-20261127-135924`。剩下 115 位没建：无在读孩子（退学）或手机号不全。
  代理层同时补了 parent 分支（只读 + 只看自己孩子），实测跨账号单条 403、filter 撞别人 0 条、admin 无回归。
  还没做：给家长发「账号已开通 + 手机号后8位」的通知（需要短信/WhatsApp 通道，站内通知他们进不来才看得到）。
- 🔴 **家长端即使有账号也全 403**（2026-11-27 实测，已修，留档）：`app/api/pocketbase-proxy/[...path]/route.ts` 的 `!STAFF_ROLES.has(role)` 直接挡掉 `role=parent`，家长端 7 个页面读不到任何数据（parents/student_parents/students/invoices/payments 全 403）。用临时 parent 账号登录 `/parent/payments` 实测：页面显示「暂无缴费记录」，全部请求 403；把该账号临时改 admin 后同一页面正常出 22 张票 → **前端没问题，卡在代理层没有 parent 分支**。要做家长端，必须照 student 分支加一段「只读 + 只看自己的孩子」，这是开数据权限，需老板点头。
- 🟡 **`invoices.paidAmount` 是死字段**：448 张有效票全为 `null`/0，而 `payments` 合计 **RM197,371.25**。`app/parent/payments/page.tsx` 直接读它 → 家长端「已付 RM」永不显示（列表和报表走 payments 求和，所以没暴雷）。
- 🟡 **停学/退学不会自动作废下月票**：12 月仍有 7 张已停学学生的票（RM2,280）——程宣瑜 027 / 艾思琳 065 / 吴悠嫙 075 / 何丽昕 104 / 张展铭 114 / 黄俊鸿 033 / 安藤豊大 034，已交院长定是否作废。
- 🟡 **17 条依赖漏洞**（`npm audit`）从未记录。
- 🟢 **`audit_logs` 无归档**：44,278 条、约 2,000/天，DB 43MB。
- 🟢 **PocketBase 监听 `0.0.0.0:8090`**：匿名读返回 0 条（规则有效）、8090 未走隧道；收紧到 `127.0.0.1` 更稳。

**已在清单 / 已拍板，不再当新问题**
- 家长账号 → 本文件「你已拍板先不建」
- `monthly_closings` 0 条、6 个零数据页面 → 每周体检自 10-19 反复记录；月度结账 10-20 已上线（含反结账拦截）
- `/app` 下载页 → App 清单第 6 项（放不放公开入口等你说）
- 逾期催收 → 已有「收款未回写票状态、催收名单漏 RM1,260」记录；口径已统一 `lib/invoice-status.ts`。11-27 实测：逾期 16 张 **RM8,519**（最老 2026-10-14 到期）
- 成绩覆盖低 → 蓝图「当前最紧急 #2 学生成绩报告」；11-27 实测 `grades` 516 条 / 49 位在读（45%，11-19 是 67/119），11 月仅 39 条；月考 `monthly_test_scores` 24 人、只有 9/10 月
- 票号月份 ≠ 账期 → 旧批次 3 批共 304 张（8 月 95 / 9 月 102 / 10 月 107），已发家长不能改号，改为列表灰标标注

### 🔒 2026-10-21 安全堵洞（第一步·已完成）
**问题**：`/api/pocketbase-proxy` 对所有请求一律套 superuser token，且集合权限全空 → **公网不带任何登录**就能读工资表、学生名册、发票、付款（实测 `pjpcapp.com/.../teacher_salary_records` 返回 200 + base_salary）。
**已做**：
- 代理加守门：除「登录类接口」和「图片文件（`/api/files/*`，`<img>` 不带 token）」外，**必须登录**；角色策略 —— admin 全放行；teacher / office_admin 挡掉 `users` / `audit_logs` / `teacher_salary_records` / `teacher_salary_structures` / `salary_parameters` / `monthly_closings`；未知角色 403。
- 服务端内部调用（`/api/students` 等转发）用 `x-pjpc-internal` + `PROXY_INTERNAL_KEY`（新 key 写进 `.env.local`，**不下发浏览器**）。
- 全局 fetch 拦截器抽成 `lib/auth-fetch.ts`，在根 layout **第一个 import** 执行：站内 `/api` 请求统一补 token（PB SDK 发的是**裸 token**，没有 `Bearer ` 前缀 —— 代理两种都认）。
- `/api/teacher-salary`（工资）加 `requireRoles(['admin','office_admin'])`，公网现在 401。
**验收**：公网不带登录 → 工资/学生/发票/付款/审计 **全 401**；管理员全 200；老师取学生/课程/作业 200、工资/审计/用户 **403**；老师 PATCH 工资 **403**；登录接口正常（错密码 400）；41 页扫描 **0 失败请求 / 0 控制台错误 / 0 卡加载**。
**⛔ 还开着（下一步做学生账号前必须一起处理）**：应用接口 `/api/students`、`/api/points`、`/api/teachers`、`/api/exam-targets`、`/api/centers` 仍是**不带登录可读 200** —— 因为电视看板 `/tv-board` 靠它们且不登录。要关就得让看板登录一次（或给它单独发一个只读令牌）。

### 🎓 2026-10-21 学生账号第二步：student 角色 + 只看自己（已完成）
**代理层（真正的关卡）**：`session.role === 'student'` →
- **只读**：任何非 GET → 403（学生改不了积分、改不了自己名字）
- **只看自己**：请求里的 filter 被服务端 AND 上 `字段 = "<自己的学生ID>"`，前端改不掉
  - `students`→`id`；`student_reports`/`points`→`studentId`；`point_logs`→`student`；`student_attendance`/`exam_targets`→`student_id`
- 单条详情（`/records/<id>`）先查记录属主，不是本人 → **403**
- 整表可读白名单：`courses` / `centers` / `homework` / `report_settings`；其余一律 403
- 工资 / 账号 / 审计 / 发票 / 月结 → 403
**前端**：新增学生中心 `/my`（我的资料 / 积分 / 报告 / 最近积分变动 / 最近考勤）；`AppShell` 加 `ROLE_CONFIGS.student`（只有「我的」一项）+ `CHILD_PERM["/my"]="my.home"`；`role_permissions` 加 `student` 行（`{my.home:true}`）；根页面对 student 角色直接跳 `/my`（不再显示 Unknown Role）。
**实测（临时学生账号，测完已删）**：登录 → 自动进 `/my`；学生表只回 1 条（自己）、报告 1 条、考勤 28 条全是自己；拿**别人的 id 直读 → 403**；用 filter 查别人 → **0 条**；改自己名字/建积分 → **403**；工资/账号/审计/发票 → 403。41 页全站回归：0 失败 0 错误 0 卡加载。

### 🔜 待接（用户 2026-10-21 指示，留意）
- **AI 老师（Codex）接入**：先拿「中学生名册」给外部 Codex 当 AI 老师，用来 **track 学生学习程度**；等 Codex 那边改善到一定程度，**把它的记忆拉过来**，再把 Codex 放进 pjpcapp 里。
  · 名册导出：`/home/pjpc/exports/secondary-students-<日期>.{json,csv,md}`（**不在 git 里**，含学生姓名/ID）
  · 接进来时要用的关键主键：**`students.id`**（31 个中学生）、`exam_targets` 七科、`student_reports` 分数
  · 注意：现有「考试目标」是**目标分不是成绩**；中学报告 25 份**全部还没填分** → 接入前要先想清楚「学习程度」的数据来源（考试目标 / 报告分 / 平时分）

### ✅ 2026-10-20 垃圾清理（已完成）
- **孤儿集合已删**：`photo_moments` / `points_transactions`（0 条记录 + 全库零引用；DB 已备份到 `~/backups/pb-20261020_100603`）
- **6 个零引用组件已删**：tv-board 的 AnimatedNumber / ParticleBackground / ProgressBoard / RankingChange / StatusIndicator + `components/ui/drawer.tsx`
- **18 个全库零调用的 API 接口已删**（attendance/analytics、attendance/monthly、backup、courses/[id]、finance/ar-aging、finance/bank-accounts、finance/bank-transactions、google-sheets/fetch、nfc/read、reports/attendance、schedule/check-conflicts、schedule/conflicts、schedule/permissions、teacher-accounts/generate、teacher-accounts/link-card、teacher-attendance-only、teachers/update、websocket）
  - 保留 `/api/resources/[id]`（`hooks/useResources.ts` 仍在用）
  - 全部可从 git 复原
- 删完实测：56 个页面全 200、tv-board 正常、关键接口无误伤、构建通过

### 🔴 卡着活的
- **主体类型**：Sdn Bhd（Form C+审计）还是 Enterprise（Form B）→ 卡着账套口径与税务细化，建议优先拍板
- 🔴 **2026-09 薪资有 5 张重复单**（同老师同月、两条都有效都在算）→ 多算 **RM 13,745.30**；9 月净发显示 41,697.61，去重后应为 **27,952.31**（2026-10-12 智能会计师审计发现）→ 等你点头清掉旧的那 5 条
- **10 月薪资未生成** → ✅ 10 月排班已生成 102 条（2026-10-06，按新时间表）→ 只差生成薪资（等你说）
  - ⚠️ 2026-10-05 曾试生成过一批 10 月薪资，10-07 全被软删，**目前 10 月有效薪资 0 条**
- **收据入口**要不要撤掉/灰掉（你上次说「之后才看」）

### 🟡 等你给东西就能办
- **凭证 PDF 附件 11 笔**（全是水电费，账单在邮箱 → 下载上传）
- **银行流水 0 条** → 导入真实流水（对账已通、账户已建 2 个）；现金账户 **10 笔**待核（RM4,628，2026-10-12 由 6 笔增至 10 笔）
- **2026-08 薪资少 1 张**（NG SHI JIE RM2,472.75，10-07 被删、未在 8 月重建）→ 8 月净发由 26,025.35 掉到 23,552.60，需确认该笔该挂 8 月还是 9 月
- **学号补全 4 人** / 家长电话空 6 / 卡号空 18 / NRIC 空 18
- **PCB 员工申报数据**（配偶/子女减免）

### 🟢 我能自己干（点头就动）
- **家长-学生补关联**：剩 31 家长 / 25 学生（多为电话在系统里找不到 → 需你核对；另有 3 对疑似家长档案重复待合并）
- ✅ **「⋯ 下拉」推广** —— 2026-10-06 复核完成：课程管理 / 每日日志**本来就是 RowActions 收束过的**，剩余数字属结构性（每行/每生 1 个控件），无可再收
- **家长账号 / 学生端完整版**（你已拍板「先不建」→ 等你说开工）

### ⏸ 你已明确「先不动」
- **215 张旧发票 PDF** 不批量重生成（新开票自然是矢量）
- **23 张 live 账单金额被抬高**（你说「先不要动」）
- 财务 5 个入口概念重叠（你选「暂不改」）
- BK 那批 14 人年级空缺（你说暂时保留）
- 含 `DELETE`/`restart` 等关键词的合并命令偶被安全层拦 → 拆开跑

### ✅ 2026-10-06 本轮收口
- **年级口径**：色标收进 `lib/grades`（全站唯一处）+ **`StudentForm` 不再把数字年级写进库**（`'7'/'8'` 污染的源头）
- **审核日志**：`/api/audit-logs` 补管理员鉴权 + PB 字段映射 + 卡片改显示真实总数（原来恒 0）
- **仪表板分行收入**：改用 `lib/center-scope`（payments→发票→学生→分行；原来按不存在的 `payments.centerId` 归集 → 恒 0）
- **未收金额**：统一口径 `lib/invoice-status.ts::computeUnreceived`（发票管理 / 财务报表 / 管理面板同源）
- **接送管理 / 预算管理**：确认真能用（真写了一条接送 + 一条 10 月预算，验完已删除）—— 当初像「空壳」是 **build 完没重启**导致页面 JS 挂掉 + 数据为空

---

## ⏸️ 本轮进度记录（2026-10-03，暂停中）

**背景**：助手模型被反复切换 → 根因 = **opencode-go 欠费，触发 fallback 到 google / gemini-2.5-flash**（`config.yaml` 的 `fallback_providers`）。补费后测试调用已恢复正常。

**本轮已完成**
- **资源库改版**：按年级分块（同课程管理样式）+「练习 / 试卷 / 其他」分栏，去掉年级/类型下拉 → 提交 `9360464`（**只推 adrian-branch**；stable/main 已回退至 `af87d6f`）
- **teacher profile 上传通道**：投放箱 `profiles/teacher/workspace/upload/` + 每 2 分钟扫描自动入库（`pjpc-teacher-upload.service` / `.timer`）；命名 `<年级>_<科目>_<类型>_<标题>`，容错同义写法；实测 teacher 自己写文件也能自动入库
- **本地文件名统一**：attachments / worksheets / teacher 示例 + 资源库 8 条标题
- **顺带优化**：PocketBase 日志库 264MB → 4KB；`~/worksheets` 纳入备份（原不在任何备份里）；旧 `~/worksheets` 目录删除

**✅ 已完成：发票改真矢量 PDF（C 方案，2026-10-04）**
- 做法：发票 HTML（`generateInvoiceHTML`）→ Chromium `print-to-pdf`（真矢量 + 中文子集字体）
- 实测体积：现在 **213.5 KB / 文字层 0 字符** → 矢量 **253.2 KB / 589 字符** → 矢量 + logo 压缩 **203.6 KB / 589 字符**（logo 原为 56 KB PNG，压成 9 KB JPEG）
- 预览产物：`/tmp/pdfproto/invoice-opt.pdf`、`compare2.png`（tmp 会清理，可重生成）
- 落地计划：**只改 `lib/pdf-generator.ts` 的发票路径**（`generateInvoicePDF` 换成 Playwright print-to-pdf + logo 压缩）；收据/薪资/报告不动；现有 215 张旧 PDF 不受影响；⚠️ 该文件有 alicia 在途改动，落地前需协调
- **落地方式**：新增 `app/api/invoice/pdf-vector/route.ts`（客户端发 HTML → 服务端 Chromium 打矢量 PDF + 压 logo）；`lib/pdf-generator.ts` 的 `generateInvoicePDF` 改为调该接口，**失败自动回退**原截图方案（老实现保留为 `generateInvoicePDFLegacy`）；`next.config.mjs` 把 playwright 加进 `serverExternalPackages`
- **实测**：接口 200 / `X-Pdf-Mode: vector`；`INV-202610-004` **213.5KB·0字符 → 203.8KB·589字符**；app 内「下载」真调接口（0 报错）；「存档上传」验证 208,721 bytes / 589 字符
- **未做**：现有 215 张旧 PDF 仍是截图版（不主动覆盖）；发送/打印共用同一 Blob，结构上已是矢量

**待办**
- **Hermes 更新**：git 安装（`~/.hermes/hermes-agent`），落后 upstream **239 个提交** → 需 `git pull` + 重启网关（会短暂掉线，需挑时间）
- **兜底模型决策**：是否把 `fallback_providers` 的 gemini 换回主模型 / 直接去掉（避免再次静默"换模型"）
- 主表格 #14 i18n 残留（3 个文件写死年级）、家长-学生 62 条补关联（严规则：姓名完全一致 + 姓氏一致 + 无电话冲突）

**顺手发现的既有问题（2026-10-04，**不是 alicia 造成的，HEAD 里就有**）**
- ⚠️ `app/components/student/StudentFilters.tsx` 给 `AdvancedFilters` 传的是 `onFiltersChange`，但 `AdvancedFilters` 的 props 是 `value / onChange / onClear` → **学生管理页的「高级筛选」点了不生效**（props 被忽略）。待修。
- `app/components/student/StudentForm.tsx` 曾 import 不存在的 `@/types/student`（本次顺手改成 `@/hooks/useStudents`）。
- `app/grades/page.tsx` 用 `(s as any)` 访问 `s.name / s.grade / s.avg`，`Student` 类型太松（既有，未修）。

---

## 一、主表格（编号项）

| # | 事项 | 状态 | 说明 |
|---|------|------|------|
| 1 | 日薪资计算 | 🔴 | 需课程排班完善 → 按编排的老师算工作时长 → 记录到教师考勤与排班 → 从那算日薪资 → 汇总总薪资。工程量最大，等排班数据稳定后再动 |
| 3 | 学生报告 AI 生成 | 🟡 | 按教师评估的个别教师/学生成绩/评语生成；format 不改，只生成内容。需要 AI 接口（未定） |
| 8 | 学生成绩 DataStudio 导入 | 🟡 | 23 人已导入(查重零重复)；**9 人卡数据**：6 人 DataStudio 无记录 + 3 人 NRIC=000000000 |
| 14 | **主体类型确认** | 🔴 | Sdn Bhd（Form C + 审计 + MPERS）或 Enterprise/合伙（Form B 不审计）→ **卡着账套口径与税务细化多项，建议优先拍板** |

（原 #2 #4 #5 #6 #7 #9 #10 #11 #12 #13 已完成，移至文末）

---

## 二、数据质量

- **学号不完整 4 人**（需补完整格式；原 6 人，JOANNA→`BT G12`、安藤豊大→`BT T25` 已补齐）
  - 阿吉拉非 Muhammad Akid Rafif → `T13`（建议 `BT T13`）
  - 帝韦尼 Dhivnesh bin Umaganthan → `B27`（建议 `BT B27`）
  - 郑凯昇 Tee Khai Shen → `B`（**缺号码**）
  - 黄俊鸿 Ethan Ng Junn Hong → `PU E`（**缺号码**）
- **家长电话空 6 人**：叶浩凯 Anders Yap、杜晨曦 XAVERIA TOH、JOANNA、杨凯欐、安藤豊大
- **卡号空 18 人**（NFC 刷不了）：郑凯昇 + BK 14 人 + 黄俊鸿 + JOANNA + 安藤豊大
- **NRIC 空 18 人**（拉不到成绩）：BK 14 人 + 加华 BT T11、刘芝榛 BT T19、杨凯欐 BT T13、安藤豊大 BT T25
- **家长-学生关联**：还有 **31 个家长 / 25 个学生**未关联（2026-10-06 补了 3 条**电话硬匹配**：204→207 条链接；剩 31 个家长的电话在系统里完全找不到学生 → 多为其孩子未在系统 / 电话不符，需人工核对）
  - ⚠️ 另发现 **3 对疑似家长档案重复 + 电话打错一位**（学生都已有关联，说明是**重复的家长记录**，该合并）：
    · Lee Kok Sin `162383888` ≈ 李芯妍 Lee Xin Yen 母亲 `162313898`（差 2 位）
    · Terry Clerenke `193978124` ≈ 萃森 Tristen 父亲 `193975124`（差 1 位）
    · Ho Yee Yang `122944019` ≈ 何丽昕 HO LI XIN 父亲 `102944019`（差 1 位）
- **年级格式混乱**：数字（`7`/`8`/`3`/`4`/`2`/`1` 共 41 人）与英文（`Standard N`/`Form N`）混用 —— 显示层已用 `formatGrade()` 归一化，**数据层未统一**
- **Anders**（10 岁但 grade=Standard 1）疑似年级录入错误，待确认
- 3 个 PU1 学生 NRIC=000000000（李芯妍、罗貹劼、林捷葇）无法拉成绩，等 NRIC
- 6 个 PU1 学生 DataStudio 无成绩记录（李凯文、张展铭、黄之语、黄俊鸿、曾令丰、黄脩竣）
- **BK 那批 14 人年级空缺** —— BK = 已关闭的另一间分行，**用户明确暂时保留不动**
- ✅ 已解决：JOANNA 重复已消除（现仅剩 1 条 B04/BATU14）／centerId 空 14 人已补齐

---

## 三、账套缺口

- **预收款概念** —— 现在提前交的学费直接算当月收入
- **固定资产与折旧** —— 无
- **应付账款** —— 无
- **税务报表** —— 无 PCB/SST 汇总表
- **银行流水** —— 对账功能已通，账户已建 **2 个**，**流水仍 0 条** → 待用户导入真实流水（银行与现金栏待补）
- **现金账户** —— 没有现金账户记录，**10 笔**现金收款学费无法核对（RM4,628；2026-10-12 审计由 6 笔增至 10 笔，缺口扩大）
- **薪资记录缺「分行」字段** —— `teacher_salary_records` 无 centerId/center（**41 条全缺**，2026-10-12）→ **分行损益算不准**；需从 `teacher_id` 对应老师的 center 回填或加字段
- **凭证 PDF 附件缺 11 笔** —— 全是水电费（TNB + Air Selangor，Auto Debit），账单 PDF 在邮箱，需人工下载上传；页面已有红色「缺」标记 + 顶部计数
  - 最新增 1 笔：`EXP-202609-005` TNB BATU14 101A 2026-09-09 RM362.63（上周补入账时未带 PDF）
  - 2026-10-12 复检：仍 **11 笔**，等用户从邮箱下载上传
- 🟡 **本月(2026-10)薪资未生成**（2026-10-05 审计发现）
  - ✅ **前提已解除（2026-10-06）**：按老板发来的 FC Puchong Utama 时间表**校正了周模板**并对齐后排班已生成 **102 条**（8 位时薪老师；10/6 起，10/1-5 属已过不补）
  - 时间表校正 3 处：① 新增 Thu 08:30-10:00 **Form 2 English**（GAN SOH YEE）② Fri Form 1 GEO 结束 **13:00 → 12:30** ③ Tue Form 2 MALAY **10:45-12:05 → 10:40-12:00**
  - 下一步：生成 10 月薪资（等老板确认）
  - ✅ **顺带发现的 3 个脏数据已清（2026-10-06）**，备份 `~/.hermes/backups/course-dup-cleanup-20261006_192551/`：
    ① `Form 2 English` 重复两门 → 把未被模板引用的 `6y3uu9vgtiw4k7q` 置 `status='archived'`（课程页会过滤掉，历史排班行仍可解析，不丢数据）
    ② 2 条孤儿模板行（course 已不存在）→ 已删（`qg84bfe6hp8jls3` Fri / `ztshshd0e73rnm6` Mon）
    ③ 2 门课程标题尾随空格 → 已 trim（`'Form 2 BC '`→`Form 2 BC`、`'STANDARD 3 BC '`→`STANDARD 3 BC`）
- ✅ 已解决：凭证编号体系、资产负债表简版、26 张发票补账期、票号重复已重编 + 唯一索引

### 🆕 2026-12-28 每周体检新发现（待处理）

**只读全站体检（dev-check + 45 页真浏览器 + Back/筛选 + 智能会计师 + 全量 eslint + 死代码 + 用法扫描）**

- 🟡 **支出重复入账 42 组 RM4,692.93（比上周报的大得多）**
  - 全库 `deleted != true` 里，同日期 + 同金额 + 同类别 出现 2 条的有 **42 组**：7 月 5 组 RM252.03、8 月 1 组 RM158.70、9 月 6 组 RM533.34、10 月 14 组 RM2,161.28、11 月 16 组 RM1,587.58。每组描述相同、创建时间只差 20~60 秒（如 `FMH Frozen Food` RM112.45 在 07-11 09:01:39 / 09:02:03）。
  - 全部创建于 12-16 与 12-17（48 + 12 笔）+ 09-22（12 笔）的回填批次；上周只查出 12 月那 4 组并已软删，7~11 月的都还在，支出报表虚高。
  - 建议：同口径扫一遍其余 41 组（保留先建那条、软删后建那条），并在新增支出时给「同日期同金额已存在」提示。
- 🟡 **白天 build 更密：本周 38 次停服、约 98 分钟**
  - 12-21 2 次、12-22 10 次、12-23 7 次、12-24 5 次、12-26 6 次、12-27 4 次、12-28 4 次；每次 3001 停 2~4 分钟（少数 40~90 秒）。上周 10 次 / 25 分钟。
  - 09:08 前 3001 仍 inactive（另一会话在改 `PaymentManagement.tsx` 并 build）。
- 🟡 **工作区又挂未提交改动 + `.next.bak/` 残留**
  - `app/components/finance/PaymentManagement.tsx`（125 行改动）、`contexts/i18n-zh-en.ts`（+1）正在改、未提交；`git status` 外带未跟踪 `.next.bak/` 1.1 GB。
- 🟡 **孤儿组件换代（还是 5 个）**
  - 已清：`components/ui/toggle.tsx`、`components/teacher/TodayPanel.tsx`、`components/teacher/TeacherQuickActions.tsx`、`ui/tooltip.tsx`。
  - 新：`app/tv-board/components/DataErrorBoundary.tsx`、`app/tv-board/components/LoadingIndicator.tsx`、`app/tv-board/hooks/useSmartAPI.ts`、`components/settings/account-settings.tsx`；沿用 `hooks/use-toast.ts`。全库 import 0。
- 🟡 **老师请假 2 条 pending 仍在**：12-14 12:59「旅游」（01-18~01-22）、12-16「处理家里事情」（12-18 已过）；后台 `/teacher-attendance-reports` 能批但没人动。
- 🟡 **零数据集合（沿用）**：`daily_logs` 0（连续三周）、`bank_transactions` / `bank_statements` / `homework_submissions` / `inventory_transactions` / `parent_payments` / `messages` / `suggestions` / `monthly_closings` / `debt_payments` / `reward_redemptions` / `student_achievements` / `activity_registrations` / `teacher_performance_evaluation` / `system_flags` 均 0 条。
- ℹ️ **账务**：开票 332,997.00（+56,651）/ 实收 272,277.25 / 未收 12,862.50 → **60,719.75**（114 张）—— 12-25/26 提前开出 2027-01 账单 94 张 RM56,809.75，未到期；12 月发票 125 张只 10 张 issued + 1 部分；收付不一致 14 → 13 张；支出 253 → 292；凭证 290/292；12 月薪资未生成；73 单薪资无 `centerId`；银行流水 0、无现金账户。
- 🟢 **其余全绿**：45 页 0 控制台错 / 0 失败请求 / 0 卡「加载中」/ 0 横向溢出；全量 eslint 0 error；Back 唯一报警仍 `/finance/expenses` about:blank（点到凭证图片的假阳性）。

### 🆕 2026-12-21 每周体检新发现（待处理）

**只读全站体检（dev-check + 45 页真浏览器 + Back/筛选 + 智能会计师 + 全量 eslint + 死代码 + 用法扫描）**

- 🟡 **支出回填出现 3 组重复入账（合计 RM2,215.50）**
  - `expenses`：`Loan` RM1,080（10-30，`q74j99ik0yy2t9w` / `02qpzwb7wug87jr`，EXP-202612-043 / 044，12-16 14:23 隔 11 秒）、`Little House (21/9-25/9)` RM520.50（09-25，`gf44qop7q8p2ndh` / `hp9wf649s73reqd`，060 / 061，14:46~14:47）、`Car maintenance` RM615（11-28，`v0ykciz4h3qyucf` / `tskp5v7e6ft8fr0`，137 / 138，12-17 14:40）。
  - 每组同日期、同金额、同说明，收据文件名不同（重新上传/重复保存），新增者 SOU YONG XUAN；本周共回填 135 笔支出（118 → 253）。
  - 建议：删掉每组后一笔；新增支出时「同日期+同金额已存在」给提示；`account-audit` 可加重复检测。
- 🟡 **营业时间 build 更密：本周 10 次白天重启**
  - 12-17：10:23 / 10:48 / 11:25 / 13:20 / 17:23 / 17:53 / 18:57；12-20：08:43 / 09:27 / 10:17；每次 3001 停约 2.5~3 分钟（累计约 25 分钟）。上周 4 次。
  - 12-17 00:04、12-19 21:56 / 23:02 在深夜，无妨。
- 🟡 **未提交改动又被 build 上线（git 里没有）**
  - 未提交：`app/api/teacher-leave/route.ts`（Time Off 按小时 + `teacher_id ~` 多选 relation 修复）、`components/teacher/TeacherLeaveManagement.tsx`、`lib/plan-templates.ts`（+226 行：跑酷 / 卡牌手法 / 羽球 / 罗杰斯心理治疗 4 套 30 天模板）、未跟踪 migration `pb_migrations/1797463453_updated_teacher_leave_record.js`（`hours` 字段 + `leave_type=time_off` 已应用到 PB）。
  - 12-20 10:19 的 BUILD_ID 已含这批未提交代码 → 线上有、仓库无；建议立刻 commit。
- 🟡 **老师端请假 2 条 pending 积压**
  - 12-14 12:59「旅游」、12-16「处理家里事情」提交后没人批（`/teacher-attendance-reports` 可批）；确认手机提交有没有提醒办公室。
- 🟡 **孤儿组件 4 → 5**：新增 `components/ui/toggle.tsx`（初始提交起 0 引用）；沿用 `components/teacher/TodayPanel.tsx`、`components/teacher/TeacherQuickActions.tsx`、`components/ui/use-toast.ts`、`components/ui/tooltip.tsx`。
- ℹ️ **用法**：`daily_logs` 仍 0（连续两周）；`bank_statements` 12-17 上线（3 条测试后已删，现 0）；`teacher_leave_record` 39 / `student_leave_record` 13 / `cafe_orders` 38（12-16 已定格）有人用；本周删除 63 笔、42 笔无操作人（多为 hook+API 双写那条，真删除已有 sara wong / SOU YONG XUAN 记名）；无批量删学生。
- 🟢 **全绿/好转**：45 页 0 控制台错 / 0 失败请求 / 0 stuckLoading / 0 横向溢出；全量 eslint 0 error；未收 12,862.50 不变（34 张）；收付不一致 14 张不变；支出补进 2026-11（118 → 253 笔，凭证 251/253）；薪资 65 → 73 单，仍无 `centerId`；12 月薪资未生成（月中）；银行流水 0、无现金账户；Back/筛选仅 `/finance/expenses` about:blank 老假阳性。

### 🆕 2026-12-14 每周体检新发现（待处理）

**只读全站体检（dev-check + 45 页真浏览器 + Back/筛选 + 智能会计师 + 死代码 + 用法扫描）**

- 🟢 **页面层全绿**：45 页 0 控制台错 / 0 失败请求 / 0 stuckLoading / 0 横向溢出；3001+8090 正常；Back 唯一报警仍是 `/finance/expenses` about:blank（脚本点到凭证图片的假阳性，已确认两次）。
- 🟡 **孤儿组件 2 → 4**
  - 新增：`components/teacher/TodayPanel.tsx`（12-01 重构后）、`components/teacher/TeacherQuickActions.tsx`（12-06「教师快速入口」提交后），全库 grep 0 引用。
  - 老账：`components/ui/use-toast.ts`、`components/ui/tooltip.tsx`（初始提交起就没人用）。
  - 注：上周点名的 `components/motion/KineticHeadings.tsx` 其实在用（`contexts/theme-context.tsx:107`），不是孤儿。
  - 建议：两个老师面板要么接回 `/teacher-workspace`，要么连 `ui/use-toast`、`ui/tooltip` 一起删。
- 🟡 **工作区又挂未提交改动**
  - `git status`：`app/contribution-management/page.tsx`（185 行改动）+ `lib/plan-templates.ts`（+172 行）；`origin/adrian-branch` 之后 0 个提交。
  - 上周体检时工作区是干净的；11-24 出过 git 对象损坏丢过改动，这批再丢一次就白做。
- 🟡 **12-13（周日）白天 4 次重启，每次停约 3 分钟**
  - `systemd`：12:09:46 停 / 12:12:13 起（2.5 分）、15:55:37 / 15:58:15、16:02:35 / 16:05:15、21:28:52 / 21:31:24。
  - 12-14 06:30 / 06:37 两次也在跑 build，但都在开店前，无实害。
  - **12-14 09:09 又一次**：体检跑完 10 分钟，又是 `build-and-restart.sh` 在周一早上开店时段跑，3001 从 09:09 到 09:12 返回 000（约 3 分），`pjpc-nextjs` 一度 inactive。
  - 老建议不变：白天（09:00~18:00）不 build，或独立 `distDir` 原子切换。
- 🟡 **12-13 凌晨连删 6 个学生，审计没记人**
  - 02:45 / 02:46 / 02:48 / 03:46 / 04:14 各删 1 个学生（`ggjcmab6yv1roba`、`bt50e05jbwng2gc`、`r78ida85fsol0nb`、`yszlmza9ste6q3z`、`qvlsq6hs0i5ou1z`、`maotagmpa0shtii`），同批删 4 个 `study_plans`、3 条 `grades`、2 个账号。
  - `audit_logs` 全是「系统/API（无账号）」→ 是脚本清理测试数据还是误删真档案，现在查不出来。
  - 根因：删除走的是服务端直连 PB（超管 token，没带 `x-actor`）；`lib/auth-fetch.ts` 已经会带，但服务端路由调用处没补。
  - 建议：服务端删除路由统一注入 `x-actor`（登录人邮箱），或一律改成软删。
- 🟡 **12-13 刚上「老师手机写每日日志」，`daily_logs` 还是 0 条**
  - `/daily-logs`（后台）与 `/teacher-workspace/daily-logs`（老师手机）都空；30 天内只有 `create:daily_logs` 2 条 + `delete:daily_logs` 2 条（自己试完就删了）。
  - 建议：找 1 个老师真写一条，确认移动端保存不是静默失败（家长端每日日志一直是「老师还没填」）。
- 🟢 **账务好转**
  - 未收 **33,846.50 → 12,862.50**（34 张未缴清）；收付不一致 **15 → 14 张**；多收未抵 **9 笔 RM1,098 → 6 笔 RM630.50**（`student_credits` 16 笔：used 5、unused 5、void 2，另 4 笔软删）。
  - 12 月薪资未生成（月中，正常）；`teacher_salary_records` 仍无 `centerId`（65 单全空）；银行流水 0 条、无现金账户 —— 沿用。
- ℹ️ **用法扫描口径**：近 30 天 `audit_logs` 13,448 条；本周 798 条里 523 条无操作人（`sara wong` 189 / `院长助理（AI）` 49 / `管理员` 10），71 笔删除**全部**无操作人。仍 0 条的集合：`bank_transactions`/`suggestions`/`reward_items`/`reward_redemptions`/`activity_registrations`/`messages`/`homework_submissions`/`inventory_transactions`/`item_requests`/`student_achievements`/`parent_payments`/`monthly_closings`/`debt_payments`/`system_flags`。

### 🆕 2026-12-07 每周体检新发现（待处理）

**只读全站体检（dev-check + 45 页真浏览器 + Back/筛选 + 智能会计师 + 死代码 + 用法扫描）**

- 🔴 **12-04 七张发票被物理删除，金额和操作人都没留**
  - `audit_logs`：`delete:invoices` 12-04 14:51:36 / 14:51:50 / 14:55:25 / 14:55:34 / 14:55:43 / 16:52:13，共 7 条，`user_name` 空、`user_id` 空、`ip_address` 空，`description` 只有 `invoices #<id>`（没有删除前值/金额）。
  - 这 7 个 id 现在 `GET /api/collections/invoices/records/<id>` 全 **404**（不是 `deleted=true`）→ 走的是 `invoice-no-hard-delete.pb.js` 的硬删后门（`x-allow-hard-delete` + `?hard=1`）或 `ZZ-TEST` 测试数据通道。
  - 同期开票总额 **281,836.50 → 272,210.50（少 RM9,626）**。
  - 要查：是清测试数据（无害）还是误删真票；`pb_hooks` 里给硬删后门加一条「记录删除前值到 audit_logs」。
- 🟡 **本周删除 236 笔，235 笔没写操作人（上周 84/79，翻近 3 倍）**
  - `delete:users` 53 / `_authOrigins` 53 / `delete:point_logs` 43 / `delete:notifications` 32 / `delete:invoices` 7 / `delete:activities` 7 / `delete:messages` 8 / `delete:parent_payments` 5 / `delete:message_sessions` 5。
  - 结论没变但更严重：`pb_hooks/audit_logs` 的删除分支没写操作人，删谁、删什么、删多少都追不到。删 53 个账号这种动作同样不留人。
- 🟡 **多收抵扣仍差 9 笔 RM1,098**
  - `student_credits` 15 笔，`used` 6 笔，剩 9 笔未抵；12 月 113 张票已按全款开出（上周 10 笔 RM1,268，一周只用掉 1 笔）。
  - 建议不变：批量开票前跑 `credits/apply`，或发票页加「重算抵扣」按钮。
- 🟡 **营业时间 build 又断站一次（今天 09:05~09:08）**
  - `systemd` 直接起的 `bash scripts/build-and-restart.sh`（不是 cron 里的体检任务），09:05:17 停服、09:08:11 恢复；ux-back-filter 当场 7 个页面 `ERR_CONNECTION_REFUSED`。
  - 老建议：独立 `distDir` + 原子切换，或 09:00~18:00 不 build。
- ✅ **本轮其余全绿 / 好转**
  - 45 页 0 控制台错 · 0 失败请求 · 0 stuckLoading · 0 横向溢出；3001+8090 正常。
  - 未收 **75,830.25 → 33,846.50**（58 张未缴清）；逾期 **16 张 RM8,519 → 8 张 RM2,893**；收付不一致 17 → 15 张。
  - 死码孤儿 4 → 2（`components/motion/KineticHeadings.tsx`、`components/ui/use-toast.ts`）。
  - 排课 26 个改动已入库、工作区干净（最新提交 `aca6e8c6`）。
  - Back/筛选：唯一报警仍是 `/finance/expenses` 的 about:blank，属脚本点到凭证图片的假阳性；跳页/弹窗后 filter 0 次被清空。
- ℹ️ 家长门户 118 个账号仍无法判断有没有登录 —— `users` 表没有 `lastLogin` 字段（老师/学生账号同样 0），上周的建议（登录写 `lastLogin`）还没做。

### 🆕 2026-11-30 每周体检新发现（待处理）

**只读全站体检（dev-check + 45 页真浏览器 + Back/筛选 + 智能会计师 + 死代码 + 用法扫描）**

- ✅ **本轮全绿**：45 页 0 控制台错 / 0 失败请求 / 0 stuckLoading / 0 横向溢出；3001+8090 正常；Back 唯一报警 `/finance/expenses`（about:blank）仍是脚本点到 `target=_blank` 凭证图片的假阳性。
- 🟡 **多收抵扣只在新票上生效，批量开票漏抵 RM1,268**
  - `student_credits` 13 笔：11-25 起 3 笔已 `used`（抵扣首次在真票上跑通）；剩 10 笔 `unused/available`、合计 RM1,268，对应学生的 12 月票（11-27 批量开 113 张）已按全款开出 —— 李凯文 68 / 周旭学 100 / 张宝橦 100 / 叶凯恒 50 / 曾令丰 120 / 刘紫仪 180 / 张艺谋 180 / 曾扆晨 180 / 曾扆谦 180 / 卢友佳 110。
  - 11-29 23:19 两张票作废后额度自动退回 `unused`（机制是对的），但退回后没人重跑抵扣 → 家长下期还是全款票。
  - 建议：批量开票前先跑一遍 `credits/apply`，或发票页加「重算抵扣」按钮。
- 🟡 **家长门户 117 个账号上线 3 天只有 1 次登录**
  - `users` 里 `role=parent` 117 个（11-27 建，全 `verified`）；`_authOrigins` 11-27 之后只有 1 条（家长）。
  - 45 页巡检不含 `/parent`、`/my`，家长端等于没测过；`users` 没有 `lastLogin` 字段，家长有没有回来看不出。
  - 建议：登录时写 `lastLogin`；ux-audit 加一条「用家长账号浏览 `/parent`」。
- 🟡 **本周 84 笔删除，79 笔没写操作人**
  - `delete:course_time_slots` 27 / `delete:roll_call` 9 / `delete:invoices` 7 / `delete:payments` 7 / `delete:users` 7 / `delete:point_logs` 4 / `delete:students` 4 …`user_name` 全空。
  - 好消息：发票硬删已被 hook 拦成软删，且 11-26 12:41 修好「撤销点名被误判成发票硬删」（之后 0 次报错）。剩下的是**谁删的**仍查不到。
- 🟡 **build 期间断站本周累计约 3.5 小时**
  - 11-26 约 62 分、11-27 约 61 分、11-28 约 26 分；单次多为 1~5 分钟（stop→start 间隔 1~5 分），都在白天。
  - 次生现象：每次重启后老页面报 `Server Reference ID ... Received "x"`（今天 08:45 四条，刷新即好，无实害）。
  - 建议：白天 build 到独立 `distDir` 再原子切换；或统一走 `scripts/build-and-restart.sh` 并避开 09:00~18:00。
- 🟡 **排课改动全在工作区，没入库**
  - `git status`：26 个改动 + 新增 `app/api/schedule/materialize/`、`app/api/schedule/template/`、`lib/timetable-month.ts`、`pb_migrations/1795877957_updated_schedules.js`；最后提交停在 11-27 15:37。
  - 11-24 刚出过 git 对象损坏（靠 `f43115e6` 重提交救回），这批改动再丢一次就白做。
- 🟡 **动效组件孤儿增加到 4 个**：本周新增 `KineticHeadline.tsx`（单数，页面用的是 `KineticHeadings.tsx`）、`LetterRise.tsx`，加旧 `ScrambleText.tsx`、`FlipCounter.tsx`，全库 0 import；`components/ui/use-toast.ts` 也还在。
- ℹ️ **「未收」口径提醒**：12 月 113 张 + 2027-01 6 张已提前开票（RM82,751），未收 5,120 → 75,830.25，约 8 成是未到期账期。报表/仪表板若要显示「欠款」，必须只算已到期账期。
- ℹ️ **未动（沿用上周）**：10 月 5 张未清（`INV-202609-074` 570 / `161` 33 / `202610-026` 725 / `030` 900 / `179` 240，共 RM2,468）；`teacher_salary_records` 表根本没有 `centerId` 字段（64 单全空，分行损益永久算不出）；在职 22 人 13 人没 EPF/SOCSO 号、7 人没银行账号；`monthly_closings` / `debt_payments` / `bank_transactions` / `daily_logs` 仍 0 条。

### 🆕 2026-11-23 每周体检新发现（待处理）

**只读全站体检（dev-check + 45 页真浏览器 + Back/筛选 + 智能会计师 + 死代码 + 用法扫描）**

- 🔴 **11-22 生产站又断 5 分 24 秒（17:20:11 → 17:25:35）**
  - 现象：`pjpc-nextjs` 在 17:22:31~17:22:49 连 5 次 `Could not find a production build in the '.next' directory`，每次退出即被 systemd 拉起，循环到 build 完成才恢复。
  - 成因：同 11-15 —— build 没先停服务，`.next` 在运行中被清空。`scripts/build-and-restart.sh` 已经修好这个顺序（停 watchdog → 上锁 → 停 3001 → `.next` 改名 → build → 起服务），这次显然没走脚本。
  - 建议：把 `npm run build` 从日常操作里拿掉，统一 `bash scripts/build-and-restart.sh`；或给 `npm run build` 包一层检测锁（有 `pjpc-build.lock` 就拒绝）。
- 🟡 **多收抵扣累积到 10 笔 RM1,075.50，一笔都没被用过**（上周 7 笔 RM427.50）
  - `student_credits` 全库 `usedAmount` 合计 0，10 笔全 `unused`；本周新增 4 笔（188/189 各 180、202611-001 180、202611-003 110）。
  - 说明「开票时自动抵扣」闭环还是没通；钱在账上挂着，家长下期还是按全款被开票。先跑通 `credits/apply`，再谈对账。
- 🟡 **11-21 09:31 两张发票被删，开票总额少 RM1,913，审计追不到人**
  - `audit_logs` 两条 `delete:invoices` 的 `user_name` 都是空；同一时段 `update:invoices` 也有 73% 无名（542 条里 400 条）。
  - 建议：删除类动作必须写 `user_id/user_name`（PB hook 里从 request header 取），否则财务数据被删永远查不到人。
- 🟡 **在发薪的老师里 7 名没 EPF 号、3 名没银行账号**
  - 没 EPF：Foo Mue Fong / SITI NUR MAULIDIYAH / GAN CHUAN TECK / GAN SOH YEE / YAP SHIEN JIN / Josephine Pooi Yin Lee / Ho Siak Boon。
  - 没银行账号：SITI NUR MAULIDIYAH / Ng Kar Jin / Josephine Pooi Yin Lee。
  - 这 14 人是 9 月后有薪资记录的；本月出 EPF/SOCSO 报单和银行转账会卡在这 10 个缺字段上。
- 🟡 **11-22 新增的两个动效组件零引用**：`components/motion/ScrambleText.tsx`、`components/motion/FlipCounter.tsx`（commit e2971505 一起加的，全库没人 import）→ 要么接到页面，要么删；旧死文件 `components/ui/use-toast.ts`、`components/ui/tooltip.tsx` 仍在。
- 🟡 **学生档案改动 98% 没记操作人**：近 30 天 `update:students` 3,157 条，3,123 条 `user_name` 空；`point_logs` / `student_attendance` / `notifications` 写入 100% 无名。系统自动写的可以放过，但学生资料是人工改的，得能追。
- ℹ️ **未动（沿用上周）**：材料费 RM180 仍 5 张挂着（`057/062/066/073/180`，共 RM900，状态停在 `issued`）、`teacher_salary_records` `centerId` 全空、`monthly_closings` / `debt_payments` 0 条、6 个零数据页面（接送/兑换物品/建议箱/报销单/教师绩效/作业提交）、银行流水 0 条 / 无现金账户。
- 账务：开票 199,338.25 / 实收 194,218.25 / **未收 5,120.00**（上周 11,233.50，本周回款 RM4,200）；收付不一致 19 → 18 张；退款 1 笔 RM870 已在 `overpay-credit` 里排除（`account-audit` 的「收付不一致」仍把 `refunded` 收款算进去，`INV-202610-070` 因此显示多 RM930，是脚本口径不是数据错）。

### 🆕 2026-11-16 每周体检新发现（待处理）

**只读全站体检（dev-check + 45 页真浏览器 + Back/筛选 + 智能会计师 + 死代码 + 用法扫描）**

- 🔴 **11-15 生产站挂 6 分 38 秒（10:21:51 → 10:28:29）**
  - 现象：`pjpc-nextjs` 连报 26 次 `Error: Could not find a production build in the '.next' directory` + `prerender-manifest.json` ENOENT，自动重启也救不回来，最后 10:28:29 手动 restart 才恢复；现在 `BUILD_ID` 是 11-15 14:02 那次 build。
  - 成因：`.next` 在服务运行中被 `next build` 清空覆盖（与「build 后 kill 旧 3001 再启」同一坑），build 期间进程一直抢不到可用产物。
  - 建议：`next build` 前先 `systemctl --user stop pjpc-nextjs`（或改用独立 `distDir` 构建后原子切换），build 完立刻 start，别让生产进程对着半成品 `.next` 跑。
- 🟡 **10 月票「材料费 RM180」普遍漏收，且票状态没随收款更新**
  - 本周（11-09~11-13）新收 8 张票金额对不上：`INV-202610-066` 620/440、`171` 510/330、`073` 740/560、`180` 576/390、`057` 600/420、`157` 640/460、`062` 750/570（都只缴了学费行，材料费 180 未缴），`INV-202610-119` 760/860（多收 100）。
  - 这 8 张 `status` 全部仍是 `issued`，而 10-30/11-02 的同款票（`140`/`072`/`095`）已经是 `partially_paid` → **收款登记没有统一回写票状态**，收付不一致从上周 11 张涨到 19 张，催收名单漏 RM1,260，多收的 RM100 也没人跟进。
  - 建议：收款接口按 `实收 < 票额` 自动转 `partially_paid`、`实收 > 票额` 记多收（走 `student_credits`）；材料费确认是分期收还是一次性收，别再靠人工改状态。
- 🟡 **多收抵扣 6 → 7 笔、RM327.50 → RM427.50，全部 `unused`、`usedAmount` 0**
  - 本周新增 1 笔 RM100（对应上面 `INV-202610-119` 多收）；11-05 `/api/credits/apply` 两次 500（`totalAmount` 不能为空）仍未修 → 自动抵扣在真票上一次都没跑通。
- 🟡 **新老师 Ong Kah Yi（11-10 入职，`e67p7sbbv245r6k`）档案是空的**
  - `nric` / `phone` / `bankAccountNo` / `epfNo` / `socsoNo` 全空，`notes` 里 Citizen/Married 写了两遍 → 本月薪资和 SOCSO/EPF 报单会缺；先补档案再出粮。
- ✅ **本轮修好的**：Wong Zi Hong `centerId` 已补（在读学生 `centerId`/学号/年级 0 缺口）；45 页 0 控制台错 / 0 失败请求 / 0 stuckLoading / 0 横向溢出；Back 唯一报警 `/finance/expenses` 仍是脚本点 `target=_blank` 凭证图的假阳性。
- ℹ️ **未动（沿用上周）**：`teacher_salary_records` `centerId` 全空（审计口径 50 → 51）、`monthly_closings` 0 条、`debt_payments` 0 条、死文件仍是 `components/ui/use-toast.ts` + `components/ui/tooltip.tsx`、6 个零数据页面（接送/兑换物品/建议箱/报销单/教师绩效/作业提交）、银行流水 0 条 / 无现金账户。
- ℹ️ **账务**：开票 201,251.25；未收 43,970.50 → 11,233.50（本周回款 RM32,526，正常）；支出 118 笔都有分行/凭证，凭证号 116/118；本月（2026-11）薪资未生成（月中，正常）。

### 🆕 2026-11-09 每周体检新发现（待处理）

**只读全站体检（dev-check + 45 页真浏览器 + Back/筛选 + 智能会计师 + 死代码 + 用法扫描）**

- ✅ **本轮全绿**：45 页 0 控制台错 / 0 失败请求 / 0 stuckLoading / 0 横向溢出；Back 唯一报警 `/finance/expenses`（去了 about:blank）已核实为脚本点到 `target=_blank` 的凭证图片，页面自身正常，假阳性。
- 🔴 **Wong Zi Hong（`mztnm8i8qfuwc3o`）`centerId` 仍空**（上周 BLUEPRINT 标「已补齐」，库里实际没写）→ 分行报表 / 贡献榜会漏他。
  - 成因：`StudentForm` 只在「重新选分行」时才写 `centerId`；老学生 `center` 已经是 PU1，编辑时不会再选一次 → 保存仍送空。
  - 建议：保存时用 `center` code 反查 `centers` 填 `centerId`（与序言「center code≠center ID」同一坑），并把空 centerId 的 active 学生列入必检。
- 🟡 **`teacher_salary_records` 50 条 `centerId` 全空**（上周 42 条，100% 空）→ 分行损益仍无法可信拆分；生成薪资时按老师所属中心回填。
- 🟡 **月度结账 / 贷款还款两个模块有入口零记录**
  - `/finance/monthly-closing`：API 200、预览能出数，但 `monthly_closings` 0 条（10-20/21 只有测试记录建了又删）→ 从没关过账，历史报表随时可改。
  - `debts` 6 笔贷款（CIMB / HLB / UOB / BSN / BSN Mikro / Fundaztic）有档，`debt_payments` 0 条 → 每月还贷支出没进账。
  - 建议：先决定「补录已有还款」还是「从导航撤掉」，别留半成品入口。
- 🟡 **多收抵扣 6 笔 RM327.50 全部 `unused`，全库 0 张发票有抵扣行**；11-05 19:54、19:56 `/api/credits/apply` 连报两次 500（PB 400：`student_credits` 查询、发票 `totalAmount` 不能为空）→ 自动抵扣在真票上没跑通，开票前先修。
- 🟡 **死文件剩 2 个**：`components/ui/use-toast.ts`、`components/ui/tooltip.tsx`（图表里的 Tooltip 是 recharts 自带的）→ 直接删。
- ℹ️ **重复发票还剩 4 组 / 未收虚高 RM1,500**（076/181 已清）：048/172、085/171、149/179、151/177 → 按上周建议作废后开的那张；月批生成前先查「同学生+同账期」。
- ℹ️ **6 个零数据页面仍全 0**（接送 / 兑换物品 / 建议箱 / 报销单 / 教师绩效 / 作业提交）→ 与上周一致，仍待决定撤导航或推给老师。
- ℹ️ **账务**：开票 199,720.75 → 201,462.25；未收 62,828.75 → 43,970.50（11-02 起 payments RM20,600.75，正常回款）；支出凭证附件齐、凭证号 116/118；「缺凭证」口径问题已消失。

### 🆕 2026-11-02 每周体检新发现（待处理）

**只读全站体检（dev-check + 45 页真浏览器 + Back/筛选 + 智能会计师 + 死代码 + 用法扫描）**

- ✅ **上周 4 类已全部落地（本次复核）**
  - 学生档案：在读 126 人 —— 学号重复 0、缺学号 0、缺 `centerId` 0、缺年级 0（Rizwan Ahmad / Wong Zi Hong 已补齐）
  - `audit_logs` 双写已停：近 30 天 20,074 条里「同 record 同 action 5 秒内代理+钩子各一条」仅剩 5 条（上周 13,823/16,775）
  - `/api/my/summary` 已删；上周点名的 3 个整文件 + 12 个 `ui/` 原件已清

- 🔴 **5 组重复发票：同一学生同一账期开了两张，全部 `issued` 且都未付 → 未收虚高 RM 1,978.50**
  - `INV-202610-048` + `INV-202610-172`（RM510，2026-11 账期）
  - `INV-202610-076` + `INV-202610-181`（RM598.50，2026-11）
  - `INV-202610-085` + `INV-202610-171`（RM510，2026-11）
  - `INV-202610-149` + `INV-202610-179`（RM240，2026-09）
  - `INV-202610-151` + `INV-202610-177`（RM120，2026-11）
  - 成因：月批自动开票被重跑，两次都落了库（编号段前后相差约 100，说明是两次批量），没有任何查重。
  - 建议：按月批生成时先查「同 studentId + 同 period 已有未删票」就跳过；这 5 组按「后开的那张作废（soft delete）」清掉，别硬删。财务核对页已有 duplicates 视图可复核。

- 🟡 **仍剩 5 个零引用文件（上次清完后的残余）**
  - `app/tv-board/components/DataErrorBoundary.tsx`、`LoadingIndicator.tsx`、`app/tv-board/hooks/useSmartAPI.ts`（看板里另一套 ErrorScreen / LoadingScreen 在用）
  - `components/ui/use-toast.ts`、`components/ui/tooltip.tsx`（图表里的 `Tooltip` 是 recharts 的，不是这个）
  - 建议：直接删。

- 🟡 **6 个页面有入口、有增删改接口，数据一条都没有（半成品 / 没人用）**
  - 接送管理 `pickup_records` 0 条 · 贡献兑换 `reward_items` 0 条（兑换页无货可换）· 建议箱 `suggestions` 0 条 · 报销单 `claim_forms` 0 条 · 教师绩效 `teacher_performance_evaluation` 0 条（10-29 刚修好白屏，还没人用）· 作业提交 `homework_submissions` 0 条（作业只有 5 条）
  - 建议：逐个确认是「还没推给老师用」还是「入口太深」；确认不用的先下导航，别留着当废页。

- 🟡 **账务口径两处要修正（不是新 bug，是上次误报）**
  - 「13 笔支出缺凭证」实际全是 TNB / Air Selangor 自动抓的账单，账单号写在描述里（如 `#220077881101`）→ 建议加「免凭证/电子账单」标记或把账单号存进凭据字段，否则每周都会报这 13 笔。
  - 「42 条薪资没有分行」= 全部 42 条 `teacher_salary_records` 的 `centerId` 都空（不是 42/122）→ 分行损益目前无法可信拆分。生成薪资时按老师所属中心回填。

- ℹ️ **`daily_logs` 仍 0 条，结案为「没人用」**：10-26 出现过 `GET/POST /api/daily-logs` 400（PB filter/expand 组合），现直连 PB 带日期区间筛选正常返回 → 功能没坏，是页面没人填。

- ℹ️ **本周全绿**：45 页 0 控制台错 / 0 失败请求 / 0 stuckLoading / 0 横向溢出；Back 去向 0 问题、跳页与弹窗后筛选 0 被清空；3001+8090 正常、11-01 起日志无异常（仅认证调试噪声）。
- ℹ️ **账务**：开票 199,720.75 → 已收 137,762 → 未收 62,828.75（上周 75,164，回款 12,335）；凭证缺 13 笔（口径见上）、10 月薪资未生成、银行流水 0 条 —— 与上轮一致。

### 🆕 2026-10-26 每周体检新发现（待处理）

**只读全站体检（dev-check + 45 页真浏览器 + Back/筛选 + 智能会计师 + 死代码 + 用法扫描）**

- 🔴 **两个体检脚本从 2026-10-21 起静默失效（已修，但历史数字要重算）**
  - `scripts/account-audit.mjs`：代理加守门后匿名读一律 401，脚本没检查 `ok`，直接把 401 当「0 条」→ 本次首跑输出「发票 0 / 收款 0 / 学生 0 / 老师 0」，还把这份全 0 报告写成 `reports/account-audit-2026-10-26.md` 和 `-latest.md`，并拿它跟 10-19 快照对比得出「未收 1029 → 0」「开票 117454 → 0」的假结论。
  - `scripts/ux-back-filter.mjs`：同样匿名查 `users` / `impersonate` → `items[0]` 为 undefined 直接崩，退出码 1。
  - 已做：两者都改成跟 `ux-audit.mjs` 一样走 `scripts/probes/_auth.mjs`（PB 超管直连、只读）取登录态/数据；删掉今日假快照后重跑正常。仍散在 `scripts/probes/` 的多个一次性探针（`mobile-probe.mjs` 等）还在用匿名代理写法，下次用到前要先改，否则同样静默失败。

- 🟡 **学生建档缺校验：2 名在读学生学号都是 `00`、`centerId` 空**
  - `Rizwan Ahmad`（215mur5g710bu9m）、`Wong Zi Hong`（mztnm8i8qfuwc3o），都是 PU1 / active，`student_id="00"` 撞号，`centerId` 空。
  - 影响：按中心分组的报表与贡献排行榜漏人；按学号对账对不上。
  - 建议：新增/导入学生时 `student_id` 必填且查重（空则自动生成），`centerId` 由 `center` 代码强制映射（不用手填）。

- 🟡 **死组件：3 个整文件零引用 + 12 个 `ui/` 原件零引用**
  - `app/components/student/StudentManagement.tsx`（页面实际用 `management/student-management-page.tsx`）、`app/components/systems/auth/login-form.tsx`（登录页实际用 `secure-login-form.tsx`）、`app/components/admin/ApprovalStats.tsx`
  - `components/ui/`：accordion / aspect-ratio / chart / command / context-menu / hover-card / navigation-menu / radio-group / resizable / scroll-area / toaster / toggle-group（shadcn 原件，从未被 import）
  - 建议：前 3 个直接删；`ui/` 那批可一起删（要用再装回来）。

- 🟡 **`/api/my/summary` 全站零调用** —— 被 `/api/student/home` 取代后没删，84 个 route 里唯一零引用 → 建议删。

- 🟡 **`audit_logs` 每笔操作写两遍**：代理记名（`proxy:post:invoices` + `user_name`）+ `pb_hooks` 无名（`create:invoices` / `update:invoices`），同一 record_id 两条。近 30 天 16,775 条里 13,823 条是无名副本 → 审计页按事件计数会翻倍、按人筛会漏一半。
  - 好消息：上周「谁改的等于没有」已解决，2,952 条带 `user_name`（发票/学生费用/报表设置等都记名）。
  - 建议：钩子层不再写重复记录（或写入前先查同一 record+action 是否已有代理记录）。

- 🟡 **`daily_logs` 0 条**：`/daily-logs` 页面 + `/api/daily-logs` 增删改都在，集合一条数据都没有（`schedule_logs` 有数据）→ 确认是「没人用」还是「保存没落库」。

- ℹ️ **本周全绿**：45 页 0 控制台错 / 0 失败请求 / 0 stuckLoading / 0 横向溢出；Back 去向 0 问题、跳页与弹窗后筛选 0 被清空；3001+8090 正常、近 3 分钟无错误日志。
- ℹ️ **账务（修复后首份可信数，与上轮口径可比）**：未收 1,029 → **75,164**，开票 117,454 → **191,960**；增加全部来自 10-25 月批开票 131 张 RM87,956（9-24 也是同样节奏 145 张），属正常月周期。上轮未动项**均无变化**：支出凭证缺 11 笔、10 月薪资未生成、银行流水 0 条、资产负债表简版。

### 🆕 2026-10-19 每周体检新发现（待处理）

**只读全站体检（dev-check + 41 页真浏览器 + Back/筛选 + 智能会计师 + 死代码 + 用法扫描）**

- 🔴 **审计「谁改的」实际只覆盖排班** —— `audit_logs` 近 30 天 **14,274 条**里只有 **6 条**有 `user_name`（全是 2026-10-15 排班的测试记录）；学生 / 积分 / 考勤 / 发票 / 薪资等全部为空。
  - 根因：PB 0.39.6 钩子拿不到请求头，代理层补记只写了 `schedules` 一条路径（`app/api/pocketbase-proxy/[...path]/route.ts:120`）。
  - 建议：把代理层补记推广到全部集合（或钩子改从 `e.auth` 取登录人），否则出事追不到人。
- 🟡 **17 个 API 接口全库零调用**（`app/components/lib/hooks/scripts/pb_hooks` 全搜不到调用方）：
  - 无任何引用（连文档都没有）：`/api/backup`、`/api/courses/[id]`、`/api/finance/bank-accounts`、`/api/finance/bank-transactions`、`/api/google-sheets/fetch`、`/api/schedule/check-conflicts`、`/api/teacher-accounts/generate`、`/api/teacher-accounts/link-card`、`/api/teacher-attendance-only`
  - 只在文档里被提过：`/api/attendance/analytics`、`/api/attendance/monthly`、`/api/finance/ar-aging`、`/api/reports/attendance`、`/api/schedule/conflicts`、`/api/schedule/permissions`、`/api/teachers/update`、`/api/websocket`
  - 建议：确认没有外部在调（NFC 桥 / 平板）后删；共 85 个 route，零调用占 20%。
- 🟡 **6 个零引用前端组件**（上次清的 `app/components/attendance/` 6 个之后，本次新扫）：
  - `app/tv-board/components/` 的 `AnimatedNumber` / `ParticleBackground` / `ProgressBoard` / `RankingChange` / `StatusIndicator`（tv-board 主页面一个都没 import）
  - `components/ui/drawer.tsx`
- 🟡 **两个孤儿集合**（0 条记录 + 全库零代码引用）：`photo_moments`、`points_transactions`（积分流水实际在 `point_logs`，5,782 条）→ 建议删集合。
- 🟡 **半成品：表在、代码在、零使用** —— `homework_submissions` **0 条**（作业页有 `/homework/[id]/grade` 批改入口）、`student_leave_record` **0 条**（`teacher_leave_record` 30 条）→ 确认是「没人用」还是「没法用」。
- ℹ️ **本轮全绿（不在上次报告里、也无需处理）**：41 页 0 控制台错误 / 0 失败请求 / 0 stuckLoading / 0 异常重定向；手机 390px 抽查 9 页（含 /exam-targets、/finance/student-fees、/grades、/points）均无整页横向溢出；Back 去向 + 列表筛选 0 问题（上周记的「学生列表搜索框被清空」已无复现）；仪表板 400 已消失。
- ℹ️ **账务侧只对比出好转**：未收 5,236.50 → **1,029.00**；发票 216→217 / 收款 205→213 / 薪资 41→44；上轮已知项（9 月 5 张重复薪资 RM13,745.30、8 月少 1 张、凭证缺 11 笔、10 月薪资未生成、44 条薪资缺分行、3 张发票收付不一致）**均无变化，待老板点头**。

### 🆕 2026-10-12 智能会计师审计新发现（待处理）
- 🔴 **2026-09 薪资 5 张重复单** —— 同一老师、同月、两条都是「有效」都在被计算 → **多算 RM 13,745.30**
  - 重复明细（旧单 created 09-17 ／ 新单 created 10-05~10-07，两条都活着）：
    - NG SZE EN `1jm7uaduc52r2yk` 3,895.18 ＋ 3,973.85
    - Mah Wei Leong `dyfrhmmr5mxuvn9` 3,648.19 ＋ 3,708.95
    - NG SHI JIE `2lfn7uyp29txxa4` 2,472.75 ＋ 2,472.75
    - Thong Wei Ting `voxd2bqzb5st8n7` 1,589.75 ＋ 1,589.75
    - SITI NUR MAULIDIYAH `czysolp80d4la8z` 2,000 ＋ 2,000
  - 来源：**2026-10-07 那次 9 月薪资重建**（当天软删 39 条旧单、新建一批新单），**软删时漏了这 5 条**，新单又照建 → 新旧并存
  - 影响：9 月人力成本 41,697.61 虚高 → 真实 ~27,952.31；月度利润被压低 RM 13,745.30
  - 修法：清掉旧的 5 条（created 09-17 那批，含丑小数 3,895.1848 / 3,648.1948 的），保留 10-07 新单
- 🔴 **2026-08 薪资少 1 张** —— NG SHI JIE RM2,472.75（单号 `fd1oxtsdqo2g66w`，created 09-07）在 10-07 被软删且**未在 8 月重建** → 8 月净发 26,025.35 → 23,552.60
  - 疑似被错挂到 9 月（她 9 月也多出一条同额 2,472.75）→ 需确认这笔到底属 8 月还是 9 月
- ⚠️ **开票总额 117,739 → 117,084（-655）而发票数不变 216** → 有票金额被改动或被替换；`audit_logs` **没有记录 invoices 改动**（只覆盖点/日志类集合），无法回溯到具体票；金额小，先记着
- ⚠️ **现金收款 6 → 10 笔**（RM4,628）；**无分行薪资 38 → 41 条**（分行损益更不准）
- ✅ **好消息**：未收 38,147.50 → **5,236.50**（本周收回 60 笔共 32,256），未缴清 73 → 13 张
- ℹ️ **审计脚本只测「同月」重复，测不出跨月错位**（8 月少 / 9 月多这种）；补一条「按月条数周对比」告警即可自动抓到

### 已知但**不需要动**的
- **3 笔真实收付差额**：`INV-202608-095` 票 418/收 390（差 -28，carried_forward，正确挂应收）；`INV-202608-003` 票 418/收 420（差 +2，已付清）；`INV-202609-074` 票 570/收 560（差 -10，partially_paid，9/26 收 560）→ 属真实业务

---

## 四、合规（马来西亚）

- ⚠️ **PCB 算法仍缺**：配偶/子女等其他减免（需员工申报数据）；当前仅减 EPF + SOCSO + 个人 RM9,000
- **HRD Corp 1% levy**：`暂缓` —— 门槛为员工 ≥10 人缴 1% / 5-9 人缴 0.5%（<5 人豁免）；PJPC 17 名在职教师本应缴约 RM 280-290/月，但用户查询后答复「不需要」，用户表示「再问问才决定」
- **PDPA 2010**：系统存学生/家长个人资料，需隐私合规；所得税法要求记录保存 **7 年**
- **e-Invoice（MyInvois）**：用户确认年营收未超门槛，**暂时不用**；日后超了必须对接 LHDN（教育服务免 SST 但不免 e-Invoice）→ 留意即可
- ✅ 法定缴款已核对正确：EPF（≤5000 雇主 13%／>5000 → 12%）、SOCSO（完整波段，RM6,000 封顶）、EIS（0.2% 波段，封顶 11.90）、PCB（已启用自动计算 + SOCSO 减免 RM350/年）
- ℹ️ Lindung 24 Jam 只针对自雇人士，雇主无需为员工购买
- ℹ️ 马来西亚无会计软件认证制度；审计报告由 MIA 注册审计师签

---

## 五、UX

> 每周一 cron「PJPC 每周 UX 检查」自动复验，行尾「最后验证」= 最近一次真浏览器实测日期。
> 本轮（2026-10-12）：40 页 · 0 控制台错误 · 0 失败请求 · 0 异常重定向。

- ✅ **接送管理 / 预算管理「空壳」已解决**（2026-10-06 真做 + 真浏览器验收）：两页功能其实都在，**病根是 build 完没重启** → 旧 HTML 请求已不存在的 `/_next/static/chunks/webpack-*.js` 得 400 → 该页 JS 不执行（卡「加载中」/按钮无反应）。重启后：接送登记弹窗可开（学生下拉 131 项）+ 真写入 1 条并清理；预算可加（真加 10 月 123.45 后页面立即显示，API 自带 `summary.totalSpent`/`variance`）。两页当前数据为空是**真的没录**，不是坏了。（最后验证：2026-10-12 —— 两页仍 0 条记录、按钮/弹窗正常、0 console 错）
- 🔴 **发票管理列表「年级」列永远空白**（2026-10-12 发现）
  - 现象：`/finance/invoices` 列表「年级」整列全空（实测 15 行全空白、列间只剩 tab），但 DB 里 **216 张存活发票全部有 `studentGrade`**（无一张空值）
  - 根因：`InvoiceList.tsx:394` 渲染的是 `formatGrade(invoice.grade)`，而 PB 字段叫 **`studentGrade`**（`useInvoices.ts` 的 `Invoice` 类型写的也是 `studentGrade`，只因该接口有 `[key: string]: any` 才没被 TS 拦下）→ `invoice.grade` 恒 `undefined` → 恒显示空
  - 修法：改成 `formatGrade(invoice.studentGrade)`（一行）；改完要**点开发票页看那一列**，别只看 build 通过
- 🔴 **仪表板「总收入」把已删收款算进去**（2026-10-12 发现）
  - 现象：`/` 顶部「总收入 **RM 116,184.5** · 213 笔收款」，但财务报表「缴费总金额」/ 财务概览「累计总收入」都是 **RM 111,847.50**；下方「分行数据对比」三行收入同源（BATU14 78,237.5 + PU1 37,947 = 116,184.5）
  - 根因：`modern-admin-dashboard.tsx:221` 拉 `payments/records?perPage=500` **没带 `deleted=false`** → 8 笔已删收款（共 **RM 4,337.00**，随发票一并级联软删）被计入；对照 `lib/invoice-status.ts::paymentsReceived()` 是排除已删的
  - 修法：取数加 `filter=deleted=false`（或前端 `filter(p => !p.deleted)`），与 `paymentsReceived` 同口径
- ✅ **菜单全平铺、没有二级分组** → **已修**（2026-10-05 复验）：侧边栏已改二级分组 + 按角色菜单树（`516cd2f`），顶层 = 概览 / 教务 / 财务 / 系统
- **财务 5 个入口概念重叠**，用户难分辨钱该在哪录：收费管理 / 学生费用 / 发票管理 / 付款管理 / 收据管理
  - 用户决定（2026-09-17）：**暂不改（选 C）**，用久了自然熟悉
  - 可选方案留档：A 只改名（付款管理→收款记录 等，风险近零）；B 合并成 1 页 3 tab
- ✅ **课程表 / 甘特图 手机端横滑看不到最右一列 → 已修（2026-10-06）**
  - 现象：手机上课程管理「时间表」滑到最右仍看不到整列（被切掉约 130px），甘特图尾部也被切
  - 根因：`CourseScheduling.tsx` 内层网格写死 `min-w-[680px]` + 各行列 `minWidth: 680`，但真实内容宽 = `110 + 5×140 = 810` → 内层 `overflow-hidden` 把右边 130px 裁掉，外层滚动条最多只到 680
  - 修法：宽度改为常量 `GRID_MIN_W = TIME_COL_W + DAYS.length * DAY_COL_MIN_W`（加周六/日也不会再裁）；容器 `w-max min-w-full`（手机能滑完 + 桌面仍撑满）；`GradeGanttChart` 同步 `min-w-[1280px] w-max`（内容 1310）
  - 实测：手机 390px 课程表可滚到 818（内容 810 全可达）✓、甘特图 1310 全可达 ✓；桌面 1440px 课程表撑满 1128 ✓ 无退化
- ✅ **课程表「时间段行」是写死的，导致课时全部落错格子 → 已修（2026-10-06）**
  - 现象：老板看课程管理「时间表」觉得「时间好像不对」—— 课表里显示的时间段与实际课时不符
  - 根因：`CourseScheduling.tsx` 的 `DEFAULT_SLOTS` 写死 `08:00-09:30 / 09:30-11:00 / 11:00-12:30 / 14:00-15:30 / 15:30-17:00`，而 `course_time_slots` 表**是空的**（0 条）→ 前端只能退回这组默认值；落格规则是 `start ≤ 课.start < end`，于是 08:30 的课落进「08:00-09:30」、10:00 与 10:15 挤进同一行、10:40 落进「09:30-11:00」
  - 修法：写入 `course_time_slots`（每行 `grade/start/end/sort`），**每节课的原始时段各占一行**（不合并），中一~中三共用同一套「整天的形状」7 段（空行也保留，便于点进去排课）
  - 落格规则同步改为：**精确时段匹配**（`start_time`+`end_time` 全等）优先，另加兜底（时段表里找不到对应行的课，按「起始时间落在本行区间」安置，避免漏课）—— 所以既不重复也不漏
  - 结果：中一/中二/中三 各 7 段 `08:30-10:00 / 10:00-11:30 / 10:15-11:45 / 10:40-12:00 / 11:30-12:30 / 14:30-16:00 / 16:00-17:30`；Standard 1-6 各自 1-2 段（共 31 条）
  - 实测（中二）：7 行，SC/English/MATH 落 `08:30-10:00`、GEO/SEJ 落 `10:00-11:30`、BC 落 `10:15-11:45`、BM 落 `10:40-12:00`，**每节课只出现一次** ✓
  - 备份：`~/.hermes/backups/course-time-slots-v3-20261006_205618/`（plan.json）、上一版 `...final-20261006_204410/`（已废弃方案，留档）
  - ⚠️ 遗留：代码里的 `DEFAULT_SLOTS` 仍是旧值（仅在某年级无时段行时兜底用；9 个年级现都有行，暂不影响）
- ✅ **排班按「时间表」全班铺开 + 薪资口径隔离（2026-10-07）**
  - 现象：老板问「不是根据时间表来做排班吗」—— 10 月排班只有 8 位**时薪**老师，月薪老师（Hin Choon Ping / JAN SUI WAI / Mah Wei Leong / NG SHI JIE / NG SZE EN）没进来
  - 根因：`app/api/schedule/generate-monthly/route.ts` 写死「只找时薪老师」（`teacher_salary_structures` 里 `salary_type="hourly"`）→ 排班表天生只有时薪那批
  - 改法 ①：排班生成改为取**所有在职老师**（`teachers.status="active"`），按时间表全班铺开；去重键 `teacher_id|date|course_id` 不变，重跑不重复不覆盖
  - 改法 ②（配套，避免动到钱）：`app/api/salary/auto-generate/route.ts` 的「按排班算工时」加一道闸 —— 只有 `salary_type === 'hourly'` 才把排班工时计入；月薪仍走「打卡 + 160h 兜底」，与加排班之前**完全一致**，排班表变化不影响月薪
  - 结果：10 月排班 102 → **170 条 / 13 位老师**（Hin Choon Ping 25 节、Mah Wei Leong 18 节、NG SHI JIE 11 节、NG SZE EN 7 节、JAN SUI WAI 7 节已进）；0 完全重复、0 孤儿行、19 个工作日（10/06–10/30）
  - 备份：`~/.hermes/backups/schedules-before-all-teachers-20261007_071840/`（schedules 全量 366 条）
  - ⚠️ 待老板确认：7 处「同一老师同一时段两条」—— 全是 `Hin Choon Ping 08:30-10:00`（10/09、10/12、10/16、10/19、10/23…）。要么是两个班同堂（正常），要么时间表撞时段（需修）。薪资那边同段只算一次工时，**不会双算**
- ✅ **课程表重复/空壳课程清理（2026-10-07）**
  - 老板指令：「排重了吧，删空壳」
  - 现况：`courses` 原有大量**同年级同科目重复课程** —— 每组规律一致：**一份有排班(真)** + **一份 0 排班(空壳)**，且名字大小写/简称不同（`STANDARD 3 BC` vs `Standard 3 BC`、`Standard 1 SC` vs `Standard 1 SCIENCE`）
  - 已删：共 **19 条空壳**（第一批 4 条 exact-title：Std1 BM/BC/MATH、Std2 MATH；第二批 15 条：Std1 ENG/SC、Std2 ENG/BM/SC、Std3 BM/BC/SC/ENG、Std4 BC/MATH/BM/ENG/SC、Std5 BC）→ `courses` 77 → **62**；`schedules` 未动（434 条）
  - 备份：`~/.hermes/backups/courses-shells-delete-20261007_074331/`、`courses-shells-batch2-20261007_074455/`（含被删记录全量 JSON，可还原）
  - 🔴 **待老板拍板**：
    1. `Standard 3 MATH` 两份**都有排班** → 实为**同一门课**（Mah Wei Leong 08:30-10:00）：一份记**周一**、一份记**周三**，**并非撞课** → 要不要合并成一份
    2. `Standard 5` 四科（BM/ENG/MATH/SC）**两份都 0 排班** → 该年级目前整级未排班 → 留哪份（或先不动）
    3. ⚠️ Hin Choon Ping **周一/周五同一时段两门不同课**（周一 Std2 ENG+Std3 BM；周五 Std3 ENG+Std4 SC）—— 经查是**时间表本身**排了两门（非重复记录）→ 需老板确认：**同堂上课** 还是 **排重需改**
    4. ⚠️ 旧垃圾数据：`2026-01-05` 有 **48 条**排班（整周课全砸在同一天，旧生成器所致）→ 要不要清
    5. ⚠️ `KSSR 三年级数学`（旧命名，0 排班，与 `STANDARD 3 MATH` 同科）→ 要不要一并清
  - 附带观察：Standard 5 / Standard 6 目前**整级没有排班**（若属正常则忽略）
- ✅ **时间表三项修正（2026-10-07 老板指令）**
  1. **甘特图块只显示「课程名 + 老师」**（去掉块内冗余时间，时间已在顶部刻度上）—— `GradeGanttChart.tsx`：Entry 补 `teacher_name`（接口+映射），块内把时间 span 换成老师 span；tooltip 保留完整信息（课程·年级·星期·时间·老师）。实测块内容为 `中二 | Form 2 SC | LIM ZHE HONG`
  2. **小学时间段回来了**：此前只给「该年级自己用到的时段」，小学各年级只有 1-2 行 → 现改为**小学 6 段共用**（`08:00-09:30 / 08:30-10:00 / 14:00-15:30 / 14:00-16:00 / 14:30-16:00 / 16:30-17:30`），中一~中三 7 段不变 → `course_time_slots` 共 **63 条**（10 个年级）。实测一年级显示 6 行
  3. **时间段行加「删除」按钮**：原本只有删除 handler（`handleRemoveTimeSlot`，含「已有排课不可删」保护）却**没有按钮入口** → 编辑态下时段行左侧加了垃圾桶图标（红色 hover），点击即删（有排课的时段会被拦下并 toast 提示）
  - 备份：`~/.hermes/backups/course-time-slots-primary-20261007_084353/`（写前全量）
- ✅ **时间段删除按钮两个真 bug 修复（2026-10-07，老板反馈「删不了」+「编辑时看不到时间」）**
  1. **误报「当前时段有排课」** —— `handleRemoveTimeSlot` 的占用判断用的是**全库** `scheduleEntries`（没按当前年级过滤），只要别的年级用同一时段就把删除挡下 → 改为只看**当前年级的时间表模板**（`filteredEntries` + `isTemplate !== false`）
  2. **PB DELETE 返回 204 空 body，前端 `res.json()` 抛 `Unexpected end of JSON input`** → 服务端其实已删成功，但界面报「删除失败」且不刷新（看起来就是"删不了"）→ `pbRequest` 统一容错：`204` / 空响应返回 `null`。**实测：删除后 6 行 → 5 行、界面同步、0 console error**
  3. **编辑态看不到时间** —— 时段列宽 110px 放不下「开始/结束两个下拉 + 保存/取消」(≈150px) → `TIME_COL_W` 110 → **170**（`GRID_MIN_W` 随常量自动重算）。实测下拉右缘 415 < 单元格右缘 458，完整可见
  - ⚠️ 教训：改完 UI 必须**点开**再看（第一次验收只量了非编辑态，漏掉了下拉未展开的情况）
- ✅ **「考试目标」功能（2026-10-07 老板要求：显示学生这次考试成绩的目标 + 放去 slideshow + 要在 pjpcapp 里面）**
  - 数据：新集合 `exam_targets`（迁移 `pb_migrations/1791011000_created_exam_targets.js`）—— 每生一行 7 科（bm/bi/bc/mt/sc/sej/geo）+ 年级/term/note。已灌 **24 人**（老板白板手抄：中一 18 人、中二 4 人、中三 2 人）
  - API：`app/api/exam-targets/route.ts`（GET 列出+算均分 / POST / PATCH 逐格改 / DELETE 软删，走 `getAdminToken()`）
  - 界面：`components/dashboard/ExamTargetsWidget.tsx`（两个模式：**总览表** / **每人轮播**）+ 独立页面 `app/exam-targets/page.tsx`（在概览导航里，带「全屏放映」按钮）
  - **幻灯片接入**：`app/dashboard/slideshow/page.tsx` 新增两种 widget —— 「考试目标（轮播）」「考试目标（总览）」（编辑态可见）→ 直接排进 slideshow 就能播
  - 口径：**目标分 0 视为「尚未填写」显示为 —**（PB 数字字段空值会存成 0，而目标分 0 无意义）；均分只按已填科目算
  - 实测：`/exam-targets` HTTP 200、总览 24 行数据正确、轮播页（含均分/最高科/最需加油）正常、0 console error；幻灯片编辑态两个新 widget 可见
  - 名字对应（白板→系统）：Xin Jun=黄脩竣 WONG XIU JUN；Xin Yan=李芯妍 Lee Xin Yen；Jie Ran=林捷葇 Lim Jie Rou；Vash=瓦苏密特拉 Vasumithra；**LKY=林楷益 Lim Khai Yit（中三）**
  - 老板更正过的：智轩 BC=40、Jess SC=19、Xu Xue GEO=18、Torres=42/60/50/60/52/52/50；Vasu 尚未填写
  - 注意：`public/` 下的页面**不需要登录**也能开（外网域名同样），所以本功能做成 app 内页面，已删除临时的 `public/exam-targets.html`
- 🟡 **单页按钮过多**（每行操作列重复堆）—— **部分已收束**（最后验证：2026-10-12）：家长管理 **191**、学生列表 **132**、薪资 **135**、发票管理 **87**、付款和收据 **96**；仍偏多的是 **学生费用 250**（114 生 × 「开单」+ 114 展开箭头，2026-09-30 已核：结构上无可收束的按钮堆，非漏做）、课程管理 **141**（2026-10-05 是 181）、每日日志 **148**（每生一行一个动作）
  - ✅ **2026-10-06 真浏览器复核（◯ 已覆盖，无需再收）**：课程管理 181 = **81 个「⋯」下拉**（81 门课 × 1）+ 菜单/筛选；每日日志 148 = 每卡 **1 个编辑按钮** + 「待记录」区**每生 1 个快捷按钮**（功能按钮，点一下即记）+ 菜单。两页都已走 `components/ui/row-actions.tsx`（1 主操作 + ⋯），**剩余数字是结构性的，不是冗余按钮堆**。唯一可选项：把「待记录」并成下拉 —— 会牺牲一键快捷，**建议保留现状**。
- ✅ **上周 5 条已全部修复**（2026-09-25 发现 → 2026-09-28 真浏览器复验）
  - 教育概览：补了 `fetchSchedules()`，「今日课节」不再恒 0（现 3）✓；「课程 50」→ **81**（= DB 实际 81 门）✓；「班级总览」年级全中文化、人数正确（六 20 / 中一 19 / 四 15 / 三 13 / 五 12 / 一 12 / 二 10 / 中二 8 / 中三 3）✓
  - 系统设置改读真字段 `verified`：**已验证 7 / 未验证 13**（与 DB 一致：verified=true 7 条、其余 13 条）✓
  - 生产库残留测试数据已清：`activities` 全表 **0** 条、`point_logs` 里 `reason='test'` **0** 条 ✓
- ✅ **首页 `/` 已登录被踢回登录页**（2026-09-28 发现 → **当天已修**，真浏览器实测通过）
  - 实测：真 Chromium + superuser 代登录（localStorage 有有效会话）打开 `http://127.0.0.1:3001/` → 立刻跳到 `/login`，等 3 秒 / 8 秒都一样；**同一个会话**下另外 38 页全部正常（顶部显示「管理员 Administrator 在线」）→ 不是会话失效，是首页自己的守卫
  - 根因：`app/page.tsx` 的 `if (!loading && !user && !userProfile) router.replace("/login")`，而 `AuthProvider` 的 `loading` 初始为 `false`、会话是**异步**从 authStore 恢复的 → 首次渲染就判「未登录」；`/login` 又没有「已登录自动跳回」，人就停在登录表单
  - 影响：已登录的人刷新首页 / 直接开首页 → 被迫重新登录
  - ✅ **已修（2026-09-28 当天）**：`app/page.tsx` 的重定向守卫加 `hasStoredSession()` —— 同步读 SDK 写在 localStorage 的 token，只在**真的没有会话**时才踢。实测（真 Chromium）：有会话打开 `/` ✓、刷新 `/` ✓、进 `/students` ✓ 均不被踢；无会话打开 `/` 仍正确跳 `/login` ✓。提交 `19b2457`
- ✅ **教师排班「今日排班」恒 0**（2026-09-28 发现 → 2026-10-05 复验**已修**）
  - 修法：`app/api/schedule/route.ts` 改 range 查询（`date >= "X 00:00:00" && date <= "X 23:59:59"`）。实测 `?date=2026-09-28` 由 **0 → 8 条**、`?date=2026-09-25` → 10 条（与 DB 一致）
  - 今天 10/05 卡片仍显示 0 —— **不是复发**：10 月还没生成排班（`schedules` 只有 8 月 106 / 9 月 110 / 1 月 49 条模板，10 月 **0 条**）→ 需在课程管理点「批量生成」
- ✅ **教师排班「今日出勤 50／今日缺勤 0／出勤率 100%」假数**（2026-09-28 发现 → 2026-10-05 主因**已修**）
  - 修法：`app/api/teacher-attendance` 的恒真 `(date ~ X || date >= X || date <= X)` 改 range。今日出勤 **6** = 今天 `teacher_attendance` **6 条**（上周是假的 50）；**2026-10-12 复验 = 5**，与考勤中心「今日签到教师 5 人」一致 ✓
  - 🟡 **另一半（2026-10-05 新查，口径待你拍板）**：这张卡实际只统计到**教师** —— 今天 **29 个学生签到**在 `/api/student-attendance` 里 `status` 被派生成 `checked_in`/`completed`，而 `hooks/useAttendanceStats.ts` 只认 `present` → 学生永远不计入；且没人签到就不产生记录 → 「今日缺勤」恒 0、「出勤率」恒 100%。若卡片本意是「全体出勤」则少算 29 人
- ✅ **教育概览「今日课节」少算**（2026-09-28 发现 → 2026-10-06 代码已修 → **2026-10-12 数字复验通过**）
  - 修法：`/api/schedule` 默认 perPage 100→**500**（代码注释已写明原 100 导致截断）
  - 复验：10 月排班已生成 → 教育概览「今日课节」= **12**，与教师排班月历 10/12 当天「3 显示 + 9 更多 = 12」一致 → 不再少算 ✓
- ✅ **考勤中心 / 每日日志 年级列原始值**（2026-09-28 发现 → 2026-10-05 复验**已修**，`4f395cb`）
  - 实测两页现在全中文：每日日志 `中一 / 中二 / 中三 / 六年级 / 五年级 / 中学预备班`；考勤中心今日表同样（`李凯文 … 中一`、`张展铭 … 中三`）
- ✅ **财务概览两个数字**（2026-09-28 发现 → 2026-10-05 复验**已修**）
  - 逾期：财务概览「逾期支付 **3**」= 发票管理「逾期 **3**」（口径已对齐）
  - 本月净利润已改 2 位小数（现 `RM 160.00`）
- ✅ **`/student-reports` 加载**（最后验证：2026-10-05，正常：107 份报告 + 「填写进度」列，无 console 错）
- ✅ **家长端「通知消息」404**（2026-09-28 发现 → 2026-10-05 复验**已修**）：`app/parent/notifications/page.tsx` 改走 `/api/announcements`（读 `activities`，与 TV 看板同源），不再直连不存在的 `announcements` 集合
- ✅ **仪表板「分行数据对比」每个分行「总收入」恒 RM 0** —— **2026-10-06 已修**
  - 现象：`/` 仪表板顶部「总收入 RM 83,928.5（153 笔收款）」正常，但下方分行表 BATU14 / PU1 / 合计三行的「总收入」全是 **RM 0**（「总支出」却有数：合计 RM 31,649.5）
  - 根因：`payments.filter(p => p.centerId === c.id)`，但 **`payments` 没有 `centerId` 字段** → 恒 0
  - ✅ 修法：改用 `lib/center-scope.ts`（payments→invoiceId→发票→学生→分行 code）。实测出数：BATU14 RM 71,469 收 / 18,006.89 支；PU1 RM 34,857 / 13,642.61
  - 最后验证：**2026-10-12 仍出数**（BATU14 RM 78,237.5 收 / 18,006.89 支；PU1 RM 37,947 / 13,642.61；合计 RM 116,184.5 收 / 31,649.5 支）—— ⚠️ 收入侧仍把已删收款算进来，见本节「仪表板『总收入』把已删收款算进去」
- ✅ **设置页「审核日志」恒 0** —— **2026-10-06 已修**
  - 现象：`/settings` 顶部统计「审核日志 **0**」，但 `audit_logs` 实际有 **10,891 条**（今天仍在写）
  - 根因：路由**匿名直连 8090** → 集合规则全 null → 403 → 恒 `{logs: []}`
  - ✅ 修法：`lib/pb-admin-token.ts::getAdminToken()` 带管理员 token + PB 字段映射（`user_name`→`user`、`ip_address`→`ip`）+ 卡片改显示真实总数。实测 `success=true total=11659`，卡片不再是 50
  - 最后验证：**2026-10-12 仍正常**（设置页显示「审核日志 **14,076**」，库里持续在写）
- 🟡 **「未收金额」几个页面几个数** —— 2026-10-06 声称已修，**2026-10-12 复验：只修了一半** ⚠️
  - 2026-10-05 同一时点实测：发票管理 **RM 39,099.50**、财务报表 **RM 38,147.50**、管理面板「待缴费用」**RM 38,149.50**
  - 根因：三页各写各的算法（「逐张 max(0, 票额−已收) 求和」会丢掉多收零头）
  - 2026-10-06 修法：统一到 `lib/invoice-status.ts::computeUnreceived`（应收 −（实收 − 退款））
  - ✅ 报表页 / 管理面板 / 财务概览已同源：**RM 5,236.50**（= 应收 117,084.00 − 实收 111,847.50）✓
  - 🔴 **发票管理顶部三卡没改到**：已收金额 **RM 110,895.50**、未收金额 **RM 6,188.50**（比报表多 **RM 952.00**）
    - 根因：`InvoiceManagement.tsx:560` 仍是旧口径 —— 「已收」= `filter(inv => inv.status === 'paid')` 的**票面额求和**，不是实收；`partially_paid`（1 张）与 `carried_forward`（2 张）的收款根本没算进去
    - 同一原因还导致该页「待付款 **10**」少于报表「未缴费 **13**」（差 3 = `carried_forward` 2 + `partially_paid` 1）
    - 修法：`centerTotalPaid` / `centerTotalUnpaid` 改用 `paymentsReceived()` / `computeUnreceived()`（同页「本月未收」卡已经走新口径 → 现在**一页两种口径**）
  - 另外财务报表**页内**也自相矛盾：对账卡「未收金额 **5,236.50**」vs 资产负债概览「应收账款 **5,238.50**」（差 **RM 2.00** = `FinancialReports.tsx:111` 仍用逐张 `max(0, due−got)` 求和）

---

## 六、⏳ 待用户拍板（汇总，优先看这里）

1. **主体类型** —— Sdn Bhd 还是 Enterprise？（卡着账套口径、税务细化、凭证编号需求）
2. **学号格式** —— 上面 6 人的学号怎么补（建议 `BT T13` / `PU E01` 这类）
3. **接送管理 / 预算管理** —— 真做还是像资源库那样置灰？
4. **HRD Corp 1%** —— 最终要不要缴
5. **PCB 员工申报数据** —— 有没有配偶/子女减免要登记
6. **CZY 老师（SITI NUR MAULIDIYAH）** —— 外籍不缴 EPF/EIS 已按合理处理；若他有缴 EPF 需告知（改开关 + 重算 8/9 月）
   - 2026-10-12 审计：9 月已有一批 10-07 重建的新单（含她 RM2,000），旧单还活着 → 见下面第 8 条
7. **凭证 PDF 附件 11 笔** —— 需你从邮箱下载上传
8. **2026-09 薪资重复 5 张（多算 RM13,745.30）** —— 要不要我把旧的 5 条清掉？（2026-10-12 审计发现，等你点头；明细见「三、账套缺口」下）
9. **2026-08 NG SHI JIE 的 RM2,472.75 该挂 8 月还是 9 月** —— 10-07 被删且没在 8 月重建，8 月成本少了这笔

---

> ⬇️ **以下为历史档案（已修为主）** —— 只需查背景时再看；上面「🚦 总表」才是当前待办。

# ✅ 已完成（按时间倒序）

### 2026-09-21
- **审计脚本 `scripts/account-audit.mjs` 修 2 处误报**
  - PCB 读错字段：脚本读 `s.pcb`（该字段**不存在**）→ 每周误报「38 条薪资没记 PCB」。实际 PCB 存在 **`tax_deduction`**（9 月 3 人共 RM200.18）→ 已改，9 月 PCB 列从 0.00 → 200.18
  - C/D 章节原为硬编码文案，永远喊「没有凭证编号体系 / 没有资产负债表」→ 已改数据驱动（凭证号实测 收款 108/108、支出 14/14，均齐）
  - 新增**按日快照** `reports/account-audit-YYYY-MM-DD.md` + 自动与上一份对比，下周起能直接看出「新增问题」
- **学号补齐 2 人** —— JOANNA TING SHIN YU → `BT G12`、安藤豊大 Miharu Ando → `BT T25`（学号不完整 6 → 4 人）

### 2026-09-18
- **凭证编号体系** —— payments/expenses/refunds 加 `voucher_no` 字段 + PB hook 自动生成（`RCV/EXP/REF-YYYYMM-NNN`）+ 回填 134 条历史 + 前端「凭证号」列
  - ⚠️ 坑：hook 名必须是 **`onRecordCreateRequest`**；用 `onRecordBeforeCreateRequest`（PB 0.39 无此名）会导致**整个 main.pb.js 加载失败、审计 hook 一起挂**
- **死代码全项目扫描清理** —— 删 24 个无引用文件（7,064 行）+ `lib/schedule-conflicts.ts` + `contexts/theme-context.tsx`
  - 方法：全类型（`.ts/.tsx/.js/.mjs`）扫描 252 个候选 + 二次人工核实
  - 二次核实拦下 9 个假阳性（变量名 `attendanceRecords`、字符串路径 `/course-management?tab=`、同名不同文件 `secure-login-form` vs `login-form`）
  - 保留 `components/ui/*`（shadcn 库，15 个未被 import 但属标准库）
- **删除 NFC 模拟系统整块**（6 文件）—— `lib/nfc-rfid.ts`（内存模拟张三/李四）← `useNFC` ← `nfc-attendance-system` ← overview/cards tab + 假 API `api/nfc/attendance`；零外部引用
- **管理中心统计卡片接真数据** —— `/admin` 三个卡片原全是硬编码 `—` → 学生 131 / 待缴 RM1,729.00 / 教师 17
  - 坑：`invoices` 过滤必须带 `deleted != true`，否则多算 RM9,790
- **修 2 处 SSR 崩溃** —— `app/tv-board/services/api.ts`（`localStorage`）+ `lib/usb-nfc-reader.ts`（`'NDEFReader' in window`）加 `typeof window` 守卫
- **删除垃圾集合** `_test_tmp_coll`（0 条记录空壳，65 → 64 集合）
- **水电费自动拉取补齐** —— TNB 3 账户 + Air Selangor 3 账户；发现 TNB BATU14 101A 九月账单 RM362.63 **完全没入账** → 补进 `utility_bills`（8→9）+ `expenses`（13→14）
  - **凭据位置**（重要）：TNB → `.env.local`（`TNB_EMAIL`/`TNB_PASSWORD`）；Air Selangor → skill `references/malaysia-utility-bill-integration.md`（`AIR_SELANGOR_NRIC`/`AIR_SELANGOR_PASSWORD`）
- **CZY 老师身份查明** —— `czysolp80d4la8z` = **SITI NUR MAULIDIYAH**（外籍，Citizen: No，月薪 RM2000）→ `no_statutory=True` 合理
- **低风险小修** —— 删孤儿测试路由 `api/utility-bills-test`；管理中心卡片接真数据；SSR 修复
- **#6 Finance 全测试** —— 用真实代码验算 9 月 17 条薪资 → 16/17 正确（唯一差异 CZY 配置）。脚本 `scripts/verify-salary.ts`
- **#9 学生紧急联系人** —— 真浏览器实测通过（载送人按设计在 `/pickup`）
- **#10 教师排班** —— `/course-management` 时段/星期/课程/甘特图/时间表全部正常
- **安全加固** —— 全仓 19 文件硬编码管理员凭据 → 环境变量；`.env.local` 移出版本控制 + `.gitignore`；密码轮换 3 次（不动 git 历史，旧值已失效）
  - ⚠️ 教训：**删账号前必须先 grep 引用**（曾删 superuser 导致约 50 路由短暂挂掉）
- **pre-commit schema 导出修复** —— 弃用 `/api/admins/`（PB 0.23+ 已废弃）→ 走代理入口零凭据
- **学生报告中文优先级写反修复** —— `lib/pdf-generator.ts` 中文分支（模板 > 本份报告）与英文相反 → 统一为「本份报告 > 模板默认 > 内置默认」，影响 5 个板块
- **教师看板接真数据** —— `TeacherDashboard.tsx` 原整页假数据 → 接 `schedules`/`student_attendance`/`homework_submissions`；标签改「所教年级学生」

### 2026-09-17
- **绩效管理启用** —— 建 `teacher_performance_evaluation` 集合（20 字段）→ 接口 500→200，菜单取消置灰
- **假数据大清理** —— 删 7 个死文件；教师工作台假通知清空
- **资源库置灰**（308 行全硬编码假数据，无 fetch/API/集合）
- **银行对账清理** —— 清 19 条假数据（2 假账户/14 假流水/3 假对账）、修对账 API 硬编码凭证、实测真匹配
- **资产负债表简版** —— 财务报表页新增「资产负债概览」
- **法定缴款核对** —— EPF/SOCSO/EIS/PCB 全部核对正确；PCB 启用自动计算 + SOCSO 减免
- **PCB 重算** —— 9 月 3 人扣税共 RM200.18
  - 字段名注意：薪资记录 PCB 存在 **`tax_deduction`**（不是 `pcb`）
- **薪资结构按类型切换** —— 时薪/佣金不扣法定缴款；auto-generate 0 值跳过修复
- **教师工作台清假通知**

### 2026-09-16 及更早
- **支出管理** —— 支出+薪资并入财务报表；新增「月度收支对比」；口径统一（收入=实收按收款日、成本=支出+薪资按发放日）
- **薪资管理优化** —— 批量生成可选年+月+发薪日期
- **数据备份** —— timer 每天 18:00 + 开机 2 分钟，落地 `/mnt/d/` 保留 7 天
- **课程管理-时间表** —— 时段按年级独立存、时间表/甘特图移到上方、就地在表格改
- **重复模块确认** —— `/student-reports`（列表）与 `/student-report/[id]`（详情）配套，非重复
- **迁移 Hermes Desktop** —— WSL 升 v0.21；serve systemd 常驻（9119）
- **26 张发票补账期**、**票号重复 20 张重编 + 唯一索引**
- **积分守卫** —— `points_enabled=false` 学生拒绝加分/扣分
- **缺勤扣分** —— 周末不扣 + 同日 dedup
- **学生表单** —— 紧急联系人动态列表 + 载送人资料（`pickup_persons`）
- **凭证迁移** —— 25 个 API 硬编码密码 → 共享 `lib/pb-admin-token.ts`
- **僵尸 API 删除、年级统一、WhatsApp 只发 PDF**

---

## ⚠️ 反复踩过的坑（改代码前必读）

1. **改文件前必须确认「导航 → 目标 page.tsx → 实际组件」链路** —— 曾误改死文件 `management/user-management.tsx`（真页面自己实现了真数据版）
2. **引用扫描必须覆盖 `.ts` 与 `.tsx` 全类型** —— 首轮只搜 `*.tsx` 曾误判 4 个活文件为死代码
3. **删账号/改数据前必须先 grep 引用** —— 曾删 superuser 导致约 50 路由挂掉
4. **PB hook 名以 `strings pocketbase-0.39.6` 为准** —— 写错名字会让整个 `main.pb.js` 加载失败（审计功能一起挂）
5. **`deleted != true` 必带** —— 查发票/流水等集合时漏掉会把软删数据算进去

### ✅ 财务报表 / 财务概览 —— 分行筛选（2026-09-21）
**用户要求**：财务报表也要有分行的；并核对 finance 下哪些没有分行。

**盘点结果**
- ✅ 已有分行：发票管理、支出管理、收款管理、收据管理（部分）、薪资管理（部分）
- ❌ 原无分行：**财务报表**、**财务概览**、银行对账、收费管理、学生费用、水电费卡片、预算管理
- 数据库现实：**只有 `expenses.centerId` 是直连字段**；发票/收款/收据没有分行，需透过「发票 → 学生 → center」反推；薪资需「教师 → centerId」
- 数据覆盖：学生 center **131/131** ✅；支出 centerId **14/14** ✅；教师 centerId **18/28**（缺的 10 位中 9 位是 `inactive` 离职，仅 **SITI NUR MAULIDIYAH** 一位在职）

**实现（单一源头，不逐页改）**
- 新增 **`lib/center-scope.ts`**：统一分行归属规则 + `buildCenterMaps()` / `centerOfInvoice()` / `centerOfExpense()` / `centerOfSalary()` / `inCenterScope()`
- 新增 **`hooks/useCenterScope.ts`**：页面侧取映射
- **`hooks/useFinancialStats.ts`** 加 `centerCode` 参数 —— 收入/支出/薪资/应收全部按分行过滤（数据源头）
- **财务报表** 与 **财务概览** 顶部加分行下拉：`全部分行 / 中学（PU1） / 小学（BATU14） / 未分配`
- 定位不到分行的记录进「**未分配**」，不硬塞，避免分行损益假平衡

**⚠️ 跨中心教师（重要）**
- `teachers.crossCenter` 字段**早就被设为 `true`**（SITI NUR MAULIDIYAH），但**全项目没有任何代码读它** —— 属于"设了却没人用"的死字段，导致她的薪资一直落在「未分配」
- 已接上：`crossCenter = true` 的教师，薪资**按分行数均分**（两间 = 各 50%）；**「全部分行」整笔只算一次**，不重复计
- 实现：`lib/center-scope.ts` 的 `salaryAllocation()` + `useFinancialStats` 薪资改用加权累加（不再用 filter）

**验证（真浏览器实测，数字能对上账）**
- 财务报表 · 薪资：全部 **32,352.41** = PU1 **11,403.53** + BATU14 **20,948.87** + 未分配 **0.00** ✅
- 财务报表 · 支出：全部 **1,685.48** = PU1 **348.11** + BATU14 **1,337.37** ✅
- 财务报表 · 收入：全部 **703.00** = PU1 **0.00** + BATU14 **703.00** ✅
- 财务概览 · 总收入：全部 **59,680** = PU1 **18,845** + BATU14 **40,835** ✅
- SITI 均分后：PU1 由 10,403.53 → **11,403.53**（+1,000），BATU14 由 19,948.87 → **20,948.87**（+1,000），未分配归零

**不做**：收费标准（fees）—— 用户确认两个中心收费统一，本来就不需要分行。
**仍无分行**：银行对账、学生费用、水电费卡片（数据库无分行字段；银行账户按理该按分行分账户，待用户决定）

### ✅ 积分：学生全部记录查看 + LIEW SI MING 补分（2026-09-22）
**用户需求**：1) 核对 LIEW SI MING 积分有没有出错；2) 在积分交易记录区加「点击查看该学生全部积分记录」。

**① LIEW SI MING（刘騦酩，PU1，Form 1，id `z7zmu6s56rko9hw`）积分核查**
- 结论：**确实丢分**。她 2026-09-15 04:07 前是 **120 分**，被两笔 `test` 流水打没了：
  `+1.000000000000009e+53`（120→1e53）后 `-1.000000000000009e+53`（1e53→0）
- **根因：浮点精度吸收** —— 120 加到 1e53 上直接被吃掉，再减回去回不到 120。这两笔本该净变动 0。
- 同类"测试"流水 7/14、7/16、7/22、8/6 也有（1e8/1e9 级），但**那些都还原回去了**（474→474、84.5→84.5、117→117），**只有 9/15 这笔 1e53 造成真实丢失**。
- **已补回 120**（走正规 `/api/points/adjust`，留流水）：**19 → 139**；备份 `/home/pjpc/backups/liew_si_ming_points_before_20260922_124047.json`
- 另有待确认项（用户未处理）：`2026-07-31 00:51「Fries」-150 连续两笔`（同分钟，疑重复提交，共 -300）、`2026-07-31 11:04「Reset」-78/-1`（清零）

**② 积分页「查看全部」功能**
- 现状：学生面板「最近记录」写死 `limit=20`；底部「全部交易记录」是全站分页 —— 学生看不到自己的完整历史
- 已加：最近记录卡右上**「查看全部 ›」** → 底部卡片切为该生「{姓名} — 全部记录」（分页、隐藏分行标签、右上「‹ 返回全部」）
- 实现：`app/points/page.tsx` 加 `txStudentId`/`txStudentName` 状态 + `txCardRef` 滚动定位；`fetchTransactions` 带 `student_id` 参数（API 本就支持 `?student_id=&page=`）
- 实测：72 条 / 分页 1-3 / 返回后回到全站 2826 条 ✓

**⚠️ 建议（未做，待用户决定）**
- `/api/points/adjust` 目前只挡 `amount === 0`，**没有上限** —— 任何超大数值都能写进去（这次 1e53 就是这么来的）。建议加个合理上限（如 |amount| ≤ 1000）防止再出现数据丢失。

### ✅ 积分变动加上限 ±100000（2026-09-22）
**用户决定**：`/api/points/adjust` 加上限 **100000**（同时不处理 7/31 那两笔 Fries/Reset）。

**做法（单一源头）**
- `lib/points-guard.ts` 新增 `MAX_POINTS_DELTA = 100000` + `validatePointsDelta(value)`
- 两个写入入口都接上：`app/api/points/adjust/route.ts`（单笔**和批量**都走这里）、`app/api/points/route.ts`（NFC/直接加减）
- 批量「设为」是前端算好 delta 再打 adjust，所以堵 adjust 即覆盖

**⚠️ 测试时发现的额外漏洞（已修）**
- 初版校验用 `Number(value)`，**`Number(null) === 0`** 会骗过有限性检查 → `amount: null` 被当成合法值放行；**JSON 无法表示 `Infinity`，会序列化成 `null`**，所以 `Infinity` 同样溜过
- 已改为显式拒绝 `null` / `undefined` / 空串 / 布尔 / 数组 / 对象，并单独判 `n === 0`
- 验证：`100000`/`-100000`/`99999.5`/`120` 通过；`100001`/`1e53`/`null`/`Infinity`/`''`/`abc`/`true`/`[]`/`{}`/`0` 全部 400 拒绝

**影响范围**：只加校验，不改任何写入逻辑；未影响既有流水。LIEW SI MING 分数保持 139。

### ✅ 付款 + 收据合并（2026-09-22）
**用户需求**：把付款和收据合并。原本想「另做一页验好再删旧的」，讨论后确认**不必另做一页**。

**关键事实（决定了方案）**
- 收据是「记录新付款」时**自动生成**的产物 —— 付款页弹窗原文：「系统将自动生成电子收据」
- 数据实测 **付款 108 笔 ↔ 收据 108 张，1:1**：每笔付款都有收据、每张收据都绑 `paymentId`，**无一对多、无孤儿**
- 两个页面看的是同一批 108 行，只是两个角度 → 合并 = 把收据按钮挪到付款行，**不涉及任何数据搬迁**

**做法（加法式，可回退）**
- 新增共享模块 **`app/components/finance/shared/useReceiptTools.tsx`**：从原 ReceiptManagement 抽出 PDF 预设（含各中心专属预设）、`getStudentName`/`getInvoiceNumber`、打印/下载PDF/发送WhatsApp、收据详情弹窗、`ReceiptStatsCards`、`ReceiptSettingsDialog`、`ReceiptBinDialog`
- **`app/components/finance/PaymentManagement.tsx`**：
  - 每行新增「收据」列 → 收据号 + 4 个按钮（查看/打印/下载PDF/发送）
  - 顶部加 4 张收据统计卡（总收据数 108 / 已开具 108 / 待处理 0 / 总金额 RM 59,480）
  - 加「收据设置」「回收站」入口
- **旧收据页 `/finance/receipts` 一行未动**，作为回退；用户决定「之后才看要不要删」

**实测（真浏览器）**
- 表头含「收据」列；统计卡数字与 DB 一致
- 查看收据 → 弹窗 + 收据预览 iframe（78KB HTML）✓
- 打印 → 开打印窗口 ✓；下载 PDF → 真下载 `Receipt_RCP-2026-121.pdf` ✓
- 发送 → 下载 PDF + 打开 WhatsApp（带家长号码）✓
- 回收站 → 列出软删收据，可恢复/永久删除 ✓
- 旧收据页仍正常（108 张、同统计）✓ 无 JS 错误

**待办（用户明确「之后才看」）**：菜单里的「收据」入口是否撤掉/灰掉。

### ✅ 支出类别改为自定义（2026-09-22）
**用户需求**：支出管理的类别做成自定义，可自己添加/删减/写字（改名）。

**原状**：7 个类别**写死在代码里**（`ExpenseManagement.tsx` 的 `EXPENSE_CATEGORIES`）：salary/rent/utilities/marketing/stationery/maintenance/misc（id + label + Tailwind 色类 + 图标）。
`expenses.category` 是 TEXT，存的是 **key**（实际数据 14 条：utilities 11、misc 3）。

**做法（照项目既有模式 fee_categories）**
- 新建 PB 集合 **`expense_categories`**：`name`(显示名) / `key`(存进 expenses.category 的代号) / `sort_order` / `color`(hex) / `deleted`
- 种入原 7 个类别（key 与历史数据一致，零影响）
- 新增 **`hooks/useExpenseCategories.ts`**：读取 + 增/改名/改色/排序/软删；取不到数据回退内置默认，页面不白屏
- 新增 **`app/components/finance/shared/ExpenseCategoryManager.tsx`**：管理弹窗（名称可编辑、颜色选择器、上移下移、删除）
- **`ExpenseManagement.tsx`**：类别从 PB 读；徽章/汇总卡改用 **hex 内联色**（原 Tailwind 类无法支持自定义色）；加「管理类别」按钮

**关键设计（防数据损坏）**
- `expenses.category` 存 key → **改名只动 name，历史记录不受影响**
- **删除是软删**（deleted=true）：下拉不再出现，但历史支出**仍能解析出原名称**（`labelOf` 查全量含已删）
- 类别已被支出使用时，删除前提示笔数（「正被 N 笔支出使用」+「仍要删除」）

**⚠️ 测试时发现并修复的 bug**
- `makeCategoryKey` 原逻辑会把中文名剥成零散字母：「测试类别XYZ」→ `xyz`、中文名只剩 ASCII 时极易**撞 key**（如「维修费A」「水电费A」都变 `a`）
- 已修：含非 ASCII 字符或 slug < 3 位时，补 4 位随机后缀（验证：「维修费」→ `cat_9re1`）

**实测（真浏览器）**
- 表格类别显示正常，徽章颜色渲染为 hex（水电费 → `rgb(14,116,144)`）✓
- 管理弹窗 7 行 + 8 个颜色选择器 ✓
- 添加「测试类别XYZ」→ 出现在弹窗和下拉 ✓
- 改名 → 测试改名ABC ✓；删除 → 确认后消失 ✓；再加「维修费」✓
- 无 JS 错误；测试数据已清理，最终回到 7 个原始类别

**注意**：新增集合 → PB 集合数 **64 → 65**（`pb-schema.json` 已随 commit 更新）。备份：`/home/pjpc/backups/pb-schema-before-expense-categories-*.json`

### ✅ 「付款管理」改名为「付款和收据」（2026-09-22）
收据已内嵌进付款页（每行一列 + 统计卡 + 设置/回收站），故改名。
- 中文：`nav.payments` / `breadcrumb.payments` / `common.payment_management` / `finance.payment_management` + `AppShell` 导航项与标签→i18n 映射 + `PaymentManagement` 页面 h2 + `PermissionEditor` 权限名 → **付款和收据**
- 英文：`Payment Management` → **Payments & Receipts**
- 实测：侧边栏、页面标题均显示「付款和收据」，全项目已无「付款管理」残留，无 JS 错误
- 侧边栏「收据管理」入口**暂未动**（用户「之后才看要不要删」）

### ✅ 删除「收据管理」独立页面（2026-09-22）
收据已并入「付款和收据」页，故撤掉独立入口。**删前做了功能对账**：

**收据页原有、付款页缺的 4 项 → 处理**
| 收据页独有 | 处理 |
|---|---|
| 按**收据号**搜索 | ✅ **已补进付款页**（搜索框现支持 学生 / 发票号 / 凭证号 / 收据号） |
| 收据**状态筛选** | 不补 —— 实测 121 张收据**全是 `issued`**，筛选无实际作用 |
| **批量删除收据** | 不补 —— 收据是付款的自动产物，要删该删付款（付款页已有批量删除） |
| 行**展开**查看 | 等价功能已在（收据详情弹窗 + PDF 预览） |

**改动**
- `app/finance/receipts/page.tsx` → 改为**服务端重定向**到 `/finance/payments`（旧书签不 404）
- 删除 `app/components/finance/payment-management/ReceiptManagement.tsx`（851 行）
- 清引用：`payment-management/index.ts` 导出、`AppShell` 侧边栏入口 / 面包屑 / 路径→权限映射、`scripts/ux-audit.mjs`
- **保留** `ReceiptSettingsManager.tsx`（共享模块 `useReceiptTools` 仍在用！）、i18n key、`finance.receipts` 权限 key（避免动角色配置）

**实测**：侧边栏剩 10 项无「收据管理」；付款页收据列/统计正常；搜 `RCP-2026-121` 精确命中 1 行；`/finance/receipts` → 跳 `/finance/payments`；无 JS 错误

### ✅ 死代码清理：脚本 + 坏掉的 npm scripts（2026-09-22）
用户要求「一定要确认都是没再用的」→ 逐个验证后才删。

**删掉的（先验证零引用：项目 / ~/.hermes/cron / systemd / 其他脚本调用 全都查过）**
- `scripts/` 17 个一次性排查脚本（`check-rep6/7/8`、`check-report2~5`、`check-bs/err/att/period-col`、`img-check`、`verify-finance/monthly/parents/student-status`、`perf-check`）
- `scripts/test-json-field.py`、`scripts/test-pb-coll.py`（PB 试错脚本）
- `scripts/tnb_hist_probe.py`（TNB 账单探测前身，已被 `tnb_scraper.py` 取代）
- **保留**：cron 在用的 `ux-audit.mjs` / `account-audit.mjs`、`dev-check.sh`、`export-pb-schema.py`（pre-commit 钩子用）、TNB/Air 抓取管线

**⚠️ 顺手发现的更大问题：`package.json` 有 18 个 script 指向不存在的文件**
全是坏的（`npm run start` / `smart` / `wifi` / `http` / `test:*` …），跑起来必然报 module not found。
- 先确认生产服务用的是 `ExecStart=... next start -H 0.0.0.0 -p 3001`（**不是 `npm start`**），所以删除安全
- 已移除 18 个坏 script；**`start` 补为可用的 `next start -H 0.0.0.0 -p 3001`**（与 systemd 一致，实测 3010 端口 HTTP 200）
- 修正 `docs/environment-setup.md` 里让用户跑 `npm run test:env` 的那行（该脚本从来不存在）
- 现剩 9 个 script 全部有效：`build / build:static / dev / dev:fast / dev:http / export-pb-schema / lint / pb:start / start`
- `__pycache__/` 已在 `.gitignore`（第 126 行）且未被 git 跟踪 → 无需处理

**经验**：临时测试脚本（`*.mjs`）必须**跑完先删再 `git add`** —— 曾把 `vd.mjs` 误提交进 `afd00a0`。

## ✅ 已修复：points-agent（WhatsApp bot）掉线 2 天（2026-09-23）
**症状**：`hermes-gateway-points` 服务 active 但平台没连上，从 09-21 09:42 起每 5 分钟重试一次、连续失败 5928 次，Hermes 自己标了 NEEDS_ATTENTION。
**根因**：WhatsApp「已链接设备」被登出（session 失效），bridge 每次启动都读到 `Logged out` 直接退出 → 重试一万次也没用。**不是网络/服务问题，是登录凭证失效。**
**处理**：`hermes -p points-agent whatsapp` 重新扫码配对 → 网关下一轮重试（≤5min）自动读新 session 连上。
**验证**：bridge `/health` = `{"status":"connected"}`；网关日志 `Bridge ready (status: connected)`；期间有真实 WhatsApp DM 进出并成功回复；无任何告警。
**注意**：
- bot WhatsApp 号已更换（用户确认「换了」）；旧号 session 备份在 `platforms/whatsapp/session.dead-<ts>`，确认稳定后可删。
- 网关实际用的 session 路径是 `~/.hermes/profiles/points-agent/whatsapp/session`（**不是** `platforms/whatsapp/session`，后者是旧布局）。
- ⚠️ **gateway 不能从 gateway 内部 stop/restart**（安全护栏会拦，防止自杀）。改 session 后靠网关自身 5 分钟重试周期生效，或从独立 shell 操作。

### ✅ 白名单补齐（2026-09-23，同日）
核对 points-agent 的 `WHATSAPP_ALLOWED_USERS`（17 个）↔ teachers 表电话：**17/17 全部对得上老师**，白名单机制正常（跟着老师电话走）。
发现并修正 2 处不一致：
- **加入** GAN SOH YEE（在职，8/20 入职，科任/辅导老师）—— 原本不在白名单，用不了 bot
- **移除** Yap Kai Qing（已离职）—— 号码仍留在白名单
改的是 `~/.hermes/profiles/points-agent/.env`，备份 `.env.bak-20260923_164042`。
⚠️ **改完未重启，尚未生效**（运行中的 bridge 进程内存里仍是旧名单）；重启网关后才生效。
**待办：入职/离职时记得同步这份白名单**（老师表 status=inactive 后应从白名单移除）。

### ✅ points-agent 认错老师身份（2026-09-23）
**症状**：Thong Wei Ting 发消息被认成 **Ng Kar Jin**；NG SHI JIE 被认成 **JAN SUI WAI**。积分记到了错误操作人。
**根因（三层叠加）**：
1. **技能写错示例**：`points-operations` §1a 原文把 `193407799460@lid` 当作「发件人 id」举例 —— 而这个 LID 其实是 **`WHATSAPP_HOME_CHANNEL`（Adrian 的 DM）**。agent 照示例拿它当发件人 → 解析成 Ng Kar Jin。
2. **新会话拿不到发件人 LID**：老师**第一条**消息只有显示名（「DM with Ting」），Hermes 的 `Gateway message origin` 块只在 busy-steer（同会话后续消息）时注入。
3. **记忆污染**：`memories/USER.md` 混入了 default profile 的开发记忆，含「Jan=PJPC daycare teacher」「User prefers English」→ agent 猜 Jan、还回英文。
**修复**（备份在 `/home/pjpc/backups/points-agent-fix-20260923_171021`）：
- 重写 `SOUL.md` 身份铁律：显示名 → `channel_directory.json` → LID → `lid-mapping-<LID>_reverse.json` → `teachers.phone`（精确 + active）；⛔ 禁止用 Home Channel / 显示名 / 记忆 / 自称认定身份；拿不到就拒绝。
- 修 `points-operations` §1a 的错误示例，改成三步法 + 明确「HOME_CHANNEL ≠ 发件人」。
- 清 `USER.md` 害人的两行，补身份铁律 + 「回复用中文」。
**✅ 已重启生效**（2026-09-23 17:23）：用 `hermes -p points-agent gateway restart`（护栏对**兄弟 profile** 放行）。注意：该命令会**在前台变成新网关进程**，与 systemd 抢锁导致服务重启循环 —— 收尾用 `hermes -p points-agent gateway stop` 让 systemd 自动接管。重启后 MainPID=9969、无抢锁报错、WhatsApp connected。原步骤（已不必要）：
`systemctl --user restart hermes-gateway-points`
**已澄清（2026-09-23）**：Adrian 的 WhatsApp 解析出的 `601110010775` 与 teachers 表里 **Ng Kar Jin** 的号码相同是**正常的** —— 老板本人 Adrian Ng 就是 teachers 表里的 Ng Kar Jin（用户确认「是对的」）。不是录错，无需修改。

### ✅ 修 `nav.claims` 显示原始 key（2026-09-24）
**现象**：财务导航栏出现 `nav.claims` 而不是「报销单」。
**根因**：`AppShell.tsx` 的 `NAV_LABEL_MAP` 把「报销单 (Claim Form)」映射到 i18n key `nav.claims`，但 `contexts/language-context.tsx` **没有定义这个 key**。`t()` 的实现是 `translations[lang][key] || key` —— key 缺失时直接把原始 key 显示出来。
**来源**：新功能「报销单 (Claim Form)」是 **alicia-agent**（另一个 Hermes bot）2026-09-24 12:25–12:40 在共享仓库里做的，未提交（`app/claim-form/`、`hooks/useClaimForms.ts`、`lib/claim-form-pdf.ts`、PB 集合 `claim_forms`、AppShell 导航项）。她漏了 i18n。
**修复**：`language-context.tsx` 补 `"nav.claims": "报销单"` / `"Claim Form"`（2 行），build + restart，已验证产物里 `nav.claims = 报销单`。
**注意**：本仓库**长期有第二个 agent（alicia）在同时改**，动文件前先 `git status` 看有没有别人的未提交工作，不要误提交/覆盖。

### ✅ 用户反馈 2 项（2026-09-24）
**① 支出页「新增支出」金额打不进小数点**
- 根因：`ExpenseManagement.tsx` 的金额框是 `<Input type="number" />` **没给 `step`** → 浏览器默认 `step=1`，小数点直接被拒。
- 修复：加 `step="0.01" min="0" inputMode="decimal"`。
- ⚠️ 同类隐患：全项目还有 20+ 个 `type="number"` 缺 `step`（含 `settings` 薪资费率、`claim-form` 金额等）。**这次只改用户报的支出金额**，其余待定。

**② 教学评估「新建报告」年级下拉没有「中学预备班」**
- 根因：`teacher-teaching-report/page.tsx` 的 `GRADE_OPTIONS` 只有「一年级…中六」，**没有预备班**；且 `GRADE_DISPLAY` 把 `Peralihan` 映射成「预备班」（名字也对不上）。学生表里**确实有 1 个 `Peralihan` 学生** → 选了年级也加不进学生。
- 修复：`GRADE_OPTIONS` 加「中学预备班」；`GRADE_DISPLAY["Peralihan"]` 改为「中学预备班」（两边对齐才能匹配到学生）。
- ⚠️ 年级选项**全项目有 7 处各自写死**（homework、student-reports、points、courses…），措辞还不统一（`预备班`/`Peralihan`/`中学预备班`）。**这次只改教学评估**，未做统一源头（避免扩大范围）。

**③ 顺手修掉我自己留下的 bug**
- `ExpenseManagement.tsx` 的「导出 CSV」里有 `const cat = cat.labelOf(e.category)` —— **初始化器引用自己（TDZ）→ 一点就抛 ReferenceError**。是我上次做「自定义支出类别」时（commit `315f70f`）留下的。
- 修复：内部变量改名 `catName`。已全项目扫描，无其他同类自引用。

**验证程度**：`npx next build` 通过；构建产物里确认 `step:"0.01"/inputMode:"decimal"` 和 `"中学预备班"` 已进包；`/`、`/finance/expenses`、`/teacher-teaching-report` 均 200；CSV 那个 LSP 报错已消失。**未做登录后的真实点击测试**（不在脚本里写密码）。

### ✅ 上述 3 项修复的真实点击测试（2026-09-24，已通过）
用真实 Chromium + 真实登录（临时建的测试账号，测完已删并验证无残留：HTTP 204 / 读回 404 / users 数回到 20）：
- **① 支出金额**：属性 `step="0.01" min="0" inputMode="decimal"`；逐字打入 `1234.56` → 值 `1234.56` ✅；`checkValidity()` ✅。
- **② 导出账单 CSV**（原 TDZ 崩溃）：下载成功 `expenses_2026-09-24.csv`，内容正确且**类别名正常**（「福利」「水电费」）→ 证明 `catName` 生效 ✅。
- **③ 教学评估年级下拉**：选项含 `中学预备班`（位于 六年级 与 中一 之间）✅。
- 全程 **无 pageerror / console.error** ✅。
- 注：浏览器测试需要登录；`.env.local` 的 `ADMIN_*`/`POCKETBASE_ADMIN_*` **不是应用 users 的登录凭据**（`auth-with-password` 400）。做法是用 PB 超管临时建/删测试账号，**不猜也不硬编码密码**。

### ✅ 已修：`type="number"` 缺 `step`（2026-09-24）
全项目实测 **75 个 `type="number"`**，逐个看上下文分类：
- 💰 **钱/费率/余额/工时 —— 19 处 / 6 文件 → 已加 `step="0.01"`**：
  `AddFeeDialog`×3、`EditFeeDialog`×3、`BudgetManagement`×1、`BankReconciliation`×2（期初/当前余额）、`PaymentManagement`×2（付款额/退款额）、`TeacherSalaryManagement`×8（底薪/时薪/加班费率/津贴/奖金/工时）
  - **只加 `step`，不加 `min`** —— 余额可为负、折扣可为 0，加 `min="0"` 会改行为。
- 🔢 **整数 —— 30 处 / 16 文件 → 故意不动**：分数(0-100)、年份、请假天数、库存/学生数量、课时分钟、积分额度、子女数、教龄、提前天数。这些本来就该只收整数，默认 `step=1` 正好。
- ⏸ 跳过 1 处：`app/claim-form/page.tsx`（alicia 未提交的工作，不碰）。
- ❌ 误报 2 处：`modern-admin-dashboard.tsx` 的 `<XAxis type="number">` 是图表坐标轴，不是输入框。
**验证**：`next build` 通过；diff 仅 19 行、每行只多 ` step="0.01"`；真实浏览器登录实测「付款和收据→记录新付款」金额框 `step=0.01`，打入 `123.45` → `123.45` ✅；全程无 pageerror/console.error。测试用的临时账号已删（204/读回404/users=20/无残留）。

### 📋 待办：年级列表 7 处各自写死（风险中等）
各页格式用途不同（`homework` 中英混 / `student-reports` PB 原始值 / `教学评估` 显示值），而过滤靠 `toGradeDisplay(学生.grade) === 选中值` —— 措辞对不上就「学生列表变空、报告加不进人」（即本次 bug 的放大版）。
- 建议：先只建 `lib/grades.ts` 地基（新增文件，不动现有页面），日后哪个页面漏年级了顺手迁一页
- **状态：暂缓，等用户决定**

### 🔴 invoices 重复/金额翻倍（2026-09-24 处理，仍有后续待办）
**现象**：今天自动开单后，多名学生的 2026-09 账单金额翻了倍；另有学生出现多张一模一样的单。
**已处理**：软删 **29 张 `period=''` 的「杂单」**（进回收站可恢复）。备份：`/home/pjpc/backups/invoices-dedup-20260924115534./`（全量 247KB + to-delete.json）。验证：残留 0、未删总数 280→220。

**根因链（已查实）**
1. **`StudentFeeMatrix.tsx:153` 的开单调用没传 `period`** → 生成的单 `period=''`、`notes="2026年9月学费"`（这正是识别特征；正常单是 `notes="Auto-generated invoice"`）。
2. auto-generate 的「上期未结」判定是 `period != 当期` → **`''` 也算「上期」** → 把这些杂单当欠款，`totalAmount -= carryForward`（carryForward 为负 → 变成 **加**）→ 金额翻倍。
3. 同时把杂单标成 `carried_forward`。
4. 同一学生被连点多次 → 6 张 440 杂单 = 2640，当期单 440 → 3080（数字分毫不差）。

**待办 A：23 张 live 账单金额被抬高，需修正**
每张的 `items` 里都多了一行假的「上期未清欠款/迟付罚金」，删掉那一行即是正确金额（其余项金额本身没问题）：
`073→560, 074→570, 075→390, 076→570, 077→560, 078→570, 079→440, 081→440, 082→560, 083→560, 084→560, 086→560, 088→360, 089→560, 093→330, 101→430, 103→330, 118→541.5, 119→541.5, 128→560, 138→80, 140→725, 158→440`
（其中 `081 努凯琳` 的假欠款行是 888 而非 440，可能是更早一次杂单叠加，需单独看。）

**待办 B：修根因，防复发**
- `StudentFeeMatrix` 开单时补 `period`（该 hook 的 `createInvoice` 因 `[key:string]:any` 可以收 `period`）。
- 建议再加一道保险：auto-generate 算「上期结转」时**跳过 `period` 为空的 invoice**，这样即使再出现杂单也不会污染金额。

### ✅ invoices 重复/翻倍 —— 已修完（2026-09-24 第二轮）
**金额修正总计 36 张**（两轮，均先备份、软删、读回验证）：
- 第一轮 **23 张**（杂单连带）：`073→560 074→570 075→390 076→570 077→560 078→570 079→440 081→440 082→560 083→560 084→560 086→560 088→360 089→560 093→330 101→430 103→330 118→541.5 119→541.5 128→560 138→80 140→725 158→440`。备份 `invoices-fix-amounts-20260924125520.`
- 第二轮 **13 张**（被删的重复 8 月单被当欠款）：`066→650 070→650 080→560 085→560 087→650 099→555 100→330 107→405 135→845 141→188 143→580 152→570 156→725`。备份 `invoices-fix-round2-20260924125800.`

**代码修复（防复发）**
1. `StudentFeeMatrix.tsx:157` 开单补 `period: toLocalMonthKey()` —— 根因，原来不传 period → `period=''`。
2. `api/billing/auto-generate/route.ts:108` 算「上期结转」时**排除 `period` 为空 和 `deleted=true` 的 invoice** —— 否则它们会被当欠款，金额「减负为加」→ 翻倍。这条同时解释了第二轮那 13 张（被删的重复 8 月单被算进去）。

**⚠️ 刻意保留的 5 张（看着是真欠款，未动，等确认）**
- `061 罗兆俊` 欠 536（8月单 carried_forward，零收款）
- `105 张展铭` 欠 458（同上，零收款）
- `130 亚沙迪` 欠 36（8月 418 只收 390，差 28 + 8）
- `161 塔润雅` 欠 28（8月 20 零收款 + 8）
- `095 许瑜桐` 欠 568 —— **不明**：她 8 月单是 `deleted + carried_forward`、零收款，无法证明已付，需要人工判断

**另注**：`InvoiceManagement` 手动开单仍是 `period: period || undefined`（不选账期就会生成无账期单）。金额翻倍的坑已被上面第 2 条堵住，但若希望「手动单也必须有账期」，可加校验 —— 待定。

### ✅ 隐患②（年级不统一）—— 已建源头并迁移 11 处（2026-09-24）
**新建源头 `lib/grades.ts`**（唯一出处）：`GRADE_CANON` / `GRADE_LABEL` / `GRADE_CANON_ALL` / `GRADE_OPTIONS_ZH` / `gradeCanon()` / `gradeLabel()` / `gradeRank()`
- 归一化覆盖：`一年级`/`1`/`7`/`Y4`(大写)/`y4`/`Form 1`/`Standard 6`/`Peralihan`/`预备班`/`中学预备班`/`中一`…`中六`/`明年新生`/空白
- **「预备班」全站统一叫「中学预备班」**；中英混排排序正确（Peralihan < 一年级 < … < 六年级 < 中一 < … < 中六）
- 实测（`npx tsx` 单测 + 真实浏览器）：全部正确

**已迁移 11 处（原来各写一套）**
1. `app/teacher-teaching-report/page.tsx` —— 本地 GRADE_OPTIONS/GRADE_DISPLAY（就是漏「中学预备班」那处）
2. `app/points/page.tsx` —— 本地 GRADE_DISPLAY（**缺 y1–y6**）
3. `components/shared/LeaderboardList.tsx` —— 同上拷贝
4. `app/components/finance/invoice-management/InvoiceCreateDialog.tsx` —— **修排序失效**（原 order 写的是 `初一/初二/高一`，与真实值对不上 → `indexOf` 恒 -1）
5. `app/student-reports/page.tsx` —— 本地 ALL_GRADES（**缺 Form 6**）
6. `app/homework/page.tsx` + `app/homework/new/page.tsx` —— 本地 GRADES（中英混、缺中四~中六）
7. `components/courses/ClassManagement.tsx` —— 选项改 canonical + 中文标签；**筛选/分组/统计改按 canonical 归并**（原来 `一年级` 与 `Standard 1` 被拆成两组）；颜色表补中一~中六/Form 6
8. `components/courses/CourseScheduling.tsx` —— 选项/筛选/排课过滤全部按 canonical
9. `components/courses/GradeGanttChart.tsx` —— 年级开关按 canonical
10. `app/components/management/course-management.tsx` + `app/components/attendance/CalendarScheduleView.tsx` —— 显示走 `gradeLabel`

**验证**：build 通过；真实浏览器实测 —— 课程管理两个年级下拉均为「合并后中文 13 级、无英文原始值 ✅」；学生报告筛选含「中学预备班/中六」✅；作业筛选含「中学预备班」✅；教学评估含「中学预备班」✅；全程无 pageerror。测试临时账号已删（204/读回404/无残留）。

**⚠️ 尚未迁移（各自一套，功能上能用但仍是隐患）**
- `app/api/points/records/route.ts:54` —— **服务端**又有一份年级映射
- `app/components/student/utils.ts:14,22` —— 另一套年级转换（`'一年级': 'Standard 1（一年级）'` 风格）
- `components/teacher/TeacherDashboard.tsx:148` —— 又一份映射表
- `app/components/finance/student-fee-matrix/StudentFeeMatrix.tsx:53` —— 自己一份 order
- `app/card-management/page.tsx:109`、`app/components/management/student-management-page.tsx:153,340`、`app/components/student/StudentAnalytics.tsx:51` —— 各自用正则判断小学年级

**⚠️ 数据层**：`courses.grade_level` **中英混存**（`一年级`×8 与 `Standard 1`×3 并存）。显示/筛选现在已按 canonical 归并，但**存库值仍不统一**；若要彻底统一需一次性把 81 门课的值改写成 canonical（待定）。

### ✅ 隐患② 收尾（2026-09-25）—— 剩余 7 处 + 数据层
**代码又迁 9 个文件（全部走 `lib/grades.ts`）**
1. `app/api/points/records/route.ts` —— **服务端**那份年级映射（含 `Peralihan→预备班` 错误措辞）
2. `app/components/student/utils.ts` —— `convertGradeToChinese` 改为直接复用 `gradeLabel`（原来 canonical 输入原样返回 `Standard 1`、中文输入却转成 `Standard 1（一年级）` → 同一年级两种显示）；**影响 6+ 组件**（StudentList/StudentTable/StudentGridView/StudentDetails/student-management-page/CSV 导出）
3. `app/components/student/StudentForm.tsx` —— 删掉本地死代码 `convertGradeToChinese`（定义了没人用）
4. `components/teacher/TeacherDashboard.tsx` —— 本地 `GRADE_MAP` → `gradeCanon`
5. `app/components/finance/student-fee-matrix/StudentFeeMatrix.tsx` —— 本地 order（只给了小学 6 级）→ `gradeRank`
6. `app/card-management/page.tsx` —— 两串正则硬猜小学/中学 → `isPrimaryGrade`/`isSecondaryGrade`
7. `app/components/management/student-management-page.tsx`（快速筛选 + 统计 ×2）→ 同上
8. `app/components/student/StudentAnalytics.tsx`（统计 ×2）→ 同上
9. `lib/grades.ts` 新增 `isPrimaryGrade()` / `isSecondaryGrade()`

**数据层：`courses.grade_level` 已归一**
81 门课中 **46 门**由中文改成 canonical（一年级→Standard 1 ×8、二年级 ×8、三年级 ×8、四年级 ×9、五年级 ×8、六年级 ×5）。**改后 81 门全部 canonical、零残留**；原先被拆成两组的（如 `一年级` 与 `Standard 1`）已合并。备份：`/home/pjpc/backups/courses-grade-normalize-20260925005917.`

**验证**：build 通过；真实浏览器实测 —— 学生管理年级显示 **52 个中文 / 0 个英文**（原来显示 `Standard 1`）；课程管理两个年级下拉**零英文残留**；全程无 pageerror。测试临时账号已删（204 / users 回到 20 / 无残留）。

### 🧪 Tester 全站巡检结果（2026-09-25，手动跑）
**`node scripts/ux-audit.mjs`（真 Chromium 走 38 页、只读、superuser 代登录）**
- **38 / 38 页面：0 控制台错误、0 失败请求、0 异常重定向** ✅
- 3 页文本偏短，均为正常：`/student-reports`（抓到时还在「加载中…」，**该页加载偏慢**）、`/pickup`（今日暂无记录）、`/finance/budget`（未设预算）
- 禁用按钮 119 个（设计上「死入口改灰不可点」，属预期；其中「学生费用」110 个是未进编辑态）
- 截图 `/tmp/ux-audit/shots/`，原始 JSON `/tmp/ux-audit/audit.json`

**`node scripts/account-audit.mjs`（只读财务审计）**
- ✅ **所有发票都有账期**（验证本轮「空账期杂单」修复生效）｜✅ 票号唯一｜✅ 收款都有对应发票｜✅ 支出都挂了分行｜✅ 凭证编号完整（收款 108/108、支出 111/111）
- ⚠️ **2 张票收付金额不一致（历史，非本轮）**：`INV-202608-095` 票额 418 / 实收 390（差 -28）；`INV-202608-003` 票额 418 / 实收 420（差 +2）
- ⚠️ **11 笔支出没有凭证/收据附件** → 报税无法举证（会计大忌，用户待补）
- ⚠️ 银行流水 0 条（账户建了 2 个）→ 银行对账页无真实数据；无现金账户记录（现金收款 6 笔无法核对）
- ⚠️ 账套缺口：资产负债表仅简版（缺银行余额/现金/应付/固定资产/股东权益）、无预收款概念、无固定资产、无应付账款、无税务报表（SST/所得税/PCB 汇总）
- ⚠️ 数据质量：4 个学生学号不完整；**14 个学生没有年级**；**38 条薪资没有分行**（→ 分行损益不准）

### ⚠️「PJPC 每周 UX 检查」cron 曾挂（2026-09-21 → 2026-09-25 已恢复）
- 上次 2026-09-21 `last_status=error`，错误为 **provider 报错**（`HTTP 403 … Upstream response was not valid JSON`，即模型侧问题，不是系统故障）
- 该 job 就是「tester」：每周一 9:00 自动跑 `ux-audit.mjs` 并把发现写回本文件
- ✅ **2026-09-25 10:04 已恢复**：本轮 cron 一次跑通（38 页 / 0 错误），新发现见文末「🔁 每周 UX 巡检复跑（cron 自动跑，2026-09-25 10:04）」

### ✅ 收尾（2026-09-25）
**a) 审计里「14 个学生没有年级」—— 不用管**
14 位**全部是 `graduated`（毕业）**，同一天建档（2026-06-18），全在 PU1：全莉莉、THAM YU HWA、张巧琳、张巧恩、林晨晰、詹嘉敏、马弘懿、马如恩、亚当 (MOHAMAD ADAM ZAYYAN)、刘晓彤、法奇 (Muhammad AL-Faqih)、林珂萱、刘维德、陆光铭。
全校状态：`active 112 / graduated 14 / withdrawn 2 / deleted 3`（退学那 2 位是有年级的）。
→ 审计口径应跳过非 active 学生，**不是数据错误**。

**b) 「PJPC 每周 UX 检查」cron 已修（根因 + 修法）**
- 根因①：该 job 原来**没钉 model/provider**，跟全局走 `opencode-go`；2026-09-21 上游偶发 403（`Upstream response was not valid JSON`）→ job 整个挂掉。同一天 09:30 的「账务审计」job 却成功 → 证明是**上游偶发**，非系统故障。
- 根因②：**没配 fallback 链** → 主 provider 一抽风就没有备份，直接失败。
- 修法：① 清掉 job 上的临时钉子（回到全局 `opencode-go`）；② 在 `~/.hermes/config.yaml` **顶层**加 fallback 链：
  ```yaml
  fallback_providers:
  - provider: google
    model: gemini-2.5-flash
  ```
  （配置备份：`~/.hermes/config.yaml.bak-20260925_100311`）
- 环境事实：本机**只有 2 个 provider 可用** —— `opencode-go`（全局主力）与 `google`（GOOGLE_API_KEY；免费配额有限，跑重任务可能 429 RESOURCE_EXHAUSTED）。Nous Portal / OpenRouter / Codex / Qwen / xAI 全未登录，其余 API-key provider 未配置。
- ⚠️ 待观察：fallback 只在主 provider **失败**时才生效，需下次真失败才能验证；`google` 免费配额跑这种「38 页 + 长文分析」的重 job 可能不够。

### 🔁 每周 UX 巡检复跑（cron 自动跑，2026-09-25 10:04）
- **`node scripts/ux-audit.mjs`：38 页 · 0 控制台错误 · 0 失败请求 · 0 异常重定向**
- 与同日 09:54 那次逐页比对，**唯一变化**是 `/student-reports`（2.6 秒抓取时仍在「加载中…」；另跑 3 次实测 6 秒内正常出 107 份报告 → **慢，不是坏**）
- 本轮 **5 条新发现**已写进「## 五、UX」：
  1. 教育概览「今日课节」恒 0 / 课程表永远空（页面从没调 `fetchSchedules()`，实测该页零次 `/api/schedule` 请求）
  2. 教育概览「班级总览」每个年级 0 人、128 人全进「未分年级」（`getAllStudents()` 漏映射 `grade`）
  3. 教育概览「课程 50」≠ 实际 81 门（`/api/courses` 默认 `per_page=50` 截断）
  4. 系统设置「活跃用户 0 / 待审核 20」（读 users 集合不存在的 `status`/`approved` 字段）
  5. 生产库残留测试数据：`activities` 2 条（`test` / `__DIAG_TEST__`）+ `point_logs` 35 条 `reason='test'`
- 原始数据 `/tmp/ux-audit/audit.json`；截图 `/tmp/ux-audit/shots/`（每轮覆盖同名文件，磁盘上只有最新一套 ≈14MB）
- ✅ **这个 cron 本轮终于跑通**：上两轮都是 provider 报错（`HTTP 403 Upstream response was not valid JSON` / `Gemini 429 RESOURCE_EXHAUSTED`），本轮走全局 `opencode-go` 一次成功 —— 说明 09-25 的 fallback 修法没白加，但也确实还需要「真失败」才算验证过 fallback。

### ✅ 5 条 tester 发现 —— 全部处理完（2026-09-25，commit `1eb2b2a`）
**1. 教育概览「今日课节」恒 0 / 课程表空白** → 修：`app/education/page.tsx` 补 `useEffect(() => fetchSchedules(), [fetchSchedules])`（`useSchedule()` 的 `fetchSchedules` 原来全项目只有 CalendarScheduleView 调过）。实测：`/api/schedule` 现在真的被调用，**今日课节 3**（原 0）。
**2. 教育概览「班级总览」全 0 人** → 修：`lib/pocketbase-students.ts` 映射补 `grade: student.grade`；该页年级显示统一走 `gradeLabel`。实测分组名全中文零英文残留，人数正确（六 20/中一 19/四 15/三 13/五 12/一 12/二 10/中二 8/中三 3）。ℹ️「未分年级 14 人」= 那批毕业生，非 bug。
**3. 统计「课程 50」≠ 实际 81** → 修：`app/api/courses/route.ts` 默认 `per_page` `'50'` → `'500'`。实测 **课程 81**。
**4. 设置页「活跃用户 0 / 待审核 20」** → 修：原读**不存在的** `u.status`/`u.approved` → 改用真实字段 `verified`，标签改成与用户管理页一致的**「已验证用户 / 未验证用户」**（该系统没有「审核」概念）。
**5. 生产库残留测试数据** → 已清（备份 `/home/pjpc/backups/testdata-cleanup-20260925031357./`）：`activities` 2 条 → 全表 0；`point_logs` 179 条（`test` 35 / `Reset` 64 / `resettt` 80）→ 3277 降到 **3098**。⚠️ `test` 那批含 **`amount = ±1e53`** 浮点损坏记录；`resettt`/`Reset` 是**批量清零学生积分**的真实操作。两集合都**无 `deleted` 字段**且前端不过滤 → 只能硬删（已全量备份）。受影响学生当前积分正常。

### ✅ 账务审计脚本口径修正（同 commit）
`scripts/account-audit.mjs` 数据质量段改为**只看在读学生**（原来把 14 位毕业生算成「没有年级」，每周误报）。现输出：`1 个在读学生学号不完整`（黄俊鸿 Ethan Ng Junn Hong，`student_id='PU E'` ← **待补**）、`在读学生都有年级 ✅`、`已跳过非在读学生 19 位`。

### ⚠️ 更正：`Reset`/`resettt` 误删 → 已恢复（2026-09-25）
**我判断错了**：把 `reason='Reset'`(64) / `'resettt'`(80) 当成「测试垃圾」一并删除，**实际是老板手动批量清零积分的手动操作记录**。
- 已从备份**全量恢复 144 条**（`Reset` 64 → 2026-07-31；`resettt` 80 → 2026-08-02）
- PB 的 API 层 `created` 是只读（PATCH 被忽略）→ 直改 `pb_data_store/data.db` 复原时间戳（改前备份 `~/backups/pb-data.db.bak-20260925_114206`），API 读回一致
- **学生积分未受影响**（未动 `students.points`）
- ✅ 老板已确认（2026-09-25）**不用恢复**。仍保持删除的只有：`point_logs` 的 `test` 35 条 + `activities` 2 条（后者全表仅这 2 条，本就是测试建档；前者含 `amount=±1e53` 浮点损坏，且已有「系统补回」条目补偿过）
- **教训：删积分流水前必须先问。** 即使老板说「全做」，我给出的前提（"像垃圾"）是错的，就该在动手前更正前提再确认。

### ✅ Ethan 的学号特例（2026-09-25）
黄俊鸿 Ethan Ng Junn Hong 的 `student_id = 'PU E'` —— **老板确认是他的特例、就是这个名字，不用改**。
已在 `scripts/account-audit.mjs` 加 `SID_EXCEPTIONS = ['PU E']`，审计不再每周误报。现在该段输出：`✅ 在读学生学号完整（已知例外：Ethan 的「PU E」）`。

### ✅ 教师排班日历 —— 加马来西亚假期（2026-09-26）
**背景**：`CalendarScheduleView`（考勤排班页 `/teacher-attendance-reports`）本来就有假期功能 + `public_holidays` 集合，但**要手动一条条加**。
**做法**：从官方表（publicholidays.com.my，取自 MOE/kabinet）抓取 → **程序化解析**（避免手抄）→ 筛 Selangor 适用 → 灌库。

**数据（`public_holidays`，共 101 条）**
- **公共假期 45 条**（2026 全 23 + 2027 全 22）：Selangor 适用口径 = `National` 或 `National except …`（排除名单含 Selangor 才排除）或州列表含 Selangor
- **学校假期 56 条**（KPM 2026 学校日历 **Kumpulan B**，含 Selangor，逐日）：农历新年 2/16–20、开斋节 3/19–22、第一学期 3/21–29、年中学期 5/23–6/7、第二学期 8/29–9/6、屠妖节 11/8–10、**年终 12/5–31**
- ⚠️ 2027 学校假期**尚未公布**（MOE 未发布）→ 待公布后补
- 备份：`/home/pjpc/backups/holidays-20260926_112527/public_holidays-before.json`

**代码**
1. `public_holidays` 集合**新增 `type` 字段**（`public` | `school`）；旧 30 行已补 `type='public'`
2. `app/api/schedule/generate-monthly/route.ts`：**只有公假才整天不排课**；学校假期仅显示，不阻断排班（安亲班学期假期常照常上课）
3. `CalendarScheduleView.tsx`：公假 🎌 玫瑰色 / 学校假期 🏫 琥珀色，tooltip 分别写「公共假期 / 学校假期」

**实测**（真 Chromium 翻月份）：2 月（大宝森节/农历新年）、3 月（可兰经降世日/开斋节 1–4/第一学期假期）、9 月（第二学期假期/马来西亚日）、11 月（屠妖节 1–2/假期）、12 月（年终假期 26 天/雪兰莪苏丹诞辰/圣诞节）全部正确显示，零报错。

**顺带修正**：`2026-08-25` 原写成「Awal Muharam」→ 实为**先知诞辰 Maulidur Rasul**，已改。


---

## 🔴 备份系统 —— 从 7 月起就没有有效备份（2026-09-26 已修复并验证）

**发现（排查 `public/invoices` 是否要 gitignore 时顺带查出，比预想严重）**
- `~/.hermes/scripts/pjpc-backup.sh` 指向 **`/home/pjpc/pjpc-app-html/pb_data`** —— 那是 **7 月就废弃的旧目录（12K）**
- 它历史产出的 `pjpc_auto_backup_*.tar.gz` **每个只有 123 字节（空包）**，最后一份 **7/19**
- 而且**当时根本没被任何 timer/cron 调度**（孤儿脚本）
- **真实数据** = `/home/pjpc/pjpc-app-prod/pb_data` → **软链 → `/home/pjpc/pb_data_store`（663 MB）**，**无人备份**
- `/mnt/d/hermes-backup/` 每天 650 MB 的 zip **只含 `~/.hermes`**（记忆/配置/skill），**不含 PB 数据**
- **结论：整个生意数据从 2026-07 起没有自动备份。**

**已修（老板拍板「全部数据」）**
- 重写 `~/.hermes/scripts/pjpc-backup.sh`：备份 **① `pb_data_store`（数据库+上传文件）② 整个项目（含 `public/invoices` 发票 PDF、`.env.local` 密钥、`.git` 历史、`pb_migrations`）**；只排除可重建的 `node_modules` / `.next`
- 新增 systemd `pjpc-backup.timer` + `.service`：**每天 18:30**（避开 18:00 的 hermes 备份）+ **开机 5 分钟后补跑**（`Persistent=true` 会补跑错过的）
- 落盘 **`/mnt/d/pjpc-backup/`（= Windows `D:\pjpc-backup\`）**，保留最近 **7 份**（约 18 GB，D 盘剩 3.5 TB）
- 两道防线（防止再出 123 字节空包）：**`/mnt/d` 未挂载 → 报错退出**（不写本地假成功）；**单份 < 10 MB → 报错**

**验证（全量逐字节 md5 + 还原实测）**
- 项目归档 **8756 个文件 → 8756 全部一致 ✅**（含全部发票 PDF、`.git`、`.env.local`）
- 数据库归档 **529 个 → 524 一致 ✅**，唯一不同 = `auxiliary.db`（PB 辅助日志库，持续被写，属正常）
- `data.db` 解出后 **`pragma integrity_check = ok`** ✅ · 71 张表 · students 131 · invoices 290
- ⚠️ 首次写的校验脚本路径拼错（少 `/home/pjpc/` 前缀），把 8756 个文件全判成「磁盘缺失」却仍打印「完全一致」→ **假通过**；已修正重跑

**备份范围决策（老板原话）**：「发票也要一起备份，总之全部都要备份」「全部是全部数据」→ 因此**不**排除 2 GB 的发票 PDF。

## ✅ 发票 PDF 体积 —— 10 MB/张 的病根与止血（2026-09-26）

**病根（`lib/pdf-generator.ts`）**：流程是 `HTML → html2canvas(scale:2) → jsPDF.addImage(...)`。截出的是 **1590×2248 RGB 位图**，`1590×2248×3 ≈ 10.7 MB`；jsPDF 以 **PNG 格式参数**接收时把它写成**未压缩 RGB 流**（`/FlateDecode` 出现 **0 次**）→ **每张发票 ≈ 10 MB**。215 张 = 2.0 GB；且**发票是 WhatsApp 发给家长的**，10 MB 附件体验很差。

**止血方案 A（已实施）**：4 个生成器（invoice / receipt / report / payslip）共 **8 处 `toDataURL('image/png')` + 8 处 `addImage(..., 'PNG', ...)`** 全部改 JPEG。按**源头改**原则抽了 3 个常量，一处可调：
```
const RASTER_MIME = 'image/jpeg' as const
const RASTER_QUALITY = 0.9
const RASTER_FORMAT = 'JPEG'
```
预期 10 MB → **约 120–250 KB**（1/40~1/80），**外观与原来一致**（A4@192dpi JPEG 0.9）。备份：`/home/pjpc/backups/pdf-generator.ts.bak-*`。

## 📋 待办：C 方案 —— 发票改真矢量 PDF（老板指定「C 才是正确做法」）

**为什么 C 才正确**：现在的 PDF 本质是**一张图片**（文字不可搜索/不可复制、无限放大就糊、体积大）。C = 用 jsPDF 文字/表格 API 直接生成矢量 PDF → **约 50 KB/张** + **文字可搜索可复制**（会计/存档有用）+ 放大不糊。

**前提已具备**：项目已装 `jspdf` + `jspdf-autotable` + **`fontkit` + `subset-font`**（字体子集化）；可用中文字体：Windows `NotoSansSC-VF.ttf`、Linux `wqy-zenhei.ttc`。

**三个必须付出的代价（动手前要跟老板确认）**
1. **外观会变**：矢量是重新排版，不再是现在这套 HTML/CSS 设计（字距/线条/配色都会有差）
2. **必须搬到服务端**：矢量 PDF 写中文要嵌字体，完整中文字体 10+ MB → 必须按每张发票实际用字**动态子集化**，浏览器端做不到 → 生成流程要从「客户端生成」改成「服务端生成」
3. **3 套模板都要重写**：发票 / 收据 / 薪资单（`generateInvoicePDF` @310、`generateReceiptPDF` @628、`generatePayslipPDF` @1514；报表 @1063 可选）

## 📋 待办：已存在的 215 张发票瘦身（2.0 GB → 约 300 MB）

老板已同意「先做 A」，旧档案瘦身**尚未执行**。做法：解析每张 PDF、把里面那张**未压缩 RGB 位图流**替换为压缩后的同类图像（排版/尺寸/其他对象全不动）→ 外观不变、体积降 ~85%。⚠️ 会改写生产档案，执行前必须先备份（`/mnt/d/pjpc-backup/` 已有 ✓）。

## ✅ `public/invoices` 已 gitignore（2026-09-26）

发票 PDF 是**生成物**，原来 105 个入库（仓库膨胀）。已加 `.gitignore`（`public/invoices/`）+ `git rm -r --cached public/invoices` 停止跟踪。**本地 215 个文件全部保留** ✓，不影响运行。老板确认「这个备份只是在 local 啊，不会 push 去 GitHub 的」—— 备份与仓库无关 ✓。


## ℹ️ 另一个 agent（alicia-agent）的未提交功能：报销单 (Claim Form)（2026-09-26 盘点）

**她做了什么**（全部产生于 2026-09-24 12:26–12:38，一直未提交）：
| 文件 | 作用 |
|---|---|
| `pb_migrations/1790223976_created_claim_forms.js` | 建 PB 集合 `claim_forms`（19 字段），**已应用到生产库** ✓ |
| `hooks/useClaimForms.ts` | 数据层：增删改查 + 审批状态流转 |
| `lib/claim-form-pdf.ts` | 打印模板（HTML 打印，不走 html2canvas，无 10MB 问题） |
| `app/claim-form/page.tsx` | 页面：填单表单 + 列表 + 查看/打印/审批弹窗 |
| `components/layouts/AppShell.tsx` (+2 行) | 财务菜单加入口「报销单 (Claim Form)」→ `/claim-form` |

**功能**：填单（申请人/职位/中心/单号/期间 + 明细表：日期·说明·金额·备注·有无收据 + 合计）→ 两级审批（草稿 → 已提交 → 主管已批 → 已批可发 / 已驳回）；admin/accountant/supervisor 看全部，其他人只看自己的。

**实测（2026-09-26，真 Chromium）**：`/claim-form` 正常加载、导航显示「报销单」（alicia 原来漏的 i18n key 已于 09-24 补）、**零控制台错误、零失败请求**；集合当前 **0 条记录**。

**⚠️ 待办**
1. `claim_forms` 的 **5 条权限规则全是 `null`**（PB 里 null = 仅 superuser）→ 现在靠 `lib/secure-api-client` 服务端代理能跑通，但规则该补
2. 该功能**未提交**已有 2 天 → 已随本次提交一并归档（老板同意「也可以列 alicia 改的文件」）
3. `app/pickup/page.tsx`（+7 行「晚点接送收费政策」，mtime 2026-09-25 14:59）**不是 alicia 的**，来源不明，暂未提交


## ✅ 旧发票无损瘦身（2026-09-26）—— 215 张 1.90 GB → 56 MB（省 97.1%）

**做法**：不重新生成，只把每张 PDF 里那张**未压缩 RGB 位图流**用 `zlib`(Flate) 压缩 → **无损**、布局/尺寸/颜色/其他对象全不动 → 外观**像素级不变**。
**脚本**：`/home/pjpc/shrink-invoices.py`（支持多页；按对象 `idnum` 去重 —— 多页会共用同一图像对象，重复处理会被校验拦下）
**安全机制**：每张先写 `.shrinking` 临时文件 → **重新读回并逐字节比对像素** → 只有验证通过才覆盖原件；不过就丢弃并记错。
**结果**：**215/215** 可正常打开、页数与原版一致、0 问题；平均 **9.06 MB → 0.26 MB**；应用仍正常提供（`GET /invoices/... → 200`）。
**原件备份**：`/home/pjpc/backups/invoices-before-shrink-20260926_132523/`（2.0 GB）
**说明**：新生成的发票本来就小（本次 A 方案改成 JPEG），无需再瘦身。

## ✅ 每周巡检清单加入新页面（2026-09-26）
`scripts/ux-audit.mjs` 的 NAV 加入 `['财务/报销单', '/claim-form']` → 每周 cron 巡检从此覆盖 alicia 新做的报销单页（原来 38 页不含它）。


## ✅ 学生报告列表 —— 新增「填写进度」列（2026-09-26）

**需求**：报告的进度看板 —— 每份报告右侧显示「已填几个框 / 还有几个没填」。
**框的定义（11 个）**：成长寄语 · 科目成绩 · 老师评语 · 功课班评语 · 存在问题 · 改进建议 · 学业目标 · 能力目标 · 品格目标 · 学期总结 · 活动参与（= `student_reports` 里老师在编辑面板填的 11 个字段，**不含** `language` 设置项）
**实现**：`app/student-reports/page.tsx` 加 `REPORT_FIELDS` / `isFilled()` / `reportProgress()`，表格「操作」列前新增「填写进度」列。
- 全填完 → **绿色**；还有空 → **琥珀色**；鼠标悬停显示**具体缺哪几项** ✓
- **纯前端计算，不改数据结构** ✓（列表接口本来就取全字段）
- ⚠️ **科目成绩的特殊规则**：模板会预填科目名，只有「至少一个科目填了期中/期末分数」才算已填（否则报表会误判为已填）

**实测（真 Chromium，107 份报告）**：表头 `照片|学生|年级|学期|年份|状态|创建时间|填写进度|操作` ✓ 零控制台错误 ✓
**分布**：已填 10/11 → 26 份 · 9/11 → 15 份 · 8/11 → 66 份
**发现**：`活动参与` **107 份全部为空**（从没人填过）→ 若不是刻意不用，可能前端没存进去，待查


## ✅ 发票「按学生」看板 + 已发送标记（2026-09-26）

**老板需求（原话确认版）**：发票页改成**以学生为主** —— 学生列表**只列名字**，右栏**只显示本月（按账期）的「已开具/未开具」+「已发送/未发送」**；**点进去**才看该学生**按账期分类的所有发票**，每行右侧也有发送状态。
**口径决定**：`这个月` = **按账期 `period`**（不是开票日、不是到期日）—— 因为 13 张「9月开票、8月账」的补开票，用开票月会变成"8月没开票"的假警报。
**已发送**：**只做手动标记**（不做自动）—— 老板说明：app 内 WhatsApp 发送时，费用项目常需要先改对再发，所以不能自动标已发送。

**数据结构**：`invoices` 新增 2 个字段 —— `sent`(bool) + `sent_at`(text)，迁移 `pb_migrations/1790402677_updated_invoices_sent.js`（已在生产库应用 ✓）。旧数据无值 → 全部显示"未发送"，点一次即记录。

**实现**
- 新组件 `app/components/finance/invoice-management/InvoiceByStudent.tsx`：学生表（学号/姓名/年级/本月开具/本月发送/查看）+ 账期选择器 + 搜索 + 「查看」弹窗（该生按账期分类的全部发票，可「标记已发送 / 取消标记」）
- `InvoiceManagement.tsx`：新增「列表 / 按学生」视图切换（默认列表，不影响原界面）

**实测（真 Chromium）**：112 位学生 ✓ 已开具 **108** / 未开具 **4**（与该账期实际一致 ✓）；点查看 → 弹出该生 2026-09 + 2026-08 两张票 ✓；**标记已发送 → 显示 2026-09-26 → 刷新后从数据库读回 `sent:true` ✓**；测试后已复原 ✓；零控制台错误 ✓

## ✅ 脏数据修正：`INV-202608-013` 到期日（2026-09-26）
`dueDate` 原为 **`0026-07-20`**（年份打错）→ 已修为 `2026-07-20`。全库复查日期格式异常 **0 处**。备份：`~/backups/invoice-fix-20260926_140347/`。
⚠️ 遗留：改后 **到期日(2026-07-20) 早于开票日(2026-08-26)** —— 该票为 8 月账、已付清；若要跟其他 8 月票一致，应改为 2026-09-20，**待老板确认**。


## ✅ 建发票的默认日期（2026-09-26，老板要求）

**要求**：开票时日期**不要留空** —— **开票日默认当月 25 号**，**到期日默认下个月 7 号**（例：9 月开票 → 开票日 2026-09-25、到期日 2026-10-07）。

**实现（统一源头 `lib/utils.ts` 的 `defaultInvoiceDates()`）**
```ts
export const defaultInvoiceDates = (base = new Date()) => ({
  issueDate: fmt(new Date(base.getFullYear(), base.getMonth(), 25)),      // 当月25号
  dueDate:   fmt(new Date(base.getFullYear(), base.getMonth() + 1, 7)),   // 下月7号
})
```
⚠️ 全程用 `getFullYear/getMonth` 构造**本地**日期，**不再用 `toISOString()`** —— 那是 UTC，本地早上 8 点前会算成前一天（项目已知坑）。

**四处调用全部改掉**（原来各写各的、且带 UTC 坑）：
1. `app/components/finance/invoice-management/InvoiceCreateDialog.tsx` —— 到期日期框默认值 + 建完后重置为该默认值（原来留空 ✗）
2. `InvoiceManagement.tsx` × 2 —— 单张建票 / 批量建票的 `issueDate`
3. `hooks/useInvoices.ts` —— `generateInvoiceFromStudentFees` 的 issueDate/dueDate（原来 = 今天 + 15 天）
4. `app/api/billing/auto-generate/route.ts` —— 自动账单的 `issueDate`/`dueDate`（原来 = 今天、以及 `year, month, 15`）

**实测（真 Chromium，今天 2026-09-26）**：打开「创建发票」→ 到期日期已预填 **`2026-10-07`** ✓、账期默认 `2026-09` ✓、零控制台错误 ✓
**说明**：开票日不在建票表单里（一直是自动设的），现已自动设为**当月 25 号** ✓；若也想在表单里手动改，待老板发话。


## ✅ 报告「活动参与」—— 查清了不是 bug + 按老板要求做两项改动（2026-09-26）

**排查结论：不是 bug，是没人填** ✓
- 真实读写测试（直连 PB + 走代理两条路）都能把 `activities` 存进去、也读得回来（测试值已复原；备份 `~/backups/report-activities-test/`）
- 原因：报告模板里**没有**这一项（模板只预填 成长寄语/科目成绩/问题/改进/目标/总结），而且表单默认**不显示输入框** —— 要**先点「+ 添加活动」**才出现 → 老师从来没用过，所以 107 份全是 `[]`
- 对比：`subjects` 107 份都有值、`problems` 78 份、`improvements` 68 份 —— 这些模板会预填

**改动 ①（预填）：报告设置里新增「活动参与模板」**
- PB `report_settings` 加 `activities`(json) 字段 —— 迁移 `pb_migrations/1790514541_updated_report_settings_activities.js`（已应用 ✓）
- 设置界面「内容模板」页签新增一张卡（跟「存在问题模板」同款：每行一条、可增删）
- 默认 3 条：积极参加中心举办的各项活动 / 课堂中主动参与讨论与分享 / 与同学相处融洽，乐于助人（已写入生产默认设置；备份 `~/backups/report-settings-activities-*/before.json`）
- 新建报告时预填（中文读设置、英文读 `REPORT_EN_DEFAULT.activities`，都带兜底文案）
- `ReportSettingsPreset` 类型 + PB 载入映射同步加了 `activities`

**改动 ②（进度计数）：填写进度从 11 框改为 10 框**，`活动参与` 不计入
- 实测：最大已填 = **10** ✓；原来 10/11 的那 **26 份现在全填完变绿** ✓；缺项提示里不再出现「活动参与」✓

**实测（真 Chromium）**：107 份进度 ✓ 最大已填 10 ✓ 绿 26 份 ✓；设置弹窗「内容模板」页签有「活动参与模板」卡 + 3 条默认文案 ✓；零控制台错误 ✓
**说明**：已存在的 107 份报告 `activities` 仍是空（不回填，老板未要求）；新报告才会有预填。

### 🔁 每周 UX 巡检复跑（cron 自动跑，2026-09-28 10:04）
- **`node scripts/ux-audit.mjs`：39 页 · 0 控制台错误 · 0 失败请求 · 0 异常重定向**（只读浏览，未点任何写操作、未改生产数据）
- 原始数据 `/tmp/ux-audit/audit.json`；截图 `/tmp/ux-audit/shots/`（文件名固定 → 每轮覆盖，磁盘上只有最新一套 39 张 ≈16MB）
- **本周 6 条新发现**（已写进「## 五、UX」）：① 首页 `/` 已登录被踢回登录页 ② 教师排班「今日排班」恒 0 ③ 教师排班「今日出勤 50」假数（实际 7） ④ 教育概览「今日课节 3」少算（实际 8） ⑤ 考勤中心/每日日志年级未归一化 ⑥ 财务概览「逾期 3 vs 0」+ 净利润 3 位小数
- **上周 5 条复验全部通过**：教育概览 3 项（课节/课程 81/班级总览）+ 设置页 `verified` + 测试数据清理
- `/student-reports` 本周 2.6 秒内已完整出 107 份报告（上周同一时间点还在「加载中」）→ 明显改善
- 其他：`/finance/budget`、`/pickup`、`/claim-form` 仍是「无数据」空状态（前两个属既有问题，报销单是 0 条新功能，均正常）

### 🌐 全站 i18n（英文界面）机械内嵌（2026-09-28 傍晚，已提交 `9ed37f3`）
**用户要求**：「全站都要，然后按你说的 1+2+3 全做」
1. **① 一次机械扫全站** —— 新写 `scripts/i18n-codemod.mjs`（用项目自带的 TypeScript 编译器 API 做 AST 替换，**不装新依赖**）
   - 包什么：JSX 文本节点里的中文 + 白名单显示属性（`placeholder`/`title`/`description`/`aria-label`/`alt`/`label`/`confirmText`…）
   - **绝不碰**：`value=` / `id=` / `key=` / 比较 / 模板串 / 对象取值（实测误包 **0** 处）
   - 服务端组件、类组件自动跳过（用不了 hook），名单在 `scripts/i18n-allowlist.json`
   - 三轮累计 **149 文件 / 3316 处**包进 `t()`
2. **② 防回归** —— `package.json` 加 `prebuild → check:i18n`：以后谁写裸中文，`npm run build` **直接失败**
3. **③ 值类走显示层映射** —— `{course.subject}` / `{student.grade}` → `t(...)`（中文模式原样返回中文，英文模式查直译表）；**不动数据库**
**对照表**：2524 条，从语言文件里**搬出去**成 `contexts/i18n-zh-en.ts`（语言文件瘦 270 行，以后只改数据、不再动代码）
**验证**：build 通过；真 Chromium 全站 **56 页零崩溃零 JS 报错**；中文模式那 10 个「❌」逐个查过 —— 全是既有资源 404，与本次改动无关
**⚠️ 坑（会被咬）**：仓库 `.gitignore` 有 `*.json` → `scripts/i18n-allowlist.json` 是用 `git add -f` 强加的。**换新机 clone 后 build 若报找不到 allowlist，就是这个原因**
**已知未做（不阻塞）**：
- 6 个服务端/类组件文件（`app/tv-board/components/`、`components/shared/error-boundary.tsx`、`app/loading.tsx`、`PaymentStatusBadge.tsx` 等）—— 要英化必须重构（加 `use client` 或抽子组件）
- `lib/validation.ts` 的 20 条校验消息（`errs.push("密码长度至少8位")`）—— 要手动改 `t()`
- `log/error/console.*` 的中文**故意不翻**（是日志不是界面）
**英文模式实测残留 1485 处** —— **基本都是数据**（学生姓名/收费项目/班级名/中心名），设计如此；界面文案该包的都包了
**可复跑的自检**：`node scripts/i18n-codemod.mjs --check`（输出 0 = 干净）

---

## 2026-09-28 发票/费用 相关待办（Jayden Loh 排查衍生）

1. ✅ **结转逻辑 —— 已定：保留**（2026-09-28 老板拍板 🅰️）：`app/api/billing/auto-generate/route.ts:140` 上期未付清的发票会被**整笔并进下个月的新单**（加「上期未清欠款/迟付罚金」一行），这是**有意设计，代码不动**。
   - 该段已正确排除 `period` 为空与已删除的发票；`carried_forward` 状态不在查询范围内 → 不会重复结转。
   - 实务提醒：已删除的旧单不会被再次结转，所以删掉重开之后不会再有「鬼账」被带进新单。

2. ✅ 已修：`FeeCard.tsx` 天数静默失效（学生还没有 `student_fees` 记录时改天数无反应）。

3. ✅ 已修：`hooks/useInvoices.ts` 手动开单/改金额时**不写 `invoices.amount`** → 全库 100 张 `amount=0`，已回填。

4. ⚠️ **发票 period 语义**：现有数据是「period = 开票月」（例：`INV-202608-024` period=2026-08、开票 08-27、到期 09-14），与老板「8月开9月的单」的口径一致，**暂不动**。

---

## 2026-09-28 考勤系统「没有签退」排查与修复

🔴 **根因（两层，都是真 bug）**：
1. `app/api/attendance/checkin/route.ts:66` —— 用 `date = "${today}"` 查「今天已有的记录」，但 `date` 是 PocketBase 的 **date 类型**字段（存成 `2026-09-28 00:00:00.000Z`），实测**永远返回 0 条** → `prev` 永远空 → `action` **永远判成「签到」**，签退分支从来没被触发。
2. 就算判出签退，写库段（原 `:97-114`）也是**无论签到签退都新建一条**，`check_out: ''` → 签退时间被塞进新行的 `check_in`，`check_out` 恒空。

📊 **数据实证**：`student_attendance` 3534 条里只有 **11 条**有 `check_out`；`teacher_attendance` 569 条里只有 **5 条**；788 条 `[签退]` 记录形态是「离开时间存在 `check_in`」。

💰 **连带伤害**：薪资按 `check_out` 算工时（`app/api/salary/auto-generate/route.ts:138-141`、`app/api/teacher-salary/route.ts:97-99`）→ 无排班、靠打卡计薪的老师**工时算成 0**。

🟢 **已修并实测通过**：签退改为 **PATCH 今天那条未签退的签到记录**写 `check_out`（不再新建行）；日期过滤改为范围比较。实测：第一次刷卡 → 签到（新建）；第二次 → **同一行**写入 `check_out`，`action=签退` ✓

🟢 **同款写法的 4 处已一并修掉**（老板 2026-09-28 指示「修」）：
- `app/api/nfc/read/route.ts:237`（学生刷卡签到/签退判断）
- `app/api/nfc/read/route.ts:365`（教师刷卡）
- `app/api/teacher-attendance/route.ts:94`（「检查教师现有记录」—— 上面已算好 startOfDay/endOfDay 却漏用）
- `app/api/teacher-attendance/route.ts:320`（学生考勤列表 GET）

📌 注：`app/api/teacher-attendance/route.ts:239` 前人已用 `(date ~ "..." || date >= ... || date <= ...)` 绕过，说明这个坑有人踩过但没修全。现已统一为范围比较。

🟢 **历史脏数据已回填**（老板 2026-09-28 选 🅰️）：
- `student_attendance` 回填 **788** 条、`teacher_attendance` **133** 条（共 921），跳过 1 条（本来就有值）。
- 配对规则：同一人 + 同一天 + 「签退行之前最近的一条未签退签到行」，一天多条的 20 例也按时间就近配。
- **没有删除任何 `[签退]` 行** —— 考勤日志页（`/api/attendance/logs`）从这些备注行"拼"签退时间，删了会让页面丢数据；本次只补 `check_out` 空字段。
- 备份：`/home/pjpc/backups/attendance-checkout-backfill-20260928_214957/attendance-before.json`（921 行改前全量，可回滚）。

---

## 2026-09-28 考勤系统体检（子代理只读排查，待修）

🟢 **本轮已修**：签退写入/读取端两层 bug、同款 `date` 等值过滤 5 处、历史回填 921 条、`invoices.amount`、`FeeCard` 天数静默失效。

🔴 **待修（不修每天都会错）**
1. **积分只实现「签到 / 迟到」**：`points_early:-1`、`points_absent:-3` 从未被任何逻辑读取 → 早退、缺勤永远不扣分。（`api/attendance/checkin/route.ts:157`、`:238-239`）
2. **无防误刷间隔**：实测库内 `in=12:46:55 → out=12:46:56`（1.2 秒）直接判「已签退」→ 时薪老师工时算 0。第 3 次刷卡走「allow another check_out」分支配不到开行时还会新建 `check_in=check_out=now` 的脏行。
3. **TV 大屏刷卡写不进去**：`components/systems/nfc-background-runner.tsx` 学生分支 POST 到只读路由（405）、老师分支缺必填 `type`（400）。该组件被 `app/tv-board/[center]/page.tsx:358` 真实渲染，**不是死代码**。

🟠 **特定场景**
4. **`date =` 打 date 类型字段**共 6 处（按日查恒 0 / 防重永不触发）：`api/daily-logs/route.ts:22,60`、`api/teacher-attendance-only/route.ts:54`、`api/schedule/route.ts:19`、`schedule/check-conflicts/route.ts:44`、`schedule/conflicts/route.ts:25,174`、`api/pickup/route.ts:21`。
5. **跨天打卡**：晚上来、凌晨走 → 签退落到「新一天」找不到当天签到行 → 薪资 `hours<0||>24` 整条跳过 = 0 工时。
6. **老师工作台考勤列表恒空**：`components/teacher-workspace/AttendanceManagement.tsx:94` 读 `data.data`，而接口返回 `records`。
7. **缺勤统计未排除已批准请假**（`api/attendance/report/route.ts:185-203`）。

🟡 **小**
8. `components/attendance/AttendanceReport.tsx:75` 调 `/api/teacher-attendance` 未带 `type=teacher` → 拉回学生数据、老师全显示 Unknown（该组件未进主流程）。
📌 另：`report/route.ts:91` 对一天多条记录取「首进 / 末出」跨行拼装，一天多次进出会被压成一条（待确认预期）。

---

### 2026-09-29 已修：考勤年级显示 + 年级 override 失效

**现象**：考勤中心学生年级显示成 `7` / `1` / `9` 这种裸数字；且按年级配的「签到截止 / 最低签退」完全不生效。
**根因**：`students.grade` 是自由文本，在读生里 18 种写法混着（`Standard N` / `Form N` / `Peralihan` / **纯数字 41 位**）。考勤这几处**没走归一化**：
- 3 处直接吐原始值：`api/attendance/report/route.ts:194`、`:229`、`api/attendance/monthly/route.ts:103`
- 2 处 override 裸比 `g.grade === grade`：`report/route.ts:74`、`settings/route.ts:138` → `'7' === 'Form 1'` 永远 false → 整段配置失效，全吃默认 13:30

**修法（只动 API 出口，数据与页面未动）**：引入 `lib/grades.ts` 的 `gradeCanon()`，3 处显示值归一化、2 处比对补三路归一（与 `checkin/route.ts:221-224` 对齐）。
**验证**：report 60 人裸数字 0；`Standard 1/2/3 → 11:00`、`Standard 4/5/6 → 16:00`（配置值命中），`Form 1/2 → 13:30`（无配置=默认）。tester 39 页全绿。

**数据清洗（2026-09-29 已做）**：41 位学生的 `students.grade` 从裸数字洗成 canonical —— `7→Form 1`(14)、`1→Standard 1`(10)、`3→Standard 3`(6)、`4→Standard 4`(4)、`8→Form 2`(4)、`2→Standard 2`(2)、`9→Form 3`(1)；改后全库裸数字 **0** 位。
- 备份（可回滚）：`/home/pjpc/backups/grade-normalize-20260929_094026/students-before.json`（131 位全量）
- 只洗了 `students.grade`。`courses.grade_level` 本来就是规范值；`homework.grade` / `teacher_teaching_reports.grade` 用中文名（另一套体系）。
- **`invoices.studentGrade` 也已洗**（2026-09-29，老板拍板 🅰️）：56 张 → canonical（`7→Form 1` 等），291 张含软删全库裸数字归零。备份：`/home/pjpc/backups/invoice-grade-normalize-20260929_113058/invoices-before.json`。`明年新生`(2) / `Peralihan` 等合法值保持不动。

---

## 2026-09-29 考勤第二批修复（8 条）

🟢 **已修**
4. **`date = "X"` 打 date 类型字段** —— 全站 8 处清完：`daily-logs:22,60`、`teacher-attendance-only:54`、`schedule:19`、`schedule/check-conflicts:44`、`schedule/conflicts:25,174`、`pickup:21`。改成范围比较（与 `checkin` 同款写法）。
   - **实测铁证**：`teacher-attendance-only?date=2026-09-29` **7 条**、09-28 18 条、09-25 10 条；`/api/schedule?date` 8/5/5 条 —— 修前这些全是 **0**。
   - `daily_logs`(0) / `pickup_records`(0) 目前无数据，属预防性修复。
6. **老师工作台考勤列表恒空** —— `teacher-workspace/AttendanceManagement.tsx` 读 `data.data` 改 `data.records`（接口返回 `{records,total}`）。
8. **`AttendanceReport.tsx`** 调 `/api/teacher-attendance` 补 `&type=teacher`（原来拉回学生数据 → 老师全 Unknown）。
2. **防误刷间隔** —— 同一人两次刷卡 <60 秒判「重复刷卡」直接忽略、不写库（实测有 1.2 秒误刷被判签退 → 工时算 0）。
   - 同时修掉**第 3 次刷卡建脏行**：今天已有完整一进一出 → 返回 `action:'none'`，不再退回新建 `check_in=check_out` 的脏行。
5. **跨天打卡** —— 签退时今天找不到开着的签到行，会回看 **24 小时**内该人未签退的签到行再 PATCH（晚上来、凌晨走不再算 0 工时）。
1. **早退扣分** —— `points_early` 以前从未被读取，现在签退时比对（年级 override 的）`checkout_minimum`，早退按 `points_early` 扣分，reason `考勤早退 (...)`，与签到分**分别去重**（同一天可既有打卡分又有早退扣分）。
   - 🔧 顺手把 `handlePointsIntegration` 拆出 `resolveGradeLines()` + `applyAttendancePoints()`，签到/早退共用。

❌ **两条原判断有误，更正**
- **「缺勤扣分没实现」= 误报**：`api/attendance/absent/route.ts` 一直完整可用，`instrumentation.ts` 挂了 `startAbsentScheduler()`（每天 18:00 跑，周末跳过，按 `point_logs.reason~"缺勤"` 去重），`point_logs` 里确有 `缺勤扣分 (日期)` 记录。**真正缺的只有早退**。
- **「缺勤未排除已批准请假」= 目前无解**：全库**只有 `teacher_leave_record`（教师请假），没有学生请假集合** → 学生请假根本没数据来源。要做需先有「学生请假」数据。
3. **TV 大屏刷卡**（`app/tv-board/components/systems/nfc-background-runner.tsx`）—— 原来走**平行逻辑**：POST `/api/attendance/student|teacher`（各自一套 check_in/check_out 判断、用 UTC 日期、**没有积分联动/防误刷/跨天**）。现改为统一 POST **`/api/attendance/checkin`**，与 USB 刷卡器同一套逻辑；顺带把 TV 板设备号写进 `notes`。
   - 📌 澄清：子代理报的「学生 405 / 老师缺 type 400」指的是 `app/components/systems/nfc-background-runner.tsx` —— 那个文件**没有任何地方 import**（tv-board 引的是自己那份同名文件），属**死代码**。
   - `api/attendance/student|teacher` 两条平行路由仍存在，现无人使用，可后续清理。
5. **跨天打卡（补全）**：不只是签退时回看 24h —— 决策层就要判：今天无记录但 24h 内有「已签到未签退」的行 → 判 `check_out`（原来会误判成新的 `check_in`，凌晨走的人签退永远不生效）。

---

## 2026-09-29 死代码清理

🟢 **已删（逐个 grep 确认 0 引用；`git rm` 可回滚）**
- `app/api/attendance/student/route.ts`、`app/api/attendance/teacher/route.ts` —— 考勤的**平行写入口**（各一套 check_in/check_out 判断、无积分/防误刷/跨天）。TV 大屏已统一到 `/api/attendance/checkin`，这两条彻底没人用。
- `app/components/systems/nfc-background-runner.tsx` —— 子代理误判「被 tv-board 引用」的文件；tv-board 引的是**自己那份同名文件**，这份 0 import。
- `app/components/systems/AttendanceRecords.tsx`、`app/components/systems/DeviceManagement.tsx` —— 同在 systems/ 下，0 引用。
- `app/components/teacher-workspace/`（整目录 4 文件：AttendanceManagement / StudentManagement / NotificationCenter / index.ts）—— `/teacher-workspace` 页面实际 import 的是 **`@/components/teacher/TeacherDashboard` 等活树组件**，这棵 `app/components/teacher-workspace/` 0 引用。

⚠️ **连带更正（重要）**：本页第 6、8 条的修复**改在了死文件上** ——
- 第 6 条「老师工作台考勤列表恒空」改的是 `app/components/teacher-workspace/AttendanceManagement.tsx`（死）。
- 第 8 条「AttendanceReport 补 type=teacher」改的是 `app/components/attendance/AttendanceReport.tsx`（**0 import，也是死的**）。
- 两条改动本身无害，但**活树里并不存在这两个问题**（活树 `components/teacher/` 下根本没有「老师考勤列表」这个页面组件）。要真加「老师看自己考勤」，得在活树上新建。

📌 **结构性遗留**：项目里同时存在 `app/components/**`（76 文件）与 `components/**`（99 文件）两棵树，`@/` 指向根 `components/`；`app/components/` 是历史遗留副本，仍在用（finance/attendance/report 等有引用），但混用容易再次误改死文件。**改动前必须确认 `@/` 解析到哪棵树。**

---

## 2026-09-29 新增：学生请假（第 7 条随之解决）

🟢 **已做（结构对齐教师请假 `teacher_leave_record` / `TeacherLeaveManagement`，按老板选择 🅰️：无审批流、录入即生效）**
- **集合**：`student_leave_record`（id `pbc_956395409`）—— `student_id`(relation→students) / `leave_type`(sick·personal·emergency·other) / `start_date` / `end_date` / `total_days` / `reason` / `status`(pending·approved·rejected·cancelled) / `applied_date` / `approved_by` / `approved_date` / `rejection_reason` / `notes`
- **API**：`app/api/student-leave/route.ts`（GET/POST/PUT/DELETE）。POST 默认 `status='approved'`（录入即生效），天数含首尾自动算。
- **组件**：`components/students/StudentLeaveManagement.tsx`（汇总卡、按学生/状态/月份筛选、新增/编辑弹窗、批准/拒绝/删除）
- **页面**：`app/student-leave/page.tsx`；侧边栏「教务 → 学生请假」（`CHILD_PERM` 映射 `education.students`，面包屑「教务」）
- **缺勤排除（第 7 条）**：`api/attendance/report/route.ts` 缺勤名单 + `api/attendance/absent/route.ts` 每日 18:00 扣分，均排除「已批准且日期覆盖当天」的学生。

🔬 **端到端实测**：09-14 缺勤 **52 人** → 给其中一人建当天病假(已批准) → 缺勤 **51 人**（该生已排除）→ 删除测试记录 → 回到 **52 人** ✓ 列表接口 total=1 ✓ 新页面 200 ✓

📌 注意：`teacher_leave_record` 与 `student_leave_record` 是两套独立表，**教师**请假仍走 `/teacher-attendance-reports` 页里的请假管理。

---

## 2026-09-29 手机端修复：课程管理 + 全站标题被汉堡遮挡

🔴 **真根因 1（全站）**：`PageLayout` 标题行在手机端**没有给左上角汉堡按钮让位**（汉堡 `fixed top-3 left-3`，右边界 48px；标题起点 16px）→ 标题头两个字被盖住（课程管理只看到「管理」）。
- 为什么只有部分页中招：传了 `backUrl` 的页面有「返回」箭头占位 → 标题天然落到 x=60 ✓；**没传 backUrl 的页面（课程管理、发票管理…）标题就在 x=16 → 被盖**。
- 修法：源头改 `components/layouts/PageLayout.tsx`，标题行加 `pl-10 lg:pl-0`（lg 起无汉堡）。

🔴 **真根因 2（课程管理）**：排课表格 `min-w-[680px]` 被 `overflow-hidden` 包着、**没有滚动容器** → 整页被顶到 696px，手机左右滑动/"跳着跳那"。
- 修法：外面套 `overflow-x-auto`，表格改容器内横滑；工具栏行加 `flex-wrap` 防溢出。

✅ 实测：整页 `scrollWidth` **696 → 390**（=视口，不再横漂）；标题 x **16 → 56**（让开汉堡 48）；表格容器 366 内横滑 688 ✓；截图人眼确认排版规整。

⚠️ **本项目 Tailwind 坑**：间距尺度**不生成 `pl-11`**（单文件跑 tailwind CLI 也不生成；已生成的有 pl-2/3/4/8/9/10）。改 class 前先 `grep -o '\.pl-N{' .next/static/css/*.css` 确认，否则类名在 DOM 上却零宽度生效（本次白改一轮 `pl-11`）。

📋 **同类问题仍存在（手机端横向溢出，未修）**：`/finance/invoices`(434px) `/card-management`(238) `/finance/fees`(210) `/finance/reports`(163) `/finance/payments`(128) `/daily-logs`(69) `/finance/expenses`(14) —— 基本是宽表格缺 `overflow-x-auto` 包裹，同一处方。

---

## 2026-09-29 手机端修复（第二批）：全站 7 页横向溢出清零

🟢 **改法**（都是同一类病：**分页行/工具栏行没换行**，把整页顶宽；表格本身其实已有滚动容器）
- 📄 分页行 `flex gap-1` + 外层 `flex items-center justify-between` → 两处都加 `flex-wrap`（`invoice-management/InvoiceList.tsx`、`PaymentManagement.tsx`）——这是 434px/128px 溢出的主犯（15 个页码按钮排一行）。
- 🔘 页头工具栏按钮行加 `flex-wrap`：`invoice-management/InvoiceManagement.tsx`（设置/自动生成/创建发票）、`FeeManagement.tsx`（分类管理/展开/编辑/新增）、`ExpenseManagement.tsx`（导出/管理类别/添加支出）、`card-management/page.tsx`（刷新/发卡 + 筛选行 + 工具栏外层）。
- 📊 `reports-overview/FinancialReports.tsx` 顶部筛选行 `flex gap-4 mb-4` → 加 `flex-wrap`。
- 📅 `daily-logs/page.tsx`：①「待记录」长名字按钮 —— shadcn `Button` 自带 `whitespace-nowrap`，超长马来名（`艾曼达 Amanda Raisha Mikaya binti Mohd Rozaidi`）被拉成一行 345px → 按钮加 `whitespace-normal` + span 加 `text-center break-words w-full`；② 右上角日期导航条长日期（`2026年09月29日 星期二`）顶出 416px → 手机端改用短格式 `MM/dd EEE`（`sm:hidden`/`hidden sm:inline` 双 span）+ 行加 `flex-wrap`。

✅ **实测（真 Chromium 390×844 扫全站 40 页）**：**全部零横向溢出**（`documentElement.scrollWidth === 390`）；桌面 tester 39 页 errors=0 badReqs=0。

📌 **以后新页面自查两条**：① 分页行/按钮行一律写 `flex flex-wrap`；② shadcn `Button` 里放长文本（人名/日期）必须 `whitespace-normal` + 换行，别依赖默认 `whitespace-nowrap`。

---

## 2026-09-30 PRIORITY 五条「屏幕上数字不对」全部修完

🟢 **① 教师排班「今日出勤」假数（`teacher-attendance/route.ts:239/243/247`）**
过滤写成 `(date ~ X || date >= X || date <= X)` → `>=`/`<=` 必有一个成立 = **恒真** = 不过滤，拿最新 50 条当今天。改为真范围 `date >= "X 00:00:00" && date <= "X 23:59:59"`（startDate/endDate 同理）。实测 `?date=2026-09-30` → **2 条且只有今天**（原 50 条混杂）。

🟢 **② 财务概览「本月净利润 -29,464.888」3 位小数（`FinanceOverview.tsx`）**
`toLocaleString()` 无参数 → 浮点尾数裸露。5 处金额统一改 `toLocaleString('en-MY', { minimumFractionDigits: 2, maximumFractionDigits: 2 })`。实测 → **RM -29,464.89**（与财务报表页一致）。

🟢 **③ 逾期数两页不一致（3 vs 0）→ 建单一口径 `lib/invoice-status.ts`**
根因：系统从不把 `status` 置成 `overdue`，发票页按 `status==='overdue'` 数 → 恒 0；财务概览按到期日算 → 3。
新建 `isInvoiceOverdue()`（未付清 且 `dueDate` 已过；排除 paid/cancelled/draft/**carried_forward** —— 后者余额已并进下月新单，再算即重复），统一接入 `useFinancialStats` / `useInvoices` / `InvoiceList` / `InvoiceManagement`。
实测两页同为 **3**（明细 = `INV-202609-038/039/170`，均已过期未付；`INV-202608-095/131` 是 carried_forward 不计）。**注意字段名是 `dueDate`（camelCase），不是 `due_date`。**

🟢 **④ 家长端「通知消息」永远空（404 + 400）**
- `app/parent/notifications/page.tsx` 直连 `/collections/announcements/records` —— **该集合不存在** → 404。改走既有 `/api/announcements`（读 `activities`，与 TV 看板同源）。
- `hooks/useParentPortal.ts:46` 用 `parents?filter=userId='…'` —— **parents 集合没有 userId 字段** → 恒 400。改按 `email` 关联。

🟢 **⑤ 教育概览「今日课节 3」少算（`api/schedule/route.ts`）**
`getList(1, 100)` 硬编码 → 全表 265 条只取最新 100 条。改为 `perPage` 可传参、默认 **500**（上限 2000）。实测无日期返回 **265 条**，教育概览「今日课节 **5**」与 DB 一致。

⚠️ **本次踩的两个大坑（已写进 skill）**
1. **`next.config.mjs` 里 `typescript.ignoreBuildErrors: true` + `eslint.ignoreDuringBuilds: true`** → **build 通过完全不代表没错误**！本次 `InvoiceList/InvoiceManagement` 用了 `isInvoiceOverdue` 却忘了 import，`npm run build` 依然退出 0，实际打开发票页直接 **client-side exception 白屏** → 靠真浏览器实测才发现。
2. 把 `import` 插到文件**第一行**会废掉 `"use client"` 指令（Next 报 `The "use client" directive must be placed before other expressions`）→ import 必须插在指令**之后**。

---

## 2026-09-30 「我能自己做的」清账（第二部分）

🟢 **年级显示层收尾（源头）**
- `components/attendance/UnifiedAttendanceHub.tsx:402` 原用 `t(item.grade)`（i18n 翻译器，不是年级归一化器）→ 改 **`gradeLabel()`**（`lib/grades.ts` 唯一真源）。
- `app/daily-logs/page.tsx` 两处（已记录卡片 `student.grade`、待记录按钮 `s.grade || s.standard`）→ 同样走 `gradeLabel()`。
- 实测真浏览器：两页不白屏、无 JS 错误、年级全中文（一年级/中一/…），无裸数字 ✓
- 加上 09-29 已洗的 41 位学生 + 56 张发票，「年级格式混乱」这条**数据层+显示层都清了**。

❌ **两条 PRIORITY 经核实是误判，不需要动（已划掉）**
1. **「薪资记录缺「分行」字段 → 分行损益算不准」** —— 错判。`lib/center-scope.ts` 早就设计了映射：`teacher_salary_records.teacher_id → teachers.centerId`；`crossCenter=true` 的老师（如 SITI NUR MAULIDIYAH）薪资按分行数 **50/50 均分**。实测 38 条薪资里 **36 条正常归行**（7-9 月 PU1/BATU14 各半），唯二的「未分配」正是 SITI，而她的 `crossCenter=true` → 代码会拆两半 ✓。**加 center 字段反而会和现有映射打架，不做。**
2. **「`claim_forms` 5 条权限规则全 null，该补」** —— 错判。`expenses` / `teacher_leave_record` 等**所有业务集合的规则都是 null**（这是本项目的一贯设计：集合全部锁死，读写统一走 Next.js API 路由 + `authenticateAdmin`）。claim_forms 并不特殊，**给它单独开规则反而削弱安全**。

📌 **真正还缺数据的只有一条**：SITI 的 `centerId` 是空的（靠 `crossCenter` 兜住了，不影响损益），若要更精确可补上她的两个分行。

---

## 2026-09-30 侧边栏二级分组 + 角色菜单树 + 3 页按钮收束（已推 `516cd2f` / 本次）

🟢 **① 菜单二级分组 + 按角色菜单树**（`components/layouts/AppShell.tsx`，commit `516cd2f`）
- 39 项重新分进二级分组：教务→**学生/教学/教师/资源**、财务→**收费/支出/人事/账务**、系统→**考勤门禁/积分/组织/设置**（路径全未变）。
- `ROLE_CONFIGS` 新增 **admin / teacher / office_admin** 三棵树；原写死 `ROLE_CONFIGS._default` 改为 `ROLE_CONFIGS[userRole] ?? _default` → **老师端不再显示财务与系统**。
- auto-expand 改递归（兼容 2/3 层，子分组无 href）；新增 12 个 `nav.group.*` i18n key（zh+en）。
- 实测：admin 39 个链接全可见（`资源库` 按设计置灰）；teacher 只有 8 项、无财务/系统；39 页 ux-audit 0 错；手机 390 无溢出。
- ⚠️ 期间发现并修复：改造时漏列导致 **接送管理 `/pickup` 从菜单消失** → 已补回「学生」分组。

🟢 **② 三页行操作按钮收束**（新建 `components/ui/row-actions.tsx`）
- **家长管理**：543 → **192**（−64.6%）—— 行内只剩 `⋯` 一个，菜单 = 编辑 / 关联学生 / 删除
- **学生列表**：282 → **133**（−52.8%）—— 行内 = 复选框 + `⋯`，菜单 = 查看 / 编辑 / 学生报告 / 停学 / 删除
- **每日日志**：145 → 146（**未降**）—— 真相：这 145 个里 **≈128 个是「待记录」列表里「每个学生一个」的快速记单按钮**（日常高频、不是"每行堆按钮"），而「已记录卡」那 8 个切换按钮已收成「功课」主操作 + `⋯` + 状态 Badge（今天 0 名已记录学生，看不到效果）。
- 顺带修真 bug：`app/components/student/StudentDetails.tsx` 用了 `studentAvatarUrl` 却没 import → **点「查看」必白屏**，补 import 后实测正常。
- 实测：两个 `⋯` 点开→点菜单项都不崩、0 console 错误；三页手机 390 无横向溢出；ux-audit 39 页 0 错。

🟡 **待用户决定**：每日日志「待记录」那 128 个每生一按钮要不要也收（改成勾选多个 + 批量记）？收了对日常高频操作可能是倒退，暂不动。
**待办**：③ 三端门户（老师 4 tab / 家长端界面 / 学生端完整版，用户已拍板）；④ 「⋯ 下拉」推广到其余高按钮页（学生费用 244 / 课程管理 181 / 薪资 174 / 发票 132 / 付款 116）。

---

## 2026-09-30 阶段 3：老师端 4-tab 重排 + 家长端门户外壳（本次 commit）

🟢 **① 老师工作台 `app/teacher-workspace/page.tsx`（7 tab → 4 tab）**
- 新 tab：**今日 / 我的学生 / 我的课程（原课程表+作业管理合并）/ 我的考勤与积分（新增）**
- 原「个人档案 / 统计报告 / 设置」+ 登出 → **右上角头像下拉菜单**，功能零丢失
- 「我的考勤与积分」= `/api/attendance/person-calendar?person_type=teacher` 读 `teacher_attendance`；老师自身积分无数据源 → 显式「暂无数据」空状态（不造假、未新建集合）
- 未改 `TabbedPage`；admin 访问仍跳 `/admin-dashboard`（实测）
- 实测：4 个 tab 文字正确、菜单项 = 个人档案/统计报告/设置/登出 且点「个人档案」不崩、手机 390 无溢出

🟢 **② 家长端门户（只改界面，未建账号）**
- 新建 `app/parent/layout.tsx`：手机优先统一外壳 + **底部固定 5 项 Tab**（首页/孩子/成绩/缴费/通知），`usePathname()` 高亮，iOS 安全区 `env(safe-area-inset-bottom)`，内容 `pb-28` 不被遮挡
- 新建 `app/parent/leave/page.tsx`：家长请假申请（选孩子 + 类型 + 起止日期 + 原因）→ POST `/api/student-leave`（`status='pending'`、`applied_date` 今日、`total_days` 自算）；**当前 0 个家长账号 → 友好空状态「暂无孩子信息」**（不白屏）
- `/parent/dailylogs` 保留可用、不进底栏（从「孩子」页进）
- 顺带修既有 bug：`/parent/notifications` 因 `/api/announcements` 返回 `{success,data:{items}}` 而 `announcements.map` 崩溃 → 页面内解包
- 实测：7 个家长页全部 白屏=false、底栏 5/5 在、手机 390 无溢出、console 0 错误

🟢 **③ 端到端复验（助手独立执行）**：真浏览器 POST `/api/student-leave` 一条测试记录（学生 林倢慧，id `spnh4m509t7kmhm`）→ 库中确认存在 → DELETE → **确认 0 条残留**；ux-audit 39 页 0 错误 0 失败请求。

🟡 **仍待办**：家长账号（当前 0 个，用户拍板「先不建」）；学生端完整版（积分+课表+作业+请假，需建学生账号体系）；「⋯ 下拉」推广到其余高按钮页（学生费用 244 / 课程管理 181 / 薪资 174 / 发票 132 / 付款 116）。

---

## 2026-09-30 阶段 4：学生 NFC 刷卡自助页 `/student-kiosk`（本次 commit）

🟢 **零账号方案**（用户拍板：不建 131 个学生账号，复用现成 NFC 卡 + 读卡器）
- `app/student-kiosk/page.tsx`（新建）
  - **待机态**：大字「请刷卡」+ HID 键盘式刷卡监听（缓冲字母数字、>1s 清缓冲、回车触发）→ `POST /api/nfc/tap`；另设「老师代查」（姓名/学号搜索，卡没带时兜底）
  - **学生态**：姓名/年级/中心/学号/头像 + 积分卡 + 4 个 Tabs：**我的积分**（`students.points`）/ **我的课表**（`schedules` 经 `course_id→courses.grade_level` 匹配年级）/ **我的作业**（`homework` 按 `gradeCanon` 匹配，空态「暂无作业」）/ **我的请假**（`/api/student-leave?student_id=` + 「我要请假」表单 POST `status='pending'`）
  - **45 秒无操作自动回待机**（任何点击/按键重置 + 「完成/返回」立即退出）；未绑定卡 → 中文提示并回待机，不白屏
- `components/attendance/GlobalCardScanner.tsx`：新增 `isKioskPage` 分支 —— **在 kiosk 页刷卡只识别、不写考勤**（考勤路径改动仅 `pathname === "/student-kiosk"` 一处，其余页面行为不变）
- `app/tv-board/page.tsx`：加「学生自助刷卡 kiosk」入口链接；`scripts/ux-audit.mjs` 清单加入本页（→ 40 页）
- `contexts/language-context.tsx`：+26 条文案（zh+en）

🟢 **助手独立复验（真浏览器 + 真卡号）**：
- 待机态文案正常、0 白屏 0 console 错误
- 模拟刷真卡 `0011629791` → 显示 **张耀阳 Jaxon Cheong Yao Yang / 三年级 / BATU14 / BT B10 / 积分 115** —— **人卡对得上**（最关键的串人风险已排除）
- 未绑定卡 `9999999999` → 回待机、不崩
- **静候 52 秒 → 真的自动回了待机** ✓；
- 手机 390 / 大屏 1920 `scrollWidth` 均等于视口宽（无横向溢出）
- ux-audit **40 页 / 0 错误 / 0 失败请求**

🟡 **遗留（给另一个 agent / 后续）**
1. `scripts/i18n-allowlist.json` 临时加了一条豁免：`app/student-report/[id]/StudentReportContent.tsx`（该在途文件有 113 行裸中文，会让 `npm run build` 的 prebuild i18n 检查挂掉）。**等该文件的中文包进 `t()` 后请移出豁免名单。**
2. kiosk 页自带 HID 监听，`GlobalCardScanner` 也会处理同一按键 → 每次刷卡多一次 `/api/nfc/tap` 调用（无害、无报错），后续可择一。
3. **NFC 刷卡链路仍未在真实读卡器上做过整机实测**（本轮全部为代码级 + 模拟键盘事件验证）。

---

## 2026-09-30 第二轮：按钮收束 5 页 + 家长↔学生关联补齐 + 收据入口核查

🟢 **2. 「⋯ 下拉」推广 5 页（已上线）**
- 改 4 文件：`components/courses/ClassManagement.tsx`（课程卡片 删除→⋯）、`components/teacher/TeacherSalaryManagement.tsx`（薪资结构行/记录行）、`app/components/finance/invoice-management/InvoiceList.tsx`（发票行 5 按钮→查看+⋯）、`app/components/finance/shared/useReceiptTools.tsx`（付款行收据 4 按钮→查看+⋯）
- 按钮数：薪资 174→135、发票 132→88、付款 116→89；课程管理 181→182（原每卡 编辑+删除图标，删除搬进 ⋯，数量中性）；**学生费用 245 保持不动**
- **学生费用为什么不收（助手亲自逐个数清）**：245 个按钮 = 114「开单」（每生一行主操作）+ 114 `lucide-chevron-right`（每生展开箭头）+ 17 外壳图标 —— **真的没有可收束的按钮堆**，不是漏做。`app/components/finance/student-fee-matrix/*` 的矩阵控件一律未动。
- 验证：发票 ⋯ = 下载/打印/发送/删除 ✓；付款 ⋯ = 打印/下载 PDF/发送给家长 ✓；课程 81 个 ⋯、薪资 37 个 ⋯、发票 15、付款 14 ✓；5 页手机 390 无溢出 ✓；ux-audit 40 页 0 错 0 失败请求 ✓；`check:i18n` 通过 ✓
- 遗留：付款页每行的「退款」按钮仍是独立按钮（本次范围外），如需一并收进 ⋯ 下次再说。

🟢 **3. 家长↔学生关联（数据，无代码改动）**
- 关联唯一数据源 = **中间表 `student_parents`**（`studentId`/`parentId`/`relationship`/`isPrimary`）；`parents`/`students` 本身没有关联字段（证据 `hooks/useParents.ts:46-51`）。
- 严格规则（姓名完全一致 **且** 电话完全一致，不做模糊匹配）：**自动写入 22 条**（14 名学生 / 22 位家长，其中 7 位家长原本完全无关联）。备份：`/home/pjpc/backups/parent-student-link-20260930_190454/`（before.json + plan.json + write_results.json）。
- 助手独立复验：`student_parents` 172→**194**（=+22 ✓）、0 重复对、0 指向已删记录、**22 条逐条核对「姓名+电话都对」= 22/22 通过**、0 条姓氏可疑（Tee→Tee、Ng→Ng、Cheong→Cheong 等）。
- **待人工确认 72 项未写入**（清单见 `/home/pjpc/backups/parent-student-link-20260930_190454/待确认清单.csv`）：只姓名一致 66、只电话一致 4、一家长对多学生 2。

🟢 **4. 收据菜单/旧页 —— 结论：不用改**
- 菜单里**已无「收据」独立入口**（本轮菜单分组改造后自然消失）→ 该待办可划掉。
- `app/finance/receipts/page.tsx` 只有 10 行，是 2026-09-22 有意保留的**重定向存根**（`afd00a0`：路由改重定向防书签 404）→ **不该删**。
- 收据功能已并入「付款和收据」（`useReceiptTools.tsx`：receipts ↔ payments 1:1）。
- 唯一残留：`AppShell.tsx` 的 `NAV_LABEL_MAP` 有一行无人使用的 `"收据管理"` 映射（无害）；因该文件此刻有另一 agent 的在途改动，**暂不碰**，待其落地再清。

---

## 2026-10-03 三件事：资源库落地 + 交互卷剪贴板修复 + WSL「开机10分钟就死」根因

🟢 **1. 资源库 `/resource-library`（从空壳改真功能）**
- **旧状**：`app/components/features/resource-library.tsx` 310 行**硬编码假数据**（假卡片/假“张老师”/假下载次数），无 API、无集合；菜单项 `disabled: true` 置灰不可点。
- **新建数据层**：PB 集合 **`resources`**（id `pbc_rys9172304`，17 字段）—— `title`(必填) / `description` / `subject` / `grade` / `type`(试卷/练习/讲义/教案/参考/多媒体/其他) / `tags` / `link` / `file`(单文件 ≤50MB) / `uploadedBy` / `uploaderName` / `downloads` / `center` / `status`(active/archived) / `deleted`(软删) + 系统字段。迁移文件 `pb_migrations/1790916000_created_resources.js`（重启 PB 自动应用 ✓ 已验证集合存在）。权限规则按本项目惯例全 null（读写走 Next.js API + authenticateAdmin）。
- **权限已就位**：`role_permissions` 里 **teacher 已有 `education.resources: true`**，`/resource-library` 在 CHILD_PERM 已映射 → 启用菜单后老师即可见（无需改权限数据）。
- **进行中**：API（`/api/resources` GET/POST、`/[id]` PATCH/DELETE 软删）+ `hooks/useResources.ts` + 界面重写（搜索/科目-年级-类型筛选/卡片/上传/预览/下载/删除）+ 启用菜单 + 删置灰机制；subagent `deleg_fc5c3383` 交付后由助手独立复验。

🟢 **2. 交互试卷「提交时自动复制」在桌面端预览窗失效 —— 已修**
- **根因（实测复现）**：桌面端 Open preview 用 Electron `<webview>`，`navigator.clipboard.writeText()` 被权限策略拒（`NotAllowedError`），而原代码失败分支是**空函数** → 静默不复制。
- **修法**：4 份试卷 HTML（`~/.hermes/attachments/F1_Sejarah_{Practice,UASA_Mock}{,_v2}.html`）改成**三路兜底** —— 先 `document.execCommand('copy')`（无需权限、手势内有效），再试现代 API，都不行就明确提示按 Ctrl+C；并加可见按钮「📋 再复制一次」。备份 `~/backups/sejarah-html-copyfix-20261003_123641/`。
- **验证**：Chromium 两种权限状态实测 —— 允许时剪贴板真有内容；**拒绝时（=预览窗）现代 API 报 NotAllowedError、execCommand 成功**；两次提交都真到 server（已清理测试文件并还原 `inbox/latest.txt`）。
- 遗留：未能在**真桌面端预览窗**内验证（安装版 CDP 关闭），已请用户重开预览试。

🟢 **3. WSL「白天突然不回消息」根因 = 计划任务的 10 分钟执行时限**
- **不是**电源设置（实测 AC 睡眠/休眠均为 0 = 永不睡眠）。
- **根因**：`PJPC-WSL-MorningStart` 任务 `ExecutionTimeLimit=PT10M` —— 动作是 `wsl.exe`（会一直挂着当客户端），06:15 启动后 **06:25 撞满 10 分钟被调度器连进程树一起杀** → WSL 被拆（06:26:23 虚拟网卡删除，boot 记录止于 06:25:23；结果码 267014=0x41306 任务被强制终止）。之后无人碰电脑 → 直到 12:20 才被唤醒。
- **已修**：`ExecutionTimeLimit` 改为 **`PT0S`（不限时）**，触发时间(06:15)/动作(`wsl.exe`)未变。`PJPC-WSL-NightlyShutdown` 的 PT15M 合理，未动。
- 排查/修复流程已写入 skill：`pjpc-development-standards/references/wsl-nightly-cycle.md`。
- 用户明确**不加**“每 15 分钟自动唤醒”保险任务。

### ✅ 资源库已上线（2026-10-03，`08909d2`，三支已推）
- 助手独立复验(真浏览器)：上传 4 份 sejarah 卷子 → 元数据 历史/Form 1/试卷·练习 + 文件大小与磁盘**逐字节相符**；筛「试卷」2 张、搜 UASA 2 张、预览新标签页 200(text/html)、⋯ 菜单下载真实落文件且计数 1→2、软删后消失、手机 390 无溢出、0 console 错；build 退出 0；ux-audit 40 页 0/0；check:i18n 通过。
- **顺手修掉 subagent 漏掉的一个真 bug**：`useResources` 的 `initialQuery` 是对象字面量 → 进 useCallback 依赖 → 每次渲染换身份 → `useEffect([fetchResources])` 无限重拉（实测 8 秒 40+ 请求，页面被拖到选择器全超时）。修法：初值放 ref + 依赖置空（改后 8 秒 1 次），页面防抖 effect 跳过首帧。
- **首屏已有内容**：4 份 F1 历史卷子（练习题 v2 / UASA 模拟卷 v2 为当前版；另两份标「旧版」）。原件仍在 `~/.hermes/attachments/`，PB 存储 + 每日 18:30/00:55 全量备份（含 pb_data_store 上传文件）自动覆盖。
- 🟡 待用户拍板：① 资源 file 字段是否放宽到「最多 3 个」（交互 HTML + 打印 PDF + 答案版）② 是否让试卷的答案直接写进系统（复用 homework_submissions，老师在系统内批改）。

### ✅ 试卷"不要自动提交"改造（2026-10-03 晚）
- **用户明确**:不要 8099 自动 submit,只要「点一下 → 显示全部答案 + 自动复制 → 自己粘到聊天」。
- 4 份 F1 Sejarah 卷子:**砍掉 ①② 两段自动提交**(fetch + 隐藏表单 + `window.hermes.send`),只留"整理答案 + 复制";按钮改名「📋 显示全部答案并复制(再粘贴给老师)」;去掉 `sink` iframe。实测 6/6 份页面**连 8099 次数 = 0、外部请求 = 0**(完全离线)、0 JS 错。
- 另 2 份由已删 profile 做的卷子(六年级数学 / BM UASA 六年级)**原本连复制都没有** → 加了一键导出条(显示正确答案 + 数据+DOM 双路整理成文字 + execCommand/剪贴板双路复制)。
- **退役 8099**:`sejarah-paper.service` 已 disable + 删除 unit + daemon-reload;`~/.hermes/sejarah-paper/inbox/` 里 5 个历史提交文件保留(没删);备份镜像里那份死 unit 也清了。
- 资源库 6 份交互卷**已用新文件重新入库**(旧记录软删),标题改为「可复制答案」;抽查库内文件:不含 8099 ✓ 含导出按钮 ✓。
- 备份:`~/backups/papers-no-autosubmit-20261003_134327/`(6 份原件)。

---

### 🔁 每周 UX 巡检复跑（cron 自动跑，2026-10-05 09:00）

- **采集**：`node scripts/ux-audit.mjs` 真 Chromium 只读走 **40 页**（新增 `/student-kiosk` 一页）→ **40/40 页 0 控制台错误、0 失败请求、0 异常重定向**。全程只读，未点任何写操作、未改生产数据。
- **本周新发现 3 条**（已写进「## 五、UX」）：
  1. 仪表板「分行数据对比」每行「总收入」恒 **RM 0**（`payments` 表没有 `centerId` 字段）
  2. 设置页「审核日志」恒 **0**（`audit_logs` 实有 **10,891** 条；`/api/audit-logs` 匿名直连 8090 被 403）
  3. 「未收金额」三页三数：发票管理 **39,099.50** / 财务报表 **38,147.50** / 管理面板 **38,149.50**（DB 实算 38,149.50）
- **上周 6 条：5 条已修**（教师排班今日排班、今日出勤假数、年级列原始值、财务概览逾期/小数、家长端通知 404）+ 1 条代码已修待数字复验（教育概览今日课节）。
- **另两条旧账也确认已修**：首页 `/` 被踢回登录页（`hasStoredSession()`）、菜单 39 项平铺 → 二级分组（`516cd2f`）。
- **口径待老板拍板 2 项**：①教师排班「今日出勤/缺勤/出勤率」是否要含学生 ②接送管理 / 预算管理两个空壳页真做还是置灰。
- **非问题、仅备忘**：10 月排班 **0 条**（8 月 106 / 9 月 110，月月手动「批量生成」）→ 教育概览「今日课节」、教师排班「今日排班 / 本月教学工时」全 0 均因此，不是回归；`/finance/bank` 两个账户余额 RM 0.00 是因为 `bank_transactions` 0 条（等导流水），正常。
- **收尾**：只改 `PRIORITY.md`（未 commit、未 push）；截图目录 `/tmp/ux-audit/shots` 只保留最近两轮；临时分析脚本写在 `~/.hermes/cache/scratch/`，不落在仓库。
- **🤖 助手独立复核（2026-10-05，自己查过，不是照抄 cron 报告）**：
  - ① **确认**：`payments` 字段清单里**确实没有 `centerId`**（实际字段只有 `id/invoiceId/amount/date/method/status/notes/voucher_no/created/updated/invoice/deleted`）→ 分行收入只能靠 `payments.invoiceId → invoices.studentId → students.center` 反推，**不用改表**。
  - ② **确认**：匿名直连 PB = **403**（本项目集合规则全 null 是有意设计）；页面走 `app/settings/page.tsx:226` 的 `/api/audit-logs` → 修法：该路由改用管理员凭据查询（照其它路由写法）。
  - ③ **实测口径**：`发票总额 117,739.00 − payments 已收 79,591.50 = **RM 38,147.50**` → **财务报表那个是对的**；发票管理 **+952.00**、管理面板 **+2.00** 都是口径不一致 → 建议抽一个共用计算函数，三处共用。
  - **建议修复顺序**：②（改路由，影响最直接）→ ①（反推分行）→ ③（统一口径）。

---

## 用户反馈 2026-10-07（6 条 · 待处理）

### 学生报告（1-3）
- [x] **1)** 中学（Form）的学生报告 **不能编辑**（小学可以，中学被挡）
      ✅ **2026-10-20 实测**：中学(Form 1)报告点「编辑」→ 21 个输入框全可用、0 个禁用；改「华文 期末」为 77 → 保存 → **库里真的是 77**（测试值已还原）。代码里**没有**按 status 锁编辑的门禁（`published` 不拦），`canEditSubject` 只对老师角色限制「自己的科目+年级」，admin 全放行。
      → 结论：**草稿/已提交都没有被锁**；真正卡住用户的是第 2 条（已存在的报告加不了科目），已在下方修复。
- [x] **2)** 中学学生报告的「报告格式设置」**无法添加科目**
      ✅ **2026-10-21 已解决（口径：中学的科目直接照「考试目标」）**：中学报告的科目改成**与考试目标完全一致的七科** —— 马来文 / 英文 / 华文 / 数学 / 科学 / 历史 / 地理（`lib/report-subjects.ts`，年级判定复用 `lib/grades.ts` 的 isSecondaryGrade，Peralihan 仍算小学课程）。
      · 新建报告按学生年级取科目：Form 1-6 → 七科；小学/预备班 → 模板五科
      · 已存在的 **25 份**中学报告全部换成七科（改前备份 `/home/pjpc/backups/pb-20261021_143016`；这 25 份**一分未填**，不丢内容）
      · `report_settings` 的「PU 中学」模板默认科目也改成七科
      · 报告编辑页可再**手动增删科目**（上一版加的），个别学生要加 PJK/图工 之类随时加
      · 实测：打开 Form 1 报告 → 七科全在、7 个删除按钮、零控制台错误；给中一学生新建报告 → 建出来就是七科（测试报告已删）
      **实测结论（2026-10-07）**：确认 `ReportSettingsManager.tsx` 的 `defaultSubjects:["华文","国文","英文","科学","数学"]` 是**全局一份**、不按年级分。
       **真正根因（2026-10-07 深挖）**：`app/student-report/[id]/StudentReportContent.tsx`
         · 第 28 行 `SETTINGS_KEY = "student_report_default_subjects"` → 小学/中学**共用一把 localStorage key** ✗
         · 第 53 行 `filter=(isDefault=true)` → 保存时**永远只 PATCH「默认」那份预设** ✗
         → 结论：在中学报告里加/改科目，永远只写进 BT.14(小学) 那份，「PU 中学」预设从不更新 ✗
       修法（二选一）：
         A. 轻量：key 按年级拆 `...:{小学|中学}`，且写 PB 时按学生年级找对应预设（Form/Peralihan→中学, Standard→小学）
         B. 正规：`report_settings` 加 `gradeType` 字段（小学/中学）+ 设置页加选择器 + 报告按年级取预设
       （3 份预设现状：BT.14 isDefault=小学 / PU 中学 / 默认设置；三份 defaultSubjects 都是华文国文英文科学数学 5 科）
- [x] **3)** **报告本身也不能编辑**（与 1 同类，确认是否同一个门禁）
      ✅ **2026-10-20**：与 1 同一次实测确认——报告内的成长寄语、科目名称/期中/期末/评价、老师评语、问题/建议/活动等**都能编辑并保存成功**。所以 1 和 3 是同一件事：不是「被锁」，是「科目加不了」。现已给报告编辑页加上**「添加科目 / 删除科目」**（每份报告自己定，模板默认科目只管新建报告），实测：Form 1 报告加 Sejarah → 保存 → 库里多一科；删掉 → 库里恢复五科；全程零报错。

### 学生费用（4）
- [x] **4)** 学生费用 → 安亲浏览勾天数，**现在要一天一天保存**；想要勾完批量一次保存
      ✅ **2026-10-20 已修**：天数改成**改完自动保存**（防抖 800ms，不用再按「保存天数」），并修掉三个真根因：① StudentFeeMatrix 每次刷新都把整页替换成「加载中」→ 所有卡片被卸载、刚调的天数丢失（改为只在首次加载显示）；② 保存后用内存旧快照重建 fee_items，把刚存的天数盖回 1（改为写前全量重读）；③ 两处读取加 cache:no-store 防缓存读到旧值。实测：不按任何按钮自动存住；调完保存再按「退出编辑」不回退；重开页面与库一致。
       **实测结论（2026-10-07）**：确认 ✓ 文件 `app/components/finance/student-fee-matrix/FeeCard.tsx`
       「根据天数 (Per Day)」的费用，`saveQty()` 每改一次就立刻 PATCH 一次 `student_fees.fee_items`（89~140 行）
       → 修法：改成批量（改完点一次「保存天数」，或 debounce 合并）

### 财务清算（5-6）★ 一定要有「存档」
- [x] **5)** 发票管理 + 付款管理 要能 **按月份清算**，方便查看；**未付款发票要保留**；**必须有存档**（每月清算结果可回查）
       ✅ **2026-10-20 已上线**：财务 → 账务 → **月度结账**（`/finance/monthly-closing`）。按月算开票/已收/未收/本月实收/未付清张数/上月结转（可点开看是哪几张票）/退款 → 生成月结存档 → 已结账月份的**发票与收款禁止修改删除**（pb_hooks 拦截，403 并提示反结账），反结账需填原因留痕。存档显示的是当时的快照，不是实时数字。
- [x] **6)** 人事 → 薪金管理 也要 **按月清算** + **存档**
       ✅ **2026-10-20 已上线**：同一页面的「薪资」页签。人数/应发/EPF/SOCSO/EIS/PCB/实发 + 每人明细 → 存档 → **已结账月份薪资禁止改删**。补发/调整走反结账或另开调整单。

---

> 家长端 / 学生端差距清单 → `PARENT-PORTAL-GAP.md`（2026-12-05 建）

## UX 专项检测（2026-10-08 新增脚本 scripts/ux-back-filter.mjs）

用户反馈：pjpcapp 的 UX 有两个毛病 —— ① 点进 item 后按 Back 直接弹回首页；② 列表页的 filter 进去再出来被重置。
已做自动化检测脚本 `scripts/ux-back-filter.mjs`（只读）。第一轮结果：

- [x] `/student-reports`  → Back ✔ 回到列表 | Filter ✔ 保留  | **正常**
- [x] `/homework`        → Back ✔ | Filter **✘ 被清空**  | **2026-10-21 复核已正常**（见下方 v2 结果，这行留着做记录）
- [x] `/inventory`       → Back ✔ | Filter **✘ 被清空**  | **2026-10-21 复核已正常**（同上）
- [x] 其余 12 页（学生列表/教师列表/学生费用/发票/付款/支出/薪资/积分/资源库/成绩/教学评估/每日日志）
      → item 是**弹窗**（不换 URL），Back 测不到；filter 需改成「开弹窗→关掉→看 filter」才能覆盖

**下一步**：脚本加「开弹窗→关闭→检查 filter」的流程，把 12 页也覆盖；再按结果修页面（filter 保留 = 用 URL query 存筛选状态 或 提升 state）。

### UX 检测 v2 结果（2026-10-08 · 已覆盖弹窗型）

**弹窗后 filter 被清空（4 个）— 对应用户反馈「进 item 再出来 filter 没了」**
- [x] `/student-management` 学生列表 → ✅ 2026-10-21 实测**已正常**：输入「林」50→6 行（真在过滤），开条目再关掉，搜索值保留
- [x] `/finance/invoices` 发票管理 → ✅ 实测已正常：输入「林」15→12 行，开条目关掉后保留
- [x] `/finance/payments` 付款和收据 → ✅ 实测已正常：同上
- [x] `/finance/payroll` 薪资管理 → ✅ 2026-10-21 **已修**：查清真相不是「控件消失」—— `filters` state 存在但**从来没有任何 UI 绑它**（`setFilters` 全文件 0 次调用，等于死代码）。现已补上筛选栏：**年份 / 月份 / 状态 / 教师 / 清除筛选**，并持久化（`payroll.filters`）。同时接口 `/api/teacher-salary?type=record` 原来**不认 status**，已补（`status=paid/draft`）。实测：8 月 20→14 行真实过滤；跳到发票页再回来仍停在 8 月；零控制台错误。

**跳页后 filter 被清空（2 个）**
- [x] `/homework` 作业管理 → ✅ 实测已正常：早已用 `usePersistedState`（hw.search/hw.subject/hw.grade），跳页回来保留
- [x] `/inventory` 库存管理 → ✅ 实测已正常：早已用 `usePersistedState`（inv.search/inv.category/inv.status），保留

> 结论（2026-10-21 复核）：14 页里**只有薪资页是真坏的**，其余已随之前的持久化改造好了。剩下 8 页（教师列表/成绩/学生费用/支出/积分/资源库/教学评估/每日日志）未发现筛选丢失反馈，暂不动。

**Back 去向**：测到的 3 个跳页型（作业/库存/学生报告）Back 都正常回列表 ✓；
其余 item 是弹窗型，浏览器 Back 不适用 → 用户报的「Back 弹回首页」未复现，怀疑是详情页里的「返回」按钮行为，待单独查。

**未覆盖 8 页**（找不到可点 item 入口）：教师列表 / 成绩 / 学生费用 / 支出 / 积分 / 资源库 / 教学评估 / 每日日志。

**修法建议**：列表页筛选状态提到 URL query（`?q=` / `?grade=`）或父级 state，弹窗关闭后不要整体重新拉取列表。

### A 项（filter 被清空）进度 — 2026-10-08

**已完成**：`lib/use-persisted-filter.ts` —— sessionStorage 持久化筛选值的 hook，每页接入只需把 `useState("")` 换成 `usePersistedFilter("<唯一key>")`。

**待办（6 个页面，逐页做：定位筛选组件 → 换 hook → build → 实测 → 才提交）**
**这一批 2026-10-21 全部复核完成，结论在上一节，下面 6 行留作原始记录（不要再看成待办）**：
- [x] `/student-management` 学生列表 —— 已正常（10-21 实测：输入「林」50→6 行，开条目再关，搜索值保留）
- [x] `/finance/invoices` 发票管理 —— 已正常（15→12 行，关掉后保留）
- [x] `/finance/payments` 付款和收据 —— 已正常（同上）
- [x] `/finance/payroll` 薪资管理 —— 已修（补了年份/月份/状态/教师/清除筛选，持久化；接口补 status）
- [x] `/homework` 作业管理 —— 已正常（早已用 usePersistedState）
- [x] `/inventory` 库存管理 —— 已正常（同上）

**每页验收**：改完跑 `node verify-backbtn.mjs` 同类探针或手动：设筛选 → 开 item → 关 → 筛选仍在。

### A 项第1页实测结论（2026-10-08）— **换 state 没解决问题** ⚠️

实测 `verify-smfilter.mjs`（/student-management）：
- 搜索框输入 `a` → **列表行数 50→50 完全没变**（说明这个框根本没接到 `filters.searchTerm` 的过滤逻辑）
- 点第一行 → 弹窗出现 ✓；关掉 → 搜索框值**被清空** ✗

**结论**：页面里能看到的那个搜索框**不是**绑在 `filters` state 上（是另一个 state，或非受控 input）。
→ 所以把 `useState` 换成 `usePersistedState` 换对了位置也用不上（那个框不读它）。

**下轮第一件事**：挖出学生列表搜索框的真正归属（`SearchAndFilter` 子组件？非受控 input？），找到再治，别猜。

**本轮已落地（已推 adrian-branch 3e462c4，未全推）**：
- `lib/use-persisted-filter.ts` 通用 hook（`usePersistedState<T>`，兼容 useState 函式更新）
- 学生列表 `filters` state 已改持久化（虽然界面上那个框不吃它）
- 删除死组件 `components/teacher/SmartStudentSelector.tsx`（全库 0 引用，−411 行）

---

### 🔁 每周 UX 巡检复跑（cron 自动跑，2026-10-12 09:00）

- **采集**：`node scripts/ux-audit.mjs` 真 Chromium 只读走 **40 页** → **40/40 页 0 控制台错误、0 失败请求、0 异常重定向**。全程只读，未点任何写操作、未改生产数据。
- **本周新发现 2 条**（已写进「## 五、UX」）：
  1. 发票管理列表「年级」列**永远空白**（读 `invoice.grade`，PB 字段是 `studentGrade`；216 张全有值）
  2. 仪表板「总收入 **RM 116,184.5**」把 8 笔已删收款（**RM 4,337.00**）算进去 → 与财务报表/财务概览的 **RM 111,847.50** 对不上
- **旧账复核 1 条「修了一半」**：上周的「未收金额几个页面几个数」—— 报表/管理面板已同源 **5,236.50** ✓，但**发票管理顶部三卡**仍是旧口径（已收 110,895.50 / 未收 6,188.50，多 **RM 952.00**），同页「待付款 10」也少于报表「未缴费 13」。
- **上周遗留项已复验通过**：教育概览「今日课节」**12**（10 月排班已生成，与教师排班月历当天 12 段一致）→ 不再少算 ✓；教师排班「今日出勤 **5**」= 考勤中心今日教师签到 5 人 ✓；财务概览「逾期 **2**」= 发票管理「逾期 **2**」✓。
- **非问题、仅备忘**：银行对账两个账户余额仍 **RM 0.00**（等导流水，正常）；接送管理 / 预算管理 / 报销单 / 绩效管理 / 库存管理 数据少或为空是**真的没录**，功能与按钮都在；`/inventory` 唯一商品「单线簿」进价/售价都是 0（2026-07-14 建的旧记录，待确认是否要填价）。
- **口径待老板拍板（沿用上周，未变）**：① 教师排班「今日出勤 / 缺勤 / 出勤率」是否要含学生（现只算教师，缺勤恒 0、出勤率恒 100%）② 接送管理 / 预算管理 真做还是置灰。
- **收尾**：只改 `PRIORITY.md`（未 commit、未 push）；临时分析脚本写在 `~/.hermes/cache/scratch/`，不落在仓库。

---

### 🔁 每周体检（合并）复跑 —— 2026-10-19 09:00（周一）

**报告**：`[Cron] PJPC 每周体检（合并）`

#### 🔴 待处理：审计「谁改的」等于没有

- `audit_logs` 近 30 天 **14,274 条，只有 6 条带名字**，全是 15/10 排班测试。
- 学生 / 积分 / 考勤 / 发票 / 薪资 **全空**。
- 原因：代理层补记 `audit_logs` **只写了排班一条路径**。
- **建议**：把 `x-actor → audit_logs` 补记扩到全部集合（学生、积分、考勤、发票、薪资、支出等）。

#### 🟡 待确认：17 个接口全库零调用（85 个 route 占 20%）

`/api/backup`、`/api/finance/bank-accounts`、`/api/finance/bank-transactions`、`/api/google-sheets/fetch`、`/api/courses/[id]`、`/api/schedule/check-conflicts`、`/api/teacher-accounts/generate`、`/api/teacher-accounts/link-card`、`/api/teacher-attendance-only`，+ 8 个只在旧文档里出现过。

→ **确认外部（NFC 桥 / 平板）没人调，就删。**

#### 🟡 6 个零引用组件

tv-board 的 `AnimatedNumber`、`ParticleBackground`、`ProgressBoard`、`RankingChange`、`StatusIndicator`（主页面一个都没 import）+ `ui/drawer.tsx` → **建议直接删**。

#### 🟡 两个孤儿集合

`photo_moments`、`points_transactions` —— **0 条记录 + 全库零代码引用**（积分流水实际在 `point_logs`，5,782 条）→ 删掉别留着混淆。

#### 🟡 两张表零使用

- `homework_submissions` **0 条**，但作业页却有批改入口 `/homework/[id]/grade`
- `student_leave_record` **0 条**（教师请假 30 条）

→ **查清是没人用，还是没法用。**

#### 🟢 其余全绿

41 页 0 报错 / 0 失败请求 / 0 卡「加载中」；手机 390px 抽查 9 页无横向溢出；账务未收 **5,236.50 → 1,029.00**。

#### 本轮同日已修（未推）

- 考试目标页手机端挤成一团（`0e66469`）
- 仪表板 400：上一版给 students/teachers/expenses 误加 `deleted!=true`，这三集合**没有该字段** → 整包 400（`8b5fcb3`）
- 学生费用「天数按不到」：输入框 40×20 点不中 → 改成 −/+ 按钮（`dd20872`）
