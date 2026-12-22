import { DEFAULT_CALENDAR_CATEGORIES, DEFAULT_PLACE_CATEGORIES } from './defaults'
import type { DB, Objective, Theme } from './types'
import { TABLES } from './types'
import { seedKitchenDemo } from './kitchenDemo'
import { DEFAULT_FIN_CATEGORIES, DEFAULT_EXPERIENCE_CATEGORIES } from './defaults'

// Demo data used only when Supabase isn't configured yet.
export const DEMO_PROFILES = [
  { id: '00000000-0000-4000-8000-00000000000b', email: 'demo-blue@local', display_name: 'Cristian', theme: 'blue' as const },
  { id: '00000000-0000-4000-8000-00000000000a', email: 'demo-green@local', display_name: 'Paige', theme: 'green' as const },
]

// Little illustrated "photos" so the demo board isn't empty. Real boards use uploaded photos.
const ART: Record<string, { sky: [string, string]; ground: string; ground2: string; sun: string; kind: string }> = {
  sea: { sky: ['#F3D9B1', '#9CC3D5'], ground: '#3E7CA6', ground2: '#2B5F86', sun: '#F7E7C6', kind: 'sea' },
  city: { sky: ['#F2C9A0', '#C98B7D'], ground: '#5B4C63', ground2: '#3C3346', sun: '#FBE3C4', kind: 'city' },
  hills: { sky: ['#EAF0DC', '#B9CFA8'], ground: '#6F9364', ground2: '#456B45', sun: '#F6E3A4', kind: 'hills' },
  pitch: { sky: ['#C9D8EC', '#7F9CC6'], ground: '#4D7F4B', ground2: '#3E6B3D', sun: '#FFF2D6', kind: 'pitch' },
  flowers: { sky: ['#F7EED5', '#E8D9A8'], ground: '#7C9A5E', ground2: '#56743F', sun: '#E3B23C', kind: 'flowers' },
  home: { sky: ['#F4E6D3', '#E2C7A8'], ground: '#B9907A', ground2: '#8A6352', sun: '#FFF6E8', kind: 'home' },
  mountain: { sky: ['#DCE6EF', '#A8BED3'], ground: '#5E7489', ground2: '#3E5266', sun: '#FFFFFF', kind: 'mountain' },
  sunset: { sky: ['#F6C79A', '#B65E5E'], ground: '#3C3346', ground2: '#2A2433', sun: '#FBE1A8', kind: 'sea' },
  books: { sky: ['#EFE6D2', '#D8C7A3'], ground: '#8C6B4F', ground2: '#5E4632', sun: '#F7EBD0', kind: 'books' },
  run: { sky: ['#E9EEF4', '#B7C8DA'], ground: '#9C8A73', ground2: '#7A6A57', sun: '#FFF4D9', kind: 'hills' },
}

export function demoArtUrl(path: string) {
  const name = path.replace('demo:', '')
  const a = ART[name] ?? ART.hills
  let scene = ''
  if (a.kind === 'sea')
    scene = `<rect y="210" width="400" height="190" fill="${a.ground}"/><path d="M0 250 Q100 238 200 250 T400 250 V400 H0Z" fill="${a.ground2}" opacity=".6"/><path d="M0 300 Q60 292 120 300 T240 300 T400 300" stroke="#fff" stroke-opacity=".35" fill="none" stroke-width="3"/>`
  else if (a.kind === 'city')
    scene = `<g fill="${a.ground}">${[0, 40, 70, 120, 160, 210, 250, 300, 340].map((x, i) => `<rect x="${x}" y="${170 + ((i * 37) % 70)}" width="${34 + (i % 3) * 10}" height="300"/>`).join('')}</g><rect y="330" width="400" height="70" fill="${a.ground2}"/>`
  else if (a.kind === 'pitch')
    scene = `<rect y="190" width="400" height="210" fill="${a.ground}"/>${[0, 1, 2, 3, 4].map((i) => `<rect x="${i * 80}" y="190" width="40" height="210" fill="${a.ground2}" opacity=".5"/>`).join('')}<path d="M40 380 L120 220 H280 L360 380Z" fill="none" stroke="#fff" stroke-opacity=".7" stroke-width="3"/><ellipse cx="200" cy="290" rx="44" ry="20" fill="none" stroke="#fff" stroke-opacity=".7" stroke-width="3"/><g fill="#8A1F3B"><rect x="0" y="140" width="400" height="50" opacity=".85"/></g><g fill="#2648A0">${Array.from({ length: 10 }, (_, i) => `<rect x="${i * 40}" y="140" width="20" height="50"/>`).join('')}</g>`
  else if (a.kind === 'flowers')
    scene = `<rect y="240" width="400" height="160" fill="${a.ground}"/>${[40, 120, 200, 280, 360].map((x, i) => `<line x1="${x}" y1="${300 - i * 6}" x2="${x}" y2="400" stroke="${a.ground2}" stroke-width="5"/><g transform="translate(${x} ${290 - i * 6})">${Array.from({ length: 12 }, (_, k) => `<ellipse rx="7" ry="20" transform="rotate(${k * 30}) translate(0 -20)" fill="#E3B23C"/>`).join('')}<circle r="14" fill="#6B4423"/></g>`).join('')}`
  else if (a.kind === 'home')
    scene = `<rect y="300" width="400" height="100" fill="${a.ground}"/><path d="M110 300 V200 L200 130 L290 200 V300Z" fill="#FFF8EE"/><path d="M95 205 L200 120 L305 205" stroke="${a.ground2}" stroke-width="12" fill="none"/><rect x="180" y="240" width="40" height="60" fill="${a.ground2}"/><rect x="128" y="215" width="34" height="30" fill="#9CC3D5"/><rect x="238" y="215" width="34" height="30" fill="#9CC3D5"/>`
  else if (a.kind === 'mountain')
    scene = `<path d="M0 320 L110 160 L180 250 L260 120 L400 320Z" fill="${a.ground}"/><path d="M260 120 L290 165 L270 160 L250 175 L235 158Z" fill="#fff"/><rect y="310" width="400" height="90" fill="${a.ground2}"/>`
  else if (a.kind === 'books')
    scene = `<rect y="300" width="400" height="100" fill="${a.ground2}"/>${['#8A1F3B', '#2F5A3C', '#2648A0', '#E3B23C', '#7E9A76', '#14254A', '#C98B7D'].map((c, i) => `<rect x="${70 + i * 38}" y="${180 + (i % 3) * 14}" width="32" height="${120 - (i % 3) * 14}" fill="${c}"/>`).join('')}`
  else
    scene = `<path d="M0 260 Q100 200 200 250 T400 230 V400 H0Z" fill="${a.ground}"/><path d="M0 310 Q120 270 240 310 T400 300 V400 H0Z" fill="${a.ground2}"/>`
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 400"><defs><linearGradient id="s" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${a.sky[0]}"/><stop offset="1" stop-color="${a.sky[1]}"/></linearGradient><filter id="g"><feTurbulence baseFrequency=".9" numOctaves="2" stitchTiles="stitch"/><feColorMatrix values="0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 .08 0"/><feComposite in2="SourceGraphic" operator="in"/></filter></defs><rect width="400" height="400" fill="url(#s)"/><circle cx="300" cy="110" r="38" fill="${a.sun}"/>${scene}<rect width="400" height="400" filter="url(#g)"/></svg>`
  return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg)
}

const now = () => new Date().toISOString()
const uid = () => crypto.randomUUID()

export function demoSeed(): DB {
  const t = now()
  const [blueP, greenP] = DEMO_PROFILES
  const profiles = DEMO_PROFILES.map((p) => ({ ...p, created_at: t, updated_at: t }))
  const boardIds: Record<Theme, string> = { blue: uid(), green: uid(), shared: uid() }
  const boards = [
    { id: boardIds.blue, theme: 'blue' as const, title: 'My Vision', tagline: 'Ambition, football and a life in Australia', cover_path: null, grid_size: 4 as const, created_at: t, updated_at: t },
    { id: boardIds.green, theme: 'green' as const, title: "Paige's Vision", tagline: 'Growing, learning and blooming', cover_path: null, grid_size: 4 as const, created_at: t, updated_at: t },
    { id: boardIds.shared, theme: 'shared' as const, title: 'Our Vision', tagline: 'The life we are building together', cover_path: null, grid_size: 4 as const, created_at: t, updated_at: t },
  ]
  const catNames: Record<Theme, string[]> = {
    blue: ['Career & Work', 'Money & Savings', 'Fitness & Health', 'Football & Hobbies', 'Travel & Adventures', 'Personal Development', 'Life in Australia', 'Lifestyle'],
    green: ['Education & Psychology', 'Career', 'Health & Wellbeing', 'Personal Growth', 'Travel', 'Hobbies & Creativity', 'Money & Savings', 'Lifestyle'],
    shared: ['Our Home', 'Travel Together', 'Experiences', 'Relationship', 'Financial Goals', 'Everyday Life', 'Adventures', 'Future Plans'],
  }
  const categories = (Object.keys(catNames) as Theme[]).flatMap((th) =>
    catNames[th].map((name, i) => ({ id: uid(), board_id: boardIds[th], name, position: i + 1, created_by: null, created_at: t, updated_at: t })),
  )
  const cat = (th: Theme, name: string) => categories.find((c) => c.board_id === boardIds[th] && c.name === name)!.id

  const images: DB['objective_images'] = []
  const objectives: Objective[] = []
  const add = (th: Theme, title: string, catName: string, opts: Partial<Objective> & { art?: string[] } = {}) => {
    const { art, ...rest } = opts
    const id = uid()
    const by = th === 'green' ? greenP.id : blueP.id
    objectives.push({
      id, board_id: boardIds[th], title, description: null, notes: null, category_id: cat(th, catName), status: 'planned',
      priority: null, target_date: null, sticker: null, featured: false, position: objectives.filter((o) => o.board_id === boardIds[th]).length + 1,
      created_by: by, updated_by: by, completed_by: null, completed_at: null, created_at: t, updated_at: t, ...rest,
    })
    ;(art ?? []).forEach((a, i) =>
      images.push({ id: uid(), objective_id: id, path: `demo:${a}`, width: 400, height: a === 'city' || a === 'mountain' ? 520 : 400, caption: null, note: null, position: i + 1, created_by: by, created_at: t, updated_at: t }),
    )
  }
  const done = (who: string) => ({ status: 'completed' as const, completed_by: who, completed_at: t })

  add('blue', 'Watch Barça live at the Camp Nou', 'Football & Hobbies', { sticker: 'football', art: ['pitch'], description: 'A proper matchday: scarf, tifo, the whole thing.', priority: 'high', featured: true })
  add('blue', 'Save $15,000', 'Money & Savings', { sticker: 'coins', description: 'Automatic transfer every payday.', status: 'in_progress', priority: 'high' })
  add('blue', 'Run a half marathon', 'Fitness & Health', { sticker: 'run', art: ['run'], target_date: '2027-09-12' })
  add('blue', 'Road trip the Great Ocean Road', 'Life in Australia', { sticker: 'car', art: ['sea', 'sunset'], description: 'Twelve Apostles at sunrise.' })
  add('blue', 'Get promoted', 'Career & Work', { sticker: 'briefcase', ...done(blueP.id) })
  add('blue', 'Read 12 books', 'Personal Development', { sticker: 'book', art: ['books'], status: 'in_progress' })
  add('blue', 'Play 5-a-side every week', 'Football & Hobbies', { sticker: 'football', ...done(blueP.id) })
  add('blue', 'Learn to surf', 'Life in Australia', { sticker: 'wave' })
  add('blue', 'Hike Blue Mountains', 'Travel & Adventures', { sticker: 'mountain', art: ['mountain'] })
  add('blue', 'Cook one new recipe a week', 'Lifestyle', { sticker: 'chef', ...done(blueP.id) })
  add('blue', 'Visit family in Spain', 'Travel & Adventures', { sticker: 'plane', art: ['city'] })
  add('blue', 'Sleep 7+ hours', 'Fitness & Health', { sticker: 'moon', ...done(blueP.id) })

  add('green', 'Finish my psychology module', 'Education & Psychology', { sticker: 'book', art: ['books'], status: 'in_progress', priority: 'high', description: 'Top marks, and enjoy it.' })
  add('green', 'Grow a sunflower garden', 'Hobbies & Creativity', { sticker: 'sunflower', art: ['flowers'], ...done(greenP.id) })
  add('green', 'Paint 10 watercolours', 'Hobbies & Creativity', { sticker: 'palette' })
  add('green', 'Yoga twice a week', 'Health & Wellbeing', { sticker: 'leaf', status: 'in_progress' })
  add('green', 'Volunteer at a wildlife rescue', 'Personal Growth', { sticker: 'frog', art: ['hills'] })
  add('green', 'Visit New Zealand', 'Travel', { sticker: 'plane', art: ['mountain', 'hills'] })
  add('green', 'Start an emergency fund', 'Money & Savings', { sticker: 'coins' })
  add('green', 'Read 20 books', 'Personal Growth', { sticker: 'dragonfly', status: 'in_progress' })
  add('green', 'Swim in the ocean every month', 'Health & Wellbeing', { sticker: 'wave', art: ['sea'] })

  add('shared', 'Move in together', 'Our Home', { sticker: 'home', art: ['home'], priority: 'high', target_date: '2027-03-01', description: 'Our first place — plants, a good couch and a lot of light.' })
  add('shared', 'Weekend in Tasmania', 'Travel Together', { sticker: 'tent', art: ['mountain'] })
  add('shared', 'Watch a football match together', 'Experiences', { sticker: 'football', art: ['pitch'] })
  add('shared', 'Sunday market ritual', 'Everyday Life', { sticker: 'basket', ...done(greenP.id) })
  add('shared', 'Save for our first trip', 'Financial Goals', { sticker: 'coins', status: 'in_progress' })
  add('shared', 'Adopt a plant family', 'Our Home', { sticker: 'leaf', art: ['flowers'] })
  add('shared', 'Sunset picnic on the beach', 'Adventures', { sticker: 'heart', art: ['sunset'] })
  add('shared', 'Start a monthly date night', 'Relationship', { sticker: 'heart' })
  add('shared', 'Plan 2028 together', 'Future Plans', { sticker: 'star' })

  const quotes = [
    'Dream it. Plan it. Live it.',
    'A year of new beginnings, big dreams and building a life together.',
    'Build the life you keep daydreaming about.',
    'Small steps every day.',
  ].map((text) => ({ id: uid(), text, author: null, created_by: null, created_at: t, updated_at: t }))

  const memories: DB['memories'] = [
    { id: uid(), path: 'demo:sunset', width: 400, height: 400, caption: 'The night we signed the lease', memory_date: '2026-12-05', tags: ['home'], scope: 'shared', in_wrapped: true, created_by: greenP.id, created_at: t, updated_at: t },
    { id: uid(), path: 'demo:hills', width: 400, height: 400, caption: 'Sunday walk', memory_date: '2026-11-22', tags: ['walks'], scope: 'shared', in_wrapped: false, created_by: blueP.id, created_at: t, updated_at: t },
    { id: uid(), path: 'demo:flowers', width: 400, height: 400, caption: 'First sunflower!', memory_date: '2026-11-10', tags: ['garden'], scope: 'green', in_wrapped: true, created_by: greenP.id, created_at: t, updated_at: t },
  ]
  const bucket = ['Visit a new country', 'Watch a football match together', 'Try a new activity', 'Have a special date', 'Discover new places', 'Create new traditions'].map((title, i) => ({
    id: uid(), title, notes: null, done: i === 3, done_at: i === 3 ? t : null, done_by: i === 3 ? blueP.id : null, position: i + 1, created_by: blueP.id, created_at: t, updated_at: t,
  }))
  const dreams: DB['dream_jar_items'] = [
    { id: uid(), title: 'Breakfast at sunrise', description: 'Pack croissants, find a lookout, watch the sun come up.', image_path: 'demo:sunset', category: 'Dates', picked_at: null, created_by: greenP.id, created_at: t, updated_at: t },
    { id: uid(), title: 'Learn to make paella', description: 'Properly. With socarrat.', image_path: null, category: 'Food', picked_at: null, created_by: blueP.id, created_at: t, updated_at: t },
    { id: uid(), title: 'Frog spotting night walk', description: 'Torches, wellies, a flask of tea.', image_path: null, category: 'Adventures', picked_at: null, created_by: greenP.id, created_at: t, updated_at: t },
  ]
  const timeline: DB['timeline_events'] = [
    { id: uid(), title: 'Moving in together', event_date: '2027-03-01', kind: 'milestone', status: 'expected', scope: 'shared', notes: 'Keys day!', image_paths: [], created_by: blueP.id, updated_by: blueP.id, created_at: t, updated_at: t },
    { id: uid(), title: 'First trip of 2027', event_date: '2027-04-18', kind: 'milestone', status: 'expected', scope: 'shared', notes: null, image_paths: [], created_by: greenP.id, updated_by: greenP.id, created_at: t, updated_at: t },
    { id: uid(), title: 'Psychology exams', event_date: '2027-06-10', kind: 'date', status: 'expected', scope: 'green', notes: null, image_paths: [], created_by: greenP.id, updated_by: greenP.id, created_at: t, updated_at: t },
  ]
  const db = {
    profiles, boards, categories, objectives, objective_images: images, timeline_events: timeline, monthly_reflections: [],
    memories, bucket_list_items: bucket, dream_jar_items: dreams, achievements: [], quotes, activity_log: [],
  } as unknown as DB
  upgradeDemoDB(db)
  return db
}

/**
 * Brings a demo database saved by an older version up to date (new tables,
 * new columns, corrected names, bingo cards built from the old single bingo).
 * Returns true if anything changed.
 */
export function upgradeDemoDB(db: DB): boolean {
  let changed = false
  const t = now()
  for (const name of TABLES) if (!Array.isArray((db as any)[name])) ((db as any)[name] = []), (changed = true)
  // Phase 3: the same default categories the 009 migration creates
  if (!db.calendar_categories.length) {
    DEFAULT_CALENDAR_CATEGORIES.forEach((c, i) => db.calendar_categories.push({ id: uid(), ...c, position: i + 1, hidden: false, created_by: null, created_at: t, updated_at: t }))
    changed = true
  }
  if (!db.map_place_categories.length) {
    DEFAULT_PLACE_CATEGORIES.forEach((c, i) => db.map_place_categories.push({ id: uid(), ...c, position: i + 1, hidden: false, created_by: null, created_at: t, updated_at: t }))
    changed = true
  }
  // Phase 5: the shared default finance categories (no sample money: the demo starts empty)
  if (!db.fin_categories.length) {
    const t = new Date().toISOString()
    DEFAULT_FIN_CATEGORIES.forEach((c, i) => db.fin_categories.push({ id: crypto.randomUUID(), visibility: 'shared', owner_id: null, ...c, parent_id: null, position: i + 1, archived: false, created_by: null, updated_by: null, created_at: t, updated_at: t }))
    changed = true
  }
  // Phase 6: the default experience categories (same as migration 012)
  if (!db.experience_categories.length) {
    const t = new Date().toISOString()
    DEFAULT_EXPERIENCE_CATEGORIES.forEach((c, i) => db.experience_categories.push({ id: crypto.randomUUID(), ...c, position: i + 1, is_default: true, created_by: null, created_at: t, updated_at: t }))
    changed = true
  }
  // Phase 4: kitchen categories plus a small sample kitchen (demo only)
  if (!db.kitchen_categories.length) {
    seedKitchenDemo(db)
    changed = true
  }
  for (const p of db.profiles) if (p.theme === 'blue' && p.display_name !== 'Cristian') ((p.display_name = 'Cristian'), (changed = true))
  for (const o of db.objectives) if (o.featured === undefined) ((o.featured = false), (changed = true))
  for (const m of db.memories) if (m.in_wrapped === undefined) ((m.in_wrapped = false), (changed = true))
  const [blueP, greenP] = DEMO_PROFILES
  const boardOf = (th: Theme) => db.boards.find((b) => b.theme === th)

  // bingo: one card per board from the old "first N×N goals" rule
  for (const b of db.boards) {
    if (db.bingo_cards.some((c) => c.board_id === b.id)) continue
    const card = { id: uid(), board_id: b.id, title: b.theme === 'shared' ? 'Couple Bingo' : '2027 Personal Bingo', grid_size: b.grid_size, free_center: false, center_label: null, position: 1, created_by: null, created_at: t, updated_at: t }
    db.bingo_cards.push(card)
    db.objectives
      .filter((o) => o.board_id === b.id)
      .sort((x, y) => x.position - y.position)
      .slice(0, b.grid_size * b.grid_size)
      .forEach((o, i) => db.bingo_card_items.push({ id: uid(), card_id: card.id, objective_id: o.id, slot: i, created_at: t, updated_at: t }))
    changed = true
  }

  // sample content for the new sections (demo only)
  const shared = boardOf('shared')
  if (!db.app_settings.length) {
    db.app_settings.push(
      { id: uid(), key: 'home_message', value: 'A year to grow, explore, achieve our dreams and build a life together.', updated_by: null, created_at: t, updated_at: t },
      { id: uid(), key: 'home_budget_total', value: 6000, updated_by: null, created_at: t, updated_at: t },
      { id: uid(), key: 'dream_home.vision', value: 'Lots of morning light, a kitchen we actually cook in, and a balcony full of plants.', updated_by: greenP.id, created_at: t, updated_at: t },
      { id: uid(), key: 'dream_home.palette', value: ['#9BB08F', '#F7F1E5', '#4F6D8A', '#B9907A', '#8A1F3B'], updated_by: null, created_at: t, updated_at: t },
    )
    changed = true
  }
  if (!db.sticky_notes.length && shared) {
    db.sticky_notes.push({ id: uid(), board_id: shared.id, text: 'Remember: one small adventure every month!', color: 'yellow', position: 3.5, created_by: greenP.id, created_at: t, updated_at: t })
    changed = true
  }
  if (!db.home_inspiration.length) {
    ;[['living', 'home', 'Big comfy sofa'], ['kitchen', 'books', 'Open shelves'], ['bedroom', 'hills', 'Calm greens'], ['plants', 'flowers', 'A jungle corner']].forEach(([room, art, caption], i) =>
      db.home_inspiration.push({ id: uid(), room, path: `demo:${art}`, width: 400, height: 400 + (i % 2) * 120, caption, note: null, position: i + 1, created_by: i % 2 ? blueP.id : greenP.id, created_at: t, updated_at: t }),
    )
    changed = true
  }
  if (!db.home_items.length) {
    ;([
      ['Linen sofa', 'furniture', 1400, null, 'high', 'planning'],
      ['Oak dining table', 'furniture', 650, null, 'medium', 'wishlist'],
      ['Good chef’s knife', 'kitchen', 120, 95, 'high', 'purchased'],
      ['Washing machine', 'appliances', 700, null, 'high', 'planning'],
      ['Monstera + pots', 'decoration', 80, 64, 'low', 'purchased'],
    ] as const).forEach(([name, category, est, act, priority, status], i) =>
      db.home_items.push({ id: uid(), name, description: null, image_path: null, category, estimated_price: est, actual_price: act, priority, status, purchased_at: status === 'purchased' ? t : null, position: i + 1, created_by: blueP.id, updated_by: blueP.id, created_at: t, updated_at: t }),
    )
    changed = true
  }
  if (!db.shared_experiences.length) {
    ;([
      ['A different date every month', true],
      ['Cook a new recipe together', true],
      ['Watch a sunset somewhere special', false],
      ['A weekend adventure', false],
    ] as const).forEach(([title, recurring], i) =>
      db.shared_experiences.push({ id: uid(), title, description: null, recurring, done: false, done_at: null, done_by: null, position: i + 1, created_by: greenP.id, created_at: t, updated_at: t }),
    )
    changed = true
  }
  if (!db.music_tracks.length) {
    const tr = (title: string, artist: string, album: string, art: string, kind: 'track' | 'album' = 'track') => {
      const row = { id: uid(), kind, title, artist, album, artwork_url: null, artwork_path: `demo:${art}`, spotify_url: null, spotify_id: null, spotify_uri: null, duration_ms: null, release_date: null, source: 'manual' as const, created_by: blueP.id, created_at: t, updated_at: t }
      db.music_tracks.push(row)
      return row.id
    }
    const a = tr('Here Comes the Sun', 'The Beatles', 'Abbey Road', 'sunset')
    const b = tr('Dreams', 'Fleetwood Mac', 'Rumours', 'flowers')
    const c = tr('Harvest Moon', 'Neil Young', 'Harvest Moon', 'hills')
    const d = tr('Rumours', 'Fleetwood Mac', 'Rumours', 'books', 'album')
    const col = { id: uid(), title: 'Our 2027', description: 'The songs that soundtracked our year (demo)', color: null, position: 1, spotify_playlist_id: null, spotify_playlist_url: null, spotify_synced_at: null, spotify_synced_by: null, created_by: blueP.id, created_at: t, updated_at: t }
    db.music_collections.push(col, { ...col, id: uid(), title: 'Road Trips', description: null, position: 2 })
    ;[a, b, c].forEach((track_id, i) => db.playlist_items.push({ id: uid(), collection_id: col.id, track_id, note: i === 0 ? 'Sample entry — try adding your own song' : null, favourite: i === 0, position: i + 1, added_by: i % 2 ? greenP.id : blueP.id, created_at: t, updated_at: t }))
    db.songs_of_the_month.push({ id: uid(), month: '2027-01', scope: 'shared', track_id: a, note: 'Sample pick', selected_by: greenP.id, selected_at: t, created_at: t, updated_at: t })
    db.albums_of_the_month.push({ id: uid(), month: '2027-01', scope: 'green', track_id: d, rating: 9, review: 'Sample review.', favourite_track: 'Dreams', selected_by: greenP.id, selected_at: t, created_at: t, updated_at: t })
    db.music_memories.push({ id: uid(), track_id: c, title: 'Sunday walks', story: 'Sample story — linked to a photo on the Memory Wall.', memory_date: null, memory_id: db.memories.find((m) => m.caption === 'Sunday walk')?.id ?? null, added_by: blueP.id, created_at: t, updated_at: t })
    changed = true
  }
  if (!db.relationship_milestones.length) {
    db.relationship_milestones.push(
      { id: uid(), title: 'The day we met', milestone_date: '2024-06-14', message: 'Sample milestone — edit or delete me.', notes: null, image_paths: ['demo:sunset'], memory_ids: [], created_by: blueP.id, updated_by: blueP.id, created_at: t, updated_at: t },
    )
    changed = true
  }
  return changed
}
