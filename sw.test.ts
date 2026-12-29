// The service worker (public/sw.js) run against stand-ins for the browser's registration, clients,
// caches and network. Real-device behaviour (iPhone) is not covered here; see the Stage 2 report.
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'fs'

const CODE = readFileSync(new URL('../public/sw.js', import.meta.url), 'utf8')
const ORIGIN = 'https://ours.test'

type Win = { url: string; focused?: boolean; navFails?: boolean }

function boot(opts: { wins?: Win[]; online?: boolean; showFails?: boolean; stores?: Map<string, Map<string, any>> } = {}) {
  const st = opts.stores ?? new Map<string, Map<string, any>>()
  const env = { shown: [] as { t: string; o: any }[], opened: [] as string[], focused: [] as string[], navigated: [] as string[], badges: [] as number[], fetches: 0, online: opts.online ?? true, st }
  const handlers: Record<string, (e: any) => void> = {}
  const keyOf = (req: any) => (typeof req === 'string' ? new URL(req, ORIGIN).href : req.url)
  const caches = {
    keys: async () => [...st.keys()],
    delete: async (k: string) => st.delete(k),
    open: async (k: string) => {
      if (!st.has(k)) st.set(k, new Map())
      const m = st.get(k)!
      return { put: async (req: any, r: any) => void m.set(keyOf(req), r) }
    },
    match: async (req: any) => {
      for (const m of st.values()) if (m.has(keyOf(req))) return { ...m.get(keyOf(req)), from: 'cache' }
      return undefined
    },
  }
  const fetch = async (req: any) => {
    env.fetches++
    if (!env.online) throw new TypeError('Failed to fetch')
    const u: string = req.url ?? req
    const status = u.includes('/broken') ? 500 : 200
    return { ok: status === 200, status, type: 'basic', from: 'network', clone() { return { ok: this.ok, status, type: 'basic' } } }
  }
  let failNext = !!opts.showFails
  const registration = {
    scope: ORIGIN + '/',
    showNotification: async (t: string, o: any) => {
      if (failNext) { failNext = false; throw new TypeError('bad options') }
      env.shown.push({ t, o })
    },
  }
  const mkWin = (w: Win) => ({
    url: w.url,
    focused: !!w.focused,
    async focus() { env.focused.push(w.url); return this },
    async navigate(u: string) { env.navigated.push(u); if (w.navFails) throw new TypeError('not controlled'); this.url = u; return this },
  })
  const clients = { matchAll: async () => (opts.wins ?? []).map(mkWin), openWindow: async (u: string) => void env.opened.push(u), claim: async () => {} }
  const self = { addEventListener: (t: string, f: any) => (handlers[t] = f), skipWaiting() {}, clients, registration, location: { origin: ORIGIN }, navigator: { setAppBadge: async (n: number) => void env.badges.push(n) } }
  new Function('self', 'caches', 'fetch', 'URL', CODE)(self, caches, fetch, URL)
  return { env, handlers }
}

async function push(raw: string | undefined, opts = {}) {
  const b = boot(opts)
  let p: Promise<unknown> | undefined
  const data = raw === undefined ? null : { json: () => JSON.parse(raw), text: () => raw }
  b.handlers.push({ data, waitUntil: (x: Promise<unknown>) => (p = x) })
  await p
  return b.env
}

async function click(url: unknown, wins: Win[]) {
  const b = boot({ wins })
  let p: Promise<unknown> | undefined
  let closed = false
  b.handlers.notificationclick({ notification: { data: url === undefined ? undefined : { url }, close: () => (closed = true) }, waitUntil: (x: Promise<unknown>) => (p = x) })
  await p
  return { ...b.env, closed }
}

describe('push', () => {
  it('shows a valid payload with the OURS icon, its tag, an internal URL and the badge', async () => {
    const e = await push(JSON.stringify({ title: 'A letter is ready', body: 'Open it in OURS', url: '/future/letters/abc', tag: 'letter-abc', badge: 2 }))
    expect(e.shown).toEqual([{ t: 'A letter is ready', o: { body: 'Open it in OURS', icon: '/icons/icon-192.png?v=2', tag: 'letter-abc', data: { url: '/future/letters/abc' } } }])
    expect(e.badges).toEqual([2])
  })
  it('reads the Declarative Web Push shape', async () => {
    const e = await push(JSON.stringify({ web_push: 8030, notification: { title: 'Dinner tonight', body: 'in 1 h', navigate: ORIGIN + '/calendar?event=1' } }))
    expect(e.shown[0].t).toBe('Dinner tonight')
    expect(e.shown[0].o.data.url).toBe('/calendar?event=1')
  })
  it.each([undefined, '{not json', 'null', '[1,2]', '"text"', '42'])('always shows a notification, even for payload %s', async (raw) => {
    const e = await push(raw)
    expect(e.shown).toHaveLength(1)
    expect(e.shown[0].t).toBe('OURS')
    expect(e.shown[0].o.body).toBe('You have something new in OURS.')
    expect(e.shown[0].o.data.url).toBe('/')
  })
  it('falls back to defaults for missing or non-text title and body, and cuts long text', async () => {
    expect((await push(JSON.stringify({ title: 123, body: { x: 1 } }))).shown[0]).toMatchObject({ t: 'OURS', o: { body: 'You have something new in OURS.' } })
    const long = (await push(JSON.stringify({ title: 'x'.repeat(500), body: 'y'.repeat(2000), tag: 'z'.repeat(300) }))).shown[0]
    expect([long.t.length, long.o.body.length, long.o.tag.length]).toEqual([80, 240, 64])
  })
  it('never lets the payload choose the icon or add an image', async () => {
    const o = (await push(JSON.stringify({ title: 'Hi', body: 'B', icon: 'https://evil.test/x.png', image: 'https://evil.test/y.png' }))).shown[0].o
    expect(o.icon).toBe('/icons/icon-192.png?v=2')
    expect(o).not.toHaveProperty('image')
  })
  it.each(['https://evil.test/phish', '//evil.test/x', 'javascript:alert(1)', 'data:text/html,hi', 'http://ours.test/x', '   ', 42, null])('replaces the unsafe destination %s with "/"', async (url) => {
    expect((await push(JSON.stringify({ title: 'T', body: 'B', url }))).shown[0].o.data.url).toBe('/')
  })
  it('keeps an absolute OURS address as an internal path', async () => {
    expect((await push(JSON.stringify({ title: 'T', body: 'B', url: ORIGIN + '/future/letters/1#top' }))).shown[0].o.data.url).toBe('/future/letters/1#top')
  })
  it('still shows a plain notification when the first one fails', async () => {
    const e = await push(JSON.stringify({ title: 'T', body: 'B' }), { showFails: true })
    expect(e.shown).toHaveLength(1)
    expect(e.shown[0].t).toBe('OURS')
  })
})

describe('notification taps', () => {
  it('focuses an open OURS window and moves it to the destination', async () => {
    const e = await click('/future/letters/abc', [{ url: ORIGIN + '/calendar' }])
    expect(e.closed).toBe(true)
    expect(e.navigated).toEqual([ORIGIN + '/future/letters/abc'])
    expect(e.opened).toEqual([])
  })
  it('only focuses when the window is already on that page', async () => {
    const e = await click('/calendar', [{ url: ORIGIN + '/calendar', focused: true }])
    expect([e.focused.length, e.navigated.length, e.opened.length]).toEqual([1, 0, 0])
  })
  it('never uses another site\'s window', async () => {
    const e = await click('/memories', [{ url: 'https://other.test/', focused: true }, { url: ORIGIN + '/' }])
    expect(e.focused).toEqual([ORIGIN + '/'])
  })
  it('opens a new window when the open one cannot be navigated', async () => {
    expect((await click('/memories', [{ url: ORIGIN + '/', navFails: true }])).opened).toEqual([ORIGIN + '/memories'])
  })
  it('opens OURS at the destination when no window is open', async () => {
    expect((await click('/future/letters/abc', [])).opened).toEqual([ORIGIN + '/future/letters/abc'])
  })
  it.each(['https://evil.test/phish', undefined, 7])('opens OURS home for the destination %s', async (url) => {
    expect((await click(url, [])).opened).toEqual([ORIGIN + '/'])
  })
})

describe('offline shell and cache versions', () => {
  it('removes old OURS caches on activate and leaves the current and unrelated ones', async () => {
    const st = new Map([['ours-shell-v2', new Map()], ['vb27-shell-v1', new Map()], ['ours-shell-v3', new Map()], ['some-other-library', new Map()]])
    const b = boot({ stores: st })
    let w: Promise<unknown> | undefined
    b.handlers.activate({ waitUntil: (p: Promise<unknown>) => (w = p) })
    await w
    expect([...st.keys()].sort()).toEqual(['ours-shell-v3', 'some-other-library'])
  })
  const fetchVia = (h: Record<string, (e: any) => void>, url: string, mode = 'no-cors', method = 'GET') =>
    new Promise<any>((res) => {
      let handled = false
      h.fetch({ request: { url, mode, method }, respondWith: (p: Promise<any>) => { handled = true; p.then(res, () => res('rejected')) } })
      if (!handled) res('not handled')
    })
  const tick = () => new Promise((s) => setTimeout(s, 5))
  it('serves pages from the network, keeps only good ones for offline, and falls back offline', async () => {
    const b = boot()
    expect((await fetchVia(b.handlers, ORIGIN + '/vision/green', 'navigate')).from).toBe('network')
    await tick()
    const shell = b.env.st.get('ours-shell-v3')!.get(ORIGIN + '/')
    expect(shell).toBeTruthy()
    expect((await fetchVia(b.handlers, ORIGIN + '/broken', 'navigate')).status).toBe(500)
    await tick()
    expect(b.env.st.get('ours-shell-v3')!.get(ORIGIN + '/')).toBe(shell)
    b.env.online = false
    expect((await fetchVia(b.handlers, ORIGIN + '/future/letters', 'navigate')).from).toBe('cache')
  })
  it('keeps icons network-first with an offline copy, and hashed assets cache-first', async () => {
    const b = boot()
    await fetchVia(b.handlers, ORIGIN + '/icons/icon.svg?v=2')
    await fetchVia(b.handlers, ORIGIN + '/assets/index-1.js')
    await tick()
    const n = b.env.fetches
    expect((await fetchVia(b.handlers, ORIGIN + '/assets/index-1.js')).from).toBe('cache')
    expect(b.env.fetches).toBe(n)
    b.env.online = false
    expect((await fetchVia(b.handlers, ORIGIN + '/icons/icon.svg?v=2')).from).toBe('cache')
  })
  it('never intercepts other origins (Supabase) or non-GET requests', async () => {
    const b = boot()
    expect(await fetchVia(b.handlers, 'https://xyz.supabase.co/rest/v1/profiles')).toBe('not handled')
    expect(await fetchVia(b.handlers, ORIGIN + '/x', 'cors', 'POST')).toBe('not handled')
  })
})
