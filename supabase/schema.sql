-- Signalstone Family Archive — Supabase schema
-- Run this entire file in Supabase SQL Editor.
-- IMPORTANT: this schema starts with all records restricted. Public access is opt-in.
create extension if not exists pgcrypto;

create table if not exists public.family_members (
  user_id uuid primary key references auth.users(id) on delete cascade,
  display_name text,
  role text not null default 'member' check (role in ('member','custodian')),
  approved boolean not null default false,
  created_at timestamptz not null default now()
);

create schema if not exists private;
revoke all on schema private from public;
grant usage on schema private to anon, authenticated;

create or replace function private.is_approved_family_member()
returns boolean language sql stable security definer set search_path = ''
as $$ select exists(select 1 from public.family_members where user_id = (select auth.uid()) and approved = true and (select auth.uid()) is not null); $$;

create or replace function private.is_family_custodian()
returns boolean language sql stable security definer set search_path = ''
as $$ select exists(select 1 from public.family_members where user_id = (select auth.uid()) and approved = true and role = 'custodian' and (select auth.uid()) is not null); $$;

revoke all on function private.is_approved_family_member() from public;
revoke all on function private.is_family_custodian() from public;
grant execute on function private.is_approved_family_member() to anon, authenticated;
grant execute on function private.is_family_custodian() to anon, authenticated;

create table if not exists public.people (
  id uuid primary key default gen_random_uuid(),
  full_name text not null,
  display_name text,
  birth_date date,
  death_date date,
  birth_place text,
  short_bio text,
  biography text,
  is_deceased boolean not null default false,
  parent_ids uuid[] not null default '{}',
  generation integer not null default 1,
  visibility text not null default 'restricted' check (visibility in ('restricted','family','public')),
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.events (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  event_date date,
  description text,
  person_id uuid references public.people(id) on delete set null,
  visibility text not null default 'restricted' check (visibility in ('restricted','family','public')),
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now()
);

create table if not exists public.places (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  region text,
  country text,
  description text,
  visibility text not null default 'restricted' check (visibility in ('restricted','family','public')),
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now()
);

create table if not exists public.media (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  kind text not null default 'other' check (kind in ('photo','document','other')),
  description text,
  source_note text,
  storage_path text,
  visibility text not null default 'restricted' check (visibility in ('restricted','family','public')),
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now()
);

create table if not exists public.notes (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  body text not null,
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now()
);

alter table public.family_members enable row level security;
alter table public.people enable row level security;
alter table public.events enable row level security;
alter table public.places enable row level security;
alter table public.media enable row level security;
alter table public.notes enable row level security;

-- Family members can see their own membership row. Custodians manage approvals.
create policy "members read own membership" on public.family_members for select
  using (user_id = auth.uid() or private.is_family_custodian());
create policy "custodians manage membership" on public.family_members for all
  using (private.is_family_custodian()) with check (private.is_family_custodian());

-- Public sees only explicitly public records. Approved family members see family records.
create policy "people visibility read" on public.people for select
  using (visibility = 'public' or (visibility = 'family' and private.is_approved_family_member()) or (visibility = 'restricted' and private.is_family_custodian()));
create policy "approved members create people" on public.people for insert
  with check (private.is_approved_family_member() and created_by = auth.uid());
create policy "approved members update people" on public.people for update
  using (private.is_approved_family_member()) with check (private.is_approved_family_member());
create policy "custodians delete people" on public.people for delete
  using (private.is_family_custodian());

create policy "events visibility read" on public.events for select
  using (visibility = 'public' or (visibility = 'family' and private.is_approved_family_member()) or (visibility = 'restricted' and private.is_family_custodian()));
create policy "approved members manage events" on public.events for all
  using (private.is_approved_family_member()) with check (private.is_approved_family_member());

create policy "places visibility read" on public.places for select
  using (visibility = 'public' or (visibility = 'family' and private.is_approved_family_member()) or (visibility = 'restricted' and private.is_family_custodian()));
create policy "approved members manage places" on public.places for all
  using (private.is_approved_family_member()) with check (private.is_approved_family_member());

create policy "media visibility read" on public.media for select
  using (visibility = 'public' or (visibility = 'family' and private.is_approved_family_member()) or (visibility = 'restricted' and private.is_family_custodian()));
create policy "approved members manage media" on public.media for all
  using (private.is_approved_family_member()) with check (private.is_approved_family_member());

create policy "notes visible to approved family" on public.notes for select
  using (private.is_approved_family_member());
create policy "approved members manage notes" on public.notes for all
  using (private.is_approved_family_member()) with check (private.is_approved_family_member());

-- Storage bucket for family scans and photographs. Keep it private.
insert into storage.buckets (id, name, public) values ('family-archive','family-archive',false)
on conflict (id) do nothing;
create policy "family members read archive files" on storage.objects for select
  using (bucket_id = 'family-archive' and private.is_approved_family_member());
create policy "family members upload archive files" on storage.objects for insert
  with check (bucket_id = 'family-archive' and private.is_approved_family_member());
create policy "custodians delete archive files" on storage.objects for delete
  using (bucket_id = 'family-archive' and private.is_family_custodian());

-- Bootstrap: after creating your own Supabase account, run this once with your auth.users UUID:
-- insert into public.family_members(user_id, display_name, role, approved)
-- values ('YOUR-AUTH-USER-UUID', 'Archive Custodian', 'custodian', true);

-- Explicit Data API privileges (RLS remains the row-level gate).
grant select on public.people, public.events, public.places, public.media to anon, authenticated;
grant insert, update, delete on public.people, public.events, public.places, public.media to authenticated;
grant select, insert, update, delete on public.notes to authenticated;
grant select on public.family_members to authenticated;
