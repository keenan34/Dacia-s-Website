# Dacia's Disciples

Private web hub for Dacia's Disciples (`daciasdisciples.com`).

## Features

- **Accounts & Admin Approval:** Email/password signup and login backed by Supabase Auth. New signups wait on `/pending` until approved by an admin.
- **Admin Desk (`/admin`):** Owner-only panel to approve pending signups, revoke access, and manage member roles (`member` / `admin`), enforced by Supabase Row Level Security.
- **Profile (`/profile`):** Square profile picture uploads (Supabase Storage), username & display name editing, and password updates.
- **Secret Santa Planner (`/secret-santa`):** Opt-in roster, gift wishlists, interactive calendar availability picker (`All day`, `Afternoon`, `Evening`), group overlap inspector, top dates ranking, and admin date lock-in.

## Stack

- React 19, TypeScript, Vite 6
- Tailwind CSS v4 (centralized CSS design tokens)
- React Router v7, TanStack Query v5, React Hook Form + Zod, Motion
- Supabase (Auth, Postgres with RLS, Storage)
- Vitest + Testing Library

## Local Development

1. Install dependencies:
   ```bash
   npm install
   ```
2. Copy `.env.example` to `.env` and add your Supabase credentials:
   ```env
   VITE_SUPABASE_URL=https://your-project-ref.supabase.co
   VITE_SUPABASE_ANON_KEY=your-publishable-key
   ```
3. Run the database schemas in the Supabase SQL Editor (Role set to `postgres`):
   - `supabase/schema.sql`
   - `supabase/secret_santa.sql`
4. Start the dev server:
   ```bash
   npm run dev
   ```
   To preview on a phone over local Wi-Fi:
   ```bash
   npm run dev -- --host
   ```

## Scripts

- `npm run dev` — start Vite dev server
- `npm run build` — TypeScript check (`tsc -b`) + production bundle
- `npm test` — run Vitest unit and route-guard tests

## Deployment

Deployed via Vercel from `main`. Set `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` as **Config** environment variables in Vercel and configure SPA fallback routing (included in `vercel.json`).
