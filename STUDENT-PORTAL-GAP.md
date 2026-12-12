# 学生端差距清单（2026-12-06 建，照家长端那套做）

> 家长端已经收尾（见 `PARENT-PORTAL-GAP.md`）。学生端现在还是「后台菜单 + 桌面表格」的样子，
> 学生 90% 用手机，这是最该先改的。
> 规则同财务清单：只增不删，做完标「已做 + 提交号 + 实测证据」。
> 状态：`待做` / `做中` / `已做` / `要新功能` / `不做`（写理由）

---

## 一、现状（2026-12-06 盘过一遍）

页面：`/my`（首页 8 方块）、`/my/timetable`、`/my/homework`、`/my/points`、`/my/codex`、
`/my/notices`、`/my/leave`、`/my/reports`、`/my/achievements`、`/my/contribution`、`/my/suggestions`。

接口（2026-12-07 更新）：`/api/student/home`（首页/课表/作业/积分/公告/请假一次给）+ `/api/student/attendance`（新）。
仍然**没有任何写接口**，也没有账单、作业提交的口子。

导航（2026-12-07 更新）：已有独立手机外壳 `app/my/layout.tsx`（底栏 4 项），不再走 AppShell 侧栏。

⛔ **内页还是后台版式**：13 个 `/my/*` 页面全部还在用 `PageLayout` + shadcn `Card`（家长端 15 个页面是 0 个用），
所以外面像家长端、点进去又变回后台表格。详见下面「内页版式」那条。

---

## 二、P0 手机壳（学家长端，最影响观感）

- [x] **学生端独立外壳 + 底栏**（2026-12-06 已做）：`app/my/layout.tsx`，底栏 4 项（首页/课表/作业/积分）常驻；
      顶栏 LOGO「PJPC 温馨小屋」+ 铃铛（公告未读）+ 头像开抽屉。
      `DashboardLayout` 对 `/my` 不再包 AppShell 与 `ThemeRouteTransition`（家长端那个 8px bug 的根因）。
      `PageLayout` 对 `/my`、`/parent` 去掉汉堡让位的 `pl-10`。
      实测：390×844 → `navBottom 844 === innerHeight 844`、`bodyScroll 844`、底栏滚到底仍是 844；底栏 4 个 tab。
- [x] **侧栏抽屉**（2026-12-06 已做）：学情 / 成就 / 贡献 / 出勤 / 公告 / 请假 / 报告 / 建议 / 设置 / 退出。
- [x] **首页方块去重**（2026-12-06 已做）：课表 / 作业 / 积分 已进底栏，首页方块拿掉，剩 出勤 / 学情 / 公告 / 请假 / 报告 / 成就 / 设置。
      布局仍是 3 列（7 个方块刚好），暂不改 2 列。

## 三、P0 缺的页面

- [x] **我的出勤**（2026-12-06 已做）：`/my/attendance` + `/api/student/attendance`（学生只能看自己，老师/管理员可带 studentId）。
      按月切换（近 6 个月），显示 In/Out（UTC+8）、缺勤、备注；首页方块与侧栏都加了入口。
      实测：admin 代查有数据的学生 2026-12 → 4 条、present 4；学生账号进页面正常渲染（无记录时走空状态）。
- [x] ~~**我的账单（只读）**（2026-12-07 做，2026-12-11 撤回）~~：老板定「学生端的账单不要给他们看」，页面 `/my/billing`、接口 `/api/student/billing`、`/api/student/invoice/pdf`、首页方块与抽屉入口、`my.billing` 权限全撤。账单只在家长端「缴费」与后台财务看。
      显示还欠总额 / 未付与逾期张数 / 每张票的期数、到期日、总额、已付、状态；点「收据」直接下 PDF。
      PDF 走 `lib/invoice-pdf.ts` 的 `renderInvoicePdf()` —— 跟后台发票管理、家长端同一个出票口（实测 200、%PDF 327KB）。
      首页方块与抽屉都加了「账单」入口；`role_permissions` 给 student 补了 `my.billing`。
      坑：`payments` 表**没有 studentId 字段**，只能按 invoiceId 反查，按学生查会 PB 400。
- [x] **我的活动**（2026-12-07 已做，只做「看」）：`/my/activities` + `/api/student/activities`。
      列表显示海报缩略图、日期区间、星期、天数、时间、分类；点开显示完整 description + 相册九宫格。
      **不做学生自己报名** —— 报名要家长同意签名，走家长端 `/parent/activities/[id]`，两边不各报一条。

- [x] **内页版式统一成家长端那套（2026-12-07 做完 13/13）**：
      家长端页面 = 标题写第一行（`text-[17px] font-semibold`）+ 纯列表 + `divide-y`，**不用 Card、不用 PageLayout**（实测 15/15 页为 0）；
      学生端 13/13 页原来全是 `PageLayout` + `<Card>`。
      实测每页 Card 查询结果 0：`/my`、`/my/homework`、`/my/timetable`、`/my/points`、
      `/my/notices`、`/my/attendance`、`/my/settings`、`/my/codex`、`/my/contribution`。

## 四、P1 能自己补

- [x] **作业能交**（2026-12-07 已做）：`/api/student/homework/submit`（multipart）+ `/my/homework` 底部面板。
      文字说明 + 最多 3 个附件（单文件 ≤10MB），写 `homework_submissions`。
      已交未批可「重交」（同一条 PATCH 覆盖）；老师批了（graded）不许改。
      实测：交作业 200、附件入库；跨年级作业 403「这份作业不是你们年级的」。测试数据已删。
      坑：`homework.teacherId` 是必填 relation，脚本建测试作业不带就会 400。
- [x] **课表跟家长端同一个口径**（2026-12-07 已做）：新 `/api/student/timetable` 复用 `buildWeekSchedule()`，
      并给 `lib/timetable-week.ts` 加了 `uniqueClasses()`（家长端 route 一起修）。实测两边都是 9 节。
- [x] **公告未读角标**：`notifications` 有 `read_by_parent`，学生侧没有已读概念，要加字段或复用。
- [x] **成就解锁提示**（2026-12-07 核实已完成）：首页横幅本来就带「去设称号」按钮跳 `/my/achievements`，
      之前清单写「点不进详情」是错的。

## 五、要新功能

- [ ] **作品集**：全校都没这块（家长端也标了不做），学生端跟着不做。
- [ ] **同学互评 / 小组**：老板没提，不做。

## 六、不做（写理由）

- [x] **在线支付**：马来西亚走银行转账 / TnG / DuitNow，没有正式回调，家长端已经是「截图 + 人工核」。
- [x] **学生自己请假不用审**：请假必须老师/中心批，学生端只能提交申请（权限走 `student_leave_request`）。
