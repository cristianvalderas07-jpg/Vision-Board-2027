import type { DB } from './types'
import { allCardStates } from './bingo'
import { MONTHS_2027 } from './utils'

export interface WrappedItem {
  title: string
  path?: string
  date?: string
}
export interface WrappedSong {
  title: string
  artist: string | null
  artwork_url: string | null
  artwork_path: string | null
  kind: 'track' | 'album' | 'playlist' | 'artist' | 'other'
}
export interface WrappedMusic {
  sotm: Record<'blue' | 'green' | 'shared', (WrappedSong | null)[]> // 12 each
  albums: (WrappedSong & { who: string; rating: number | null; month: string })[]
  topArtists: { name: string; n: number }[]
  totalSaved: number
  moments: (WrappedSong & { memory: string })[]
}
export interface WrappedData {
  sample: boolean
  names: { blue: string; green: string }
  blueDone: WrappedItem[]
  greenDone: WrappedItem[]
  sharedDone: WrappedItem[]
  totalDone: number
  memories: number
  photos: number
  photoParts: { label: string; n: number }[]
  bucketDone: number
  bucketTotal: number
  bingoFull: number
  bingoLines: number
  bingoCards: number
  experiences: number
  months: number[] // 12 values: things completed in each month of 2027
  topMonth: { month: string; count: number } | null
  favourites: { path: string; caption: string | null; date: string }[]
  milestones: WrappedItem[]
  messages: { blue: string; green: string }
  music: WrappedMusic
}

const END = '2028-01-01'

/** Everything here comes straight from stored data — nothing is estimated or invented. */
export function computeWrapped(db: DB, setting: (k: string, f?: any) => any): WrappedData {
  const theme = (boardId: string) => db.boards.find((b) => b.id === boardId)?.theme
  const firstImg = (id: string) => db.objective_images.filter((i) => i.objective_id === id).sort((a, b) => a.position - b.position)[0]?.path
  const done = db.objectives
    .filter((o) => o.status === 'completed' && (!o.completed_at || o.completed_at < END))
    .sort((a, b) => (a.completed_at ?? '').localeCompare(b.completed_at ?? ''))
  const pick = (t: string) => done.filter((o) => theme(o.board_id) === t).map((o) => ({ title: o.title, path: firstImg(o.id), date: o.completed_at ?? undefined }))

  // activity per month of 2027: goals, bucket list, experiences
  const stamps = [
    ...done.map((o) => o.completed_at),
    ...db.bucket_list_items.filter((b) => b.done).map((b) => b.done_at),
    ...db.shared_experiences.filter((e) => e.done).map((e) => e.done_at),
    ...db.experience_logs.map((l) => l.month + '-15'),
  ].filter(Boolean) as string[]
  const months = MONTHS_2027.map((m) => stamps.filter((s) => s.startsWith(m)).length)
  const max = Math.max(...months)
  const topMonth = max > 0 ? { month: MONTHS_2027[months.indexOf(max)], count: max } : null

  const photoParts = [
    { label: 'goal inspiration', n: db.objective_images.length },
    { label: 'memory wall', n: db.memories.length },
    { label: 'home inspiration', n: db.home_inspiration.length },
    { label: 'timeline & milestones', n: db.timeline_events.reduce((s, e) => s + e.image_paths.length, 0) + db.relationship_milestones.reduce((s, e) => s + e.image_paths.length, 0) },
  ]
  const cards = allCardStates(db)
  const profile = (t: string) => db.profiles.find((p) => p.theme === t)?.display_name
  return {
    sample: false,
    names: { blue: profile('blue') ?? 'Cristian', green: profile('green') ?? 'Paige' },
    blueDone: pick('blue'),
    greenDone: pick('green'),
    sharedDone: pick('shared'),
    totalDone: done.length,
    memories: db.memories.length,
    photos: photoParts.reduce((s, p) => s + p.n, 0),
    photoParts: photoParts.filter((p) => p.n),
    bucketDone: db.bucket_list_items.filter((b) => b.done).length,
    bucketTotal: db.bucket_list_items.length,
    bingoFull: cards.filter((c) => c.full).length,
    bingoLines: cards.reduce((s, c) => s + c.lines.length, 0),
    bingoCards: cards.length,
    experiences: db.shared_experiences.filter((e) => e.done).length + db.experience_logs.length,
    months,
    topMonth,
    favourites: db.memories
      .filter((m) => m.in_wrapped)
      .sort((a, b) => a.memory_date.localeCompare(b.memory_date))
      .map((m) => ({ path: m.path, caption: m.caption, date: m.memory_date })),
    milestones: [
      ...db.timeline_events.filter((e) => e.status === 'completed' && e.event_date < END).map((e) => ({ title: e.title, date: e.event_date, path: e.image_paths[0] })),
      ...db.relationship_milestones.filter((m) => m.milestone_date >= '2027-01-01' && m.milestone_date < END).map((m) => ({ title: m.title, date: m.milestone_date, path: m.image_paths[0] })),
    ].sort((a, b) => a.date.localeCompare(b.date)),
    messages: { blue: setting('wrapped.message.blue', ''), green: setting('wrapped.message.green', '') },
    music: computeMusic(db, profile),
  }
}

/** Music recap: only what we picked and saved ourselves — no listening history. */
function computeMusic(db: DB, profile: (t: string) => string | undefined): WrappedMusic {
  const byId = new Map(db.music_tracks.map((t) => [t.id, t]))
  const song = (id: string | null | undefined): WrappedSong | null => {
    const t = id ? byId.get(id) : undefined
    return t ? { title: t.title, artist: t.artist, artwork_url: t.artwork_url, artwork_path: t.artwork_path, kind: t.kind } : null
  }
  const latestOf = <T extends { month: string; scope: string; selected_at: string }>(rows: T[], m: string, s: string) =>
    rows.filter((r) => r.month === m && r.scope === s).sort((a, b) => b.selected_at.localeCompare(a.selected_at))[0]
  const sotm = Object.fromEntries((['blue', 'green', 'shared'] as const).map((s) => [s, MONTHS_2027.map((m) => song(latestOf(db.songs_of_the_month, m, s)?.track_id))])) as WrappedMusic['sotm']
  const albums = MONTHS_2027.flatMap((m) =>
    (['blue', 'green'] as const)
      .map((s) => {
        const r = latestOf(db.albums_of_the_month, m, s)
        const a = song(r?.track_id)
        return r && a ? { ...a, who: profile(s) ?? s, rating: r.rating, month: m } : null
      })
      .filter(Boolean),
  ) as WrappedMusic['albums']
  const refs = [
    ...db.playlist_items.map((i) => i.track_id),
    ...MONTHS_2027.flatMap((m) => (['blue', 'green', 'shared'] as const).map((s) => latestOf(db.songs_of_the_month, m, s)?.track_id)),
    ...MONTHS_2027.flatMap((m) => (['blue', 'green'] as const).map((s) => latestOf(db.albums_of_the_month, m, s)?.track_id)),
    ...db.music_memories.map((x) => x.track_id),
    ...db.music_diary_entries.map((x) => x.track_id),
  ].filter(Boolean) as string[]
  const counts = new Map<string, number>()
  for (const id of refs) {
    const a = byId.get(id)?.artist?.split(',')[0].trim()
    if (a) counts.set(a, (counts.get(a) ?? 0) + 1)
  }
  return {
    sotm,
    albums,
    topArtists: [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5).map(([name, n]) => ({ name, n })),
    totalSaved: new Set(refs).size,
    moments: db.music_memories.map((x) => ({ ...(song(x.track_id) as WrappedSong), memory: x.title })).filter((x) => x.title),
  }
}

/** Clearly-labelled made-up year, only for previewing the design before 2027 has happened. */
export function sampleWrapped(): WrappedData {
  return {
    sample: true,
    names: { blue: 'Cristian', green: 'Paige' },
    blueDone: [
      { title: 'Watch Barça live at the Camp Nou', path: 'demo:pitch', date: '2027-04-12' },
      { title: 'Run a half marathon', path: 'demo:run', date: '2027-09-12' },
      { title: 'Save $15,000', date: '2027-11-30' },
      { title: 'Road trip the Great Ocean Road', path: 'demo:sea', date: '2027-02-20' },
      { title: 'Read 12 books', path: 'demo:books', date: '2027-12-20' },
    ],
    greenDone: [
      { title: 'Finish my psychology module', path: 'demo:books', date: '2027-06-10' },
      { title: 'Grow a sunflower garden', path: 'demo:flowers', date: '2027-01-30' },
      { title: 'Visit New Zealand', path: 'demo:mountain', date: '2027-10-04' },
      { title: 'Yoga twice a week', date: '2027-08-01' },
    ],
    sharedDone: [
      { title: 'Move in together', path: 'demo:home', date: '2027-03-01' },
      { title: 'Weekend in Tasmania', path: 'demo:mountain', date: '2027-05-18' },
      { title: 'Sunset picnic on the beach', path: 'demo:sunset', date: '2027-12-27' },
    ],
    totalDone: 12,
    memories: 64,
    photos: 183,
    photoParts: [
      { label: 'goal inspiration', n: 71 },
      { label: 'memory wall', n: 64 },
      { label: 'home inspiration', n: 41 },
      { label: 'timeline & milestones', n: 7 },
    ],
    bucketDone: 9,
    bucketTotal: 14,
    bingoFull: 1,
    bingoLines: 7,
    bingoCards: 4,
    experiences: 21,
    months: [3, 2, 5, 2, 3, 4, 1, 2, 3, 4, 2, 6],
    topMonth: { month: '2027-12', count: 6 },
    favourites: [
      { path: 'demo:home', caption: 'Keys day', date: '2027-03-01' },
      { path: 'demo:mountain', caption: 'Cradle Mountain', date: '2027-05-18' },
      { path: 'demo:pitch', caption: 'Finally!', date: '2027-04-12' },
      { path: 'demo:flowers', caption: 'Sunflowers, year one', date: '2027-01-30' },
      { path: 'demo:sunset', caption: 'Last sunset of 2027', date: '2027-12-27' },
    ],
    milestones: [
      { title: 'Moving in together', date: '2027-03-01', path: 'demo:home' },
      { title: 'First trip of 2027', date: '2027-04-18', path: 'demo:mountain' },
      { title: 'Savings target reached', date: '2027-11-30' },
    ],
    messages: {
      blue: 'Sample message — in the real version, Cristian writes something to Paige here.',
      green: 'Sample message — in the real version, Paige writes something to Cristian here.',
    },
    music: (() => {
      const s = (title: string, artist: string, art: string): WrappedSong => ({ title, artist, artwork_url: null, artwork_path: `demo:${art}`, kind: 'track' })
      const arts = ['sunset', 'flowers', 'hills', 'sea', 'city', 'mountain', 'pitch', 'books', 'home', 'run', 'sunset', 'flowers']
      const row = (prefix: string) => arts.map((a, i) => s(`${prefix} song ${i + 1}`, 'Sample artist', a))
      return {
        sotm: { blue: row('Sample'), green: row('Sample'), shared: row('Our sample') },
        albums: [s('Sample album', 'Sample artist', 'books'), s('Another album', 'Sample band', 'mountain'), s('Third album', 'Sample duo', 'sea')].map((a, i) => ({ ...a, kind: 'album' as const, who: i % 2 ? 'Paige' : 'Cristian', rating: [9, 8, 10][i], month: MONTHS_2027[i] })),
        topArtists: [
          { name: 'Sample artist', n: 9 },
          { name: 'Sample band', n: 6 },
          { name: 'Sample duo', n: 4 },
        ],
        totalSaved: 87,
        moments: [{ ...s('Sample song', 'Sample artist', 'sunset'), memory: 'Our first trip (sample)' }],
      }
    })(),
  }
}
