/// <reference path="../pb_data/types.d.ts" />
/**
 * 年级守卫（2026-12-12）
 *
 * 背景：`students.grade` 是纯文本，历史上被导进过 `8` / `7` / `10` / `Y4` / 「中二」各种写法。
 * 后果不只是显示难看：课表 / 积分 / 报告都按 canonical 值（`Form 2`）匹配，
 * 库里存 `8` 的学生，中学课表永远是空的（2026-12-12 李凯文就是这个原因）。
 *
 * 规则（只管 students，新建 + 更新）：
 *   1. 认得出的乱值 → 就地改写成 canonical：`8`→`Form 2`、`7`→`Form 1`、`1`→`Standard 1`、
 *      `中二`→`Form 2`、`二年级`→`Standard 2`、`预备班`→`Peralihan`
 *   2. 认不出的非空值 → 400 拒掉，不允许写进库
 *   3. 空值放行（还有学生没填年级，别挡着编辑其他字段）
 *
 * ⚠️ pb_hooks 铁律：**顶层 function / const 取不到**（PB JSVM 每个回调独立作用域，
 *    取到就是 ReferenceError，见 center-sync.pb.js 踩过的坑）。映射逻辑在两个回调里各写一份。
 */

onRecordCreateRequest((e) => {
  try {
    const rec = e.record
    const raw = String(rec.getString('grade') || '').trim()
    if (raw !== '') {
      const canon = [
        'Peralihan',
        'Standard 1', 'Standard 2', 'Standard 3', 'Standard 4', 'Standard 5', 'Standard 6',
        'Form 1', 'Form 2', 'Form 3', 'Form 4', 'Form 5', 'Form 6',
        '明年新生',
      ]
      const zhNum = '一二三四五六'
      let fixed = null
      if (canon.indexOf(raw) !== -1) {
        fixed = raw
      } else {
        const key = raw.replace(/\s+/g, ' ').toUpperCase()
        let m = key.match(/^(FORM|TINGKATAN|F)\s*([1-6])$/)
        if (m) fixed = 'Form ' + m[2]
        if (fixed === null) {
          m = key.match(/^(STANDARD|STD|S)\s*([1-6])$/)
          if (m) fixed = 'Standard ' + m[2]
        }
        if (fixed === null) {
          m = raw.match(/^([一二三四五六])年级$/)
          if (m) fixed = 'Standard ' + (zhNum.indexOf(m[1]) + 1)
        }
        if (fixed === null) {
          m = raw.match(/^中([一二三四五六])$/)
          if (m) fixed = 'Form ' + (zhNum.indexOf(m[1]) + 1)
        }
        if (fixed === null) {
          m = key.match(/^(\d{1,2})$/)
          if (m) {
            const n = parseInt(m[1], 10)
            if (n >= 1 && n <= 6) fixed = 'Standard ' + n
            else if (n >= 7 && n <= 12) fixed = 'Form ' + (n - 6)
          }
        }
        if (fixed === null && (raw === '预备班' || raw === '中学预备班')) fixed = 'Peralihan'
        if (fixed === null && key === 'PERALIHAN') fixed = 'Peralihan'
        if (fixed === null && (raw === '明年新生' || key === 'UPCOMING' || key === 'NXT')) fixed = '明年新生'
      }
      if (fixed === null) {
        // 用 e.json 明确回 400 + 可读提示（badRequestError 会变成 200 空 body）
        e.json(400, {
          status: 400,
          message: '年级只能用：Peralihan / Standard 1-6 / Form 1-6 / 明年新生（收到：' + raw + '）',
          data: { grade: { code: 'invalid_grade', message: '「' + raw + '」不是有效的年级' } },
        })
        return
      }
      if (fixed !== raw) rec.set('grade', fixed)
    }
  } catch (err) {
    // 出错一律放行，绝不因为守卫把建档锁死
  }
  e.next()
}, 'students')

onRecordUpdateRequest((e) => {
  try {
    const rec = e.record
    const raw = String(rec.getString('grade') || '').trim()
    if (raw !== '') {
      const canon = [
        'Peralihan',
        'Standard 1', 'Standard 2', 'Standard 3', 'Standard 4', 'Standard 5', 'Standard 6',
        'Form 1', 'Form 2', 'Form 3', 'Form 4', 'Form 5', 'Form 6',
        '明年新生',
      ]
      const zhNum = '一二三四五六'
      let fixed = null
      if (canon.indexOf(raw) !== -1) {
        fixed = raw
      } else {
        const key = raw.replace(/\s+/g, ' ').toUpperCase()
        let m = key.match(/^(FORM|TINGKATAN|F)\s*([1-6])$/)
        if (m) fixed = 'Form ' + m[2]
        if (fixed === null) {
          m = key.match(/^(STANDARD|STD|S)\s*([1-6])$/)
          if (m) fixed = 'Standard ' + m[2]
        }
        if (fixed === null) {
          m = raw.match(/^([一二三四五六])年级$/)
          if (m) fixed = 'Standard ' + (zhNum.indexOf(m[1]) + 1)
        }
        if (fixed === null) {
          m = raw.match(/^中([一二三四五六])$/)
          if (m) fixed = 'Form ' + (zhNum.indexOf(m[1]) + 1)
        }
        if (fixed === null) {
          m = key.match(/^(\d{1,2})$/)
          if (m) {
            const n = parseInt(m[1], 10)
            if (n >= 1 && n <= 6) fixed = 'Standard ' + n
            else if (n >= 7 && n <= 12) fixed = 'Form ' + (n - 6)
          }
        }
        if (fixed === null && (raw === '预备班' || raw === '中学预备班')) fixed = 'Peralihan'
        if (fixed === null && key === 'PERALIHAN') fixed = 'Peralihan'
        if (fixed === null && (raw === '明年新生' || key === 'UPCOMING' || key === 'NXT')) fixed = '明年新生'
      }
      if (fixed === null) {
        // 用 e.json 明确回 400 + 可读提示（badRequestError 会变成 200 空 body）
        e.json(400, {
          status: 400,
          message: '年级只能用：Peralihan / Standard 1-6 / Form 1-6 / 明年新生（收到：' + raw + '）',
          data: { grade: { code: 'invalid_grade', message: '「' + raw + '」不是有效的年级' } },
        })
        return
      }
      if (fixed !== raw) rec.set('grade', fixed)
    }
  } catch (err) {
    // 出错一律放行
  }
  e.next()
}, 'students')
