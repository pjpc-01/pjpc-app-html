# UI 去 AI 味（unslop）执行清单

> 来源：老板给的 X「How to unslop your UI」10 条 + PJPC 实际页面。
> 开工前读这份；做完一页打一个 `[x]`；收工回读。**不要只凭记忆说改过。**

## 10 条审法

- [ ] 不要彩色左边框
- [ ] 删掉多余文字（大标题 / 副标题 / 装饰说明）
- [ ] 弹窗不叠弹窗
- [ ] 文案直白，不写文艺句
- [ ] 先批评自己的设计，再删一轮
- [ ] 徽章只标异常状态（正常态用普通文字）
- [ ] 加载时版式不跳动
- [ ] 整行可点，别只点小图标
- [ ] 多看真实 App
- [ ] 只用一种骨架屏

## 已改页面（`[x]`）

- [x] **财务支出** `/finance/expenses`
  - 17 个彩色分类卡片 → 两列紧凑列表 + 单色进度条
  - 行内彩色 badge → 小圆点 + 文字；只保留「缺收据 / 分摊」异常 badge
  - 长表默认 50 行 +「显示更多」
  - 实测页面高度 `23,384px → 5,600px`
  - commit `c62df427`
- [x] **学生管理** `/student-management`
  - 删除顶部空渐变 banner / 大标题
  - 操作按钮收成一行中性色；4 张 KPI 改白底细边框
  - 视图切换改中性分段，去 amber / 毛玻璃 / 大阴影
  - 实测高度 `4,734px → 4,424px`
  - commit `cec02f55` / `5157736b`
- [x] **财务概览** `/finance/overview`
  - 去掉「本月净利润」蓝底
  - 最近交易删「已完成」badge，只保留处理中 / 失败
  - 月度趋势金额改右对齐普通文字；KPI 金额 `whitespace-nowrap`
  - commit `cec02f55` / `5157736b`
- [x] **管理端首页** `/dashboard`
  - 页头 / 中心筛选改中性
  - KPI 卡改白底简卡；对比表去掉 `activeStudents` 绿色 badge
  - commit `5157736b`
- [x] **系统设置** `/settings`
  - 7 个 tab → 4 个：系统参数 / 银行 / 费率 / 日志
  - 删空「权限」tab、重复的「账户」「主题」tab（已收进 `/account`）
  - 删用户统计卡（属于用户管理）
  - commit `67bd4334`
- [x] **用户管理** `/user-management`
  - 顶部身份筛选改为真实角色 pill + 人数：全部 / 家长 / 学生 / 老师 / 管理员 / 行政
  - 搜索支持姓名、邮箱、账号
  - 角色下拉改中性边框；只给「未验证」挂琥珀 badge
  - 绑定档案去 emoji，改「教师 · 姓名 / 学生 · 姓名」
  - 50 行后「显示更多」
  - commit `67bd4334`

## 待做页面（`[ ]`，按优先顺序）

### 财务
- [x] **发票列表** `/finance/invoices`
  - 去掉 PageLayout 下方重复的「发票管理 / 管理学校发票和付款状态」大标题
  - 7 张彩色 KPI 卡 → 一张紧凑汇总面板（4 个数量 + 3 个金额；只有逾期的数字与未收金额标红）
  - 桌面表格删除重复的「发票状态」列（原来已缴费会显示两个「已缴费」）；已缴费改普通文字，只留未缴/逾期/部分缴费 badge
  - 修掉返回列表时残留的反引号；表头与日期列 nowrap，学生名截断加 title
  - 实测高度：桌面 `2,615px → 1,811px`，手机 `3,985px → 3,342px`
  - commit `a11a0aab`
- [x] **付款 / 收据** `/finance/payments`（`/finance/receipts` 重定向到此页）
  - 去掉 PageLayout 下方重复的「付款和收据 / 处理学生缴费，自动生成收据并更新发票状态」标题
  - 4 张收据卡 + 3 张金额卡 → 一张紧凑汇总面板；年份表头改成 2 行（收据 4 项 / 收款 3 项）
  - 「已完成」状态改普通文字，只留待处理/失败/退款 badge；支付方式 badge 改普通文字
  - 表头、日期、发票号、凭证号、收据号、支付方式、金额 nowrap；学生名截断加 title
  - 实测高度：桌面 `2,169px → 1,707px`，手机 `2,759px → 1,940px`
  - commit `f3756897`
- [x] **家长付款** `/finance/parent-payments`
  - 2026-12-29 已检查：页面已是紧凑列表 + 无重复标题 / 彩色卡片；不改
  - 实测：1440 页高 900px、390 页高 844px，横向溢出 0
- [x] **薪资** `/finance/payroll`
  - 五张彩色 KPI 卡 → 一张紧凑汇总面板（本月应发 + 4 个数字）
  - 常驻薪资参数表单收进「薪资参数」弹窗
  - 删掉「薪资结构列表 / 薪资记录列表」重复 Card 标题
  - 实测高度：桌面 `4,441px → 4,049px`，手机 `9,268px → 8,498px`
  - commit `128beb29`
- [x] **债务** `/finance/debts`
  - 4 张彩色图标卡（玫瑰/翠绿/琥珀/蓝）→ 一张白底汇总面板（已还合计 / 剩余欠款 / 每月应还 / 笔数）；只有剩余欠款 > 0 标红
  - 删掉「还款只记在这里，不会进「支出」…」长说明；「加债务」按钮收成右下单行
  - 表格：类型 badge → 普通文字；已还/剩余红绿文字 → 中性 tabular-nums；状态「进行中 / 已还清」改普通文字，只留「暂停」琥珀 badge；进度条改单色
  - 手机卡片：3 个彩色底块（灰/绿/红）→ 无底色三列数字；状态同上只留暂停 badge
  - 实测高度：桌面 `897 → 876px`，手机 `1766 → 1365px`，横向溢出 0（1440 / 390）
  - 改后页面内彩色元素实测 0（只剩顶栏在线点与铃铛）
  - commit `da1643da`
- [x] **预算** `/finance/budget`
  - 3 张彩色数字 KPI 卡（靛蓝/翠绿/绿红）→ 一条白底汇总条：预算总额 / 实际支出 / 结余（只负数标红）
  - 类别彩色 badge（9 色）→ 普通文字；差异列绿/红字 → 中性 tabular-nums（只负数标红）
  - 状态「正常」绿 badge → 灰色普通文字；只留「超支 / 接近上限」异常 badge
  - 进度条三色（red/amber/emerald）→ 单色灰条；加载 spinner → 三行骨架屏（不跳版式）
  - 删掉底部重复的「超支提醒」红卡（表里已有超支 badge）；空状态删大图标 + 第二行说明
  - 实测（6 月有 3 条数据）：彩色元素 `13 → 0`（当月空数据 `2 → 0`），正常 badge `3 → 0`，横向溢出 0（1440 / 390），页高 900 / 844 不变
  - commit `82f704c3`
- [ ] 月结单 `/finance/monthly-closing`
- [ ] 银行对账 `/finance/bank`
- [ ] 财务报告 `/finance/reports`

### 教务
- [ ] 成绩管理 `/grades`
- [ ] 考勤 `/attendance`
- [ ] 课程管理 `/course-management`
- [ ] 学生报告 `/student-reports`
- [ ] 学生请假 `/student-leave`
- [ ] 每日日志 `/daily-logs`
- [ ] 作业 `/homework`
- [ ] 活动 `/activities`
- [ ] 手机签到簿 `/phone-logs`

### 教师
- [ ] 教师列表 `/teacher-management`
- [x] **教师排班** `/teacher-attendance-reports`
  - 5 张彩色统计卡 → 1 张紧凑汇总面板；删绿色渐变背景
  - 桌面日历格只显示 `N 排班` / `N 请假`，不再塞老师名
  - 手机端改为按天列表（只列有排班/请假的日期），点日期看详情
  - 实测桌面页高 `6,810 → 6,453px`；提交 `946e8372`
- [ ] 教学评估 `/teacher-teaching-report`
- [ ] 绩效 `/teacher-performance`

### 积分与贡献
- [ ] 积分页 `/points`
- [ ] 积分排行榜 `/points/leaderboard`
- [ ] 积分规则 `/points/rules`
- [ ] 贡献管理 `/contribution-management`

### 家长 / 学生门户
- [ ] 家长首页 `/parent`
- [x] **家长缴费** `/parent/payments`
  - 账单详情下载按钮移进 Invoice 页签：文案改「下载 Invoice」
  - Transactions 页签改成交易卡片：付款方式 / 金额 / 交易编号 / 付款日期 / 更新 / 状态
  - 每笔交易显示家长上传的转账凭证缩略图（parent_payments.proof）
  - 收据下载移到明细页签：付款后才出现「下载 Receipt · RCP 号」
  - 新增家长收据 PDF 路由 `/api/parent/receipt/pdf`，与后台收据共用 `lib/receipt-pdf.ts`
  - 新增 `/api/parent/invoice/transactions` 返回付款 + 收据 + 凭证；家长只能看自己孩子
  - commit `9a4c854e`
- [ ] 家长成绩 `/parent/grades`
- [x] **家长课表** `/parent/timetable`
  - 修复默认选到没有年级的孩子导致显示「还没有排课」
  - 默认自动选第一个有年级的孩子；孩子切换条只列有年级的孩子
  - 课表主体仍走 TimetableGrid / TimetableBoard（与后台全屏预览同一套）
  - 提交 `946e8372`
- [ ] 家长日历 `/parent/calendar`
- [ ] 学生首页 `/my`
- [ ] 学生成绩 `/my/grades`
- [ ] 学生学习计划 `/my/plan`
- [ ] 学生手机 `/my/phone`

### 其他
- [ ] 咖啡馆 `/cafe`
- [ ] 资源库 `/resource-library`
- [ ] 图鉴 `/student-codex`
- [ ] TV 看板 `/tv-board`

## 交付门槛（每页都照做）

1. 改前截图 + 改后截图；1440 和 390 各一张。
2. 至少一个量化指标：`document.documentElement.scrollHeight`、badge / 卡片数、横向溢出。
3. 用 `git worktree` 在旧 commit 起 3002 做“改前 / 改后”对比；看不出改善就回退。
4. `npx tsc --noEmit`、`npm run check:i18n`、`bash scripts/build-and-restart.sh` 通过。
5. 不把其他会话未提交的 WIP 混进 UI 提交。
