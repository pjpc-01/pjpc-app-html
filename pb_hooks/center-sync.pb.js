/// <reference path="../pb_data/types.d.ts" />
/**
 * 学生保存时自动回填 centerId —— 别再靠前端手动选。
 *
 * 背景：students 表有两个分行字段，center 存代码（"PU1" / "BATU14"），
 * centerId 存关联 id（centers.id）。前端经常只写 center 不写 centerId，
 * 于是分行报表、贡献榜按 centerId 过滤时就把这个学生漏掉
 * （2026-10 修过一次，11 月 Wong Zi Hong 又空了）。
 *
 * 规则：
 *   - 只在 centerId 为空时补，已有值不动（不覆盖人工指定）
 *   - 按 center 代码去 centers 表找 code，找不到就不动，不猜
 *
 * ⚠️ 2026-12-02：这个文件以前顶部写了 `function backfill()` 再在回调里调用，
 *    PB JSVM 每个回调是独立作用域，顶层函数取不到 → 每次保存都抛
 *    ReferenceError: backfill is not defined，回填从来没跑过（启动日志里一直有这行，
 *    但服务照样 active，所以没人发现）。逻辑必须在回调里各写一份。
 */

onRecordCreateRequest((e) => {
  try {
    const rec = e.record
    if (rec && !rec.getString("centerId")) {
      const code = String(rec.getString("center") || "").replace(/"/g, "").trim().toUpperCase()
      if (code) {
        const list = (e.app || $app).findRecordsByFilter("centers", 'code = "' + code + '"', "", 1, 0)
        if (list && list.length > 0) {
          rec.set("centerId", list[0].id)
        }
      }
    }
  } catch (err) {}
  e.next()
}, "students")

onRecordUpdateRequest((e) => {
  try {
    const rec = e.record
    if (rec && !rec.getString("centerId")) {
      const code = String(rec.getString("center") || "").replace(/"/g, "").trim().toUpperCase()
      if (code) {
        const list = (e.app || $app).findRecordsByFilter("centers", 'code = "' + code + '"', "", 1, 0)
        if (list && list.length > 0) {
          rec.set("centerId", list[0].id)
        }
      }
    }
  } catch (err) {}
  e.next()
}, "students")
