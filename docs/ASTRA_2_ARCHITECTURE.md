# Astra 2.0 architecture issue register

Reviewed 2026-12-13 against integration/2.0 at 74e0bd96023786a8f6ffbfdc1d3b048dba09f4e4.
The evidence below applies to the five proposed changes together. Check each PR's
merge state before assuming a fix is present on the integration branch.

| PR | Tested head | Area |
| --- | --- | --- |
| #101 | f942310 | Native cards, stage, player icons and Home scheduling |
| #102 | e6977ba | ESLint, guide invalidation and media compatibility code |
| #103 | 3601d3c | Library session identity and restoration |
| #104 | 7272149 | Settings library requests and cancellation |
| #105 | fe94ecb | Playback teardown and collection indexing |

## Resolved in automated coverage

- ESLint failed before analysis on the Jest environment. A clean lockfile install
  and compatible TypeScript and Jest plugins restore analysis. The combined run
  completes with zero errors and 103 warnings. Warning cleanup remains open.
- The guide had unused focus state. Removing a seemingly redundant memo dependency
  also hid exhausted retries during development. Publishing block revisions keeps
  the fallback visible. LiveTvGuideLoading passes the original three-attempt and
  no-loop assertions without changing the test.
- A remembered library ID could restore another profile's grid. LibrarySessionRestore
  verifies isolation and retained deep-scroll behavior. The cache uses profile,
  server, user and query scope. The restored tail now checks a set of fresh IDs.
- AppearanceSettings verifies a shared library read across Settings pages, retry
  after failure, at most four concurrent collection requests and abort on exit.
- CollectionNext and PlayerNextContext exercise cancellation, shared readers,
  trimming, changed sign-in and smallest-set tie order. PlayerSessionIntegration
  verifies normal teardown ends statistics once after the fallback deadline.
  The timeout still covers stalled disposal.

## Partially resolved and newly discovered risks

- The collection index used to retain every child response until the scan ended.
  Folding each batch reduces retained JS data. A complete scan still needs one
  list request and up to 500 child reads, plus a release-order lookup for a hit.
  A server-side alternative must preserve the smallest-set and alphabetical rules.
- Profile scoping fixes cross-account restoration. Background trimming still
  shortens a deep grid to 500 without recomputing all paging cursors. A successful
  refresh normally replaces them. Exercise a failed refresh and split-library
  paging before changing offsets, since raw server offsets include duplicates.
- Native focus-only updates skip text and geometry work. Parking releases the
  animator and remount settles focus. The stage drops obsolete fill requests and
  avoids copying unchanged URL state. Player icon paths retain fill mode.
  Compilation verifies the APIs only. Check late image callbacks and recycled
  transforms under fast navigation before closing these risks.
- Home creates animated values lazily and skips hidden next-art prefetch. JS
  readiness and native stage prefetch still use separate paths. Verify Vega cache
  sharing before removing either. A broken image must never stall rotation.
- Manual server address editing covers an explicit scheme change. Automatic
  recovery of a changed endpoint remains open. Preserve server identity checks
  and existing sign-ins. Do not silently probe other schemes.

## Outstanding work and decisions

Review inputs include [implementation status](IMPLEMENTATION_STATUS.md),
[deferred work](deferred-work.md) and the #93–100 integration history,
especially #96 navigation, #97 playback, #99 onboarding and #100 artwork.

- Startup already overlaps independent storage reads. Preserve the palette gate,
  saved-profile authentication and splash handoff. Measure first usable Home,
  cold and warm, separating storage, network, bridge and native first draw.
  Full-page Settings and onboarding redraws, keyboard focus and Back navigation
  need frame traces before introducing more native state.
- The private tailnet implementation is supplied as a binary. Package and wrapper
  checks cannot establish internal Rust thread or socket lifetimes. Verify discovery
  cancellation, server-specific preferences and reconnect after suspend on hardware.
- Keep Direct Play selection, transcode fallbacks, Shaka release order and seek
  safeguards. Prior long-run drift occurred even with ample bandwidth. Retain
  the current 10-second forward and 30-second back buffer until starvation is
  measured. Recheck drift, audio and subtitle switching, live and shuffle transitions,
  network recovery and native resources after repeated playback exits.
- Repeat the #100 cold Genres and first-row captures with the changed focus path.
  Check poster-to-cover transitions, remote latency, dropped frames, texture
  residency and memory after background trim. The earlier 250 clear tile checks
  and historical playback memory samples apply to older builds only.

## Reproduction and build evidence

The combined Git tree was 0f12d827931e8dea08c1c5d215bff6d5af774a2b.
Jest passed 2,502 tests in 251 suites and one snapshot. TypeScript with
--noEmit, npm ls --depth=0, lint and git diff --check passed. Vega SDK
2.0.15159 built the Home native package and internal ARMv7 Release build
2026121403 using the existing 1.7.1 packaging version. Verified 15 view
registrations, ARM ELF headers, packaged native libraries against tracked
artifacts, splash assets and package metadata. No deployment or release.

Package SHA-256 was d8614c1afedfd3bad30fdbe3003f52779ad323d9cf3532e303fa4f0799940aba.

With #105 checked out and the baseline in local history, run each sample
in a fresh Node process from the repository root.

    node --expose-gc scripts/profile-collections.cjs before
    node --expose-gc scripts/profile-collections.cjs after

Node 22.23.2, three runs per revision, 500 synthetic sets of 100 unique
titles, absent target, forced GC. Median heap growth in bytes follows.

| Sample | Baseline | Proposed |
| --- | ---: | ---: |
| Before final batch | 10,741,128 | 3,113,664 |
| After completion | 5,836,256 | 3,023,432 |
| Mock requests | 501 | 501 |

These are retained V8 heap samples. Peak allocations, Hermes heap, native RSS,
texture memory, latency and Fire TV performance remain unmeasured.
