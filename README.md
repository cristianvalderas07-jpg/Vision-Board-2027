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
4. Run `003_fix_names.sql` and then `004_phase2.sql` the same way (new query → paste → Run).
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

Both scripts can safely be run more than once. **Never re-run `001` or `002` on a live database** — they were for the first install only. Until `004` has been run, the app keeps working and shows a yellow banner on the new sections.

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

**Not tested here** (no access to your Supabase project or to a real iPhone):
- Real logins.
- Realtime delivery between two devices.
- Signed photo links.
- Storage uploads and deletions.
- Safari's own behaviour on a real iPhone.

Please check these in your first session. Here's a 2-minute test: sign in on both phones, then add a goal on one and watch it appear on the other. Then lock one phone for a minute, unlock it and edit something. The app re-fetches everything and rebuilds the realtime connection when it comes back to the foreground.

## Not included / ideas for later

- **Dark mode** was left out on purpose to protect the paper-and-ink look. The colour system uses CSS variables, so it could be added later.
- **Push notifications** are not included. The spec asked for nothing disruptive, so updates show up quietly in the activity feed instead.
- **Offline editing** is not supported. The app shell loads offline, but changes need a connection.
- In the Pinterest board, sticky notes sit *between* goals in the board's order (move them with **Arrange**). They can't be dragged to free x/y positions, which wouldn't survive switching between phone and desktop layouts.
- **Wrapped export:**
  - "Save as PDF" uses the browser's print dialog. On iPhone that's Share → Print → pinch out → Save to Files.
  - "Save as images" downloads one PNG per slide. On iPhone Safari, each image may open in a new tab for you to save.
- Currency for the home budget is chosen in the Budget tab (AUD by default).
#   V i s i o n - B o a r d - 2 0 2 7  
 