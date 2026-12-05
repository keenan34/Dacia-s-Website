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

## Running 100% Locally (Without Vercel or Supabase Cloud)

You don't need a Vercel or Supabase Cloud account to run the project:

### UI Preview Only (Zero Backend Setup)
```bash
npm install
npm run dev
```
The app boots without a `.env` file and renders the login/signup screens with a setup notice (signing in and saving data require a Supabase instance).

### Full Local Stack (Docker + Supabase CLI)
If you want real auth, database, and avatar storage running completely on your own machine:
1. Install [Docker Desktop](https://www.docker.com/products/docker-desktop/).
2. Start a local Supabase stack:
   ```bash
   npx supabase init
   npx supabase start
   ```
3. Copy the local `API URL` and `anon key` printed by `supabase start` into `.env`.
4. Open the local Supabase Studio URL (printed in the terminal, usually `http://127.0.0.1:54323`) and run `supabase/schema.sql` and `supabase/secret_santa.sql` in the SQL Editor.
5. Run the frontend locally (no Vercel required):
   ```bash
   npm run dev
   ```
   Or build and serve the static production bundle locally:
   ```bash
   npm run build
   npm run preview
   ```
