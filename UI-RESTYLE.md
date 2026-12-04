# UI 换皮：纸墨（paper）— 执行清单

> 这份文件就是「我会不会忘」的答案。**每次开工前先读这份，做完一条打一个 `[x]`，收工前回读一遍。**
> 起因：2026-12-04 与老板讨论 UI 方向（X 上那条 10 个设计 skill 的线程 + recent.design），
> 结论写在下面「已定方案」，不要再重新讨论一遍。

---

## 已定方案（老板 2026-12-04 讨论后确认方向，未最终点头）

- **不是新增主题，是换掉默认那套皮**；实现方式：先写成 `[data-theme="paper"]` 块 → 再设成默认，
  旧幽灵玻璃**保留**并改名「经典玻璃」，随时可切回（回滚 = 改一行默认值，不用 revert）
- **家长端/学生端不算主题**：同一主题下的容器级变量覆盖（靛蓝），家长进来看到靛蓝，老师仍是纸墨
- **动效只做文字/数字级**，不做整屏扫光、不闪白、不做 3D 滚屏、数据表不用 `back.out` 过冲

## 参考来源（不要重复找）

- X 线程 `x.com/GaoShanZkk/status/2128040860269076676`（x.com 直连 403，用 `api.fxtwitter.com/<user>/status/<id>` 读全文）
  10 个 design skill：Hallmark / UI UX Pro Max / Taste Skill / Scroll World / Jakub's Skills /
  Frontend Slides / Diagram Design / Archify / AI Website Cloner / Google Stitch
- **只采用三个**：Hallmark（材质/反 AI 味）、UI UX Pro Max（行业配色+动效档位）、Jakub's Skills（排版/颜色细节）
- UI UX Pro Max 对本类产品的官方口径（`data/products.csv`）：
  - **LMS**：Flat Design + 可访问性；配色 = 冷静蓝 + 分类色 + 成绩绿 + 警示红；仪表板 = Education Analytics Dashboard
  - **Educational App（消费级）**：Claymorphism + 微交互 → **只给家长/学生端，不给后台**
  - **Analytics Dashboard**：数据密集 + 可下钻；原则「清晰 > 美感」
- recent.design 首页近期作品共同点：低饱和、留白大、无衬线+等宽、玻璃/渐变只在局部

## 色值（对比度已实算，改动前不要凭感觉调）

纸底 `--background: 40 10% 97%`（248,248,247）
卡面 `--card: 40 8% 99%`
墨字 `--foreground: 220 15% 12%` → 对纸底 15.89
次要字 `--muted-foreground: 220 8% 42%` → 5.25
发丝线 `--border: 40 8% 80%`（表格分行用 1px，不要卡片阴影叠卡片）
斑马 `40 8% 94%`
**主按钮保持近黑墨**（`--primary: 220 15% 14%`，白字 ≈16），**不改品牌色**（老板否过全局改色）
信息层青蓝 `#0F766E` → 白字 5.47 / 纸底 5.15（链接、选中态、图表、进度）
金额/警示琥珀 `#B45309` → 白字 5.02 / 纸底 4.73
警示红 `0 62% 44%` → 5.86；正常绿 `155 45% 30%` → 5.66
家长端：靛蓝 `#4F46E5`（白字 6.29 / 在 `#EEF2FF` 上 5.62）、底 `#EEF2FF`、圆角一档大
家长端琥珀文字必须用 `#B45309`（`#EA580C` 只有 3.18，不合格）

## 动效档位（来自 UI UX Pro Max `data/motion.csv`）

悬停反馈 150–200ms `power1.out`，位移 < 2px
列表/行增删 250–350ms `power1.out`，每项 stagger 0.02–0.04s
整页切换 200–300ms `power1.inOut`，**退出 ≤250ms 且比进入快**
骨架屏 800–1200ms 循环；**<300ms 的等待不放 loader**
金额数字滚动 220ms（`FlipCounter`）
禁止：密集表格 `back.out` 过冲、正文 parallax、整屏 sweep / 闪白

## 现状事实（改之前先知道）

- `app/globals.css` 已有 3 套主题：默认（幽灵玻璃）/ `glitch` / `scramble`，覆盖规则集中在第 467 行以后
- 写死类名量级：`text-gray-*` 1539 处 / `bg-gray-*` 343 处 / `bg-white` 211 处（69 文件）/ 蓝色系 319 处
  → **新皮靠 `globals.css` 底部的 `[data-theme=paper] .写死类名 { … }` 覆盖**，不要逐页改那两千处
- 玻璃 `backdrop-filter` 15 处 → 新皮只保留侧栏与弹层，正文区去掉（省手机/TV 盒子 GPU）

---

## 阶段（一条一条勾，不许跳）

- [ ] **1. 样张**：只做视觉，不动逻辑 —— **2026-12-04 已出，等老板点头**
  - [x] 发票列表页（桌面 1440 截图）
  - [x] 发票列表页（手机 390 截图，卡片视图）
  - [x] 家长端首页 + 缴费页（靛蓝，手机 390）
  - [ ] 老板点头（**未点，不要动 globals.css**）
  - 做法：CSS 通过 CDP 注入到真实页面（`docs/ui/paper-sample.css` / `parent-indigo-sample.css`），
    数据是真的（INV-202612-132 等），代码一行没改
  - 截图备份：`/home/jppc/backups/ui-samples-20261204/`
  - 样张评审记下的问题（正式做的时候要处理）：
    - 金额列目前在代码里是靠左的，要改组件加右对齐（样张里用 `nth-child(7)` 临时验证，不能上生产）
    - 页面 h1 在 390 宽被挤成两行（「发票管／理」）→ 头部 `flex-wrap` + 标题 `whitespace-nowrap`
    - 状态徽章「已发出」和「已缴费」都是深色实心，语义分不开 → 徽章配色规则要定
    - 统计卡与列表仍有卡片堆叠感 → 纸墨下应压成台账分栏
    - 「列表 / 按学生」下方有个孤立小字形，待查是什么元素
- [x] **2. 写 `[data-theme="paper"]` 主题块**（`app/globals.css`，2026-12-04 完成）
  - [x] 变量层（上面那批色值）
  - [x] 写死类名覆盖（`bg-white` / `bg-gray-*` / `text-gray-*` / 蓝色系 / `border-gray-*`）
  - [x] 玻璃收窄（`.glass-body` 去 `backdrop-filter`，侧栏/弹层保留）
  - [x] 表格质感：发丝线 + 斑马
  - [x] `theme-context.tsx` 加 `paper`（纸墨台账 / Paper Ledger）+ `layout.tsx` 首帧脚本白名单
  - [x] `KineticHeadings` 对 paper 早退（跟幽灵玻璃一样不搞文字乱码）
  - [x] 现在可以在 **设置 → 主题** 或 **我的账号** 里直接选到它（默认仍是幽灵玻璃）
- [x] **2b. 样张评审修掉的四条**（2026-12-04）
  - [x] 发票表金额列右对齐 + `tabular-nums`（`InvoiceList.tsx` 表头与单元格）
  - [x] 徽章语义：`已发出` 改浅灰（secondary），`已缴费` 保持墨黑，两个不再长得一样
  - [x] 页头 390 挤压：外层 `flex-wrap` + 标题 `whitespace-nowrap`（实测 390 下一行 36px 高）
  - [x] 「反引号孤立字形」查清：是「发票列表」卡片标题前的 24×24 图标，不是残留字符，无需改
- [ ] **3. 设为默认**（**等老板一句话**）：`theme-context.tsx` 默认值改 `paper`；幽灵玻璃改名「经典玻璃」保留可选
- [ ] **4. 家长端容器变量覆盖**（不是主题）
- [x] **5. 动效**（2026-12-04 落地，只在 paper 主题生效，幽灵玻璃一个字都不动）
  - [x] 金额数字滚动：`components/motion/CountUp.tsx`（16ms setTimeout 驱动，ease-out，默认 450/700ms）
        已接进首页 KPI（`KpiTile`）—— 实测 36→60→78→91→102→106→108→109、RM 2,771→…→RM 8,300
  - [x] 卡片与表行入场：`paper-rise` 220ms/200ms，行间错开 18ms（最多 10 行）
  - [x] 悬停：抬起 1px + 边框收紧 150ms（不做阴影扩散、不放大）
  - [x] 图表网格与刻度压淡（`.recharts-cartesian-grid line` / tick text），数据色不动
  - [x] `prefers-reduced-motion: reduce` 下动画全关、数字直接给终值
  - [x] 焦点环：`outline: 2px #0F766E`
  **踩过的坑**：标签页在后台时 `setTimeout` 会被节流到 1s，数字看起来像「直接跳」——
  验动效前先 `cdp('Page.bringToFront')`，否则会误判成没做动画。
- [x] **5a. 页面切换动效（每套主题一个手感，2026-12-04）**
  - 组件 `components/motion/ThemeRouteTransition.tsx`，挂在 DashboardLayout 内容区（侧栏不动）
  - `phantom` 玻璃抬落：220ms `cubic-bezier(.2,0,0,1)`，淡入 + 上移 6px + scale .996
  - `paper` 纸落桌：190ms，淡入 + 从左 8px 进来
  - `glitch` 两帧硬切：260ms `steps(1,end)`，±3px 横向错位，**不闪白**
  - `scramble` 逐行落下：240ms `steps(4,end)`
  - 实测：切主题后 `.route-enter-<theme>` 的 `animationName`/`duration`/`timing-function` 全对；
    客户端跳转 `startTime` 从 300 → 12782（证明重播了一次）
  - `prefers-reduced-motion: reduce` → 无动画
- [ ] **5b. 动效（旧清单，已并入上面）**（只这四件）
  - [ ] 金额数字滚动 220ms
  - [ ] 行增删 250–350ms
  - [ ] 页面切换 200–300ms（退出快于进入）
  - [ ] 骨架屏统一 800–1200ms
- [ ] **6. 验收**
  - [ ] 桌面 1440：发票 / 学生 / 薪资 / 考勤 / 积分 五页截图，0 失败资源
  - [ ] 手机 390：同上五页，`window.innerWidth === 390`（不是被撑宽）
  - [ ] 抽查「卡片套卡片」是否消失；金额列个位对齐
  - [ ] 发票/收据/薪资 PDF 打印出来与屏幕同一个调子
  - [ ] 切到「经典玻璃」再切回 paper，无闪烁、无残留
- [ ] **7. 提交**：默认只推 `adrian-branch`（老板说「全推」才推 main/stable）

## 幽灵玻璃：改回真的玻璃拟态（2026-12-04，老板说「跟纸墨差不多一样」）

**为什么以前看起来一样**：玻璃面板早就是半透明 + `blur(20px)`，但底色是一条几乎无色差的灰渐变
（`#FAFAFA → #EEEEEE`）—— 背后没有东西可模糊，霜化就看不出来，观感跟平涂没区别。

**三件套缺的是第 ①**：
1. **背后要有彩色 / 有明暗的东西** ← 补上了：`.glass-body` 五个 pastel 色团（暖橙/天蓝/紫/薄荷/粉）+ 近白渐变，`background-attachment: fixed`
2. 面板半透明 + 模糊：`rgba(255,255,255,0.42)` + `blur(26px) saturate(200%)`（原来 0.55 / 20px / 160%）
3. 1px 高光边 + 柔和投影：`border rgba(255,255,255,0.85)` + `0 10px 40px rgba(31,38,135,.10)` + `inset 0 1px 0` 高光

**同时改的**：
- 内容区卡片（写死的 `bg-white` / `bg-card`，不是 `.glass`）也一起玻璃化，否则只有侧栏像玻璃
- 表格单独垫 `rgba(255,255,255,0.70)` —— 数据区优先可读，色团不许干扰金额和斑马纹
  （踩过：垫白被前面的 `table{background:transparent}` 用更高优先级盖掉，必须删掉那条）
- 默认主题次要字 `--muted-foreground` 52% → **42%**（对近白底 5.11），侧栏字 38% → 32%；玻璃底下写死的 `text-gray-400/500` 压深一档
- 弹窗/抽屉里的白卡保持 0.82 不透明度，字压在花底上还读得清

**判定口径**：纸墨是「平的」，玻璃是「有厚度的」——两者必须一眼能分开，否则等于没做。

## 故障霓虹改成暗底（2026-12-04）

原来那套是浅底 + 霓虹点缀，老板要「glitch 要暗底的」。改动：

- 变量层换成暗底：`--background 200 38% 5%`、`--card 200 32% 8%`、`--foreground 190 25% 92%`，`--primary/--ring` 用霓虹青，`--muted-foreground` **72%**（暗底上灰字容易糊，实测调到 72 才够）
- 玻璃面板：`rgba(12,20,26,.72)` + 青色 0.30 边 + 纯黑投影；hover 转成粉色边
- `.glass-body` 换成暗底 + 两团极淡青/粉光，不再是灰渐变
- **写死类名覆盖（关键）**：`bg-white` / `bg-*-50` / `bg-*-100` / `text-*-600..900` / `border-*-100..300` 按 20 个色系逐条压暗（浅底→暗底、深字→亮字）
- 三处只有实际打开才发现的坑：
  1. **渐变卡片**（首页欢迎横幅 `from-yellow-100 via-yellow-50 to-amber-50`）—— 不盖就还是一块奶油色，压成 `linear-gradient(135deg, hsl(200 34% 11%), hsl(198 30% 8%))`
  2. **带斜杠的半透明灰**（`bg-gray-100/50`、`bg-white/60`）与**任意值色**（侧栏选中 `bg-[#ccc]/40`）—— `.bg-gray-100` 这种精确类名盖不到，要用 `[class*="bg-gray-100/"]`
  3. **选择器写错成 `html [data-theme="glitch"]`** 时会全部失效（`data-theme` 挂在 `<html>` 自己身上，后代选择器匹配不到）→ 277 条规则静默不生效
- 图表：网格 `rgba(255,255,255,.10)`、刻度 `fill 70%`（默认深色刻度在暗底看不见）
- 正文色必须给 `[data-theme="glitch"] body { color }`，否则继承到黑字
- 顺手：发票「缴费状态」列加 `whitespace-nowrap`，不再被挤成竖排

验收证据：`body color rgb(230,238,240)`、首页横幅渐变 `rgb(19,31,38)→rgb(14,23,27)`、4 个页面（首页/发票/学生/考勤）0 个失败资源、390 宽无横向溢出。

## 不做（被否过 / 明确不要）

- 整站改品牌色（2026-11 否过：「颜色色调好丑，用回之前的吧」）
- 整屏扫光 / 闪白过渡 / 卡片浮起 / 3D 滚屏（老板：「切面时不要那种一闪一闪的屏幕」）
- 默认主题上的文字动效（老板：「glass theme 的字不需要有 effect」）
- 逐页改那两千处写死类名（风险 >> 收益）
