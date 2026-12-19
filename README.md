# Vision Board 2027

A private, shared vision board for Cristian and Paige: three boards (Cristian's in blue, Paige's in green, and a shared one), bingo and Pinterest views, a timeline, monthly resets, a memory wall, a bucket list, a dream jar, badges and an activity feed. Everything syncs live between both of you on any device.

**Stack:** React 18 + TypeScript + Vite · Tailwind CSS · Supabase (Postgres, Auth, Storage, Realtime) · Vercel.

---

## 0. Try it first (demo mode)

```bash
npm install
npm run dev
```

Open http://localhost:5173. With no Supabase keys the app runs in **demo mode**. Demo mode saves only to your own browser and comes with sample goals, so you can see the design. Choose "Open as Cristian" or "Open as Paige". Two tabs in the same browser stay in sync, which also lets you see what realtime sync will feel like.

---

## 1. Create the Supabase project (about 10 minutes)

1. Go to https://supabase.com → **New project**. Pick a region close to you (for Australia, choose *Sydney*) and set a database password.
2. Open **SQL Editor → New query**. Paste in all of `supabase/migrations/001_schema.sql` and click **Run**.
3. Open `supabase/migrations/002_seed.sql` and **replace the two placeholder e-mail addresses** with your real ones:
   ```sql
   ('cristian@example.com', 'Cristian', 'blue'),
   ('paige@example.com',    'Paige',    'green')
   ```
   Paste it into a new query and **Run**.
4. Run `003_fix_names.sql`, `004_phase2.sql`, `005_grants.sql` and `006_soundtrack_prefs.sql` the same way, in that order (new query → paste → Run).
5. **Authentication → Users → Add user → Create new user.** Create one user for each of those two e-mails, set a password, and tick **Auto Confirm User**.
   - Only e-mails listed in `allowed_members` can ever get an account. The database rejects anyone else.
6. **Authentication → Sign In / Providers → Email:** turn **off** "Allow new users to sign up". This is optional because the database already blocks strangers.
7. **Project Settings → API:** copy the **Project URL** and the **anon public** key.

> Realtime is turned on for every table by the migration. If changes from the other person don't appear live, go to **Database → Publications → supabase_realtime** and check that the tables are ticked.

## 1b. Already set up from the first version? Upgrade safely

Your accounts, passwords, goals and photos are **not** touched by any of this.

1. Supabase → **SQL Editor → New query** → paste `supabase/migrations/003_fix_names.sql` → **Run**.
   This renames the blue profile to **Cristian** (and green to **Paige**). It matches by board colour, so no e-mails need typing. The `select` at the end shows the result.
2. New query → paste `supabase/migrations/004_phase2.sql` → **Run**.
   This *adds* tables and columns and changes nothing that exists. Your current bingo is copied into the new system automatically: same grid size, same goals in the same squares.
3. Redeploy on Vercel (or just push). No new environment variables are needed.

Then do the same with **`005_grants.sql`** (fixes "permission denied for table …" on newer Supabase projects) and **`006_soundtrack_prefs.sql`** (dark mode & sound preferences per person, and Our Soundtrack 2027).

All of these can safely be run more than once. **Never re-run `001` or `002` on a live database** — they were for the first install only. Until a migration has been run, the app keeps working and shows a yellow banner on the sections that need it.

## 2. Run it locally against Supabase

```bash
cp .env.example .env.local
# fill in VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY
npm run dev
```

## 3. Deploy to Vercel

1. Push this folder to a GitHub repo (it can be private).
2. On https://vercel.com, click **Add New → Project** and import the repo. Vercel detects Vite on its own.
3. Under **Environment Variables**, add `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`.
4. Click **Deploy**. `vercel.json` already handles page routing.
5. Optional: in Supabase **Authentication → URL Configuration**, set the Site URL to your Vercel address.

## 4. Put it on both iPhones

Open the site in **Safari** → **Share** → **Add to Home Screen**. It opens full-screen with its own icon.

---

## How it works

| Area | Details |
|---|---|
| **Security** | Every table has Row Level Security, and only the two members can read or write. Photos are kept in a **private** storage bucket and shown through signed links that expire. `noindex` keeps search engines away. |
| **Sync** | The app loads everything once, then applies Supabase Realtime changes as they happen. It reloads when the app comes back to the foreground, because iPhone Safari pauses connections in the background. Edits appear on screen instantly and roll back if the save fails. |
| **No clobbering** | A text field you're typing in keeps your draft, even when the other person saves a change at the same moment. Fields save themselves after a short pause. |
| **Images** | iPhone photos (including HEIC in Safari) are rotated correctly, shrunk to 1800 px and re-encoded as JPEG before upload. A typical photo drops from 3–8 MB to about 300 KB. |
| **Undo** | Deleting anything asks for confirmation first, then shows an **Undo** toast for about 7 seconds. Deleted photos are only removed from storage once that window has passed. |
| **Who did what** | Every goal records who created it, who last edited it and who completed it. The activity feed shows lines like "Paige added a new goal". |
| **Bingo** | Each board can have several **bingo cards** (e.g. "Fitness Bingo"), each with its own name, grid size (3×3, 4×4 or 5×5), optional free centre square, chosen goals, stats and badges. Tapping a square opens the goal — it never ticks it off by itself. **Choose & arrange** lets you drag squares to swap them, which works on touch too, and remove goals from a card without deleting them. Rows, columns, diagonals, half a card and a full card are detected and celebrated. |
| **Pinterest board** | Pin goals to the top, drag to rearrange (**Arrange**), a fullscreen photo viewer (swipe on a phone), sticky notes, "hide completed", and quick filters (Inspiration / Planned / Completed). **Moodboard mode** shows only the photos. |
| **Badges** | Badges unlock automatically, on whichever device first meets the condition. They are stored once, in `achievements`. |

## Database tables

From `001`: `allowed_members` (private) · `profiles` · `boards` · `categories` · `objectives` · `objective_images` · `timeline_events` · `monthly_reflections` · `memories` · `bucket_list_items` · `dream_jar_items` · `achievements` · `quotes` · `activity_log`

Added by `004`: `bingo_cards` · `bingo_card_items` · `sticky_notes` · `app_settings` (home photo and message, dream-home journal, budget, Wrapped letters) · `home_inspiration` · `home_items` · `shared_experiences` · `experience_logs` · `relationship_milestones`, plus new columns `objectives.featured` and `memories.in_wrapped`.

## Sections

Home · Cristian's Vision · Paige's Vision · Our Vision (with **Our First Home**, **Shared Experiences** and **Our Milestones**) · Timeline · Memory Wall · Bucket List · Dream Jar · Monthly Reset · Badges · Activity · **Our 2027 (Wrapped)** · Settings

## Project layout

```
supabase/migrations/   SQL: schema + RLS + storage + realtime, then seed data
src/lib/               backend (Supabase + demo), types, image processing, bingo & badge logic
src/store/             data provider (realtime cache, writes, undo), toasts, celebrations
src/components/        UI kit, illustrations, layout & navigation, objective panel
src/views/             BingoView, PinView (masonry + list)
src/pages/             Home, BoardPage, Timeline, MonthlyReset, MemoryWall, BucketList, DreamJar, Badges, Activity, Settings
```

## Phase 3: scrolling, dark mode, sounds and Our Soundtrack 2027

### Mouse-wheel fix (root cause)
`body` had `overflow-x: hidden` (which silently makes body its own scroll container) **and** `overscroll-behavior-y: none` (which forbids that container from passing scrolls on to the page). Every wheel event landed on a box with nothing to scroll and nowhere to forward it. Touch scrolling and scrollbar dragging still worked, which is why it only showed up with a mouse. Now only `<html>` clips sideways overflow (`overflow-x: clip`), the decorations that poked out are contained, and the page-freeze behind open panels uses a proper lock on the root element. There are no JavaScript wheel handlers.

### Light / dark
- Use the sun/moon switch in the top bar (on a phone: **More**), or go to Settings → Appearance.
- Each person's choice is saved in their own profile (after migration 006), with a copy on the device. It survives reloads, signing out and new devices. The very first visit follows the phone's or computer's own setting.
- A tiny script in `index.html` applies the theme before anything is drawn, so there's no white flash.

### Interface sounds
- Eight original sounds (click, tap, toggle, added, completed, bingo, removed, song chosen), synthesised with the Web Audio API. No audio files and no libraries.
- Default volume is 22%. Settings → Interface sounds has an on/off switch, a volume slider and preview buttons; the quick mute 🔈 is next to the theme switch.
- Nothing plays until you interact. On iPhone (Safari 16.4+) the sounds use the "ambient" audio session, so they mix with Spotify instead of pausing it.

### Our Soundtrack 2027
Overview · **Song of the Month** (Cristian / Paige / Together × 12, with history kept) · **Our Playlist** (themed collections, favourites, drag to reorder, optional real Spotify playlist) · **Album of the Month** (rating 1–10, review, favourite track) · **Songs That Remind Us** (linked to Memory Wall photos; the photo then shows its song) · **Music Diary** · plus a music recap in Our 2027 (Wrapped).

**Three ways to add a song — the first two need no setup at all:**
1. **Paste a Spotify link** (Share → Copy link). Spotify's public oEmbed service gives the title and artwork; you type the artist. The song can then be played in an embedded Spotify player and opened in Spotify.
2. **Type it in**, optionally with your own cover photo.
3. **Search Spotify**, once the optional Spotify setup below is done.

## Spotify (optional)

What the official API allows right now (checked December 2026):
- New apps start on Spotify's **Personal tier** (formerly "Development Mode").
- The app **owner needs Spotify Premium**.
- At most **5 people** can use the app. Each must be added by name and e-mail in the dashboard.
- Search returns at most **10 results** per type.
- Creating a playlist uses `POST /me/playlists`, and playlist contents use `/playlists/{id}/items`.
- **Refresh tokens expire after 6 months.** The app then asks you to reconnect.

The app does **not** read your listening history and never claims to.

### Setup (about 15 minutes, done once)
1. Go to https://developer.spotify.com/dashboard and choose **Create app**:
   - **Redirect URI:** `https://YOUR-SITE.vercel.app/soundtrack/callback`. Use your real domain, with `https`. `localhost` isn't allowed; for local testing add `http://127.0.0.1:5173/soundtrack/callback` and open the app at that address.
   - **APIs used:** Web API.
2. In the app's **User Management**, add Cristian and Paige: the name and e-mail of each Spotify account.
3. Copy the **Client ID** and **Client Secret**.
4. Deploy the Edge Function. It keeps the secret and both people's tokens on the server:
   ```bash
   npm i -g supabase            # or: brew install supabase/tap/supabase
   supabase login
   supabase link --project-ref YOUR-PROJECT-REF
   supabase secrets set SPOTIFY_CLIENT_ID=xxx SPOTIFY_CLIENT_SECRET=yyy \
     SPOTIFY_REDIRECT_URIS=https://YOUR-SITE.vercel.app/soundtrack/callback
   supabase functions deploy spotify
   ```
5. In Vercel, add the environment variable `VITE_SPOTIFY_CLIENT_ID` (the Client ID only, never the secret), then **Redeploy**.
6. Each of you: **Settings → Spotify → Connect Spotify**.

**How it's kept secure:**
- The Client Secret exists only as a Supabase secret.
- Tokens live in `spotify_connections`, which has RLS on and no policies or grants, so the browser can never read it.
- The function checks your Supabase session and membership on every call.
- The only permission requested is `playlist-modify-private`.

**"Save as a Spotify playlist"** creates (or updates) a private playlist in the account of whoever presses it. The collection then shows when it was last synced and whether it has changed since. Anything not yet synced is labelled "Saved in Vision Board only — not on Spotify".

## Phase 4: drag-and-drop image upload

On a computer, photos can be dragged straight from Finder, Explorer or the desktop onto any place that accepts images. The usual **Upload / Add photos** buttons are still there, and on iPhone tapping them still opens the photo picker. Buttons and drops go through the same upload code (`src/store/uploads.tsx`).

**Where you can drop images**
- **Goal panel:** drop on the empty picture area or on **Add** to add photos. Drop on the main photo to replace it.
- **Board view (Pinterest cards), Mood view tiles and Bingo squares:** drop on a goal to add a photo to it.
- **Board settings:** the cover image.
- **Home page:** the "us" photo, the two board covers, and the "Upload a memory" quick action.
- **New goal form:** drop several photos before saving.
- **Memory Wall:** drop on the gallery (several at once makes several memories). Drop on the photo inside an open memory to replace it.
- **Our First Home:** drop on the inspiration gallery (the photos go to the room you've selected). Drop on an inspiration photo to replace it, or on a wishlist item to set or replace its picture. The item form accepts drops too.
- **Dream Jar, Timeline and Relationship milestone forms:** the photo fields.
- **Soundtrack, "type it in" song form:** the cover art.

**How it behaves**
- While you drag, the target shows a dashed highlight in that section's colours with "Drop your image here" (or "Drop to replace").
- A small tray in the bottom-left corner shows each file: a thumbnail, progress, then done or failed. You can cancel or retry, and several files are processed one after another.
- **Replacing is safe.** The new photo is uploaded and saved first. The old file is only removed after that succeeds. If anything fails, the old photo stays.
- Only images are accepted: JPEG, PNG, WebP, GIF, HEIC/HEIF and AVIF, up to 50 MB each. Anything else, such as a PDF or a text file, is refused with a clear message, and nothing is saved.
- Dropping the same file twice by accident only adds it once.
- If a file is dropped outside a drop area, the browser doesn't open it and leave the app. A short hint appears instead.
- Previews use temporary browser links that are released as soon as they are no longer shown.
- No database changes were needed for this phase.

## Environment variables

| Where | Name | Needed for |
|---|---|---|
| Vercel | `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` | everything (without them: demo mode) |
| Vercel | `VITE_SPOTIFY_CLIENT_ID` | optional Spotify search and playlist sync |
| Supabase secrets | `SPOTIFY_CLIENT_ID`, `SPOTIFY_CLIENT_SECRET`, `SPOTIFY_REDIRECT_URIS` | the `spotify` Edge Function |

Never put the Supabase **service_role** key or the Spotify **Client Secret** in Vercel or in the code.

## What has been tested, and what hasn't

**Tested here:**
- TypeScript checks and the production build.
- Every route on desktop and at iPhone SE width (375 px), checking for console errors and horizontal overflow.
- The demo flows, driven by a script: creating a bingo card, adding and removing squares, tapping a square without completing it, line celebrations, pinning goals, sticky notes, the photo viewer, monthly challenges and Wrapped image export.
- Upgrading a saved phase-1 demo.
- All four SQL migrations, run on a real Postgres engine (PGlite) with Supabase-like stubs:
  - re-running them is safe;
  - the existing bingo is preserved;
  - names are corrected;
  - strangers are rejected at signup;
  - RLS hides data from non-members and blocks their writes;
  - one person can't edit the other's profile.

**Phase 3, tested here:**
- Real mouse-wheel events on all 25 routes, in light and dark.
- Wheel scrolling inside panels while the page behind stays put.
- No horizontal overflow at 375 px or on desktop, measured with the safety clip turned off.
- The theme is kept separately per person across reloads and sign-outs.
- Sounds: none before the first interaction; mute really silences them.
- Every music flow in the demo:
  - pasting a Spotify link, using a mocked oEmbed response in Spotify's documented format;
  - keeping history when a song is changed;
  - playlist favourites and removal;
  - album ratings and the diary;
  - Memory Wall songs;
  - the Wrapped music slides.
- Migrations 005 and 006 on Postgres, including re-runs. Spotify tokens are unreadable by signed-in users.
- The Edge Function passes Deno's type check and answers correctly when unconfigured (503) and when unauthenticated (401).

**Phase 4, tested here** (by script, with real `DataTransfer` drag events carrying real image files):
- Dropping several photos on an empty goal, then replacing the main photo (the photo count stays the same and the old file is swapped).
- Dropping onto a Pinterest card, a Bingo square and the Memory Wall (3 files make 3 memories).
- Replacing a memory's photo (the caption is kept).
- The home photo and a board cover dropped from the home page.
- The Our First Home gallery (with the selected room kept) and a wishlist item.
- The Timeline form (2 photos), the Dream Jar form and a manual song cover.
- A `.txt` file is refused with a message, and nothing is saved.
- The same file dropped twice at once is saved once.
- A drop outside any area doesn't navigate away.
- Everything is still there after a reload.
- As Paige in dark mode, with highlight screenshots in light and dark.
- On a 375 px touch screen, the "Add photos" button still opens the file picker (accepting images and HEIC, multiple), with no overflow.
- Wheel scrolling still works, and there were no console errors.

**Not tested here** (no access to your Supabase project, a real Spotify app or a real iPhone):
- The real Spotify login, search and playlist sync.
- Real logins.
- Realtime delivery between two devices.
- Signed photo links.
- Storage uploads and deletions.
- Safari's own behaviour on a real iPhone.
- Drag-and-drop from a real desktop (only simulated drag events were used here; Chrome, Safari and Firefox all send the same events).

Please check these in your first session. Here's a 2-minute test: sign in on both phones, then add a goal on one and watch it appear on the other. Then lock one phone for a minute, unlock it and edit something. The app re-fetches everything and rebuilds the realtime connection when it comes back to the foreground.

## Not included / ideas for later

- **Push notifications** are not included. The spec asked for nothing disruptive, so updates show up quietly in the activity feed instead.
- **Offline editing** is not supported. The app shell loads offline, but changes need a connection.
- In the Pinterest board, sticky notes sit *between* goals in the board's order (move them with **Arrange**). They can't be dragged to free x/y positions, which wouldn't survive switching between phone and desktop layouts.
- **Wrapped export:**
  - "Save as PDF" uses the browser's print dialog. On iPhone that's Share → Print → pinch out → Save to Files.
  - "Save as images" downloads one PNG per slide. On iPhone Safari, each image may open in a new tab for you to save.
- Currency for the home budget is chosen in the Budget tab (AUD by default).
