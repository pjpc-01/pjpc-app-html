/**
 * 兼容层 —— 2026-12-03 结构整改后只剩转发
 *
 * 原来这是 574 行的「类型目录」：21 个 interface，其中 16 个全仓 0 处引用；
 * 而 Student / Teacher / Invoice / Payment / TeacherSalary* 又与
 * `lib/pocketbase-students.ts`、`lib/pocketbase-teachers.ts`、`lib/types/finance.ts`、
 * `lib/types/payroll.ts` **各自定义了一份**。同一个概念两份定义、字段名一边改一边不改，
 * 就会出现「页面显示 100、库里是 80」这种要查很久的账差。
 *
 * 现在定义只在 lib/types/* 与各集合模块里各一处，这里只做旧路径转发。
 * 实际还有引用的只有下面 5 个（其余已删；要用时从 lib/types/* 直接引）。
 */

export type {
  /** 收据 */
  Receipt,
  /** 发票（映射后形态，旧名 Invoice） */
  InvoiceRecord as Invoice,
} from './types/finance'

export type {
  /** 薪资结构（旧名） */
  SalaryStructure as TeacherSalaryStructure,
  /** 薪资记录（旧名） */
  SalaryRecord as TeacherSalaryRecord,
  TeacherPerformanceEvaluation,
} from './types/payroll'
