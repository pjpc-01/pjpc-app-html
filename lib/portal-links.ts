/**
 * 外部链接集中放这里，别散在页面里。
 *
 * SCHOOL_RESULT：中学（SMK Puchong Utama 1）学期末成绩单查询。
 * 2026-12-08 老板说换了新站 —— 旧的不是这个。将来再换只改这一行，然后重新 build。
 */
export const SCHOOL_RESULT_SITE = {
  url: "https://slip-pumases.vercel.app/",
  school: "SMK Puchong Utama (1)",
  title: "中学成绩单查询",
  /** 站上要求：先选年级 → 选班级 → IC 后 4 位 + 名字连续 4 个字母 */
  steps: [
    "Tingkatan（年级）", 
    "Kelas（班级）",
    "IC 后 4 位 + 名字里连续 4 个字母",
  ],
} as const
