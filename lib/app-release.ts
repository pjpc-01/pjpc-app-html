/**
 * App 版本与下载地址的唯一来源。
 *
 * 出新的 APK 只改这里（版本号 + versionCode），
 * /api/app-version（App 内更新握手）和 /install（家长安装页）都从这里读，
 * 不会出现「接口说 0.2.4、安装页还挂着 0.2.3」这种事。
 */

export const LATEST_VERSION_CODE = 6
export const LATEST_VERSION_NAME = '0.2.4'

/** 低于这个 versionCode 就强制更新（整屏拦住） */
export const MIN_SUPPORTED_VERSION_CODE = 1

const REPO_RELEASES = 'https://github.com/pjpc-01/pjpc-app-html/releases'

export const APK_URL = `${REPO_RELEASES}/download/v${LATEST_VERSION_NAME}/app-release.apk`
export const RELEASE_URL = `${REPO_RELEASES}/latest`
