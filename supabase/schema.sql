-- Quran Sources: per-user notes, highlights, bookmarks, plan progress, verdicts.
-- Optional. Run once in the Supabase SQL editor, then fill in site/app/config.js.
create table if not exists public.quran_user_data (
  user_id    uuid        not null references auth.users (id) on delete cascade,
  kind       text        not null check (kind in ('notes','highlights','bookmarks','plans','verdicts','answers')),
  key        text        not null,
  value      jsonb       not null,
  updated_at timestamptz not null default now(),
  primary key (user_id, kind, key)
);
alter table public.quran_user_data enable row level security;
create policy "own rows: select" on public.quran_user_data for select to authenticated using ((select auth.uid()) = user_id);
create policy "own rows: insert" on public.quran_user_data for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "own rows: update" on public.quran_user_data for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "own rows: delete" on public.quran_user_data for delete to authenticated using ((select auth.uid()) = user_id);
