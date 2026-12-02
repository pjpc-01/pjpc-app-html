/**
 * PocketBase filter 安全工具。
 *
 * 为什么要这个文件：PB 的 filter 是一门查询语言，字符串值要用双引号包：
 *   student_id="abc123"
 * 如果值本身带双引号或反斜杠，条件就被改坏 —— 接口不报错，只是返回 0 条，
 * 表现成「数据明明在库里、页面就是没有」。这类 bug 极难查。
 *
 * 两条规矩：
 *   1. 值一律过 pbEsc()，别直接往引号里塞变量。
 *   2. 整个 filter 放进 URL 前一律过 pbFilterParam()（= encodeURIComponent），
 *      否则值里的 & 会把 query 截断、空格会 400。
 *
 * 反面例子（现在代码里还有）：
 *   filter=center="${encodeURIComponent(center)}"   ← 编码用错位置，值里有空格就永远不匹配
 * 正确写法：
 *   filter=${pbFilterParam(pbEq('center', center))}
 */

/** 转义字符串值：反斜杠和双引号，去掉换行/控制字符 */
export function pbEsc(value: unknown): string {
  return String(value ?? '')
    .replace(/\\/g, '\\\\')
    .replace(/"/g, '\\"')
    .replace(/[\r\n\t]/g, ' ')
}

/** 单条件：field="值"（已经转义，但还没 URL 编码） */
export function pbEq(field: string, value: unknown): string {
  return `${field}="${pbEsc(value)}"`
}

/** 把整个 filter 放进 URL 的 query（唯一正确的编码位置） */
export function pbFilterParam(filter: string): string {
  return encodeURIComponent(filter)
}

/** 单条件一步到位：直接塞进 URL 用 */
export function pbEqParam(field: string, value: unknown): string {
  return encodeURIComponent(pbEq(field, value))
}
