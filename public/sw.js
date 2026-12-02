/**
 * PJPC PWA service worker —— 只做两件事：
 *  1) 让浏览器认定「可安装」（Chrome 要求有 fetch 处理器 + manifest）
 *  2) 断网时给一个壳，不要把白屏丢给用户
 *
 * 刻意不做：不预缓存页面、不缓存 /api/*、不做后台同步。
 * 这系统页面天天改，缓存旧页面比断网更麻烦。
 *
 * ⚠️ 2026-12-02：以前图片用「缓存优先」且 CACHE 一直叫 v1 ——
 * 换了 LOGO 以后，所有访问过的设备（包括已装的 PWA）永远拿缓存里的旧图，
 * 服务器上的文件明明换了，看起来还是旧的。教训：图片不能长期钉死。
 * 现在改成 stale-while-revalidate：先用缓存立刻显示，同时后台拉新版写回缓存，
 * 下次打开就是新的。真要大改（换整套图）就 bump CACHE 版本号强制清。
 */
const CACHE = 'pjpc-shell-v2'
const OFFLINE = '/offline.html'

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE).then((c) => c.addAll([OFFLINE, '/icon-192.png'])).then(() => self.skipWaiting())
  )
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  )
})

self.addEventListener('fetch', (event) => {
  const req = event.request
  if (req.method !== 'GET') return

  const url = new URL(req.url)
  if (url.origin !== self.location.origin) return
  // 接口、鉴权、构建产物一律走网络，绝不缓存（/logo.png 这类图片不在此列）
  if (url.pathname.startsWith('/api/') || url.pathname.startsWith('/_next/')) return

  // 页面：网络优先，断网才回离线壳
  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req).catch(() => caches.match(OFFLINE).then((r) => r || new Response('离线中', { status: 503 })))
    )
    return
  }

  // 静态图片/字体：先用缓存（快），同时后台刷新缓存（保证不是旧图）
  if (/\.(png|jpg|jpeg|webp|svg|ico|woff2?)$/.test(url.pathname)) {
    event.respondWith(
      caches.open(CACHE).then(async (cache) => {
        const hit = await cache.match(req)
        // 后台更新，不阻塞这次响应
        const network = fetch(req)
          .then((res) => {
            if (res && res.ok) cache.put(req, res.clone()).catch(() => {})
            return res
          })
          .catch(() => null)
        if (hit) {
          event.waitUntil(network.then(() => undefined))
          return hit
        }
        const res = await network
        return res || new Response('', { status: 504 })
      })
    )
  }
})
