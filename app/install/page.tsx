/**
 * 家长安装页（公开，不需要登录；服务端组件，纯静态）。
 *
 * 为什么要有这一页：APK 一直挂在 GitHub Releases 上，但网站上没有任何入口，
 * 家长得自己去 GitHub 翻 tag 找文件。这里一个大按钮直连最新 APK，
 * 下面三步安装说明，链接直接丢家长群就行。
 *
 * 版本号从 lib/app-release.ts 取（和 /api/app-version 同一份），出新的 APK 只改那一个文件。
 */
import Image from 'next/image'
import { Download, CheckCircle2, Smartphone, ShieldCheck, MessageCircleQuestion } from 'lucide-react'
import { APK_URL, RELEASE_URL, LATEST_VERSION_NAME } from '@/lib/app-release'

export const metadata = {
  title: '安装 温馨小屋 App',
  description: 'Android 安装包下载与安装说明',
}

const STEPS = [
  '点上面的按钮下载，下完点通知栏或文件里的 app-release.apk。',
  '如果跳出「不允许安装未知来源应用」，点设置 → 打开「允许来自此来源」，再返回继续装。',
  '装好后打开，用系统给的那个账号密码登录即可（也可以用学生卡刷卡）。',
]

export default function InstallPage() {
  return (
    <div className="min-h-screen bg-gradient-to-br from-amber-50 via-white to-orange-50">
      <div className="mx-auto w-full max-w-md px-5 py-10">
        <div className="text-center">
          <Image
            src="/logo.png"
            alt="PJPC"
            width={96}
            height={96}
            className="mx-auto h-24 w-24 rounded-2xl object-contain shadow-lg"
            priority
          />
          <h1 className="mt-5 text-2xl font-bold text-gray-900">安装 温馨小屋 App</h1>
          <p className="mt-1 text-sm text-gray-500">Install the PJPC App · Android</p>
        </div>

        <a
          href={APK_URL}
          className="mt-8 flex w-full items-center justify-center gap-2 rounded-2xl bg-amber-600 px-6 py-4 text-lg font-semibold text-white shadow-lg shadow-amber-600/20 transition hover:bg-amber-700 active:scale-[0.99]"
        >
          <Download className="h-5 w-5" />
          下载安装 App
        </a>
        <p className="mt-2 text-center text-xs text-gray-500">
          版本 v{LATEST_VERSION_NAME} · 约 8 MB · 安卓手机
        </p>

        <div className="mt-6 flex flex-col items-center">
          <div className="rounded-2xl border border-gray-200 bg-white p-3">
            <img src="/install-qr.svg" alt="扫码打开安装页" className="h-28 w-28" />
          </div>
          <p className="mt-2 text-[11px] text-gray-400">用另一台手机扫码打开这一页</p>
        </div>

        <div className="mt-8 rounded-2xl border border-amber-200 bg-white p-5">
          <h2 className="flex items-center gap-2 text-sm font-semibold text-gray-900">
            <Smartphone className="h-4 w-4 text-amber-600" />
            手机上怎么装（三步）
          </h2>
          <ol className="mt-3 space-y-3 text-sm text-gray-700">
            {STEPS.map((s, i) => (
              <li key={i} className="flex gap-2">
                <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-amber-100 text-xs font-bold text-amber-700">
                  {i + 1}
                </span>
                <span>{s}</span>
              </li>
            ))}
          </ol>
        </div>

        <div className="mt-4 space-y-2 rounded-2xl border border-gray-200 bg-white/70 p-4 text-xs text-gray-600">
          <p className="flex items-start gap-2">
            <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600" />
            iPhone / iPad 暂时不支持，直接用手机浏览器打开 pjpcapp.com 也能用（可以「添加到主屏幕」，不用装 App）。
          </p>
          <p className="flex items-start gap-2">
            <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600" />
            以后 App 有新版本会自己在里面提示更新，不用再回来这一页。
          </p>
          <p className="flex items-start gap-2">
            <MessageCircleQuestion className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600" />
            装不上就把这一页的截图发给老师，我们远程看。
          </p>
        </div>

        <p className="mt-8 text-center text-[11px] text-gray-400">
          找不到旧版本？<a className="underline" href={RELEASE_URL}>所有版本列表</a>
        </p>
      </div>
    </div>
  )
}
