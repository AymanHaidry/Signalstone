-- The Family Archive — initial schema
-- Run this file in Supabase SQL Editor. No personal records are seeded.

create extension if not exists pgcrypto;

create table if not exists public.family_members (
  user_id uuid primary key references auth.users(id) on delete cascade,
  role text not null default 'contributor' check (role in ('owner','editor','contributor','viewer')),
  created_at timestamptz not null default now()
);

create or replace function public.is_family_member()
returns boolean language sql stable security definer set search_path = public
as $$ select exists (select 1 from public.family_members where user_id = auth.uid()); $$;

create or replace function public.family_role()
returns text language sql stable security definer set search_path = public
as $$ select role from public.family_members where user_id = auth.uid() limit 1; $$;

create table if not exists public.people (
  id uuid primary key default gen_random_uuid(),
  display_name text not null check (length(trim(display_name)) > 0),
  birth_year integer,
  death_year integer,
  summary text,
  branch text,
  visibility text not null default 'family' check (visibility in ('public','family','private')),
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint valid_years check (
    (birth_year is null or birth_year between 1 and 2200) and
    (death_year is null or death_year between 1 and 2200) and
    (birth_year is null or death_year is null or death_year >= birth_year)
  )
);

create table if not exists public.relationships (
  id uuid primary key default gen_random_uuid(),
  person_id uuid not null references public.people(id) on delete cascade,
  related_person_id uuid not null references public.people(id) on delete cascade,
  relationship_type text not null check (relationship_type in ('parent','spouse','sibling','guardian')),
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  check (person_id <> related_person_id),
  unique(person_id, related_person_id, relationship_type)
);

create table if not exists public.events (
  id uuid primary key default gen_random_uuid(),
  person_id uuid references public.people(id) on delete cascade,
  title text not null,
  event_type text not null default 'milestone',
  event_date date,
  place text,
  description text,
  visibility text not null default 'family' check (visibility in ('public','family','private')),
  source_id uuid,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);

create table if not exists public.sources (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  source_type text not null default 'other',
  citation text,
  source_url text,
  notes text,
  verification_status text not null default 'unverified'
    check (verification_status in ('verified','family_reported','estimated','unverified','disputed')),
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);

create table if not exists public.claim_sources (
  claim_id uuid not null references public.events(id) on delete cascade,
  source_id uuid not null references public.sources(id) on delete cascade,
  primary key (claim_id, source_id)
);

create index if not exists people_visibility_idx on public.people(visibility);
create index if not exists people_name_idx on public.people using gin (to_tsvector('simple', display_name));
create index if not exists relationships_person_idx on public.relationships(person_id);
create index if not exists events_person_idx on public.events(person_id);

alter table public.family_members enable row level security;
alter table public.people enable row level security;
alter table public.relationships enable row level security;
alter table public.events enable row level security;
alter table public.sources enable row level security;
alter table public.claim_sources enable row level security;

-- Public visitors can only read explicitly published records.
create policy "public and authorised family can read people" on public.people
for select using (
  visibility = 'public'
  or (
    public.is_family_member()
    and (
      visibility = 'family'
      or created_by = auth.uid()
      or public.family_role() in ('owner','editor')
    )
  )
);

create policy "family can add people" on public.people
for insert to authenticated with check (public.is_family_member() and created_by = auth.uid());

create policy "editors can update people" on public.people
for update to authenticated
using (public.family_role() in ('owner','editor'))
with check (public.family_role() in ('owner','editor'));

create policy "family can delete people" on public.people
for delete to authenticated using (public.family_role() in ('owner','editor'));

create policy "members can read own membership" on public.family_members
for select to authenticated using (user_id = auth.uid());

create policy "family can read relationships" on public.relationships
for select using (public.is_family_member());

create policy "family can manage relationships" on public.relationships
for all to authenticated using (public.is_family_member()) with check (public.is_family_member() and created_by = auth.uid());

create policy "public and authorised family can read events" on public.events
for select using (
  visibility = 'public'
  or (
    public.is_family_member()
    and (
      visibility = 'family'
      or created_by = auth.uid()
      or public.family_role() in ('owner','editor')
    )
  )
);

create policy "family can manage events" on public.events
for all to authenticated using (public.is_family_member()) with check (public.is_family_member() and created_by = auth.uid());

create policy "family can read sources" on public.sources
for select using (public.is_family_member());

create policy "family can manage sources" on public.sources
for all to authenticated using (public.is_family_member()) with check (public.is_family_member() and created_by = auth.uid());

create policy "family can read claim sources" on public.claim_sources
for select using (public.is_family_member());

create policy "family can manage claim sources" on public.claim_sources
for all to authenticated using (public.is_family_member()) with check (public.is_family_member());

-- Storage bucket for archive files. Create it manually or uncomment:
-- insert into storage.buckets (id, name, public) values ('family-archive','family-archive',false)
-- on conflict (id) do nothing;
-- Keep the bucket private. Add storage policies after deciding who may upload/download.
