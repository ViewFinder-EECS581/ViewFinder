# ViewFinder work items

Generated issue drafts are in [`issues/`](./issues/). Review and configure [`create_issues.sh`](./create_issues.sh) before running it; the script uses `gh` to create the issues and add them to a GitHub Project. No GitHub actions have been run.

| ID | Title | Area | Size | Priority | Iteration | Depends on |
|---|---|---|---|---|---|---|
| F-01 | Scaffold the application and developer tooling | foundation | M | P0 | Sprint 1 | - |
| F-02 | Supabase project, schema migrations, and generated types | data | M | P0 | Sprint 1 | F-01 |
| F-03 | Row Level Security and storage bucket policies | data | M | P0 | Sprint 1 | F-02 |
| F-04 | Continuous integration checks | foundation | S | P0 | Sprint 1 | F-01 |
| F-05 | Public deployment (hosting decision and pipeline) | foundation | M | P0 | Sprint 1 | F-01, F-02 |
| F-06 | Design tokens, UI library setup, and application shell | foundation | M | P0 | Sprint 1 | F-01 |
| F-07 | Data-access layer, shared types, and mock data | data | M | P0 | Sprint 1 | F-01 |
| F-08 | Development seed data | data | S | P1 | Sprint 1 | F-02 |
| F-09 | Shared loading, empty, and error UI states | foundation | S | P1 | Sprint 1 | F-06 |
| A-01 | Session handling and route protection | auth | M | P0 | Sprint 1 | F-01, F-02 |
| A-02 | Register, log in, and log out UI | auth | M | P0 | Sprint 1 | A-01, F-06 |
| A-03 | Profile creation and own-profile management | auth | M | P1 | Sprint 1 | A-01, F-03 |
| M-01 | Base interactive map component | map | M | P0 | Sprint 1 | F-06 |
| M-02 | Viewpoint pins layer | map | S | P0 | Sprint 1 | M-01, F-07 |
| M-03 | Pin summary card | map | S | P0 | Sprint 1 | M-02, F-06 |
| M-04 | Viewpoint list view | list | M | P0 | Sprint 1 | F-06, F-07 |
| M-05 | Discovery landing page and shared selection state | map | M | P0 | Sprint 1 | M-02, M-03, M-04 |
| D-01 | Viewpoint detail page | viewpoint | M | P0 | Sprint 1 | F-06, F-07 |
| U-01 | Shared validation schemas | upload | S | P0 | Sprint 1 | F-01 |
| U-02 | Photo upload service | upload | M | P0 | Sprint 1 | F-03, U-01 |
| U-03 | Rich-text description field | upload | M | P0 | Sprint 1 | F-06, U-01 |
| U-04 | Location picker | upload | M | P0 | Sprint 1 | M-01, U-01 |
| U-05 | Upload form and submission flow | upload | M | P0 | Sprint 1 | A-02, U-02, U-03, U-04, F-07 |
| B-01 | Extract GPS and timestamp from photo EXIF | upload | M | P2 | - | U-05 |
| B-02 | Geolocation and "Near Me" radius search | map | M | P2 | - | M-05 |
| B-03 | Category data model and category selection on upload | data | M | P2 | - | F-02, U-05 |
| B-04 | Text search | list | M | P2 | - | M-05 |
| B-05 | Water-body category filter | list | S | P2 | - | B-03, M-05 |
| B-06 | Terrain category filter | list | S | P2 | - | B-05 |
| B-07 | Lighting/astronomy category filter | list | S | P2 | - | B-05 |
| B-08 | Combine multiple filters | list | S | P2 | - | B-05, B-06, B-07 |
| B-09 | Sort the list | list | S | P2 | - | M-04, B-02, B-14 |
| B-10 | Street/satellite basemap toggle | map | S | P2 | - | M-01 |
| B-11 | Marker clustering | map | M | P2 | - | M-02 |
| B-12 | Multi-photo support and gallery/carousel | viewpoint | M | P2 | - | D-01, U-05 |
| B-13 | Favorites and "Saved Views" | viewpoint | M | P2 | - | A-02, D-01 |
| B-14 | Reviews and ratings | viewpoint | M | P2 | - | A-02, D-01 |
| B-15 | Show average rating and count | map | S | P2 | - | B-14, M-03, M-04 |
| B-16 | Directions links | viewpoint | S | P2 | - | D-01 |
| B-17 | Image processing: thumbnails and full-size | upload | M | P2 | - | U-02 |
| B-18 | Best season / time-of-day field | upload | S | P2 | - | U-05, D-01 |
| B-19 | Share button with permanent deep link | viewpoint | S | P2 | - | D-01 |
| B-20 | Edit and delete own viewpoints and photos | upload | M | P2 | - | U-05, F-03 |
| B-21 | Public profile pages | auth | S | P2 | - | A-03 |
| B-22 | Password reset by email | auth | S | P2 | - | A-02 |
| B-23 | Report a viewpoint | trust-safety | M | P2 | - | D-01, A-02 |
| B-24 | Auto-hide after 3 reports | trust-safety | S | P2 | - | B-23 |
| B-25 | Admin role and moderation dashboard | trust-safety | M | P2 | - | B-24 |
| B-26 | Security hardening review | trust-safety | M | P2 | - | U-05, A-02 |
| B-27 | Real seed data from the team's photos | data | S | P2 | - | F-08, B-17 |
| B-28 | Accessibility pass | quality | M | P2 | - | M-05, D-01, U-05 |
| B-29 | First-visit onboarding modal | quality | S | P2 | - | M-05, U-05 |
| B-30 | Caching for common queries | quality | S | P2 | - | B-02 |
| B-31 | Loading, empty, and error state audit | quality | S | P2 | - | F-09, U-05 |

## Questions for the PM

1. **Hosting plan:** The repo will be public, and Vercel is a likely future option, but the final host and account owner remain undecided. Which F-05 option will the team use, given the Vercel free-plan limits for organization repos?

## PM decisions recorded

- Keep req 9 and basic reqs 22 and 26 in Sprint 1.
- Use one image in the Sprint 1 pin summary card; distance is only shown when user location is available.
- Include the category picker on upload.
- Use editor JSON for stored rich-text descriptions.
- The repository will be public.
- Document a trusted owner's one-time setup for the initial admin account(s).
