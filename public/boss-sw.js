/*
 * Restroid Boss — kabuk önbelleği.
 *  - /_next/static ve sabit görseller: önce cihazdan (dosya adları sürümlü, hiç değişmez).
 *  - /boss-m sayfa iskeleti: önce cihazdan göster, arkada tazele (bir sonraki açılışta yenisi gelir).
 *  - /panel-api (veri) ve sayfa içi geçiş istekleri: dokunulmaz; veri tazeliği boss-page-cache'in işi.
 */
const VERSION = 'v1'
const STATIC_CACHE = 'boss-static-' + VERSION
const PAGE_CACHE = 'boss-pages-' + VERSION

self.addEventListener('install', () => self.skipWaiting())

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const names = await caches.keys()
      await Promise.all(
        names.filter((n) => n.startsWith('boss-') && n !== STATIC_CACHE && n !== PAGE_CACHE).map((n) => caches.delete(n)),
      )
      await self.clients.claim()
    })(),
  )
})

function isStaticAsset(url) {
  return (
    url.pathname.startsWith('/_next/static/') ||
    url.pathname.startsWith('/boss-assets/') ||
    /\.(?:png|svg|jpg|jpeg|webp|woff2?)$/.test(url.pathname)
  )
}

async function cacheFirst(request) {
  const cache = await caches.open(STATIC_CACHE)
  const hit = await cache.match(request)
  if (hit) return hit
  const res = await fetch(request)
  if (res.ok && res.type === 'basic') cache.put(request, res.clone()).catch(() => {})
  return res
}

async function staleWhileRevalidate(event, url) {
  const cache = await caches.open(PAGE_CACHE)
  // Sayfa iskeleti sorgu parametresinden bağımsızdır (?k=satis vb. istemcide okunur).
  const key = url.origin + url.pathname
  const hit = await cache.match(key)
  const refresh = fetch(event.request)
    .then((res) => {
      if (res.ok && res.type === 'basic' && !res.redirected) cache.put(key, res.clone()).catch(() => {})
      return res
    })
    .catch(() => null)
  if (hit) {
    event.waitUntil(refresh)
    return hit
  }
  const res = await refresh
  return res || Response.error()
}

self.addEventListener('fetch', (event) => {
  const req = event.request
  if (req.method !== 'GET') return
  const url = new URL(req.url)
  if (url.origin !== self.location.origin) return
  if (url.pathname.startsWith('/panel-api')) return
  if (isStaticAsset(url)) {
    event.respondWith(cacheFirst(req))
    return
  }
  if (req.mode === 'navigate' && url.pathname.startsWith('/boss-m')) {
    event.respondWith(staleWhileRevalidate(event, url))
  }
})
