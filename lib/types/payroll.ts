/**
 * 薪资结构类型 —— 2026-12-03（P1-5：钱的部分）
 *
 * 为什么值得单独定义：`structure.epf_rate` 写成 `structure.epfRate` 时 TS 不报错、
 * 运行时是 undefined、`gross * undefined` = NaN、扣款变 0 —— 而薪资单照常打印出来。
 * 这类错只有在发完工资、老师来问的时候才会发现。
 *
 * 字段名以库里的 `salary_structures` 集合为准（snake_case，PB 原始字段）。
 */

/** 津贴 / 奖金明细行 */
export type SalaryItem = {
  name?: string
  amount?: number
  /** 是否计入应税收入（PCB 用） */
  taxable?: boolean
  [key: string]: unknown
}

/** 薪资结构（salary_structures 一条记录） */
export type SalaryStructure = {
  id?: string
  teacher_id?: string
  /** monthly = 月薪（法定扣款按月薪算，与排班无关）；hourly = 时薪（按工时算） */
  salary_type?: 'monthly' | 'hourly' | (string & {})
  base_salary?: number
  hourly_rate?: number
  overtime_rate?: number

  /** 员工 EPF 费率（0.11 = 11%）；雇主另算 */
  epf_rate?: number
  epf_employer_rate?: number
  /** 这些是「固定费率」配置；实际 SOCSO / EIS 走 lib/perkeso-rates.ts 的分级表 */
  socso_rate?: number
  socso_employer_rate?: number
  eis_rate?: number
  eis_employer_rate?: number

  /** PCB（按月预扣税）：勾了才扣 */
  pcb_enabled?: boolean
  pcb_amount?: number
  pcb_rate?: number
  tax_rate?: number

  allowance_items?: SalaryItem[]
  bonus_items?: SalaryItem[]
  allowances?: SalaryItem[]

  effective_date?: string
  end_date?: string
  status?: string
  notes?: string
  [key: string]: unknown
}

/** 一条薪资记录（teacher_salary_records） */
export type SalaryRecord = {
  id?: string
  teacher_id?: string
  teacher_name?: string
  period?: string
  salary_type?: string
  gross_salary?: number
  net_salary?: number
  total_deductions?: number
  epf_employee?: number
  epf_employer?: number
  socso_employee?: number
  socso_employer?: number
  eis_employee?: number
  eis_employer?: number
  pcb?: number
  status?: string
  [key: string]: unknown
}
