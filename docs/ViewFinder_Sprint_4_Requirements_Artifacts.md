# ViewFinder — Sprint 4 Requirements Artifacts

**Project:** ViewFinder (EECS 581)  
**Sprint:** 4  
**Baseline:** Project 3 story-requirement backlog tracked in [`README_issues.md`](../README_issues.md), reconciled against the Sprint 4 repository snapshot  
**Prepared:** December 7, 2026  
**Purpose:** Carry forward remaining requirements, record completion evidence, and separate verified Sprint 3 scope additions from later work.

## Status key

- **Implemented** — behavior is present in the repository; this does not by itself certify every original acceptance criterion or manual check.
- **Partial** — some of the story is present, but meaningful acceptance criteria remain.
- **Open** — no implementation evidence was found in the repository snapshot.
- **Verify** — implementation appears present, but the stated manual/release checks still need confirmation.

The source workbook is retained in `docs/Project 3 Story Requirements (2) (1).xlsx`. Since the workbook itself is not text-readable in this documentation workflow, this reconciliation uses the repository's tracked story inventory and PR/code evidence. Please verify story wording and any original spreadsheet status/priority columns against the workbook before treating this as a formal requirements sign-off.

## Sprint 4 carry-forward requirements

These are the remaining or partially satisfied backlog stories. “Sprint 4 focus” is a proposed follow-up, not a claim that the story has already been committed to the sprint plan.

| ID | Project story | Current status | Sprint 4 focus / remaining acceptance work | Evidence / notes |
|---|---|---|---|---|
| B-01 | Extract GPS and timestamp from photo EXIF | Implemented | Regression-test EXIF prefill and confirm metadata is removed from public image copies. | PR [#70](https://github.com/ViewFinder-EECS581/ViewFinder/pull/70) added EXIF extraction; stripping is in `src/features/upload/strip-metadata.ts`. |
| B-02 | Geolocation and “Near Me” radius search | Implemented in snapshot; verify | Verify browser permission/error cases, mobile behavior, and use with shared database records. | Near Me panel, radius filtering, nearest-first results, and tests are present in `src/features/map/near-me*` and the map UI. |
| B-03 | Category data model and category selection on upload | Partial | Persist category values in the database, validate them on save, and return them when viewpoints are fetched. | Lighting/astronomy types and upload controls exist, but the current database migration/insert mapping does not persist those category values. |
| B-04 | Text search | Implemented | Verify search against shared viewpoints and with other active filters. | Local name/area search is in the discovery map; it is composed with the available filters. |
| B-05 | Water-body category filter | Open | Implement a persisted water category and working map/list filter; replace the disabled preview control. | Water is still shown as a disabled “coming soon” filter. |
| B-06 | Terrain category filter | Open | Implement persisted terrain categories and working map/list filter. | Forest/terrain is not an active filter in the current snapshot. |
| B-07 | Lighting/astronomy category filter | Partial | Persist and fetch tags so filtering works for user-submitted/shared records, then verify category suggestions and overrides. | PR [#73](https://github.com/ViewFinder-EECS581/ViewFinder/pull/73) added filter UI/helper and upload tagging; current database schema does not store the submitted category values. |
| B-08 | Combine multiple filters | Partial | Complete category persistence and water/terrain filters; test combined category, text, and radius behavior. | Current UI composes search, available lighting/astronomy categories, and Near Me; not all planned filter families are available. |
| B-09 | Sort the list | Partial | Add a user-selectable general sort (and define behavior for rating once reviews exist). | Near Me results sort nearest-first; a general list-sort control is not present. |
| B-10 | Street/satellite basemap toggle | Open | Select an imagery provider and implement a basemap toggle with attribution. | README still lists satellite imagery as unresolved; current map uses the configured street style. |
| B-11 | Marker clustering | Open | Add clustering and verify behavior at dense zoom levels. | No clustering implementation found. |
| B-12 | Multi-photo support and gallery/carousel | Open | Support multiple media records per viewpoint and a usable detail gallery. | Current upload/detail flow associates one media item with a viewpoint. |
| B-13 | Favorites and “Saved Views” | Open | Add per-user save/unsave behavior and a saved-view surface. | No favorites feature found. |
| B-14 | Reviews and ratings | Open | Define review/rating rules and implement authenticated submission and display. | No review or rating feature found. |
| B-15 | Show average rating and count | Open | Implement after B-14; show aggregate rating on cards and list rows. | Depends on reviews/ratings. |
| B-16 | Directions links | Implemented | Verify supported devices and map/list entry points. | PR [#63](https://github.com/ViewFinder-EECS581/ViewFinder/pull/63) added device-aware directions; links are present on map cards and detail pages. |
| B-17 | Image processing: thumbnails and full-size | Partial | Provide generated thumbnail/full-size variants for uploaded media and document storage/cleanup behavior. | Sample Unsplash images request a larger detail rendition; this is not uploaded-image processing. |
| B-18 | Best season / time-of-day field | Open | Add an explicit best-season/time-of-day field and display it; do not treat EXIF capture time as a substitute. | Capture timestamp exists, but it does not express recommended viewing conditions. |
| B-19 | Share button with permanent deep link | Partial | Add a share/copy-link action and verify stable public URLs. | Viewpoint detail routes are addressable, but a share action is not present. |
| B-20 | Edit and delete own viewpoints and photos | Open | Add owner-authorized edit/delete flows and safe media cleanup. | No edit/delete flow found. |
| B-21 | Public profile pages | Open | Add public profile routes and define visible profile fields/privacy. | No public profile pages found. |
| B-22 | Password reset by email | Open | Add and test reset-request and password-update flows. | No password-reset flow found. |
| B-23 | Report a viewpoint | Open | Add authenticated reporting and an auditable report record. | No reporting flow found. |
| B-24 | Auto-hide after 3 reports | Open | Implement the threshold/visibility policy after B-23. | Depends on reporting. |
| B-25 | Admin role and moderation dashboard | Open | Define trusted admin setup, role enforcement, and moderation actions. | No moderation dashboard/role flow found. |
| B-26 | Security hardening review | Open | Perform and record a security review of authentication, RLS, uploads, validation, and public media. | Security-related controls exist, but no completed review artifact was found. |
| B-27 | Real seed data from the team's photos | Open | Obtain approved team images, add representative seed records, and confirm permissions/attribution. | Current map examples are sample/mock viewpoints. |
| B-28 | Accessibility pass | Partial / verify | Close remaining image-alt, keyboard-only, focus-trap, mobile, and manual verification items. | PR [#74](https://github.com/ViewFinder-EECS581/ViewFinder/pull/74) improved focus order and announcements; its description explicitly leaves some acceptance checks and manual verification outstanding. |
| B-29 | First-visit onboarding modal | Implemented; verify | Confirm complete keyboard focus management and mobile behavior. | PR [#66](https://github.com/ViewFinder-EECS581/ViewFinder/pull/66) added the persisted welcome dialog; later accessibility notes still call out focus-trap verification. |
| B-30 | Caching for common queries | Open | Identify query/load bottlenecks and add measured caching where appropriate. | No caching implementation found. |
| B-31 | Loading, empty, and error state audit | Implemented / verify | Complete remaining mobile/keyboard checks and confirm failures across live backend paths. | PRs [#65](https://github.com/ViewFinder-EECS581/ViewFinder/pull/65) and [#71](https://github.com/ViewFinder-EECS581/ViewFinder/pull/71) added friendly/shared states; PR #71 notes mobile-width and keyboard checks were not completed. |

## Additional work completed during Sprint 3

**Yes.** Repository history shows several requirement-related items landed in addition to the basic Sprint 3 branch merge. Based on merge dates and PR descriptions, the clearest Sprint 3 additions were:

1. **EXIF GPS/time extraction (B-01)** — PR [#70](https://github.com/ViewFinder-EECS581/ViewFinder/pull/70), merged November 23, 2026. Photo selection can prefill location and capture time; image metadata stripping protects public copies.
2. **Shared loading/empty/error UI (F-09, related to B-31)** — PR [#71](https://github.com/ViewFinder-EECS581/ViewFinder/pull/71), merged December 3, 2026. Reusable spinner, empty-state, and inline-error components were added and documented. Manual mobile/keyboard checks remain.
3. **Shared viewpoint/photo validation** — PR [#72](https://github.com/ViewFinder-EECS581/ViewFinder/pull/72), merged December 3, 2026. Client and server now share field validation; the server validates before media upload to avoid orphaned files. Treat this as supporting work for upload requirements, not a separate numbered B-story.
4. **Accessibility improvements (B-28)** — PR [#74](https://github.com/ViewFinder-EECS581/ViewFinder/pull/74), merged December 3, 2026. Focus order, focus styling, collapsed mobile content, live announcements, and form semantics improved. This is **partial**, not a complete accessibility sign-off.

The following are in the December 7 Sprint 4 snapshot but are **not counted above as confirmed Sprint 3 completions**: real Supabase authentication/persistence work in PR [#69](https://github.com/ViewFinder-EECS581/ViewFinder/pull/69), lighting/astronomy filters in PR [#73](https://github.com/ViewFinder-EECS581/ViewFinder/pull/73), and the later main-to-sprint-3 synchronization PR [#77](https://github.com/ViewFinder-EECS581/ViewFinder/pull/77). The latter synchronization brings later code into the branch; it is not evidence that all of that work was completed within the Sprint 3 window.

## Sprint 4 review checklist

- [ ] Confirm the Sprint 4 commitment and owners for the open/partial stories above.
- [ ] Verify each original Project 3 spreadsheet acceptance criterion and reconcile the story IDs/statuses against the workbook.
- [ ] Add database persistence and retrieval for lighting/astronomy categories before calling B-03/B-07 complete.
- [ ] Complete outstanding accessibility and shared-state manual checks at mobile and keyboard-only widths.
- [ ] Record test/build evidence and reviewer sign-off before closing each story.

## Traceability sources

- [Project 3 Story Requirements workbook](./Project%203%20Story%20Requirements%20(2)%20(1).xlsx)
- [Tracked story inventory](../README_issues.md)
- [Sprint 3 merge PR #76](https://github.com/ViewFinder-EECS581/ViewFinder/pull/76)
- [Sprint 3 update/synchronization PR #77](https://github.com/ViewFinder-EECS581/ViewFinder/pull/77)
