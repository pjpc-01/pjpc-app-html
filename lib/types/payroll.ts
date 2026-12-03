/**
 * 薪资 / 绩效 / 薪资结构 —— 单一来源（2026-12-03 结构整改）
 *
 * 以前这些类型定义在 `lib/pocketbase-schema.ts`（574 行的「类型目录」）里，
 * 而 `app/api/salary/auto-generate` 又用 `structure: any` 走同一批字段 ——
 * 同一个概念两份定义，字段名一边改一边不改就会静默算错钱。
 * 现在只在这里定义一次，`lib/pocketbase-schema.ts` 只做转发。
 *
 * 字段名以库里 `teacher_salary_structures` / `teacher_salary_records` /
 * `teacher_performance_evaluations` 三张表为准（snake_case，PB 原始字段）。
 * 一律可选：PB 记录字段可能缺失（老数据），当作必然存在就会算出 NaN。
 */

/** 津贴 / 奖金明细行 */
export type SalaryItem = {
  name?: string
  amount?: number
  /** 是否计入应税收入（PCB 用）。默认应税：判断要写 `!== false` */
  taxable?: boolean
  [key: string]: unknown
}

/** 薪资结构（teacher_salary_structures 一条记录） */
export type SalaryStructure = {
  id?: string
  teacher_id?: string
  /** monthly = 月薪（法定扣款按月薪算，与排班无关）；hourly = 时薪（按工时算）；commission = 佣金 */
  salary_type?: 'monthly' | 'hourly' | 'commission' | (string & {})
  base_salary?: number
  hourly_rate?: number
  overtime_rate?: number

  /** 员工 EPF 费率（0.11 = 11%）；雇主另算 */
  epf_rate?: number
  epf_employer?: number
  epf_employer_rate?: number
  /** 固定费率配置；实际 SOCSO / EIS 走 lib/perkeso-rates.ts 的分级表 */
  socso_rate?: number
  socso_employer?: number
  socso_employer_rate?: number
  eis_rate?: number
  eis_employer?: number
  eis_employer_rate?: number

  /** PCB（按月预扣税）：勾了才扣 */
  pcb_enabled?: boolean
  pcb_amount?: number
  pcb_rate?: number
  tax_rate?: number
  /** 勾了就不扣任何法定扣款（实习 / 兼职常用） */
  no_statutory?: boolean

  /** 津贴 / 奖金 */
  allowances?: number | SalaryItem[]
  allowance_items?: SalaryItem[]
  allowance_travel?: number
  bonus_items?: SalaryItem[]
  custom_bonuses?: SalaryItem[]

  effective_date?: string
  end_date?: string
  status?: 'active' | 'inactive' | (string & {})
  notes?: string
  created?: string
  updated?: string
  [key: string]: unknown
}

/** 一条薪资记录（teacher_salary_records） */
export type SalaryRecord = {
  id?: string
  teacher_id?: string
  teacher_name?: string
  /** 账期 YYYY-MM */
  salary_period?: string
  period?: string
  year?: number
  month?: number
  salary_type?: string

  base_salary?: number
  hours_worked?: number
  overtime_hours?: number
  overtime_pay?: number
  allowances?: number
  bonus?: number
  commission?: number
  gross_salary?: number
  net_salary?: number
  total_deductions?: number

  epf_deduction?: number
  epf_employee?: number
  epf_employer?: number
  socso_deduction?: number
  socso_employee?: number
  socso_employer?: number
  eis_deduction?: number
  eis_employee?: number
  eis_employer?: number
  tax_deduction?: number
  pcb?: number
  other_deductions?: number

  status?: 'draft' | 'approved' | 'paid' | (string & {})
  payment_date?: string
  payment_method?: string
  bank_reference?: string
  created_by?: string
  notes?: string
  created?: string
  updated?: string
  [key: string]: unknown
}

/** 教师绩效评估（teacher_performance_evaluations） */
export type TeacherPerformanceEvaluation = {
  id?: string
  teacher_id?: string
  evaluation_period?: string
  year?: number
  quarter?: number
  evaluator_id?: string
  teaching_quality?: number
  student_satisfaction?: number
  attendance_score?: number
  punctuality_score?: number
  teamwork_score?: number
  communication_score?: number
  overall_score?: number
  strengths?: string[]
  areas_for_improvement?: string[]
  goals_next_period?: string[]
  recommendations?: string[]
  status?: 'draft' | 'submitted' | 'reviewed' | 'approved' | (string & {})
  evaluation_date?: string
  notes?: string
  created?: string
  updated?: string
  [key: string]: unknown
}

/** 兼容旧名（原 lib/pocketbase-schema.ts 的导出名） */
export type TeacherSalaryStructure = SalaryStructure
export type TeacherSalaryRecord = SalaryRecord
