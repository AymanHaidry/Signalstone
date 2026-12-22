# The Family Archive

A responsive family-history website with an Apple-inspired interface and a quiet digital-museum aesthetic.

## Stack
- Express serves the static web application and runtime configuration.
- Vanilla JavaScript keeps the front end light and easy to maintain.
- Supabase Auth, Postgres and private Storage provide shared family data.
- Row Level Security is the security boundary; the UI is not relied on to hide private records.
- Vercel configuration is included for deployment.

## Run locally
1. Install Node.js 20 or newer.
2. Run `npm install`.
3. Copy `.env.example` to `.env` and add Supabase URL + publishable/anon key (optional for local-only mode).
4. Run `npm start` and open `http://localhost:3000`.

Without Supabase credentials, the app runs in local workspace mode. Records are stored in this browser's local storage and are not shared between devices.

## Supabase setup
1. Create a Supabase project.
2. Open SQL Editor and run all of `supabase/schema.sql`.
3. Add `SUPABASE_URL` and the project's publishable (or legacy anon) key to the deployment environment.
4. Create your own account in the app.
5. In Supabase SQL Editor, find your account UUID under Authentication → Users, then run the bootstrap statement at the bottom of the schema with that UUID to make your account the first custodian.
6. Sign in again. Approve additional family members by adding their auth user IDs to `family_members` with `approved = true`.
7. Review public records individually. Everything defaults to `restricted`; do not mark living people's details public without their informed permission.

Never place a Supabase service-role or secret key in this application or any `NEXT_PUBLIC`/browser variable.

## Privacy model
- `public`: visible to anyone.
- `family`: visible to approved family members.
- `restricted`: visible only to approved custodians.
- Research notes are family-only.
- Storage bucket `family-archive` is private.

The SQL uses a non-exposed `private` schema for membership helper functions and enables RLS on all application tables.

## Current product scope
- Overview and collection navigation
- People records and biographies
- Family tree with parent links
- Life-event timeline
- Places
- Archive item catalogue
- Research notes
- Sign-in / access request UI
- Local JSON backup and restore
- Supabase schema, private storage bucket and RLS policies

The current archive catalogue stores item metadata. The next integration step is the signed upload/preview workflow for the private Storage bucket, plus relationship editing, profile detail pages, and custodian approval UI. The app intentionally ships empty; no family-specific personal data is committed to this public repository.
