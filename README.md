# The Family Archive

An Apple-clean, museum-inspired family-history website. Built as a separate app on the `family-archive/museum-v1` branch so the existing Signalstone application on `main` remains untouched.

## Design principles

- Quiet editorial typography, warm paper tones, archival green and restrained detail.
- Family tree, people, timeline, places, archive and research sections.
- Facts are never invented to fill gaps. Unknown details can remain unknown.
- Public, family-only and private visibility are enforced by Supabase Row Level Security.
- No real family identities or personal records are included in this repository.

## Run locally

Requires Node.js 20.9+.

```bash
npm install
cp .env.example .env.local
npm run dev
```

Open http://localhost:3000.

The app runs in demonstration mode without Supabase. Adding a person in demo mode only changes the current browser session; it is not persisted. The included sample names are fictional labels for layout testing.

## Enable the database and sign-in

1. Create a Supabase project.
2. Open SQL Editor and run `supabase/migrations/0001_family_archive.sql`.
3. Copy the project URL and anon/public key into `.env.local`.
4. Restart the dev server.
5. In Supabase Authentication, enable email/password sign-in.
6. Create the first account using the Supabase dashboard.
7. Add that account to `public.family_members` with role `owner` using the SQL below:

```sql
insert into public.family_members (user_id, role)
select id, 'owner' from auth.users where email = 'YOUR_EMAIL';
```

8. Sign in through the lock icon. New records are created with family-only visibility.

Never put a Supabase service-role key in a `NEXT_PUBLIC_*` variable or browser code. The app uses only the anon key; RLS controls access.

## Data model

- `people`: individual records and visibility.
- `relationships`: parent, spouse, sibling and guardian links.
- `events`: dated milestones and places.
- `sources`: citations and verification status.
- `claim_sources`: links events to supporting sources.
- `family_members`: authenticated family roles.

## Important privacy setup

The repository is public. Do not commit family data, private photographs, certificates, addresses, phone numbers, school details or credentials. Keep Supabase Storage private. Only publish a person's profile after appropriate family approval, especially for living relatives and minors.

The initial migration intentionally contains no family-specific seed data. Before inviting relatives, review the RLS policies and decide who can be an owner/editor/contributor/viewer.

## Deployment

Import this repository into Vercel and select branch `family-archive/museum-v1`. Add the two Supabase environment variables for Preview and Production. Deploy the branch as a preview first; do not change the production branch until reviewed.

## Current implementation scope

The initial build includes the responsive archive shell, overview, interactive demo tree, people directory, profile drawer, add-person flow, email/password sign-in, and initial Supabase schema. Timeline, location records, document uploads, approvals and relationship editing are represented in the navigation/data model and are subsequent implementation work—not falsely presented as complete.
