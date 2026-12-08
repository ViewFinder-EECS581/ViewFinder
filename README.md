# ViewFinder

# ViewFinder tech stack

## Settled

| Layer                   | Choice                          | Notes                                                                                                                                                                  |
| ----------------------- | ------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Framework**           | Next.js (App Router) + React    | Next.js 16 is the current major version. MapLibre's worker bundling needs Next.js 15 or later.                                                                         |
| **Language**            | TypeScript (strict)             | Local database types track the `public.viewpoints` schema                                                                                                              |
| **Styling**             | Tailwind CSS v4                 | Theme tokens live in CSS, with no `tailwind.config` file                                                                                                               |
| **UI components**       | shadcn/ui (Radix-based)         | Components are copied into the repo, so the team owns the code. Neutral base color for a minimalist look. Initialize with `npx shadcn@latest init`                     |
| **Database**            | Supabase Postgres               | Schema changes go through Supabase CLI migrations committed to the repo. RLS enforces who can read and write                                                           |
| **Auth**                | Supabase Auth                   | Use `@supabase/supabase-js` and `@supabase/ssr` with cookie-based sessions                                                                                             |
| **Photo storage**       | Supabase Storage                | One bucket with public read and authenticated-only writes                                                                                                              |
| **Map engine**          | MapLibre GL JS via react-map-gl | Import from `react-map-gl/maplibre`, which supports maplibre-gl 4 or later. Map components must be client components.                                                  |
| **Map tiles and style** | OpenFreeMap                     | Free OpenStreetMap vector tiles with no API key and no signup. The Liberty style includes 3D buildings by default, while Bright does not. Keep the style URL in config |
| **3D buildings**        | `fill-extrusion` layer          | Driven by the building height properties in the tile data                                                                                                              |
| **Hosting**             | Vercel                          | Hobby is a free option for eligible personal/non-commercial projects; check current limits and account eligibility before launch.                                      |

## Details to add to your docs

**Supabase keys.**

- The old `anon` key is replaced by a publishable key, and `service_role` by a secret key.
- The legacy keys are documented as working until the end of 2026. That's about two months away, so use the new keys from the start.
- Suggested environment variables: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, and a server-only `SUPABASE_SECRET_KEY`. The secret key never goes in client code.

**Sessions in Next.js.** `src/proxy.ts` refreshes Supabase Auth cookies with `auth.getClaims()`. Browser and server clients use the cookie-based session from `@supabase/ssr`.

**Architecture change.** The old draft had a separate Express API. Now the browser talks to Supabase through RLS, and any server-only logic goes in Next.js route handlers or server actions. The "API alone touches the database" rule becomes "RLS enforces access on every table."

**Map runtime.** MapLibre needs its CSS imported and runs a web worker. If you add a Content-Security-Policy, it must allow `worker-src 'self'` and `img-src data: blob: 'self'`. Remember to allow the tile host too.

**Optional.** AWS Terrain Tiles are free with no key and natively supported by MapLibre, if you want 3D hills later.

## Not settled yet

- **Satellite basemap** (req 35). OpenFreeMap is street maps only, so this needs a separate imagery source.
- **Tile provider fallback.** OpenFreeMap is a free third-party service, so decide whether to configure a backup.
- **Rich-text storage format.** HTML, Markdown, or editor JSON.
- **Free-tier limits.** Check the current Supabase quotas and inactivity-pausing policy before demos.

## Run locally

1. Install Node.js 20.9 or newer.
2. Install dependencies: `npm install`
3. Copy `.env.example` to `.env.local` and set `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` from the Supabase project’s Connect dialog.
4. Start the development server: `npm run dev`
5. Open [http://localhost:3000](http://localhost:3000)

In Supabase Authentication settings, allow the app’s callback URL (for local development, `http://localhost:3000/auth/callback`) in the redirect URL list. Account creation uses email/password; when email confirmation is enabled, users must confirm their email before signing in. The public map combines the sample Lawrence viewpoints with records saved in `public.viewpoints`.

The `viewpoints` Storage bucket is public for photo viewing. Its insert policy limits authenticated uploads to each user’s own user-ID folder. The `viewpoints` table permits public reads and authenticated inserts for the signed-in owner. RLS remains the access-control boundary; do not expose a Supabase secret key in client code or commit `.env.local`.

## Seed sample viewpoints

The repeatable seed script adds the five Lawrence sample viewpoints listed in [`seed-data/viewpoints.json`](./seed-data/viewpoints.json), with their photos and category links. The photos in [`seed-data/photos/`](./seed-data/photos/) are the existing mock-viewpoint images, distributed under the [Unsplash License](https://unsplash.com/license). You may replace them with team photos or other images you have permission to publish; keep the filenames from the JSON or update the matching `photo` values. The bucket is public, so only use images cleared for public display.

When a saved viewpoint matches a mock by title and coordinates, the map/list uses the saved record and its uploaded photo rather than showing both copies.

1. Apply the migrations in `supabase/migrations/` to your Supabase project and confirm the public `viewpoints` bucket and owner-write RLS policies are active.
2. Create or choose a Supabase Auth user for seeding. Copy `.env.example` to `.env.local`, then set `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SEED_EMAIL`, and `SUPABASE_SEED_PASSWORD`. Keep `.env.local` private; do not use a secret/service-role key.
3. Install dependencies if needed, then run `npm run seed:viewpoints`. The script signs in as that user and inserts only through the existing authenticated RLS policies.

Each configured viewpoint has a stable ID and storage path. Existing seeded rows are left unchanged, while missing category links are added; the script never deletes records or replaces uploaded objects. Rerunning the command is safe, including after an interrupted run. After seeding, open the app’s map and list views to verify the public records and photos. To use personal photos, teammates need to supply and authorize the files before running the script.

## Deploy to Vercel

The app uses Next.js server features (including Proxy and route handlers), so deploy it as a Next.js project rather than a static export. Vercel detects the framework and uses the existing `npm run build` script. The upload form sends media directly from the browser to Supabase Storage, avoiding serverless request-size limits; the authenticated user's folder policy still controls writes.

1. Import the Git repository into a Vercel project. The free Hobby plan may suit a personal, non-commercial student project; check Vercel's current plan terms, team/repository eligibility, and usage limits.
2. Add these environment variables in the Vercel project for the Production environment (and Preview too, if you want preview deployments to use Supabase):
   - `NEXT_PUBLIC_SUPABASE_URL` — the Supabase project URL.
   - `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` — the project's publishable key. Do not use a secret/service-role key here.
   - `NEXT_PUBLIC_SUPABASE_STORAGE_BUCKET` — optional; defaults to `viewpoints`.
   - `NEXT_PUBLIC_MAP_STYLE_URL` — optional; defaults to the OpenFreeMap Liberty style.
3. In Supabase Authentication settings, set the production Site URL to the deployed origin and add `https://<your-domain>/auth/callback` to the allowed redirect URLs. Keep the local callback URL for development. Add preview callback URLs only if you intend to sign in on preview deployments.
4. Confirm the `viewpoints` bucket is public and that its authenticated insert policy permits users to write only into their own user-ID folder. Confirm the `viewpoints` table RLS policies allow public reads and owner-only inserts.
5. Redeploy after setting or changing environment variables, then verify sign-in, email confirmation, map loading, media upload, and public viewpoint browsing.

The Next.js build and hosting can be free within the provider's current quotas, but Supabase Storage/database quotas and OpenFreeMap availability still apply. Vercel or Supabase may pause or limit service when free-tier limits or inactivity rules are reached; check their current terms and avoid uploading private or sensitive media to a public bucket.

Run `npm run lint`, `npm run typecheck`, and `npm run build` before opening a pull request. Never commit credentials.

## Continuous integration

The **Pull request checks** GitHub Actions workflow runs `npm run lint`, `npm run typecheck`, and `npm run build` for every pull request. The workflow installs dependencies from `package-lock.json` with `npm ci`; a failure in any check fails the workflow.

To require these checks before merging, configure a branch ruleset or branch protection rule for `main` and select **Lint, type-check, and build** as a required status check. Availability and settings can vary by repository plan.

## Project workflow

- Start a branch from the latest `main` for each ticket or focused feature slice.
- Keep each pull request focused, reference the issue(s) it addresses, and avoid closing an issue until its acceptance criteria are met.
- Run lint, type-check, and build locally before opening a pull request; the same checks run automatically in CI.
- Request a teammate review; merge only after approval and passing checks.
- Coordinate Supabase access through the project owner; do not add secrets to the repository.

## MVP wireframe scope

- Email/password sign-in and account creation through Supabase Auth
- Public, responsive discovery map with sample Lawrence viewpoints, searchable list, selected-place card, and 3D buildings
- Supabase-backed shared viewpoint metadata and photos, with public browsing

See [`docs/style-guide.md`](./docs/style-guide.md) for UI palette and component conventions.
