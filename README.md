# The Family Archive

A museum-like family-history website with Apple-inspired restraint, editorial typography, a quiet archival palette and a privacy-first family portal.

## Stack
- Next.js App Router, TypeScript and React
- Supabase Auth and PostgreSQL (optional until configured)
- Lucide icons and responsive CSS design system

## Run locally
Requirements: Node.js 20.9+ and npm.

1. Run npm install
2. Run npm run dev
3. Open http://localhost:3000

The app starts in local preview mode without credentials. Added people are saved in this browser's local storage. The included entries are illustrative placeholders, not real relatives.

## Connect Supabase
1. Create a Supabase project.
2. Copy .env.example to .env.local and add the Project URL and anon/publishable key.
3. Run supabase/schema.sql in the Supabase SQL Editor.
4. Create a PRIVATE Storage bucket named family-archive.
5. Sign in once, then grant the first administrator from the SQL editor:

   insert into public.family_memberships(user_id,role) values ('AUTH_USER_UUID','admin');

6. Restart the app.

Never expose a service-role key in browser code. Keep family media in a private bucket.

## Access model
- Public: records explicitly marked public.
- Family: signed-in users with a family_memberships row.
- Private: editors and admins.
- Editors/admins can write records.
- Contributors can submit proposed changes (approval workflow UI is a later milestone).

Row-level security is the access boundary. Hiding interface elements is not security.

## Included
- Responsive museum-style overview and navigation
- People directory and profile drawer
- Generation overview (does not invent relationships)
- Timeline and places views
- Add-person form with visibility and provenance status
- Local JSON archive export/import
- Supabase passwordless email sign-in and database schema
- Schema for people, relationships, unions, events, places, media, sources, claims, memberships and contributions

## Next engineering milestones
- Relationship editor and real graph traversal
- Signed media upload/download and private storage policies
- Contribution review queue
- Full event, source and claim management
- Automated tests and accessibility audit

## Data ethics
Do not publish living relatives' private details, children's data, addresses, contact details or sensitive documents. Obtain permission before publishing living people's profiles or photographs. Keep uncertain claims labelled and sourced.
