# OURS

*A little world of our own.* (The project started as **Vision Board 2027**. The repository, database and backups keep that name internally, so nothing had to move.)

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
4. Run `003_fix_names.sql`, `004_phase2.sql`, `005_grants.sql`, `006_soundtrack_prefs.sql` and `007_service_role_grants.sql` the same way, in that order (new query → paste → Run).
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

Then do the same with **`005_grants.sql`** (fixes "permission denied for table …" on newer Supabase projects) and **`006_soundtrack_prefs.sql`** (dark mode & sound preferences per person, and Our Soundtrack 2027), then **`007_service_role_grants.sql`** (lets the Spotify Edge Function read the tables; fixes "This vision board is private." when connecting Spotify).

**OURS Phase 6:** `012_future.sql` — see “Phase 6” below (backup first, then check the letter lock with both accounts).

**OURS Phase 5:** `011_finances.sql` — see “Phase 5” below (backup first, then check privacy with both accounts).

**OURS Phase 4:** `010_kitchen.sql` — see “Phase 4” below.

**OURS Phase 3:** `009_calendar_map.sql` + the `geo` function — see “Phase 3” below for the exact steps.

**OURS Phase 2:** after making a fresh backup (Settings → Backup → download the ZIP and keep it somewhere safe), run **`008_vision_board.sql`** the same way. It only *adds* columns and two tables (see “Phase 2” below); every existing goal, memory, dream and reflection stays exactly as it is. Until it has run, the app works as before and simply hides the new goal, reset, memory and dream options.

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

**Already added before the OURS rename?** iOS keeps the old icon and name until you re-add it:
1. Press and hold the old "Vision 2027" icon → **Remove App** → **Remove from Home Screen** (this deletes only the shortcut; your data lives in Supabase and is untouched).
2. Open the site in Safari and refresh it once (pull down on the page).
3. **Share** → **Add to Home Screen**. The name field should now say **OURS** with the navy CP icon. Tap **Add**.
4. If the old icon still appears, close Safari fully (swipe it away), open the site again and repeat step 3. On stubborn devices: Settings → Safari → Advanced → Website Data → find the site → Delete, then repeat. (This clears the browser cache only, not your data.)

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

## Phase 6 (OURS): Our Future — Future Letters, Experiences, Rewards

Migration **`012_future.sql`** (additive, one transaction, safe to re-run). It creates 8 tables, a private Storage bucket **`letters`** and their security rules, and adds **optional, empty columns** to three existing tables (`bucket_list_items`, `memories.experience_id`, `fin_transactions.experience_id`). No existing row, column or policy is rewritten or removed. No Edge Function, no scheduled job, no API key.

**Set-up, in this order**
1. **Backup first:** Settings → Backup → download the ZIP (each of you, if you use personal finances).
2. Push this version to GitHub (Vercel deploys it). Until step 3, Experiences keeps working as the old Bucket List and the other Our Future pages say they need the migration.
3. Supabase → **SQL Editor → New query** → paste `supabase/migrations/012_future.sql` → **Run**.
4. Our Future → Future Letters → the globe button → choose **our time zone** (used for every new letter).
5. **Check the lock with both accounts** (5 minutes; test letters, deleted afterwards):
   - Cristian: write a letter **to Paige** that opens **tomorrow**, seal it. Paige, on her phone: she sees a sealed envelope "From Cristian" and a countdown, **not** the title or the text.
   - Cristian: write a letter **to my future self** for tomorrow, seal it: Cristian himself now sees only the envelope. Paige doesn't see it at all.
   - Both: a **shared** letter, each writes a line, both press "I’m ready to seal": neither can read it any more.
   - The next day all three open (for the right people). Delete them afterwards (letters can be deleted by their author once opened).
   - Optional, for the technically curious: in the SQL Editor the letters are of course readable — see "Limits" below.

**How the lock works** (enforced by the database, not by the screen)
- The envelope (`future_letters`) holds who, for whom, when — never a title or text. Title, text, links and attachments live in separate tables (`future_letter_details`, `_parts`, `_files`) that the database returns only when `letter_readable()` says so, comparing the opening time with **the database’s own clock** (`now()`). A phone’s date, its time zone or anything in the browser can’t change that.
- Nothing has to run at midnight: every read is checked against the clock, so a letter "opens" the moment its time has passed. There are **no push notifications** — the letter shows as ready the next time you open the app.
- | type | draft | sealed, before the date | after the date |
  |---|---|---|---|
  | to my future self | author | nobody (not even the author) | author |
  | to the other person | author (the other doesn’t know) | author can reread; recipient sees the envelope only | both |
  | from both of us | both write their own part | nobody | both |
- Text can only be written in drafts, each person only their own part. Sealing, "ready" and "take it back" are database functions; nobody can set the status, date or recipient of a sealed letter. A personal or to-the-other letter can be taken back (unsealed) by its author before the date; a shared one can’t. Editing a shared draft cancels both "ready" marks.
- Attachments go to the private bucket `letters` (`<letter id>/…`), readable exactly when the text is. Letter content is never sent over Realtime, and the Activity log never contains a letter’s title or text (personal letters aren’t logged at all).
- "31 December 2027" = 00:00 on that day in the time zone you chose, stored as an exact instant.

**Our Experiences** is the Bucket List, grown up: same rows, same ids, plus status (Idea → Planned → Booked → In progress → Completed / Postponed / Cancelled), category, dates, budget, place, event, notes and photos. `done` follows the status (so badges and Wrapped keep counting). Old items with no status show as Idea, or Completed if they were ticked. `/bucket-list` now opens Experiences.

**Our Rewards**: personal or shared, unlocked by hand or when a linked goal, milestone, experience or badge is really completed (checked on the live data — nothing assumed). A one-off reward can be redeemed once (enforced by the database, and a double tap records once). Redeeming never spends money by itself: "Record what it cost" opens the usual Our Finances editor with the estimate to correct, and the redemption keeps a link to that movement. No points system (decided in the proposal; can be added later).

**Links with the rest of OURS** — always to the original record, never a copy, never created without asking: Dream Jar → "Plan it as an experience" (dream marked planned; completed experience offers to mark it come true) · Vision Board goals show their experiences and rewards · Calendar: "Add to Our Calendar" creates one event (moving the date asks to move the event; cancelling asks before removing it), a read-only "experiences" layer, and events link back · Our Map: link an existing place, or "Find & add on Our Map" (search opens, the saved place is linked); places list their experiences · Our Finances: estimated budget vs real spending (movements linked to the experience, converted with the existing rates; each person sees only what they can see), savings goal link · Memory Wall: photos added from a lived experience become linked memories (only when you add them), and a memory shows its experience.

**Backups**: the new tables and files are exported. Letters follow the same rule as private finances, **plus time**: a backup contains a letter’s content only if the person making it could read it at that moment. **Sealed letters you can’t read yet are in your backup only as envelopes** — the manifest (`future_letters.content_not_included`) and the report say how many. Only the database itself (Supabase’s own backups, depending on your plan — check Database → Backups) holds them until they open.

**Limits (honest)**
- Whoever has access to the Supabase dashboard or the service-role key can read every letter. The rules protect against the app and its API, not against the owner of the project. Encrypting in the browser wouldn’t fix it: someone would have to hold the key until the date, and that someone would be the server.
- Demo mode imitates the rules in the browser using the device clock (demo only — the real lock is the database).
- The countdown uses the server’s time when it can; a letter that the countdown says is ready still opens only when the database agrees.

**Tests:** `supabase/tests/012_rls_test.sql` (local Postgres only: 74 checks — the three letter types with both people, a stranger and an anonymous visitor, Storage, sealing/unsealing, session time zone, "time passing", experiences/done sync, rewards) and `tests/future.test.ts`.

## Phase 5 (OURS): Our Finances — personal and shared money

Migration **`011_finances.sql`** (additive, one transaction, safe to re-run). It creates 13 tables (`fin_…`), 22 shared default categories, a private Storage bucket **`finance`** for receipts, and their security rules. It changes nothing that already exists. No bank connection, no API key, no paid service.

**Set-up, in this order**
1. **Backup first:** Settings → Backup → download the ZIP and keep it somewhere safe.
2. Push this version to GitHub (Vercel deploys it). Until step 3 the finance pages say they need the migration; everything else works as before.
3. Supabase → **SQL Editor → New query** → paste `supabase/migrations/011_finances.sql` → **Run**.
4. **Check privacy with both accounts** (takes 5 minutes, use made-up amounts you delete afterwards):
   - Cristian: create a *personal* account "Test C" and a *shared* account "Test joint"; add a small expense to each.
   - Paige, on her phone: Our Finances → Accounts must show **only** "Test joint". Transactions → Personal must be empty; Shared shows the joint expense.
   - Paige: create a personal account "Test P". Cristian must not see it.
   - Delete the test movements and accounts afterwards (an account can be archived; one with no movements can be deleted).
5. Optional: Finances → ⚙ → set each person's personal base currency (shared defaults to AUD).

**Privacy model** — enforced by the database, not by hiding things on screen:
- Every account, category, movement, budget, goal, recurring item, import and scenario is either **personal** (owner only) or **shared** (both). Row-level security: `fin_visible(visibility, owner_id)`. The owner is always set by the database to the signed-in person and can't be changed.
- A personal record can't point at the other person's records, and a shared record can't point at a personal account (checked in the database).
- Receipts go to `finance/personal/<your id>/…` (only you can open them) or `finance/shared/…` (both).
- A transfer from your personal account into the joint account creates two linked movements: Paige sees only the shared side ("from Cristian"), never your account.
- Splits and settlements are between the two of you, so both of you see them — but not the payer's personal account.

**How the numbers work**
- Balances are always calculated: opening balance + movements. To match the bank, "Reconcile" adds one adjustment movement; history is never rewritten.
- Reports count only income, expenses and refunds. **Transfers, savings contributions, adjustments and settlements are never income or spending.** A refund reduces the original expense (in its category).
- A shared expense paid with a personal card and split: only your share counts as your spending; the rest is "owed" in Splits.
- Currencies are never mixed. Each movement keeps its original amount and currency; totals are converted with saved rates (Frankfurter / ECB, or your own, which wins) and marked "approx.". If a rate is missing, the amount is left out and the screen says which rate is needed.
- Recurring payments are **never** recorded automatically: due dates show as "scheduled" until you press "Mark paid" (once per date; the database refuses a duplicate). Reminders exist inside the app only — no push notifications.
- What If is a simulator: it never creates movements or changes balances, and assumes no returns unless you type a growth %.
- CSV import: read in the browser only (the file isn't uploaded or kept), preview with duplicate detection, nothing added until you confirm, and each import can be undone.

**Links with the rest of OURS:** recurring payments as a "Scheduled payments" layer in Our Calendar (or as a real event; private if personal); "Spent here" on Our Map places; savings goals linked to Vision Board goals; "Record what we paid" on finished shopping lists in Our Kitchen (opens the editor — never records by itself); grocery budgets show the meal-plan estimate.

**Backups:** the 13 tables and receipts/goal covers are exported. Because of the privacy rules, **each person's backup contains the shared finances and only their own personal finances** (marked `per_person` in the manifest). A complete financial backup therefore needs a backup from **each** of you.

**Tests:** `npm test` (`tests/finance.test.ts`: balances, transfers, refunds, splits, currency, budgets, goals, recurring dates, simulator, CSV) and `supabase/tests/011_rls_test.sql` (local Postgres only: privacy between the two accounts, outsiders/anon see nothing, integrity checks).


Migration **`010_kitchen.sql`** (additive, one transaction, safe to re-run). It creates 9 tables and the default categories, and changes nothing that already exists. No Edge Function, no API key and no new paid service.

**Set-up, in this order**
1. **Backup first:** Settings → Backup → download the ZIP and keep it.
2. Push this version to GitHub (Vercel deploys it). Until step 3, the kitchen pages say they need the migration; everything else works as before.
3. Supabase → **SQL Editor → New query** → paste `supabase/migrations/010_kitchen.sql` → **Run**.

**How the parts connect**: save a recipe → plan it → the shopping list adds up every planned recipe for the dates you choose and takes away what's in the pantry → tick things as you buy them and put them away in the pantry → mark the meal as Prepared and, if you want, take its ingredients out of the pantry. Planned meals also show in Our Calendar.

- **Ingredient identity.** Lines only add up when they point to the same entry in the shared ingredient catalogue. Typed names are matched exactly (lower case, no accents, regular English plural, saved alternative spellings) — never by "looks similar". Similar names are only *suggested*; picking one remembers the spelling. Duplicates can be merged (Recipes → Ingredients).
- **Units.** g/kg, ml/l/tsp (5 ml)/tbsp (15 ml)/cup (250 ml), pieces and named pieces (cloves, cans, slices…), plus pinch / to taste / optional. Mass with mass and volume with volume are converted; between kinds only if you entered the data (weight of one piece, grams per ml). Otherwise they stay as separate lines of the same ingredient.
- **History.** Each planned meal keeps a copy of its recipe. Future meals that are still "Planned" follow recipe edits; past, prepared, skipped or changed meals keep their copy. Archiving or deleting a recipe never changes past plans.
- **Shopping list.** "Update from the plan" never touches purchased items or lines you added or edited by hand; each generated line shows how it was worked out. Finished lists go to History and can be reused.
- **Pantry.** Never below zero; nothing is taken out automatically — only when you confirm (after marking a meal as Prepared, once per meal). Expiry and "running low" are shown inside the app only (no notifications).
- **Our Calendar.** Planned meals are a read-only "Meals" layer (Filters). "Add to Our Calendar" on a meal creates one real event (category Food & Restaurants) that follows the meal's changes; removing the meal asks whether to remove the event too. Meal times are set in Kitchen → Insights.
- **Our Map.** "Eating out" meals link to a saved place (no address copied); the place shows "Meals planned here".
- **No connection in the shop.** Ticking/unticking shopping items works offline: the change is kept on that phone and sent when it's back online. Everything else needs a connection.
- **Estimates.** Nutrition (from label values per 100 g that you enter, or entered per recipe by hand) and costs (prices you enter, currency from Settings) are always labelled as estimates, with how many ingredients were counted. Not medical measurements.

**Also fixed:** the app used to load each table with a single request, and Supabase returns at most 1,000 rows per request, silently dropping the rest. Tables are now loaded in pages of 1,000.

**Backups:** the 9 tables and recipe photos (cover and gallery) are exported like everything else. Everything in the kitchen is shared, so there are no per-person exclusions. Recipe photos removed from a recipe stay in Storage (nothing is ever deleted from Storage by the kitchen).

**Tests:** `npm test` (ingredient parsing, matching, scaling, aggregation, pantry maths, history) and `supabase/tests/010_rls_test.sql` (local Postgres only) — members collaborate, outsiders and anon see nothing, deletes never cascade into the calendar or the map.

## Phase 3 (OURS): Our Calendar and Our Map

Migration **`009_calendar_map.sql`** (additive, one transaction, safe to re-run) + Edge Function **`geo`**. Nothing existing is changed.

**Set-up, in this order**
1. **Backup first:** Settings → Backup → download the ZIP and keep it.
2. Push this version to GitHub (Vercel deploys it). Until step 3, the two new pages say they need the migration; everything else works as before.
3. Supabase → **SQL Editor → New query** → paste `supabase/migrations/009_calendar_map.sql` → **Run**. It creates 7 tables and the default categories.
4. **Routes (walk / bike / drive):** create a free account at openrouteservice.org, copy your API key, then Supabase → **Edge Functions → Secrets → Add** `ORS_API_KEY` = your key. (Optional: `GEO_APP_URL` = your site address.)
5. **Deploy the `geo` function:** Supabase → **Edge Functions → Deploy a new function → Via Editor**, name it exactly **`geo`**, paste `supabase/functions/geo/index.ts`, **Deploy** (leave “Verify JWT” on). Without it you can still drop pins by hand; search and routes show a clear message instead.

**What's inside**
- **Our Calendar** (`/calendar`): month, week, day and agenda views (FullCalendar v6, MIT); quick create by tapping a day/slot; drag to move or resize (desktop and touch), and on any device you can change date/time in the event itself; search; filters by whose and category; Timeline dates as an optional read-only layer; editable categories (9 defaults).
  - **Repeats** use one row per series with an RFC 5545 rule, expanded only for the dates on screen — never copied — in the event's own time zone (a 07:00 gym stays at 07:00 across daylight-saving changes). Single-day changes are *exceptions*; editing or deleting offers *only this / this and following / the whole series*.
  - **Privacy:** Together (both edit), personal (both see, only the owner edits), personal + **Private** (only the owner sees it). Enforced by Row Level Security in the database, not just hidden in the app.
  - **Reminders:** shown inside OURS (and as a browser notification if allowed) while it is open — they do **not** fire when OURS is closed. For that, use **“Add to my phone's calendar”** (.ics with the alarm); note the phone copy doesn't update if you change the event later. Push notifications are a possible later step.
- **Our Map** (`/map`): real interactive map (Leaflet + OpenStreetMap tiles, attribution shown); search (OpenStreetMap/Nominatim through the `geo` function, on Enter — Nominatim forbids autocomplete and allows 1 request/second, which the function enforces and caches) or drop a pin; categories (11 defaults) and statuses Want to Go / Visited / Favourite / Not Interested; visit history; the map opens where most of your places are.
  - **Nearby** with 1/3/5/10/20 km radius, **Plan** mode (pick places, see straight-line distances, check walk/drive routes, create the calendar event with those places). Straight-line distances are always labelled as such.
  - **Routes** via openrouteservice (free plan: 2,000 routes/day, 40/minute): distance and estimated time, no live traffic. **Public transport** is not calculated in OURS: it opens Google Maps or Apple Maps.
  - Editing a place's name or address never moves its pin; “Move pin” does, and “Put it back” returns it to where it was first saved.
- **Links:** events can hold several saved places (in order) or a free-text address. Deleting a place never deletes an event — the event keeps the place's name. A visit is never recorded automatically; “Mark as visited” can point to a past event.

**Backups:** the 7 tables and place photos are exported like everything else. Private events belong to their owner, so each backup contains its maker's private events but not the other person's — the backup says so (COMPLETE WITH EXCLUSIONS). For a copy of everything, each of you downloads a backup.

**Free services and their limits** — OSM tiles: light use with attribution, no offline download. Nominatim: 1 req/s overall, no autocomplete. openrouteservice: 2,000 routes/day, non-commercial. Google/Apple Maps links: no key. Cost: €0.

**Tests:** `npm test` (recurrence/time zones, distances, backups) and `supabase/tests/009_rls_test.sql` — run against a *local* Postgres only, never production — checks the privacy rules as Cristian, Paige and an outsider.

## Phase 2 (OURS): a Vision Board that measures, reflects and remembers

Migration **`008_vision_board.sql`** (additive, one transaction, safe to re-run). Nothing is dropped, renamed or deleted.

| Where | Added | Used for |
|---|---|---|
| `objectives` | `progress_type` (`simple` default), `target_value`, `current_value`, `unit`, `dream_id` | Numeric goals (7 / 20 books → 35%) and the dream a goal grew from |
| `goal_milestones` (new) | ordered steps with done / done_at / done_by | Milestone goals (visa → flights → move) |
| `goal_progress_entries` (new) | every numeric update: delta, value after, who, when | Honest monthly and yearly progress |
| `monthly_reflections` | `proud`, `struggled`, `learned`, `favourite_memory`, `habits`, `important_dates`, `focus_goal_ids`, `closed_at` | Looking back / Looking ahead, linked goals, done months |
| `memories` | `path` may be empty; `title`, `favorite`, `objective_id`, `dream_id` | Text-only memories, favourites, links to achievements and dreams |
| `dream_jar_items` | `status` (`saved` default), `scope` (`shared` default), `target_date`, `completed_at`, `completed_by` | In the jar / Planned / Lived, whose dream, dates |

- **Goals** (`src/lib/goals.ts`, `src/store/goals.ts`, `src/components/goals/`): simple, numeric or steps; the progress type can be switched without losing steps or history. Board filters: Inspiration · Active · Paused · Completed. `PROGRESS_SOURCES` is where Our Fitness / Our Finances / Our Map can feed a numeric goal later.
- **Monthly Reset**: one reset per month (per person or together) holding *Looking ahead* (the plan), *in numbers* (counted from dated records only — nothing estimated; habits are not tracked yet so they are not shown) and *Looking back* (the review). Past and “done” months open read-only; **Edit** unlocks them on purpose. Answers written before Phase 2 stay in their original fields (`achieve`, `excited`, `focus`, `accomplished`, `improve`).
- **Memory Wall**: search, wall or timeline layout, month jump, favourites, “Browse photos” viewer, text-only memories, link to a goal.
- **Dream Jar**: In the jar / Planned / Lived, category and owner filters, random pick from the jar, **turn into a goal** (the goal points at the dream; the dream is kept), **save as a memory** when lived. Completing a goal that came from a dream offers to mark the dream as lived — never automatically.
- **Wrapped**: until the year is over the real view is labelled **LIVE PREVIEW · YEAR SO FAR**. “Create final Wrapped” freezes a copy in `app_settings` (`wrapped.final.2027`), which backups include; letters stay editable. The sample stays clearly marked as made-up.
- **Dark mode**: common pages, Ours and Our First Home use neutral graphite (`#202124` / `#292A2D` / `#303134`, lines `#414247`, text `#F1F1F1` / `#B0B3B8`). Cristian's and Paige's boards keep their own night colours; light mode is unchanged.
- **Backups**: the two new tables use the same member-only RLS as everything else, so the in-app backup exports them like any other table; their links are part of the integrity report.

## Phase 1 (OURS): brand, navigation and design system

- **Brand** lives in `src/components/brand/`: `marks.ts` holds the monogram and wordmark geometry as plain SVG paths plus the palette and tagline; `Logo.tsx` exports `<Logo/>` (monogram + OURS), `<Monogram/>` (compact, `tone="mono"` uses the text colour, `tone="duo"` is the ivory/soft-blue app-icon look) and `<Wordmark/>`. No font is needed to render the logo.
- **Palette:** Midnight Navy `#14233D`, Soft Blue `#AFC6E5`, Warm Ivory `#F5F3ED`, Muted Sage `#A7B9A2`, Deep Slate `#29384D`, Soft Sand `#E8DCCB`. They drive the common `home` theme in `src/index.css` (light: ivory/navy; dark: neutral graphite since Phase 2). Cristian's, Paige's, the shared board, Soundtrack and Our First Home keep their own themes.
- **Navigation** is defined once in `src/lib/nav.ts` and rendered by `src/components/Layout.tsx`:
  - desktop/tablet: OURS logo · Home · **Our Vision ▾ · Our Life ▾ · Our Future ▾** · live dot · sound · light/dark · settings menu, plus a sub-bar with the sibling pages of the area you're in;
  - mobile: bottom bar **Home · Cristian · Paige · Ours · Explore**; Explore is a grouped sheet (Our Vision, Our Life, Our Future, Account) with the appearance and sound switches.
  - **Our Kitchen, Our Fitness, Our Finances** are listed in `FUTURE_AREAS` but hidden until they have real pages. To launch one, add its items and move it into `AREAS`.
- **Icons:** `public/icons/` → `icon.svg` (favicon), `favicon-32.png`, `apple-touch-icon.png` (180×180, opaque navy), `icon-192.png`, `icon-512.png` and `icon-maskable-512.png` (extra safe-zone padding for Android). The service-worker cache was renamed to `ours-shell-v2` so installed copies fetch the new shell.
- **Unchanged on purpose:** the light/dark preference key (`vb27-appearance`) and per-person prefs, so nobody's setting resets; the backup format and its `app.name` field, so old and new backups stay compatible; the database, Storage, auth, RLS, edge functions and Spotify.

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

## Phase 0.2: backup audit and fixes

**How a backup is classified now.** One set of rules (`src/lib/backup/status.ts`) is used twice. The exporter applies it to what it read. The validator applies it again to what is really inside the finished ZIP. The screen shows the stricter of the two results, and the ZIP's integrity can only lower it.

| Result | Meaning |
| --- | --- |
| **COMPLETE** | Every table and every file was exported and verified, and nothing was left out. |
| **COMPLETE WITH EXCLUSIONS** | Everything the app can read was exported and verified. The only things left out are documented, by-design items (`spotify_connections`, `allowed_members`). **This is the best possible result for this project** and the normal result of a good backup. |
| **INCOMPLETE** | Something required is missing, for example: a table not found, refused, failed or still changing; a file not downloaded or the wrong size; a Storage folder that could not be listed; an allow-list that cannot be rebuilt; a damaged table file; or a manifest that claims more than the ZIP contains. |
| **FAILED** | No usable ZIP: cancelled, session lost, or the ZIP itself is damaged. |

Every table gets an explicit status: `exported`, `excluded`, `restricted`, `inaccessible`, `missing` or `failed`. Every table created by the migrations must be accounted for.

**Consistency.** Before and after reading a table, the exporter records its row count and newest `updated_at`. If either changed, the table is read again, up to 3 times in total, and then marked failed. At the end every table is checked once more, and any change made after a table was read is listed. The backup is *not* a single point-in-time snapshot of the whole database; the manifest says so.

**allowed_members** can't be read by the app, by design. The backup can only **partly** rebuild it from `profiles` (same three columns, copied there at sign-up) into `reconstruction/allowed_members.sql`. Only people who already created an account are in it. An e-mail that was allowed but never signed up can't be recovered from any backup made by the app, and must be added by hand. If `profiles` can't rebuild even that, the backup is INCOMPLETE.

**Validation** reports eight checks separately: ZIP integrity (the CRC-32 of every entry, and every entry listed), JSON integrity, record counts and manifest totals, Storage files (size and SHA-256), table completeness, documented exclusions, relationships, and recovery limitations.

## Phase 0.1: Backup & Data Protection

**Settings → Backup & Data Protection → Create Complete Backup** downloads one ZIP with every database table and every photo. It **only reads** your data: it uses your normal sign-in and existing permissions. No migration, no new table, no change to any setting.

**What it does**
1. **Checks what is there.** It lists the tables (from the project's migrations, plus any extra table the server reports), counts each one and lists every file in the `vision` bucket. You see tables, records, files and an estimated size before anything starts.
2. **Exports every table.** It pages through each table in batches of up to 1,000 rows, ordered by `id` (keyset paging, so no duplicates and no gaps). It only stops on an empty page, so a lower *Max rows* setting can't cut it short. Each table is counted before and after: if the exported rows don't match, the table is marked failed and the backup INCOMPLETE. `activity_log` is exported in full.
3. **Downloads every file** with its original path, three at a time. It retries up to 3 times (1 s, 3 s, 9 s), checks each file's size against Storage and records a SHA-256 hash. If some files still fail, it asks whether to **retry them** or **finish without them** (then the backup is INCOMPLETE).
4. **Writes reports:** `database_summary`, `storage_summary`, `missing_files` (rows pointing at files that aren't in Storage), `orphan_files` (files nobody points to), `export_errors` and `integrity_report` (counts, sizes, every relationship).
5. **Builds the ZIP** as a stream. In Chrome/Edge on a computer it is written straight to a file you choose, using little memory. Other browsers keep it in memory, and very large backups are refused there with an explanation.
6. **Validates the finished ZIP** by re-reading it with a separate reader. It checks that every JSON parses and that the counts and every SHA-256 hash match. The result is COMPLETE, INCOMPLETE or FAILED, plus the validation outcome. A download button only appears for a ZIP that validated.

**Check a backup file** (same screen) validates any backup ZIP from your computer, again read-only.

**ZIP layout:** `manifest.json`, `data/<table>.json`, `files/<original path>`, `report/*.json`, `schema/migrations/*.sql`, `README.txt` (what everything is, and how a restore would work).

**Never in a backup:** passwords and sessions, the Spotify tokens (`spotify_connections`, secrets), API keys and server secrets. `allowed_members` is invisible to the app by design; only the people who already have an account can be rebuilt from `profiles`.

**Recommended routine:** once a month, and always before running any new SQL migration. Keep the file somewhere other than your computer too.

The engine is in `src/lib/backup/` and the screen in `src/components/settings/BackupSettings.tsx`. Tests: `npm test`, which runs `tests/backup.test.ts`.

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

**Phase 6 (Our Future), tested here:** migration 012 applied twice on local Postgres 16 with Supabase stubs, 74/74 security and integrity checks; `npm test` 158/158; a browser run of the demo with test data only (118 checks: every flow, Paige in a second window, no horizontal overflow at 1366 px and 390 px in light and dark) and every earlier browser suite again. **Not tested here:** the real Supabase project (the migration has not been run on it), the real `letters` bucket, and access through Supabase’s HTTP API (only direct database access was tested — see the report).

**Phase 5 (Our Finances), tested here:** migration 011 applied twice on local Postgres 16 with Supabase stubs, 50/50 RLS and integrity checks; `npm test` 142/142; a browser run of the demo with test data only (113 checks: every flow, Paige in a second window seeing only shared data, no horizontal overflow at 1366 px and 390 px in light and dark) and 8 checks of the Kitchen/Map links. **Not tested here:** the real Supabase project (the migration has not been run on it), the real Storage bucket, and Frankfurter (no internet access from the test machine — the "couldn't download a rate" path was tested, a successful download was not).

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
- Migrations 005, 006 and 007 on Postgres, including re-runs. Without 007, the server role gets "permission denied for table profiles"; with it, the server role can read. Spotify tokens are unreadable by signed-in users.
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

**Phase 0.2, tested here.** All with mock data, never a real project:
- 40 unit tests, including the 14 required scenarios.
- 3 deliberate code breakages, each caught by the tests.
- Browser runs in demo mode:
  - a good backup gave COMPLETE WITH EXCLUSIONS, and Python re-verified every hash, count and checksum;
  - an allow-list that could not be rebuilt gave INCOMPLETE, and the last usable backup stayed the earlier one;
  - the demo data was unchanged afterwards.

**Phase 0.1 (backup), tested here.** These checks run against mocks and the demo, never a real Supabase project:
- 23 unit tests:
  - paging past 1,000 rows, including a server that returns only 300 rows per page;
  - retries, and a table that keeps failing;
  - a row count that doesn't match;
  - an unexpected permission error;
  - downloads that fail, are retried and recover;
  - a truncated download;
  - an expired session, renewed and not renewable;
  - Storage listed in tiny pages;
  - a table found only on the server;
  - empty `profiles`;
  - saving to disk piece by piece;
  - cancelling;
  - a validator catching a changed byte, a truncated ZIP and a missing manifest;
  - SHA-256 against WebCrypto.
- The Supabase source run through a full backup with a client that throws on any write call. No write was attempted.
- A browser run in demo mode:
  - the downloaded ZIP was COMPLETE and validated;
  - Python checked every table and file hash independently;
  - the demo database and stored photos were byte-for-byte unchanged afterwards.

**Not tested here** (no access to your Supabase project, a real Spotify app or a real iPhone):
- The real Spotify login, search and playlist sync.
- Real logins.
- Realtime delivery between two devices.
- Signed photo links.
- Storage uploads and deletions.
- Safari's own behaviour on a real iPhone.
- The backup against your real Supabase project (only you can run it; it is read-only).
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
