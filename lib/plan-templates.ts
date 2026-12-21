/**
 * 学习计划模板（2026-12-11，2026-12-13 新增跑酷 / 卡牌手法 / 羽球，2026-12-14 新增罗杰斯心理治疗，2026-12-21 新增 Torres 飞刀）
 *
 * 老板发的「30 天烘焙打勾计划」PDF 原样搬进来：四周 + 最后两天成果展示，共 30 天，
 * 末尾那 5 条「一个月最终目标」放在 goals 里，页面上单独一块显示。
 *
 * 以后要加新模板（钢琴 30 天、阅读 21 天…）就照这个结构再加一条，页面不用改。
 */

export type PlanItem = { d: number; week: string; task: string; weekEn?: string; taskEn?: string }
export type PlanTemplate = {
  key: string
  title: string
  titleEn?: string
  subtitle?: string
  subtitleEn?: string
  items: PlanItem[]
  goals?: string[]
  goalsEn?: string[]
  footer?: string
  footerEn?: string
}

const W1 = '第一周：基础练习与认识烘焙'
const W2 = '第二周：饼干与简单甜点'
const W3 = '第三周：蛋糕制作与装饰'
const W4 = '第四周：进阶练习与创意发挥'
const W5 = '最后两天：成果展示'

const bakeItems: [number, string, string][] = [
  [1, W1, '认识烘焙工具和材料'],
  [2, W1, '学习测量材料的重量'],
  [3, W1, '认识面粉、糖、牛油和鸡蛋'],
  [4, W1, '学习阅读烘焙食谱'],
  [5, W1, '练习筛面粉和搅拌材料'],
  [6, W1, '学习烘焙基本知识'],
  [7, W1, '回顾一周所学的知识'],
  [8, W2, '认识制作饼干的材料'],
  [9, W2, '学习制作巧克力饼干'],
  [10, W2, '练习饼干面团制作'],
  [11, W2, '学习饼干的装饰方法'],
  [12, W2, '尝试制作曲奇饼干'],
  [13, W2, '学习制作巧克力布朗尼'],
  [14, W2, '回顾一周作品，选出最喜欢的甜点'],
  [15, W3, '认识制作蛋糕的材料'],
  [16, W3, '学习打发鸡蛋'],
  [17, W3, '学习制作蛋糕面糊'],
  [18, W3, '尝试制作纸杯蛋糕'],
  [19, W3, '学习奶油打发与保存'],
  [20, W3, '练习蛋糕裱花和装饰'],
  [21, W3, '完成一份漂亮的纸杯蛋糕'],
  [22, W4, '学习制作松饼'],
  [23, W4, '尝试制作迷你蛋糕'],
  [24, W4, '学习巧克力装饰技巧'],
  [25, W4, '练习甜点摆盘'],
  [26, W4, '尝试新的烘焙食谱'],
  [27, W4, '设计属于自己的甜点'],
  [28, W4, '制作自己最喜欢的甜点'],
  [29, W5, '独立完成一份烘焙作品（使用烤箱时请有成人协助）'],
  [30, W5, '拍摄作品，并总结一个月的烘焙成果'],
]

export const BAKE30: PlanTemplate = {
  key: 'bake30',
  title: '30 天烘焙打勾计划',
  subtitle: '30 天烘焙挑战｜每天完成一个小目标，记录自己的进步！',
  items: bakeItems.map(([d, week, task]) => ({ d, week, task })),
  goals: [
    '学会制作至少 5 种甜点',
    '掌握基本烘焙技巧',
    '学会蛋糕装饰与甜点摆盘',
    '提高动手能力和创造力',
    '完成一份属于自己的烘焙作品',
  ],
  footer: '温馨提醒：使用烤箱、搅拌机等电器时，请在成人陪同和指导下操作。',
}

/* ──────────────── 1. 跑酷（Parkour）30 天打勾计划 ──────────────── */

const PK_W1 = '第一周：基础体能与安全落地'
const PK_W2 = '第二周：平衡、精准跳跃与翻滚'
const PK_W3 = '第三周：翻越障碍与核心支撑'
const PK_W4 = '第四周：动作串联与路线设计'
const PK_W5 = '最后两天：成果展示'

const parkourItems: [number, string, string][] = [
  [1, PK_W1, '认识跑酷安全原则与观察训练环境'],
  [2, PK_W1, '学习全身关节热身与动态拉伸（15 分钟）'],
  [3, PK_W1, '练习前脚掌缓冲落地（Safety Landing）20 次'],
  [4, PK_W1, '练习深蹲跳与轻音落地，控制落地无声'],
  [5, PK_W1, '练习四肢着地爬行（Quadrupedal Movement）10 米×3 组'],
  [6, PK_W1, '练习平板支撑与核心稳定训练（3 组×45 秒）'],
  [7, PK_W1, '回顾第一周基础动作，测试静音落地稳定性'],
  [8, PK_W2, '认识地面标线平衡行走与重心控制'],
  [9, PK_W2, '练习单脚平衡站立与沿直线深蹲转身'],
  [10, PK_W2, '学习立定精准跳（Precision Jump）定点落脚'],
  [11, PK_W2, '练习不同步幅的连续精准跳（10 组）'],
  [12, PK_W2, '在软垫上学习跑酷肩部翻滚（Parkour Roll）路线'],
  [13, PK_W2, '练习小幅前跳接肩部顺势翻滚卸力'],
  [14, PK_W2, '回顾第二周技巧，完成「精准跳＋翻滚」组合'],
  [15, PK_W3, '认识低矮障碍物安全支撑与手部抓握姿势'],
  [16, PK_W3, '学习安全撑越（Safety Vault / Step Vault）动作分解'],
  [17, PK_W3, '练习左右两侧交替安全撑越低台（各 10 次）'],
  [18, PK_W3, '学习懒人跳（Lazy Vault）侧身过障碍技巧'],
  [19, PK_W3, '学习速度撑越（Speed Vault）快速通过低矮障碍'],
  [20, PK_W3, '练习墙面蹬踏（Wall Run 基础）一步上蹬与缓冲'],
  [21, PK_W3, '完成 3 种基础撑越动作的巩固练习'],
  [22, PK_W4, '学习助跑接精准跳跃的步伐节奏调整'],
  [23, PK_W4, '尝试「安全撑越＋精准落地」两连贯动作'],
  [24, PK_W4, '尝试「速度撑越＋落地肩滚」流畅衔接'],
  [25, PK_W4, '练习障碍间折返移动与急停变向控制'],
  [26, PK_W4, '尝试用不同撑越方式通过同一个障碍物'],
  [27, PK_W4, '在安全场地设计一条包含 4 个动作的跑酷路线'],
  [28, PK_W4, '完整练习自创跑酷路线 3 遍，调整呼吸与流畅度'],
  [29, PK_W5, '独立完成自创跑酷路线挑战（需在安全地面进行）'],
  [30, PK_W5, '拍摄跑酷路线视频，并总结一个月的训练成果'],
]

export const PARKOUR30: PlanTemplate = {
  key: 'parkour30',
  title: '30 天跑酷（Parkour）打勾计划',
  subtitle: '30 天跑酷挑战｜每天 20–30 分钟，练好安全落地、平衡与越障技巧！',
  items: parkourItems.map(([d, week, task]) => ({ d, week, task })),
  goals: [
    '掌握跑酷安全落地与肩部翻滚卸力技巧',
    '学会至少 3 种基础越障动作（Safety / Lazy / Speed Vault）',
    '提升身体平衡感、核心力量与精准跳跃控制力',
    '培养环境安全评估意识与自我保护能力',
    '独立设计并流畅完成一条基础跑酷路线',
  ],
  footer: '温馨提醒：所有动作请在平坦草地、运动垫或安全低矮处练习；严禁在高处、湿滑地面或危险边缘尝试。',
}

/* ──────────── 2. 卡牌手法（Sleight of Hand）30 天打勾计划 ──────────── */

const CARD_W1 = '第一周：基础持牌与洗牌控制'
const CARD_W2 = '第二周：切牌技巧与展牌控牌'
const CARD_W3 = '第三周：核心手法与秘密换牌'
const CARD_W4 = '第四周：花式手法与流程编排'
const CARD_W5 = '最后两天：成果展示'

const cardItems: [number, string, string][] = [
  [1, CARD_W1, '认识扑克牌结构、材质与日常保养方法'],
  [2, CARD_W1, '学习标准发牌手势（Mechanic’s Grip）与持牌松紧度'],
  [3, CARD_W1, '学习双手柄持牌（Biddle Grip）与牌叠端平转换'],
  [4, CARD_W1, '练习交错洗牌（Overhand Shuffle）均匀控牌 20 次'],
  [5, CARD_W1, '学习桌面弹牌洗牌（Riffle Shuffle）与搭桥收牌'],
  [6, CARD_W1, '练习分叠切牌与双手平稳合牌'],
  [7, CARD_W1, '回顾第一周基础手法，做到洗牌顺畅不掉牌'],
  [8, CARD_W2, '学习小指留缝（Pinky Break）秘密定位技巧'],
  [9, CARD_W2, '练习拇指留缝转换与自然遮挡视线角度'],
  [10, CARD_W2, '学习摇摆切牌（Swing Cut）并将顶牌控在原位'],
  [11, CARD_W2, '学习三段假切牌（Triple False Cut）保持整副牌序'],
  [12, CARD_W2, '练习桌面丝带展牌（Ribbon Spread）与顺滑翻转'],
  [13, CARD_W2, '学习手心扇形展牌（Thumb Fan）均匀展开牌面'],
  [14, CARD_W2, '回顾第二周作品，对镜检查留缝与假切是否自然'],
  [15, CARD_W3, '学习双翻（Double Lift）前的两张牌齐边预备动作'],
  [16, CARD_W3, '练习自然翻开两张牌如同一张并原样合回（20 次）'],
  [17, CARD_W3, '学习将观众选牌通过多次切牌控到第一张'],
  [18, CARD_W3, '学习滑牌手法（Glide）秘密抽出底二牌'],
  [19, CARD_W3, '学习十字迫牌法（Cross Cut Force）引导选牌'],
  [20, CARD_W3, '学习洗牌迫牌法（Hindu Shuffle Force）控制选牌'],
  [21, CARD_W3, '完成「迫牌＋控牌＋双翻」完整手法串联练习'],
  [22, CARD_W4, '学习单手切牌（Charlier Cut）手指发力与平衡'],
  [23, CARD_W4, '练习左右手单手切牌连续稳定完成 10 次'],
  [24, CARD_W4, '学习拉簧花切（Card Spring）小距离控牌回落'],
  [25, CARD_W4, '学习基础变牌手法（Color Change）视觉瞬间变牌'],
  [26, CARD_W4, '学习结合台词与眼神引导（Misdirection）转移注意力'],
  [27, CARD_W4, '设计一套 2 分钟的完整卡牌小魔术流程'],
  [28, CARD_W4, '对镜完整排练卡牌流程 3 遍，修正卡顿与破绽角度'],
  [29, CARD_W5, '独立为家人或朋友现场表演一次完整卡牌手法流程'],
  [30, CARD_W5, '拍摄卡牌手法展示视频，并总结一个月的练习成果'],
]

export const CARD30: PlanTemplate = {
  key: 'card30',
  title: '30 天卡牌手法（Sleight of Hand）打勾计划',
  subtitle: '30 天纸牌手法挑战｜每天练习手指灵活度，掌握控牌、花切与近景手法！',
  items: cardItems.map(([d, week, task]) => ({ d, week, task })),
  goals: [
    '掌握标准持牌手势（Mechanic’s / Biddle Grip）与顺畅洗牌',
    '学会假切、留缝（Break）、双翻（Double Lift）等核心手法',
    '掌握单手切牌（Charlier Cut）与扇形展牌等花式技巧',
    '锻炼手指精细协调能力、专注力与镜头/观众角度意识',
    '独立编排并完整表演一套 2 分钟卡牌手法流程',
  ],
  footer: '温馨提醒：练习前请保持双手干爽清洁；建议准备一副顺滑的标准纸牌（如 Bicycle 扑克牌），对着镜子练习效果更好。',
}

/* ──────────────── 3. 羽球（Badminton）30 天打勾计划 ──────────────── */

const BM_W1 = '第一周：球感培养与基础握拍'
const BM_W2 = '第二周：发球技巧与米字步法'
const BM_W3 = '第三周：网前小球与后场高远球'
const BM_W4 = '第四周：接杀防守与连贯实战'
const BM_W5 = '最后两天：成果展示'

const badmintonItems: [number, string, string][] = [
  [1, BM_W1, '认识羽球拍结构、羽球场地线与单双打边界规则'],
  [2, BM_W1, '学习正手握拍（V 字握法）与反手拇指顶拍握法'],
  [3, BM_W1, '练习正反手握拍快速转换（30 秒内完成 25 次）'],
  [4, BM_W1, '练习正手向上颠球，连续稳定控球 50 次不落地'],
  [5, BM_W1, '练习正手与反手交替颠球，控制羽球高度一致'],
  [6, BM_W1, '学习准备站姿（微屈膝、重心靠前）与启动步（Split Step）'],
  [7, BM_W1, '回顾第一周基础，测试颠球稳定性与正反手换握'],
  [8, BM_W2, '学习反手网前发小球动作，练习擦网过顶落点'],
  [9, BM_W2, '学习正手发高远球，体会转体带动手臂完整发力'],
  [10, BM_W2, '练习定点击球发球，目标落入发球区前角与后底线'],
  [11, BM_W2, '学习场地中心回位与上网跨步（弓箭步脚跟先着地）'],
  [12, BM_W2, '学习两侧横移接球步法与后退侧身并步'],
  [13, BM_W2, '练习全场「米字步」无球跑动（6 个点位连贯×3 组）'],
  [14, BM_W2, '回顾第二周技巧，完成「发球＋启动回中心」练习'],
  [15, BM_W3, '学习网前正手与反手挑球，将球高高挑向对方后场'],
  [16, BM_W3, '练习网前放网小球，控制拍面轻托让球贴网下落'],
  [17, BM_W3, '学习后场正手高远球架拍、侧身引拍与最高点击球挥拍'],
  [18, BM_W3, '练习原地挥空拍 50 次，体会手腕内旋鞭打击球感'],
  [19, BM_W3, '练习多球或对打后场正手高远球，把球打到后场底线'],
  [20, BM_W3, '学习后场吊球（Drop Shot），用相似动作轻切球过网'],
  [21, BM_W3, '完成「后场高远球＋上网挑球」前后场连贯练习'],
  [22, BM_W4, '学习中场平抽快挡（Drive），保持举拍在胸前快速回球'],
  [23, BM_W4, '练习对墙连续平抽球 30 次，训练反应与手腕发力'],
  [24, BM_W4, '学习正手杀球（Smash）完整发力与压腕向下击球点'],
  [25, BM_W4, '学习接杀防守姿势，练习压低重心用反手挡网或挑后场'],
  [26, BM_W4, '练习「发小球＋网前扑球/推球」主动进攻组合'],
  [27, BM_W4, '练习「后场杀球＋快速上网跟进封网」连贯战术'],
  [28, BM_W4, '与同伴进行 15 回合不落地控制对拉练习'],
  [29, BM_W5, '独立完成一场标准 21 分制羽球友谊赛（注意热身与补水）'],
  [30, BM_W5, '记录比赛得分与拿手球路，并总结一个月的羽球进步'],
]

export const BADMINTON30: PlanTemplate = {
  key: 'badminton30',
  title: '30 天羽球（Badminton）打勾计划',
  subtitle: '30 天羽球挑战｜从握拍、米字步到高远球与实战对打，每天进步一点点！',
  items: badmintonItems.map(([d, week, task]) => ({ d, week, task })),
  goals: [
    '掌握正确的正反手握拍转换与稳定的球感控制',
    '学会反手网前发小球与正手发后场高远球',
    '掌握羽球全场「米字步」移动与上网弓箭步姿势',
    '学会高远球、挑球、放网、平抽与基础杀球至少 5 种球路',
    '能够独立完成一场 21 分制羽球比赛并运用前后场连贯战术',
  ],
  footer: '温馨提醒：打球前请穿防滑运动鞋并充分热身手腕、肩部与脚踝；挥拍时注意周围空间，避免碰撞他人或物品。',
}

/* ────────── 4. 罗杰斯心理治疗（Person-Centered Therapy）30 天打勾计划 ────────── */

const ROGERS_W1 = '第一周：人本主义根基与「来访者中心」核心理念'
const ROGERS_W2 = '第二周：治疗师三大核心条件（共情、无条件积极关注、真诚一致）'
const ROGERS_W3 = '第三周：深度倾听、情感反映与非指导性访谈实操'
const ROGERS_W4 = '第四周：治疗关系的深化、治疗过程七阶段与个案分析'
const ROGERS_W5 = '最后两天：成果展示'

const rogersItems: [number, string, string][] = [
  [1, ROGERS_W1, '精读《罗杰斯的心理治疗》导论，梳理非指导性治疗向人本主义的演变'],
  [2, ROGERS_W1, '阅读「自我实现倾向」（Actualizing Tendency）章节，记录 3 个核心论点'],
  [3, ROGERS_W1, '研读「现象学场」与「自我概念」（Self-Concept），理解来访者的主观世界'],
  [4, ROGERS_W1, '对比「诊断式指导」与「来访者中心」取向，列表整理两者的治疗师角色差异'],
  [5, ROGERS_W1, '阅读书中治疗关系建立章节，总结心理治疗发生改变的 6 个必要且充分条件'],
  [6, ROGERS_W1, '练习放下「专家建议者」心态，在日常对话中观察自己急于给建议的冲动 3 次'],
  [7, ROGERS_W1, '回顾第一周阅读笔记，写一段 200 字对「人是自己最好的专家」的临床理解'],
  [8, ROGERS_W2, '研读「真诚一致」（Congruence / Genuineness），理解治疗师不戴专业面具的含义'],
  [9, ROGERS_W2, '练习觉察自身内在体验，记录 3 次「内心真实感受」与「外在表达」是否一致'],
  [10, ROGERS_W2, '研读「无条件积极关注」（Unconditional Positive Regard），区分接纳与认同'],
  [11, ROGERS_W2, '阅读「价值条件化」（Conditions of Worth）章节，分析评判如何阻碍心理成长'],
  [12, ROGERS_W2, '练习在倾听他人抱怨时彻底悬置道德评判，只体会对方的处境（记录 1 次）'],
  [13, ROGERS_W2, '研读「准确共情」（Empathic Understanding），区分「同情/安慰」与「进入对方内框」'],
  [14, ROGERS_W2, '回顾第二周三大核心条件，结合书中段落自查自己最容易失守的是哪一项'],
  [15, ROGERS_W3, '研读《罗杰斯的心理治疗》中的经典咨询逐字稿，标出罗杰斯的每一句回应方式'],
  [16, ROGERS_W3, '学习「内容改述」（Paraphrasing），将 5 句复杂倾诉提炼为简明不加添的回应'],
  [17, ROGERS_W3, '学习「情感反映」（Reflection of Feeling），练习准确说出对方话语背后的情绪词'],
  [18, ROGERS_W3, '学习「复杂/深层共情」，练习捕捉来访者话语中「欲言又止」的隐含情绪与矛盾'],
  [19, ROGERS_W3, '阅读书中关于「沉默」与「非言语线索」的论述，练习在对话中接纳 5 秒自然停顿'],
  [20, ROGERS_W3, '对照书中案例，将 5 句常见的「说教/追问/安慰」改写为标准的罗杰斯式共情回应'],
  [21, ROGERS_W3, '完成一次 10 分钟纯倾听练习：不提问、不给建议，只做内容与情感反映'],
  [22, ROGERS_W4, '研读罗杰斯「心理治疗过程七阶段」理论，绘制来访者从僵化到流动的变化图谱'],
  [23, ROGERS_W4, '精读著名案例（如 Gloria 或 Herbert Bryan 访谈录），分析来访者自我探索的转折点'],
  [24, ROGERS_W4, '学习识别并处理治疗中的「阻抗」与矛盾情感，练习以共情接住防卫而非强行突破'],
  [25, ROGERS_W4, '学习「此时此地」（Here and Now）的温和自我表露，练习恰当表达治疗师当下的真实感受'],
  [26, ROGERS_W4, '研读心理治疗伦理、保密原则与设置（Setting），明确人本取向的边界与适用限制'],
  [27, ROGERS_W4, '以治疗师视角撰写一份模拟个案概念化报告（围绕自我概念冲突、价值条件与资源）'],
  [28, ROGERS_W4, '重读《罗杰斯的心理治疗》核心章节，整理属于自己的「会谈前 5 分钟心法清单」'],
  [29, ROGERS_W5, '独立进行一次 15–20 分钟来访者中心风格深度倾听实操，并整理关键对话逐字稿'],
  [30, ROGERS_W5, '对照三大核心条件复盘逐字稿，总结一个月从「读书」到「像治疗师一样临在」的蜕变'],
]

export const ROGERS30: PlanTemplate = {
  key: 'rogers30',
  title: '30 天罗杰斯心理治疗（Person-Centered Therapy）打勾计划',
  subtitle: '30 天心理治疗师养成｜精读《罗杰斯的心理治疗》，掌握共情、无条件积极关注与深度倾听实操！',
  items: rogersItems.map(([d, week, task]) => ({ d, week, task })),
  goals: [
    '通读并吃透《罗杰斯的心理治疗》核心理论（自我实现倾向、自我概念与价值条件化）',
    '深入内化治疗师三大核心条件：真诚一致、无条件积极关注、准确共情',
    '掌握情感反映（Reflection of Feeling）、内容改述与非指导性深度倾听技术',
    '学会读懂心理治疗逐字稿，看懂来访者从「防卫僵化」走向「真实流动」的过程',
    '独立完成一次 15–20 分钟罗杰斯式倾听会谈，并能对照逐字稿进行专业自我督导',
  ],
  footer: '温馨提醒：日常练习请从倾听与共情开始，尊重谈话对象的隐私与意愿；专业心理治疗技术用于自我成长与沟通精进，切勿对身边亲友强行贴诊断标签。',
}



/* ──────────────── 5. 飞刀（Knife Throwing，Torres 的 30 天计划）30 天打勾计划 ──────────────── */

const KNIFE_S1 = '第 1 阶段：安全与握持基础'
const KNIFE_S2 = '第 2 阶段：半圈旋转与距离校准'
const KNIFE_S3 = '第 3 阶段：完整一圈与准度巩固'
const KNIFE_S4 = '第 4 阶段：节奏控制与稳定复盘'

const knifeItems: [number, string, string][] = [
  [1, KNIFE_S1, '检查靶面、背景与练习场地，确认无人、无易碎物，划出安全投掷区'],
  [2, KNIFE_S1, '认识飞刀结构与握法：练习轻捏刀柄（或刀身）的固定握法，保持每次一致、不死攥'],
  [3, KNIFE_S1, '练习空手慢速挥臂与收势，建立肩、肘、腕放松的出手轨迹（10 次×3 组）'],
  [4, KNIFE_S1, '在约 1.5–2 米极近距离对靶练习，专注「出手点一致」，不追求旋转或用力'],
  [5, KNIFE_S1, '继续 1.5–2 米慢速投掷，每组 10 刀，检查每次握法、站姿与出手点是否相同'],
  [6, KNIFE_S1, '第 1 阶段复盘：观察 10 刀，记下握法与出手点最不稳定的一次并改正'],
  [7, KNIFE_S2, '学习半圈旋转的入靶角度判断：在 2.5–3.5 米内选一个距离，先投 10 刀观察刀尾方向'],
  [8, KNIFE_S2, '距离校准：刀尾偏高 → 往前半步（离靶近/出手早）；刀尾偏低 → 退后半步；同距离每组 10–15 刀'],
  [9, KNIFE_S2, '固定在约 2.5 米练习半圈旋转，保持轻握与顺畅收势，每组 10–15 刀'],
  [10, KNIFE_S2, '在约 2.8–3 米微调站位，前后移动半步，找到刀尖稳定入靶的半圈距离'],
  [11, KNIFE_S2, '继续同一距离练习，每组 10–15 刀，只改一个变量（站位或出手时机）'],
  [12, KNIFE_S2, '在约 3.2–3.5 米测试半圈旋转极限距离，记录上靶率与刀尾角度'],
  [13, KNIFE_S2, '回到最稳的半圈距离巩固，10 刀×3 组，目标 80% 以上上靶'],
  [14, KNIFE_S2, '第 2 阶段复盘：写下目前最稳距离、偏近/偏远的判断信号，并确定第 3 阶段起点'],
  [15, KNIFE_S3, '开始衔接完整一圈旋转：在约 3.5–4 米试投 10–15 刀，感受完整旋转节奏'],
  [16, KNIFE_S3, '按刀长与出手速度微调完整旋转距离（通常 3.5–4.5 米），找到稳定入靶点'],
  [17, KNIFE_S3, '练习完整一圈旋转，保持核心稳定、肩肘自然随动，每组 10 刀'],
  [18, KNIFE_S3, '同上距离练习，把目标从大靶面缩小到约 30 厘米区域'],
  [19, KNIFE_S3, '练习一圈旋转并记录落点分布，找出偏左/偏右/偏高的主要方向'],
  [20, KNIFE_S3, '目标再缩小到约 20 厘米靶心区域，10 刀×3 组，保持动作一致'],
  [21, KNIFE_S3, '缩小到约 15 厘米靶心，专注落点集中度与稳定出手，不追求力量'],
  [22, KNIFE_S3, '第 3 阶段复盘：测试 10 刀靶心命中数，记录最稳定的完整旋转距离'],
  [23, KNIFE_S4, '交替练习：10 刀固定靶心，休息后 10 刀控制出手节奏；记录上靶率'],
  [24, KNIFE_S4, '继续交替练习，记录每天上靶率与偏离方向（左/右/高/低）'],
  [25, KNIFE_S4, '增加节奏变化：慢速 10 刀＋正常速度 10 刀，观察哪种节奏更稳'],
  [26, KNIFE_S4, '针对最常出现的偏差做专项修正（如偏左就微调站姿/出手方向），每组 10 刀'],
  [27, KNIFE_S4, '做一次 30 刀连续计时练习，保持动作一致，记录体力下降后的变化'],
  [28, KNIFE_S4, '休息后做 20 刀节奏练习，重点减少疲劳时的变形'],
  [29, KNIFE_S4, '综合测试：10 刀固定靶心＋10 刀节奏控制，记录总上靶率与主要偏差'],
  [30, KNIFE_S4, '30 天总结：记录最终上靶率、最稳距离与主要偏差，写下下一个月的改进目标'],
]

export const KNIFE30: PlanTemplate = {
  key: 'knife30',
  title: '30 天飞刀（Knife Throwing）打勾计划',
  subtitle: '30 天飞刀基础训练｜从安全握持、半圈旋转到完整一圈与靶心准度，每天 10–15 刀稳扎稳打！',
  items: knifeItems.map(([d, week, task]) => ({ d, week, task })),
  goals: [
    '建立安全练习习惯与稳定的轻捏握法',
    '掌握半圈旋转的距离校准与入靶角度判断',
    '能在完整一圈旋转距离稳定上靶',
    '把落点从大靶面收窄到约 15–20 厘米靶心',
    '记录并修正主要偏差，保持节奏与动作一致',
  ],
  footer: '温馨提醒：练习前检查靶面与场地，确认周围无人；使用安全场地与牢固靶架，切勿对人或动物投掷；儿童须在成人监督下练习。',
}

/* ───────────────────────── English translations (2026-12-21) ─────────────────────────
 * 每个模板补英文：标题 / 副标题 / 每周阶段名 / 30 条任务 / 目标 / 提醒。
 * weekEn 按 items 里 week 首次出现的顺序对 weeksEn 数组；taskEn 按 d-1 对 tasksEn（d 都是 1..30）。
 * 学生端 / 家长端 / 后台在 English 模式优先用这些，缺了才回落中文。
 */
function applyEnglish(
  tpl: PlanTemplate,
  weeksEn: string[],
  tasksEn: string[],
  meta: { titleEn: string; subtitleEn: string; goalsEn: string[]; footerEn: string },
) {
  const order = Array.from(new Set(tpl.items.map((i) => i.week)))
  tpl.items = tpl.items.map((it) => ({
    ...it,
    weekEn: weeksEn[order.indexOf(it.week)] || '',
    taskEn: tasksEn[it.d - 1] || '',
  }))
  tpl.titleEn = meta.titleEn
  tpl.subtitleEn = meta.subtitleEn
  tpl.goalsEn = meta.goalsEn
  tpl.footerEn = meta.footerEn
}

applyEnglish(BAKE30, [
  "Week 1: Baking Basics & Getting to Know Baking",
  "Week 2: Cookies & Simple Desserts",
  "Week 3: Cakes & Decorating",
  "Week 4: Advanced Practice & Creative Baking",
  "Final Two Days: Showcase Your Work",
], [
  "Get to know baking tools and ingredients",
  "Learn to measure ingredient weights",
  "Learn about flour, sugar, butter and eggs",
  "Learn to read a baking recipe",
  "Practice sifting flour and mixing ingredients",
  "Learn the baking basics",
  "Review what you learned this week",
  "Get to know cookie ingredients",
  "Learn to make chocolate chip cookies",
  "Practice making cookie dough",
  "Learn how to decorate cookies",
  "Try baking butter cookies",
  "Learn to make chocolate brownies",
  "Review this week's bakes and pick your favourite dessert",
  "Get to know cake ingredients",
  "Learn to whip eggs",
  "Learn to make cake batter",
  "Try baking cupcakes",
  "Learn to whip and store whipped cream",
  "Practice piping and decorating cakes",
  "Finish a beautifully decorated cupcake",
  "Learn to make muffins",
  "Try baking mini cakes",
  "Learn chocolate decorating techniques",
  "Practice dessert plating",
  "Try a new baking recipe",
  "Design your own dessert",
  "Bake your favourite dessert",
  "Complete a baking project by yourself (ask an adult when using the oven)",
  "Photograph your bake and sum up your month of baking",
], {
  titleEn: "30-Day Baking Challenge",
  subtitleEn: "30-Day Baking Challenge | Complete one small goal each day and track your progress!",
  goalsEn: [
    "Learn to make at least 5 kinds of desserts",
    "Master basic baking techniques",
    "Learn cake decorating and dessert plating",
    "Develop hands-on skills and creativity",
    "Complete a baking project of your own",
  ],
  footerEn: "Friendly reminder: please ask an adult to supervise when using the oven, mixer and other appliances.",
})

applyEnglish(PARKOUR30, [
  "Week 1: Basic Fitness & Safe Landings",
  "Week 2: Balance, Precision Jumps & Rolls",
  "Week 3: Vaults & Core Support",
  "Week 4: Linking Moves & Route Design",
  "Final Two Days: Showcase",
], [
  "Learn parkour safety principles and how to scan your training area",
  "Learn a full-body joint warm-up and dynamic stretching (15 minutes)",
  "Practice 20 safe landings on the balls of your feet",
  "Practice squat jumps with soft, silent landings",
  "Practice quadrupedal movement: 10 m × 3 sets",
  "Practice planks and core stability (3 × 45 seconds)",
  "Review Week 1 basics and test how quietly you can land",
  "Learn to walk along ground lines and control your centre of gravity",
  "Practice single-leg balance and squat turns along a line",
  "Learn the precision jump and land exactly on target",
  "Practice 10 sets of precision jumps with different lengths",
  "Learn the parkour roll path on a soft mat",
  "Practice a small forward jump into a shoulder roll to absorb impact",
  "Review Week 2 and complete a precision jump + roll combo",
  "Learn safe hand placement and grips on low obstacles",
  "Learn the Safety Vault / Step Vault step by step",
  "Practice alternate-side Safety Vaults over a low ledge (10 each side)",
  "Learn the Lazy Vault to get over obstacles sideways",
  "Learn the Speed Vault to clear low obstacles quickly",
  "Practice a basic wall run: one push off the wall and land softly",
  "Consolidate the 3 basic vaults",
  "Learn the run-up footwork for a precision jump",
  "Try a two-move sequence: Safety Vault + precision landing",
  "Try a smooth Speed Vault + landing roll",
  "Practice moving back and forth between obstacles with sharp stops and turns",
  "Try different vaults over the same obstacle",
  "Design a 4-move parkour route in a safe area",
  "Run your own route 3 times, working on breathing and flow",
  "Complete your own parkour route challenge (on a safe surface)",
  "Film your route and sum up your month of training",
], {
  titleEn: "30-Day Parkour Challenge",
  subtitleEn: "30-Day Parkour Challenge | 20–30 minutes a day to build safe landings, balance and obstacle skills!",
  goalsEn: [
    "Master safe parkour landings and shoulder rolls",
    "Learn at least 3 basic vaults (Safety / Lazy / Speed Vault)",
    "Improve balance, core strength and precision jumps",
    "Build awareness of safe training spaces and self-protection",
    "Design and smoothly complete a basic parkour route on your own",
  ],
  footerEn: "Friendly reminder: practise on flat grass, a gym mat or low, safe equipment only; never attempt moves on heights, wet ground or dangerous edges.",
})

applyEnglish(CARD30, [
  "Week 1: Basic Grips & Shuffle Control",
  "Week 2: Cuts & Spreads",
  "Week 3: Core Sleights & Secret Card Control",
  "Week 4: Flourishes & Routine Building",
  "Final Two Days: Showcase",
], [
  "Learn about playing card construction, materials and basic care",
  "Learn the Mechanic's Grip and how tightly to hold the deck",
  "Learn the Biddle Grip and squaring the deck",
  "Practice the Overhand Shuffle 20 times with even control",
  "Learn the Riffle Shuffle and bridge finish",
  "Practice cutting the deck and squaring it smoothly",
  "Review Week 1 basics until you can shuffle smoothly without dropping cards",
  "Learn the Pinky Break for secretly marking a position",
  "Practice switching to a Thumb Break and hiding it naturally",
  "Learn the Swing Cut while keeping the top card in place",
  "Learn the Triple False Cut to keep the deck order",
  "Practice the Ribbon Spread and a smooth turnover",
  "Learn the Thumb Fan and spread the cards evenly",
  "Review Week 2: check in the mirror that your breaks and false cuts look natural",
  "Learn the get-ready for a Double Lift",
  "Practice 20 Double Lifts, showing two cards as one and replacing them cleanly",
  "Learn to bring a spectator's card to the top using cuts",
  "Learn the Glide to secretly take the second card from the bottom",
  "Learn the Cross Cut Force to guide a selection",
  "Learn the Hindu Shuffle Force to control a selection",
  "Combine force + control + Double Lift in one sequence",
  "Learn the Charlier Cut: finger strength and balance",
  "Practice 10 clean one-handed cuts with each hand",
  "Learn a short Card Spring and catch the deck cleanly",
  "Learn a basic Color Change for an instant visual change",
  "Learn to combine patter and eye direction (misdirection)",
  "Design a complete 2-minute card magic routine",
  "Rehearse your routine 3 times in the mirror, fixing pauses and angles",
  "Perform your full card routine live for family or friends",
  "Film a video of your card moves and sum up your month of practice",
], {
  titleEn: "30-Day Card Sleight of Hand Challenge",
  subtitleEn: "30-Day Card Sleight of Hand Challenge | Train finger dexterity daily and master card control, flourishes and close-up moves!",
  goalsEn: [
    "Master standard grips (Mechanic's / Biddle) and smooth shuffles",
    "Learn core sleights such as false cuts, breaks and the Double Lift",
    "Master one-handed cuts (Charlier Cut) and fans",
    "Sharpen finger coordination, focus and awareness of angles",
    "Build and perform a complete 2-minute card routine on your own",
  ],
  footerEn: "Friendly reminder: keep your hands clean and dry; use a smooth standard deck (e.g. Bicycle cards) and practise in front of a mirror if possible.",
})

applyEnglish(BADMINTON30, [
  "Week 1: Ball Feel & Basic Grips",
  "Week 2: Serves & Six-Point Footwork",
  "Week 3: Net Shots & Rear-Court Clears",
  "Week 4: Defence & Rally Play",
  "Final Two Days: Showcase",
], [
  "Learn about the racket, court lines and singles/doubles boundaries",
  "Learn the forehand V-grip and the backhand thumb grip",
  "Practice 25 quick forehand/backhand grip changes in 30 seconds",
  "Practice forehand taps, keeping the shuttle up for 50 hits without dropping",
  "Practice alternating forehand and backhand taps at a steady height",
  "Learn the ready stance (knees bent, weight forward) and the split step",
  "Review Week 1: test your taps and grip changes",
  "Learn the backhand short serve and practise landing it just over the net",
  "Learn the forehand high serve, using body rotation for full power",
  "Practice serves to targets at the front corner and back line of the service court",
  "Learn recovery to centre and the lunge to the net (heel first)",
  "Learn side-to-side footwork and sideways backward steps",
  "Practice full-court six-point shadow footwork (6 points × 3 sets)",
  "Review Week 2: combine serve + split step + recovery to centre",
  "Learn forehand and backhand lifts to send the shuttle high to the back court",
  "Practice net shots, gently guiding the shuttle just over the net",
  "Learn the rear-court forehand clear: racket prep, side-on swing and hitting at the highest point",
  "Practice 50 shadow swings, feeling the wrist pronation whip",
  "Practice rear-court forehand clears (multi-feed or rally) to the back line",
  "Learn the drop shot, using a similar swing with a soft cut",
  "Combine rear-court clear + move to the net + lift",
  "Learn mid-court drives, keeping the racket up and returning fast",
  "Practice 30 drives against a wall to train reactions and wrist power",
  "Learn the forehand smash: full power and hitting down with wrist snap",
  "Learn the defensive stance against smashes: low centre of gravity, backhand block or lift",
  "Practice short serve + net kill/push attacking combo",
  "Practice rear-court smash + fast move to the net to finish",
  "Rally with a partner for 15 shots without letting the shuttle drop",
  "Play a full 21-point friendly match (remember to warm up and hydrate)",
  "Record your score and best shots, and sum up your month of badminton progress",
], {
  titleEn: "30-Day Badminton Challenge",
  subtitleEn: "30-Day Badminton Challenge | From grip and footwork to clears and real rallies — improve a little every day!",
  goalsEn: [
    "Master forehand/backhand grip changes and steady shuttle control",
    "Learn the backhand short serve and forehand high serve",
    "Master full-court six-point footwork and the net lunge",
    "Learn at least 5 shots: clear, lift, net shot, drive and basic smash",
    "Play a full 21-point match and link front- and rear-court tactics",
  ],
  footerEn: "Friendly reminder: wear non-slip sports shoes and warm up your wrists, shoulders and ankles before playing; watch your space when swinging.",
})

applyEnglish(ROGERS30, [
  "Week 1: Humanistic Roots & the Client-Centered Core Idea",
  "Week 2: The Three Core Conditions (Empathy, Unconditional Positive Regard, Congruence)",
  "Week 3: Deep Listening, Reflection of Feeling & Non-Directive Practice",
  "Week 4: Deepening the Relationship, the Seven Stages & Case Analysis",
  "Final Two Days: Showcase",
], [
  "Read the introduction of Rogers' On Becoming a Person and trace the shift from non-directive therapy to humanism",
  "Read the Actualizing Tendency section and note 3 key points",
  "Study the phenomenal field and self-concept to understand the client's subjective world",
  "Compare the diagnostic/directive and client-centered approaches in a table of therapist roles",
  "Read the chapter on the therapeutic relationship and summarise the 6 necessary and sufficient conditions for change",
  "Practise letting go of the 'expert adviser' mindset and notice 3 times in daily conversation when you rush to give advice",
  "Review Week 1 notes and write 200 words on what 'the person is their own best expert' means clinically",
  "Study Congruence/Genuineness and what it means not to wear a professional mask",
  "Practise noticing your inner experience and record 3 times whether your inner feelings match your outward expression",
  "Study Unconditional Positive Regard and distinguish acceptance from agreement",
  "Read the Conditions of Worth section and analyse how judgment can block growth",
  "Suspend moral judgment while listening to someone complain, just feeling their situation (record 1 instance)",
  "Study Empathic Understanding and distinguish sympathy/comfort from entering the client's frame of reference",
  "Review the three core conditions and check against the text which one you find hardest to maintain",
  "Read a classic verbatim transcript in Rogers' book and label the type of each Rogers response",
  "Learn paraphrasing: turn 5 complicated statements into concise responses that add nothing",
  "Learn Reflection of Feeling and practise naming the emotion behind someone's words",
  "Learn complex/deep empathy: catch the unspoken feelings and contradictions in a client's words",
  "Read about silence and non-verbal cues, and practise allowing a 5-second natural pause in conversation",
  "Rewrite 5 common preaching/probing/comforting responses into Rogers-style empathic responses, using the book's examples",
  "Do a 10-minute pure listening practice: no questions, no advice — only paraphrasing and reflecting feelings",
  "Study Rogers' seven stages of the therapeutic process and chart the client's movement from rigidity to flow",
  "Read a famous case (e.g. Gloria or Herbert Bryan) and analyse the turning points in the client's self-exploration",
  "Learn to recognise resistance and ambivalent feelings, meeting defences with empathy instead of pushing",
  "Learn gentle here-and-now self-disclosure and practise sharing the therapist's genuine feelings appropriately",
  "Study therapy ethics, confidentiality and settings, and clarify the boundaries and limits of the person-centered approach",
  "Write a mock case conceptualisation from the therapist's view (self-concept conflict, conditions of worth, resources)",
  "Re-read the core chapters and make your own '5-minute pre-session mindset checklist'",
  "Do a 15–20 minute client-centered deep listening session on your own and write out key parts of the transcript",
  "Review the transcript against the three core conditions and sum up your month: from reading to being present like a therapist",
], {
  titleEn: "30-Day Person-Centered Therapy Challenge (Rogers)",
  subtitleEn: "30-Day Person-Centered Therapy Challenge | Read Rogers' On Becoming a Person closely and practise empathy, unconditional positive regard and deep listening!",
  goalsEn: [
    "Read and understand the core theory in Rogers' book (actualizing tendency, self-concept, conditions of worth)",
    "Internalise the three core conditions: congruence, unconditional positive regard, accurate empathy",
    "Master reflection of feeling, paraphrasing and non-directive deep listening",
    "Learn to read therapy transcripts and see clients move from rigid defensiveness to authentic flow",
    "Complete a 15–20 minute Rogers-style listening session and self-supervise against the transcript",
  ],
  footerEn: "Friendly reminder: start daily practice with listening and empathy, and respect the privacy and wishes of whoever you talk to; use professional therapy techniques for your own growth and communication — never label friends and family with diagnoses.",
})


applyEnglish(KNIFE30, [
  "Stage 1: Safety & Grip Basics",
  "Stage 2: Half-Spin & Distance Calibration",
  "Stage 3: Full Rotation & Accuracy",
  "Stage 4: Rhythm Control & Review",
], [
  "Inspect the target, backdrop and practice area — make sure no one is in the way, nothing breakable is behind it, and mark a safe throwing zone",
  "Learn your knife and grip: practise a light, consistent pinch grip on the handle (or blade) — the same every time, never a death grip",
  "Practise slow, smooth arm swings and follow-through without a knife, building a relaxed shoulder–elbow–wrist throwing path (10 reps × 3 sets)",
  "Throw from very close range (about 1.5–2 m), focusing on a consistent release point rather than spin or power",
  "Keep throwing slowly from 1.5–2 m, 10 throws per set; check that your grip, stance and release point stay the same each time",
  "Stage 1 review: watch 10 throws, note which one had the least consistent grip or release, and correct it",
  "Learn to read the knife's entry angle in a half-spin throw: pick a distance between 2.5–3.5 m, throw 10 knives and watch which way the handle points",
  "Distance calibration: handle high means step half a step forward (too close / early release); handle low means step half a step back; 10–15 throws per set at the same distance",
  "Stay at about 2.5 m practising half-spin throws with a light grip and smooth follow-through, 10–15 throws per set",
  "Fine-tune your stance around 2.8–3 m, moving half a step forward or back to find the half-spin distance where the tip enters the target cleanly",
  "Keep the same distance, 10–15 throws per set, changing only one variable (stance or release timing) at a time",
  "Test the far end of half-spin range around 3.2–3.5 m; record your hit rate and handle angle",
  "Return to your most consistent half-spin distance for 10 throws × 3 sets; aim for 80% or more on target",
  "Stage 2 review: write down your best distance and the signals for too close / too far, then choose your starting distance for Stage 3",
  "Start linking into a full rotation: try 10–15 throws from about 3.5–4 m and feel the full-spin rhythm",
  "Adjust your full-spin distance to your knife length and release speed (usually 3.5–4.5 m) until the blade enters cleanly",
  "Practise full-rotation throws keeping your core steady and your shoulder and elbow moving naturally, 10 throws per set",
  "At the same distance, shrink the target from the whole board to an area of about 30 cm",
  "Practise full-spin throws and record where the knife lands; identify whether you mostly miss left, right or high",
  "Shrink the target to a bullseye area of about 20 cm; 10 throws × 3 sets with the same motion every time",
  "Shrink to a 15 cm bullseye; focus on grouping and a steady release, not power",
  "Stage 3 review: test 10 throws at the bullseye, count hits and note your most reliable full-spin distance",
  "Alternate sets: 10 throws at the bullseye, then rest and 10 throws focusing on release rhythm; record your hit rate",
  "Continue alternating sets; record daily hit rate and miss direction (left/right/high/low)",
  "Add rhythm changes: 10 slow throws + 10 normal-speed throws; see which rhythm is steadier",
  "Target your most common miss (e.g. if left, adjust stance or release direction) with 10 throws per set",
  "Do a timed 30-throw set, keeping the motion consistent and noting how it changes as you tire",
  "After a rest, do 20 rhythm-control throws, focusing on avoiding breakdown when tired",
  "Combined test: 10 bullseye throws + 10 rhythm-control throws; record overall hit rate and main deviation",
  "30-day summary: record your final hit rate, best distance and main miss, and set your goal for next month",
], {
  titleEn: "30-Day Knife Throwing Challenge",
  subtitleEn: "30-Day Knife Throwing Basics | From safe grip and half-spin distance to a full rotation and bullseye accuracy — 10–15 throws a day!",
  goalsEn: [
    "Build safe practice habits and a consistent light pinch grip",
    "Master half-spin distance calibration and reading the entry angle",
    "Hit the target consistently from full-rotation distance",
    "Shrink your grouping from the full target to a 15–20 cm bullseye",
    "Track and correct your main miss while keeping a steady rhythm",
  ],
  footerEn: "Friendly reminder: check the target and practice area before throwing and make sure no one is nearby; use a safe space and a secure target stand, never throw at people or animals; children must practise under adult supervision.",
})

export const PLAN_TEMPLATES: PlanTemplate[] = [BAKE30, PARKOUR30, CARD30, BADMINTON30, ROGERS30, KNIFE30]

export function getTemplate(key: string): PlanTemplate | null {
  return PLAN_TEMPLATES.find((x) => x.key === key) || null
}
