/** @type {import('next').NextConfig} */
const isStaticExport = process.env.NODE_ENV === 'production' && process.env.STATIC_EXPORT === 'true'

const nextConfig = {
  ...(isStaticExport && {
    output: 'export',
    trailingSlash: true,
    skipTrailingSlashRedirect: true,
    distDir: 'out',
  }),

  // lint 重新进构建（2026-12-03）：原来这里 ignoreDuringBuilds: true，等于全站没 lint。
  // 现在有了 eslint.config.mjs，存量风格问题一律 warn 不拦，error 真会挡 —— 当前 0 error。
  eslint: {
    ignoreDuringBuilds: false,
  },
  // 生产构建把 console.log/info/debug 全剥掉（331 处存量，不改代码也能保证线上不刷控制台）。
  // error / warn 保留：排障还要看。
  compiler:
    process.env.NODE_ENV === 'production'
      ? { removeConsole: { exclude: ['error', 'warn'] } }
      : undefined,
  // TS 错误现在清零了，构建时真的检查类型（2026-11-01 起不再跳过）
  images: {
    unoptimized: true,
    domains: ['localhost', '127.0.0.1', 'pjpc.tplinkdns.com'],
  },
  devIndicators: {
    position: 'bottom-right',
  },
  onDemandEntries: {
    maxInactiveAge: 25 * 1000,
    pagesBufferLength: 2,
  },

  // WSL2 file watching is unreliable with inotify — use polling to avoid phantom change events
  // that cause constant recompilation and Fast Refresh flicker.

  // Exclude pb_data, .next, node_modules from file watching
  webpack: (config, { dev }) => {
    if (dev) {
      config.watchOptions = {
        poll: 1000,           // poll every 1s instead of inotify (fixes WSL phantom changes)
        aggregateTimeout: 300, // debounce 300ms before recompile
        ignored: [
          '**/pb_data/**',
          '**/node_modules/**',
          '**/.git/**',
          '**/.next/**',
        ],
      }
    }
    return config
  },

  // Proxy handled by app/api/pocketbase-proxy/[...path]/route.ts with admin auth

  serverExternalPackages: ['googleapis', 'playwright'],

  experimental: {
    instrumentationHook: true,
  },
}

export default nextConfig
