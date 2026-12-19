-- ============================================================================
-- 006 — Personal preferences (theme + sounds) and OUR SOUNDTRACK 2027.
--
-- ADDITIVE ONLY: new columns with defaults and new tables. Nothing is dropped,
-- renamed or deleted. Safe to run more than once.
-- ============================================================================

-- ---------------------------------------------------------------- per-person preferences
alter table public.profiles add column if not exists appearance text check (appearance in ('light', 'dark'));
alter table public.profiles add column if not exists sound_enabled boolean not null default true;
alter table public.profiles add column if not exists sound_volume real not null default 0.22 check (sound_volume between 0 and 1);
-- shown in Settings ("Connected as …"); written only by the Spotify edge function
alter table public.profiles add column if not exists spotify_name text;
alter table public.profiles add column if not exists spotify_connected_at timestamptz;

-- ---------------------------------------------------------------- music catalogue
-- One row per song/album we've saved, wherever it is used (playlist, song of the
-- month, memories…). Metadata comes from Spotify, from a pasted link, or is typed in.
create table if not exists public.music_tracks (
  id            uuid primary key default gen_random_uuid(),
  kind          text not null default 'track' check (kind in ('track', 'album', 'playlist', 'artist', 'other')),
  title         text not null,
  artist        text,
  album         text,
  artwork_url   text,                 -- Spotify-hosted artwork (i.scdn.co)
  artwork_path  text,                 -- or an image we uploaded ourselves (storage bucket "vision")
  spotify_url   text,
  spotify_id    text,
  spotify_uri   text,
  duration_ms   int,
  release_date  text,
  source        text not null default 'manual' check (source in ('spotify', 'link', 'manual')),
  created_by    uuid references public.profiles(id) on delete set null,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
create index if not exists music_tracks_spotify_idx on public.music_tracks(spotify_id);

-- Themed collections: "Our 2027", "Road Trips", "Date Nights"…
create table if not exists public.music_collections (
  id                   uuid primary key default gen_random_uuid(),
  title                text not null,
  description          text,
  color                text,
  position             double precision not null default 0,
  spotify_playlist_id  text,          -- set only after a real sync to Spotify
  spotify_playlist_url text,
  spotify_synced_at    timestamptz,
  spotify_synced_by    uuid references public.profiles(id) on delete set null,
  created_by           uuid references public.profiles(id) on delete set null,
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now()
);

create table if not exists public.playlist_items (
  id            uuid primary key default gen_random_uuid(),
  collection_id uuid not null references public.music_collections(id) on delete cascade,
  track_id      uuid not null references public.music_tracks(id) on delete cascade,
  note          text,
  favourite     boolean not null default false,
  position      double precision not null default 0,
  added_by      uuid references public.profiles(id) on delete set null,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
create index if not exists playlist_items_collection_idx on public.playlist_items(collection_id, position);

-- Song of the Month: every choice is kept, the latest one per month+person is "current".
create table if not exists public.songs_of_the_month (
  id          uuid primary key default gen_random_uuid(),
  month       text not null check (month ~ '^\d{4}-\d{2}$'),
  scope       text not null check (scope in ('blue', 'green', 'shared')),
  track_id    uuid not null references public.music_tracks(id) on delete cascade,
  note        text,
  selected_by uuid references public.profiles(id) on delete set null,
  selected_at timestamptz not null default now(),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index if not exists sotm_month_idx on public.songs_of_the_month(month, scope, selected_at desc);

create table if not exists public.albums_of_the_month (
  id              uuid primary key default gen_random_uuid(),
  month           text not null check (month ~ '^\d{4}-\d{2}$'),
  scope           text not null check (scope in ('blue', 'green')),
  track_id        uuid not null references public.music_tracks(id) on delete cascade,
  rating          int check (rating between 1 and 10),
  review          text,
  favourite_track text,
  selected_by     uuid references public.profiles(id) on delete set null,
  selected_at     timestamptz not null default now(),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);
create index if not exists aotm_month_idx on public.albums_of_the_month(month, scope, selected_at desc);

-- Songs that remind us — optionally tied to a photo on the Memory Wall
create table if not exists public.music_memories (
  id          uuid primary key default gen_random_uuid(),
  track_id    uuid not null references public.music_tracks(id) on delete cascade,
  title       text not null,
  story       text,
  memory_date date,
  memory_id   uuid references public.memories(id) on delete set null,
  added_by    uuid references public.profiles(id) on delete set null,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index if not exists music_memories_memory_idx on public.music_memories(memory_id);

create table if not exists public.music_diary_entries (
  id         uuid primary key default gen_random_uuid(),
  entry_date date not null default current_date,
  scope      text not null default 'shared' check (scope in ('blue', 'green', 'shared')),
  prompt     text,
  body       text not null default '',
  track_id   uuid references public.music_tracks(id) on delete set null,
  created_by uuid references public.profiles(id) on delete set null,
  updated_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ---------------------------------------------------------------- Spotify tokens (server-only)
-- Never readable from the browser: RLS on with NO policies, and no grants.
-- Only the "spotify" Edge Function (service role) reads/writes this table.
create table if not exists public.spotify_connections (
  user_id         uuid primary key references public.profiles(id) on delete cascade,
  spotify_user_id text,
  access_token    text not null,
  refresh_token   text,
  expires_at      timestamptz not null,
  scope           text,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);
alter table public.spotify_connections enable row level security;
revoke all on public.spotify_connections from anon, authenticated;

-- ---------------------------------------------------------------- triggers, RLS, realtime, grants
do $$
declare t text;
begin
  foreach t in array array[
    'music_tracks','music_collections','playlist_items','songs_of_the_month',
    'albums_of_the_month','music_memories','music_diary_entries'
  ] loop
    execute format('drop trigger if exists touch_%1$s on public.%1$I', t);
    execute format('create trigger touch_%1$s before update on public.%1$I for each row execute function public.touch_updated_at()', t);
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists "members read" on public.%I', t);
    execute format('create policy "members read" on public.%I for select to authenticated using (public.is_member())', t);
    execute format('drop policy if exists "members write" on public.%I', t);
    execute format('create policy "members write" on public.%I for all to authenticated using (public.is_member()) with check (public.is_member())', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
    execute format('revoke all on public.%I from anon', t);
    begin
      execute format('alter publication supabase_realtime add table public.%I', t);
    exception when duplicate_object then null;
    end;
  end loop;
end $$;
drop trigger if exists touch_spotify_connections on public.spotify_connections;
create trigger touch_spotify_connections before update on public.spotify_connections for each row execute function public.touch_updated_at();

-- A first collection to start with
insert into public.music_collections (title, description, position)
select 'Our 2027', 'The songs that soundtracked our year', 1
where not exists (select 1 from public.music_collections);
