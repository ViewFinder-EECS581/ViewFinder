# ViewFinder

Live app: https://view-finder-jet.vercel.app (no sign-in needed to browse the map).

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
4. Apply the SQL files in `supabase/migrations/` to the Supabase project, in filename order (see [Database](#database)).
5. Start the development server: `npm run dev`
6. Open [http://localhost:3000](http://localhost:3000)

In Supabase Authentication settings, allow the app’s callback URL (for local development, `http://localhost:3000/auth/callback`) in the redirect URL list. Account creation uses email/password; when email confirmation is enabled, users must confirm their email before signing in. The public map combines the sample Lawrence viewpoints with records saved in `public.viewpoints`.

## Personal place lists and visit tracking

Signed-in users can mark any place as visited, save places for later, and create private titled lists such as trips or places to revisit. A place can appear in more than one custom list; removing it from a custom list does not remove its Saved bookmark. Removing a place from Saved also removes its custom-list memberships. Visit status and saved lists are private to the owning account through Supabase row-level security. Apply the migration `20261213200000_add_place_visits_and_saved_collections.sql` after `20261212200000_add_saved_viewpoints.sql`.

The `viewpoints` Storage bucket is public for photo viewing. Its insert policy limits authenticated uploads to each user’s own user-ID folder. The `viewpoints` table permits public reads and authenticated inserts for the signed-in owner. RLS remains the access-control boundary; do not expose a Supabase secret key in client code or commit `.env.local`.

## Database

Apply every file in `supabase/migrations/` in filename order, with `npx supabase db push` or by pasting each into the SQL Editor. Each file is safe to rerun.

To make a user an admin (can see and clear reports, hide, unhide and delete any viewpoint), run in the SQL Editor, then have the user sign in again:

```sql
update auth.users set raw_app_meta_data = raw_app_meta_data || '{"role":"admin"}' where email = '...';
```

## Seed sample viewpoints

The repeatable seed script adds the five Lawrence sample viewpoints listed in [`seed-data/viewpoints.json`](./seed-data/viewpoints.json), with their photos and category links. The photos in [`seed-data/photos/`](./seed-data/photos/) are the existing mock-viewpoint images, distributed under the [Unsplash License](https://unsplash.com/license). You may replace them with team photos or other images you have permission to publish; keep the filenames from the JSON or update the matching `photo` values. The bucket is public, so only use images cleared for public display.

When a saved viewpoint matches a mock by title and coordinates, the map/list uses the saved record and its uploaded photo rather than showing both copies.

1. Apply the migrations in `supabase/migrations/` to your Supabase project and confirm the public `viewpoints` bucket and owner-write RLS policies are active.
2. Create or choose a Supabase Auth user for seeding. Copy `.env.example` to `.env.local`, then set `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SEED_EMAIL`, and `SUPABASE_SEED_PASSWORD`. Keep `.env.local` private; do not use a secret/service-role key.
3. Install dependencies if needed, then run `npm run seed:viewpoints`. The script signs in as that user and inserts only through the existing authenticated RLS policies.

Each configured viewpoint has a stable ID and storage path. Existing seeded rows are left unchanged, while missing category links are added; the script never deletes records or replaces uploaded objects. Rerunning the command is safe, including after an interrupted run. After seeding, open the app’s map and list views to verify the public records and photos. To use personal photos, teammates need to supply and authorize the files before running the script.
## Duplicate viewpoints and extra photos

Publishing is blocked, with a link to the saved viewpoint, when both of these match:

- **Name:** capitals, spaces, punctuation, plurals and one typo in longer names are ignored, so "Baker Wetland" matches "Baker Wetlands". Numbers must match.
- **Location:** within 500 meters (`SAME_VIEWPOINT_RADIUS_METERS` in `src/features/upload/duplicate-viewpoint.ts`).

Any signed-in user can add photos from a saved viewpoint's page with **Upload more photos**, up to 10 per viewpoint. The built-in sample viewpoints are not stored in Supabase, so they are not checked and cannot take extra photos.

## Basemaps

The map toggle in the map tools (the satellite button, above **Near Me**) switches between two basemaps. The camera (center, zoom, pitch, bearing), the selected viewpoint, clusters, the **Near Me** location marker and any manually placed pin are kept when switching.

- **Street (default):** [OpenFreeMap](https://openfreemap.org) Liberty style, or the style in `NEXT_PUBLIC_MAP_STYLE_URL`. The 3D buildings layer uses this style's `openmaptiles` source, so it is shown only in street view. Map data © OpenStreetMap contributors, shown in the map's attribution control.
- **Satellite:** EOX [Sentinel-2 cloudless](https://s2maps.eu) 2016 imagery, WMTS layer `s2cloudless_3857` from `https://tiles.maps.eox.at/wmts/1.0.0/WMTSCapabilities.xml`, loaded as 256 px tiles from `https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless_3857/default/GoogleMapsCompatible/{z}/{y}/{x}.jpg`. The imagery has about 10 m resolution; past zoom 17 the map enlarges the zoom 17 tiles.
  - **License:** [Creative Commons Attribution 4.0 International (CC BY 4.0)](https://creativecommons.org/licenses/by/4.0/).
  - **Attribution** (shown in the map's attribution control whenever satellite view is on): "Sentinel-2 cloudless - https://s2maps.eu by EOX IT Services GmbH (Contains modified Copernicus Sentinel data 2016)".
  - **Why 2016:** EOX's capabilities list the 2016 and 2017 layers under CC BY 4.0, while 2018 and later are CC BY-NC-SA 4.0 (non-commercial, share-alike). CC BY only requires attribution, so it stays usable if the project is ever deployed commercially.
  - The tiles come from EOX's public tile service. CC BY covers the imagery; heavy production use may also need to respect EOX's service terms.
- **Fallback:** if satellite tiles fail to load (for example, the EOX host is unreachable), the map returns to street view once and announces "Satellite imagery is unavailable right now". Pressing the toggle again retries.
- **Fonts:** the satellite style uses the same OpenFreeMap glyphs as Liberty so the cluster counts (Noto Sans Bold) render in both views.
- There is no Content Security Policy today. If one is added, it must allow images and fetches from `tiles.openfreemap.org` and `tiles.maps.eox.at`.

## Sharing viewpoints

**Share** on the map's selected-place card and on each viewpoint page copies `<current origin>/viewpoints/<id>`. The link is built from the site's own origin and the viewpoint's database id, so it stays valid across deployments and domains. If the browser refuses clipboard access, Share opens the system share sheet when one exists; otherwise it shows the link in a read-only, pre-selected field labelled "Copy this link". Manually placed pins have no viewpoint page until submitted, so they have no Share button.

## Deploy to Vercel

The app uses Next.js server features (including Proxy and route handlers), so deploy it as a Next.js project rather than a static export. Vercel detects the framework and uses the existing `npm run build` script. Media is uploaded through `/api/upload`, which validates, strips metadata from and optimizes photos before storing them; publishing re-checks every stored file.

1. Import the Git repository into a Vercel project. Production deploys automatically on every push to `main`. The free Hobby plan may suit a personal, non-commercial student project; check Vercel's current plan terms, team/repository eligibility, and usage limits.
2. Add these environment variables in the Vercel project for the Production environment (and Preview too, if you want preview deployments to use Supabase):
   - `NEXT_PUBLIC_SUPABASE_URL` — the Supabase project URL.
   - `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` — the project's publishable key. Do not use a secret/service-role key here.
   - `NEXT_PUBLIC_SUPABASE_STORAGE_BUCKET` — optional; defaults to `viewpoints`.
   - `NEXT_PUBLIC_MAP_STYLE_URL` — optional; defaults to the OpenFreeMap Liberty style.
3. In Supabase Authentication settings, set the production Site URL to the deployed origin and add `https://<your-domain>/auth/callback` to the allowed redirect URLs. Keep the local callback URL for development. Add preview callback URLs only if you intend to sign in on preview deployments.
4. Apply every file in `supabase/migrations/` in filename order (see the Database section) and confirm the `viewpoints` bucket is public.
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