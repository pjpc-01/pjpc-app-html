/**
 * 学习计划模板（2026-12-11）
 *
 * 老板发的「30 天烘焙打勾计划」PDF 原样搬进来：四周 + 最后两天成果展示，共 30 天，
 * 末尾那 5 条「一个月最终目标」放在 goals 里，页面上单独一块显示。
 *
 * 以后要加新模板（钢琴 30 天、阅读 21 天…）就照这个结构再加一条，页面不用改。
 */

export type PlanItem = { d: number; week: string; task: string }
export type PlanTemplate = {
  key: string
  title: string
  subtitle?: string
  items: PlanItem[]
  goals?: string[]
  footer?: string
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

export const PLAN_TEMPLATES: PlanTemplate[] = [BAKE30]

export function getTemplate(key: string): PlanTemplate | null {
  return PLAN_TEMPLATES.find((x) => x.key === key) || null
}
