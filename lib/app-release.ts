/**
 * App 版本与下载地址的唯一来源。
 *
 * 出新的 APK 只改这里（版本号 + versionCode），
 * /api/app-version（App 内更新握手）和 /install（家长安装页）都从这里读，
 * 不会出现「接口说 0.2.4、安装页还挂着 0.2.3」这种事。
 */

export const LATEST_VERSION_CODE = 9
export const LATEST_VERSION_NAME = '0.2.7'

/**
 * 低于这个 versionCode 就强制更新（整屏拦住）。
 * 2026-12-13 从 1 改成 6：以前写 1，7 < 1 永远不成立 → 强制更新整条链路空转。
 * 故意不跟 LATEST 同步写 7，留一个版本缓冲，别把自己手机也一刀切锁死。
 */
export const MIN_SUPPORTED_VERSION_CODE = 6

const REPO_RELEASES = 'https://github.com/pjpc-01/pjpc-app-html/releases'

export const APK_URL = `${REPO_RELEASES}/download/v${LATEST_VERSION_NAME}/app-release.apk`
export const RELEASE_URL = `${REPO_RELEASES}/latest`

/** 当前版本的更新说明（App 更新弹窗显示；出新版时一起改这里） */
export const RELEASE_NOTES = [
  '桌面图标未读数字（支持数字角标的 launcher 会显示）',
  '网页 / iOS 主屏幕 PWA 支持 Web Push 通知与图标未读数字',
  '其他修正',
].join('\n')
