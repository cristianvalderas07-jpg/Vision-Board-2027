import { useState } from 'react'
import { Loader2 } from 'lucide-react'
import { useData } from '../../store/data'
import { SingleImageField } from '../ImageFields'
import { STATUSES, STATUS_META, PRICE } from '../../lib/geo'
import { cx } from '../../lib/utils'
import type { MapPlace, PlaceStatus } from '../../lib/types'

export interface PlaceSeed {
  name: string
  lat: number
  lng: number
  address?: string | null
  city?: string | null
  country?: string | null
  country_code?: string | null
  source: 'search' | 'manual'
  source_ref?: string | null
  /** the search result type, e.g. 'amenity:restaurant' (used to suggest a category) */
  kind?: string | null
}

/** Create (from a search result or a dropped pin) or edit a place. Only the name is required. */
export function PlaceForm({ place, seed, onSaved, onCancel }: { place: MapPlace | null; seed: PlaceSeed | null; onSaved: (id: string) => void; onCancel: () => void }) {
  const { db, insert, update, log } = useData()
  const base = place ?? seed!
  const [name, setName] = useState(base.name ?? '')
  const [category, setCategory] = useState<string | null>(place?.category_id ?? guessCategory(seed, db.map_place_categories))
  const [status, setStatus] = useState<PlaceStatus>(place?.status ?? 'want_to_go')
  const [address, setAddress] = useState(base.address ?? '')
  const [city, setCity] = useState(base.city ?? '')
  const [country, setCountry] = useState(base.country ?? '')
  const [description, setDescription] = useState(place?.description ?? '')
  const [notes, setNotes] = useState(place?.notes ?? '')
  const [website, setWebsite] = useState(place?.website ?? '')
  const [price, setPrice] = useState<number | null>(place?.price_level ?? null)
  const [duration, setDuration] = useState<string>(place?.duration_minutes ? String(place.duration_minutes) : '')
  const [rating, setRating] = useState<number | null>(place?.rating ?? null)
  const [photo, setPhoto] = useState<string | null>(place?.photo_path ?? null)
  const [more, setMore] = useState(!!place)
  const [busy, setBusy] = useState(false)
  const [uploading, setUploading] = useState(false)
  const cats = db.map_place_categories.filter((c) => !c.hidden || c.id === category).sort((a, b) => a.position - b.position)

  const save = async () => {
    if (!name.trim()) return
    setBusy(true)
    try {
      const fields = {
        name: name.trim(),
        category_id: category,
        status,
        address: address.trim() || null,
        city: city.trim() || null,
        country: country.trim() || null,
        description: description.trim() || null,
        notes: notes.trim() || null,
        website: website.trim() ? (/^https?:\/\//i.test(website.trim()) ? website.trim() : `https://${website.trim()}`) : null,
        price_level: price,
        duration_minutes: duration ? Math.max(0, Math.min(10080, Math.round(+duration))) || null : null,
        rating,
        photo_path: photo,
      }
      if (place) {
        // coordinates are never touched by an edit of the name or address
        await update('map_places', place.id, fields)
        if (place.status !== status) log('status', 'place', `marked “${place.name}” as ${STATUS_META[status].label}`, place.id, 'shared')
        onSaved(place.id)
      } else {
        const s = seed!
        const row = await insert('map_places', { ...fields, lat: s.lat, lng: s.lng, original_lat: s.lat, original_lng: s.lng, source: s.source, source_ref: s.source_ref ?? null, country_code: s.country_code ?? null })
        if (row) {
          log('added', 'place', `saved “${row.name}” on Our Map`, row.id, 'shared')
          onSaved(row.id)
        }
      }
    } finally {
      setBusy(false)
    }
  }

  return (
    <form className="space-y-4" onSubmit={(e) => (e.preventDefault(), save())}>
      <label className="block">
        <span className="label">Name</span>
        <input className="field font-serif text-lg" autoFocus={!place} value={name} onChange={(e) => setName(e.target.value)} maxLength={120} required />
      </label>
      <div>
        <span className="label">Category</span>
        <div className="flex flex-wrap gap-1.5">
          {cats.map((c) => (
            <button key={c.id} type="button" aria-pressed={category === c.id} className={cx('chip', category === c.id && 'chip-on')} onClick={() => setCategory(category === c.id ? null : c.id)}>
              <span className="h-2.5 w-2.5 rounded-full" style={{ background: c.color }} /> {c.name}
            </button>
          ))}
        </div>
      </div>
      <div>
        <span className="label">Status</span>
        <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4" role="radiogroup" aria-label="Status">
          {STATUSES.map((s) => (
            <button key={s} type="button" role="radio" aria-checked={status === s} className={cx('min-h-[40px] rounded-md border px-2 text-[13px]', status === s ? 'border-accent bg-accent/10 font-medium' : 'border-line text-ink-soft')} onClick={() => setStatus(s)}>
              {STATUS_META[s].label}
            </button>
          ))}
        </div>
      </div>
      <label className="block">
        <span className="label">Address</span>
        <input className="field" value={address} onChange={(e) => setAddress(e.target.value)} placeholder="Optional" />
      </label>
      <p className="text-[11px] text-ink-soft">
        Pin at {base.lat.toFixed(5)}, {base.lng.toFixed(5)} — editing the name or address never moves it.
      </p>
      <button type="button" className="label flex items-center gap-1" aria-expanded={more} onClick={() => setMore((m) => !m)}>
        More <span className="font-normal normal-case tracking-normal text-accent">{more ? 'hide' : 'notes, photo, price, rating…'}</span>
      </button>
      {more && (
        <div className="space-y-3 rounded-md border border-line p-3">
          <div className="grid grid-cols-2 gap-3">
            <label className="block">
              <span className="label">City</span>
              <input className="field" value={city} onChange={(e) => setCity(e.target.value)} />
            </label>
            <label className="block">
              <span className="label">Country</span>
              <input className="field" value={country} onChange={(e) => setCountry(e.target.value)} />
            </label>
          </div>
          <label className="block">
            <span className="label">Description</span>
            <textarea className="field" rows={2} value={description} onChange={(e) => setDescription(e.target.value)} />
          </label>
          <label className="block">
            <span className="label">Our notes</span>
            <textarea className="field" rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Order the gnocchi. Book on weekends." />
          </label>
          <label className="block">
            <span className="label">Website</span>
            <input className="field" inputMode="url" value={website} onChange={(e) => setWebsite(e.target.value)} placeholder="https://…" />
          </label>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <span className="label">Price</span>
              <div className="flex gap-1">
                {[1, 2, 3, 4].map((n) => (
                  <button key={n} type="button" aria-pressed={price === n} className={cx('chip px-2.5', price === n && 'chip-on')} onClick={() => setPrice(price === n ? null : n)}>
                    {PRICE[n]}
                  </button>
                ))}
              </div>
            </div>
            <label className="block">
              <span className="label">Time there (min)</span>
              <input className="field" type="number" min={0} max={10080} inputMode="numeric" value={duration} onChange={(e) => setDuration(e.target.value)} placeholder="90" />
            </label>
          </div>
          <div>
            <span className="label">Our rating</span>
            <div className="flex gap-1" role="radiogroup" aria-label="Rating">
              {[1, 2, 3, 4, 5].map((n) => (
                <button key={n} type="button" role="radio" aria-checked={rating === n} aria-label={`${n} of 5`} className={cx('h-9 w-9 rounded-full text-lg', (rating ?? 0) >= n ? 'text-sunflower' : 'text-ink/20')} onClick={() => setRating(rating === n ? null : n)}>
                  ★
                </button>
              ))}
            </div>
          </div>
          <div>
            <span className="label">Photo</span>
            <SingleImageField value={photo} onChange={setPhoto} folder="places" label="Our Map" onBusy={setUploading} />
          </div>
        </div>
      )}
      <div className="flex gap-2">
        <button type="button" className="btn-ghost" onClick={onCancel}>
          Cancel
        </button>
        <button className="btn-accent flex-1" disabled={busy || uploading || !name.trim()}>
          {busy && <Loader2 size={15} className="animate-spin" />} {place ? 'Save' : 'Save to Our Map'}
        </button>
      </div>
    </form>
  )
}

/** A sensible starting category from the search result type (only a suggestion). */
function guessCategory(seed: PlaceSeed | null, cats: { id: string; name: string }[]) {
  const kind = seed?.kind ?? undefined
  if (!kind) return null
  const by = (n: string) => cats.find((c) => c.name === n)?.id ?? null
  if (/restaurant|fast_food|food_court/.test(kind)) return by('Restaurants')
  if (/cafe|bakery|ice_cream/.test(kind)) return by('Cafés & Brunch')
  if (/bar|pub|nightclub|biergarten/.test(kind)) return by('Bars & Nightlife')
  if (/beach/.test(kind)) return by('Beaches')
  if (/park|garden|nature|wood|peak|forest|natural/.test(kind)) return by('Parks & Nature')
  if (/museum|gallery|theatre|arts|castle|monument|attraction|historic/.test(kind)) return by('Museums & Culture')
  if (/shop|mall|marketplace/.test(kind)) return by('Shopping')
  if (/hotel|guest_house|hostel|camp/.test(kind)) return by('Travel & Getaways')
  return null
}
