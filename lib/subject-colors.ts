/**
 * 科目配色 —— 科表格子颜色只此一份（2026-12-12）
 *
 * 老板要「家长端/学生端的时间表跟后台全屏预览一模一样」，
 * 所以配色必须共用；以前 CourseScheduling 里自己写了一份，预览又拿它传进来。
 */

export const SUBJECT_COLORS: Record<string, string> = {
  华文: 'bg-red-50 border-red-200 text-red-700',
  国文: 'bg-orange-50 border-orange-200 text-orange-700',
  英文: 'bg-blue-50 border-blue-200 text-blue-700',
  数学: 'bg-green-50 border-green-200 text-green-700',
  科学: 'bg-cyan-50 border-cyan-200 text-cyan-700',
  历史: 'bg-amber-50 border-amber-200 text-amber-700',
  地理: 'bg-emerald-50 border-emerald-200 text-emerald-700',
  道德: 'bg-purple-50 border-purple-200 text-purple-700',
  美术: 'bg-pink-50 border-pink-200 text-pink-700',
  音乐: 'bg-indigo-50 border-indigo-200 text-indigo-700',
  体育: 'bg-lime-50 border-lime-200 text-lime-700',
}

/** 中学课名用的是缩写/英文（Form 2 SC、Form 1 BM…），给它们也配上同一套颜色 */
const SUBJECT_ALIASES: Record<string, keyof typeof SUBJECT_COLORS> = {
  SC: '科学',
  SCIENCE: '科学',
  BC: '华文',
  'BAHASA CINA': '华文',
  BM: '国文',
  'BAHASA MELAYU': '国文',
  BI: '英文',
  ENG: '英文',
  ENGLISH: '英文',
  MATH: '数学',
  MATHS: '数学',
  MATHEMATICS: '数学',
  SEJ: '历史',
  SEJARAH: '历史',
  HISTORY: '历史',
  GEO: '地理',
  GEOGRAFI: '地理',
  GEOGRAPHY: '地理',
  PM: '道德',
  'PENDIDIKAN MORAL': '道德',
  MORAL: '道德',
  SENI: '美术',
  ART: '美术',
  MUZIK: '音乐',
  MUSIC: '音乐',
  PJ: '体育',
  'PENDIDIKAN JASMANI': '体育',
  PE: '体育',
}

export function getSubjectColor(subject: string): string {
  const raw = String(subject || '').trim()
  if (SUBJECT_COLORS[raw]) return SUBJECT_COLORS[raw]
  const viaAlias = SUBJECT_ALIASES[raw.toUpperCase()]
  if (viaAlias) return SUBJECT_COLORS[viaAlias]
  return 'bg-gray-50 border-gray-200 text-gray-700'
}

/**
 * 从课名里抠出科目：后台课名形如「Form 2 华文」「Standard 3 数学」「中一 BM」。
 * 认不出来就整串当科目（照样有个灰底，不会没颜色）。
 */
export function subjectOfCourse(course: string): string {
  const raw = String(course || '').trim()
  const stripped = raw
    .replace(/^\s*(Form|Tingkatan)\s*\d+\s*/i, '')
    .replace(/^\s*Standard\s*\d+\s*/i, '')
    .replace(/^\s*中[一二三四五六]\s*/, '')
    .replace(/^\s*(预备班|Peralihan)\s*/i, '')
    .trim()
  return stripped || raw
}
