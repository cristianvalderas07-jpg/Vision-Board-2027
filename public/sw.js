// OURS service worker.
// 1. Minimal offline shell: network-first for pages and icons, cache-first for hashed build files.
//    Data always comes live from Supabase: nothing private is cached here.
// 2. Push: shows a notification for every push message (iOS revokes permission for pushes that
//    show nothing), with safe fallbacks for missing or malformed payloads.
// 3. Notification taps: open or focus OURS at an internal page, never at another site.
// Permission requests and push subscriptions live in the app (Phase 1, stage 5), not here.

const CACHE = 'ours-shell-v3'
// caches this file owns: older versions of them are removed on activate; anything else is left alone
const OWN_CACHE = /^(ours-shell-|vb27-shell-)/

const ICON = '/icons/icon-192.png?v=2'
const FALLBACK = { title: 'OURS', body: 'You have something new in OURS.' }
const LIMITS = { title: 80, body: 240, tag: 64 }

self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', (e) => e.waitUntil(
  caches.keys()
    .then((ks) => Promise.all(ks.filter((k) => k !== CACHE && OWN_CACHE.test(k)).map((k) => caches.delete(k))))
    .then(() => self.clients.claim())
))

// ---------------------------------------------------------------- offline shell
const keep = (key, r) => {
  // only good, same-origin answers are worth keeping for offline use
  if (r && r.ok && r.type === 'basic') { const c = r.clone(); caches.open(CACHE).then((x) => x.put(key, c)) }
  return r
}
// the offline shell must be the app's HTML page, never another file someone opened directly (/sw.js, an icon)
const isPage = (r) => !!(r && r.headers && /text\/html/i.test(r.headers.get('content-type') || ''))

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url)
  if (e.request.method !== 'GET' || url.origin !== self.location.origin) return
  if (e.request.mode === 'navigate') {
    e.respondWith(fetch(e.request).then((r) => (isPage(r) ? keep('/', r) : r)).catch(() => caches.match('/')))
    return
  }
  // hashed build files never change under the same name: cache first
  if (url.pathname.startsWith('/assets/')) {
    e.respondWith(caches.match(e.request).then((hit) => hit || fetch(e.request).then((r) => keep(e.request, r))))
    return
  }
  // icons keep their names when the logo changes: network first, cache only as an offline fallback
  if (url.pathname.startsWith('/icons/')) {
    e.respondWith(fetch(e.request).then((r) => keep(e.request, r)).catch(() => caches.match(e.request)))
  }
})

// ---------------------------------------------------------------- push
const text = (v, max) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '')

/**
 * A destination inside OURS, as a path ("/future/letters/…"), or "/" when the value is missing,
 * unreadable, or points anywhere else (another site, javascript:, data:, //host, …).
 */
function internalPath(raw) {
  if (typeof raw !== 'string' || !raw.trim()) return '/'
  try {
    const scope = new URL(self.registration.scope)
    const u = new URL(raw.trim(), scope)
    if (u.origin !== scope.origin || !u.pathname.startsWith(scope.pathname)) return '/'
    return u.pathname + u.search + u.hash
  } catch {
    return '/'
  }
}

/** Reads the push payload without ever throwing. Accepts { title, body, url, tag } and the
 *  Declarative Web Push shape { web_push: 8030, notification: { title, body, navigate, tag } }. */
function readPush(data) {
  let p = null
  if (data) {
    try { p = data.json() } catch {
      try { p = JSON.parse(data.text()) } catch { p = null }
    }
  }
  if (!p || typeof p !== 'object' || Array.isArray(p)) p = {}
  const n = p.notification && typeof p.notification === 'object' && !Array.isArray(p.notification) ? p.notification : p
  const title = text(n.title, LIMITS.title) || FALLBACK.title
  const body = text(n.body, LIMITS.body) || FALLBACK.body
  const url = internalPath(n.navigate ?? n.url ?? p.url)
  const tag = text(n.tag ?? p.tag, LIMITS.tag)
  const badge = Number.isInteger(p.badge ?? n.app_badge) && (p.badge ?? n.app_badge) >= 0 ? (p.badge ?? n.app_badge) : null
  return { title, body, url, tag, badge }
}

self.addEventListener('push', (e) => {
  const m = readPush(e.data)
  const options = { body: m.body, icon: ICON, data: { url: m.url } }
  if (m.tag) options.tag = m.tag
  const show = self.registration.showNotification(m.title, options)
    // if the rich notification can't be shown, still show something: a push must never stay invisible
    .catch(() => self.registration.showNotification(FALLBACK.title, { body: FALLBACK.body, icon: ICON, data: { url: '/' } }))
  const badge = m.badge !== null && self.navigator && 'setAppBadge' in self.navigator
    ? self.navigator.setAppBadge(m.badge).catch(() => {})
    : Promise.resolve()
  e.waitUntil(Promise.all([show, badge]))
})

// ---------------------------------------------------------------- notification taps
self.addEventListener('notificationclick', (e) => {
  e.notification.close()
  const path = internalPath(e.notification.data && e.notification.data.url)
  const target = new URL(path, self.registration.scope).href
  e.waitUntil((async () => {
    const wins = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
    const ours = wins.filter((c) => { try { return new URL(c.url).origin === self.location.origin } catch { return false } })
    const win = ours.find((c) => c.focused) || ours[0]
    if (win) {
      try {
        const focused = await win.focus()
        if (focused.url !== target && 'navigate' in focused) await focused.navigate(target)
        return
      } catch {
        // a window that can't be focused or navigated: fall through and open a new one
      }
    }
    if (self.clients.openWindow) await self.clients.openWindow(target)
  })())
})
