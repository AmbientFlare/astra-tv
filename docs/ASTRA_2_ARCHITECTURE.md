# Astra 2.0 architecture issue register

Reviewed 2026-12-13 on integration/2.0. PRs #101–106 landed in order.
Each remote merge tree matched the local computation. At 16e5a59 the
combined tree exactly matched the prior validation checkout. A fresh run
passed 2,502 tests across 251 suites, TypeScript, lint (103 warnings), native
compilation and ARMv7 Release package checks for build 2026121404.

The follow-ups below each started from the previous integrated revision.
The latest implementation revision is fee7a5ab2071cf83d3cdb7f899c877f6133e21a5.

| PR | Merge | Area |
| --- | --- | --- |
| #101 | acbf83a | Native cards, stage, player icons and Home scheduling |
| #102 | 5fab6ae | ESLint, guide invalidation and media compatibility code |
| #103 | 907fbc8 | Library session identity and restoration |
| #104 | 4ea43d8 | Settings library requests and cancellation |
| #105 | fd8c91f | Playback teardown and collection indexing |
| #106 | 16e5a59 | Initial architecture register |
| #107 | c05ad42 | Pagination after background trim |
| #108 | 12575c8 | Launch routing and restart timers |
| #109 | c1f71ba | Profile recovery and concurrent account changes |
| #110 | f3158e6 | Native stage fades, fills and resource cleanup |
| #111 | d63f12d | SyncPlay clock and reconnect handling |
| #112 | 18542c5 | Lint and Jest configuration cleanup |
| #113 | fee7a5a | Concurrent preference and app state updates |

## Integrated implementation validation

At fee7a5a, all 2,515 tests in 252 suites and one snapshot passed.
TypeScript, dependency validation, ESLint (zero warnings and errors) and
the whitespace check passed. Vega SDK 2.0.15159 rebuilt the native Home
module for ARMv7 Release. Internal verification build 2026121406 passed
the packaged library, ARM ELF, Hermes, splash, metadata and 15-view
registration checks. The SHA-256 of this local package was
20fe6a8fc772fcaf24e56d671f77871aadb857e6e1f69b56bee4d2a1d032eb66.
No package was installed or distributed.

## Resolved in automated coverage

- ESLint runs with zero warnings or errors. Jest transformer settings moved
  out of deprecated globals with diagnostics still enabled. Static Settings
  and grid styles are shared. No lint rules or tests were disabled.
- LibrarySessionRestore exercises a failed refresh after trimming a 600-item
  grid to 500. Paging now resumes at offset 500. Oversized split-library
  sessions restart on the next visit because merged items cannot reconstruct
  source offsets. Short split sessions retain their cursors.
- TailnetRouting exercises native shutdown retries, switch-off cancellation
  and stale preference reads. LaunchDeferral and LaunchFlow cover starting
  routing reads alongside profile reads before selecting the first server.
  The navigator waits on local preferences, never a tunnel handshake.
- ServerProfilesStorage covers simultaneous address and sign-out updates,
  recovery after a failed write and mixed valid and unreadable v1 profiles.
  Usable profiles remain available. The next mutation preserves unreadable
  entries in the same record under unreadableServers.
- Two UserPreferencesStorage cases reproduced lost counter increments,
  notice state and autoplay choices before #113. They pass with independent
  per-key queues. Four counter and notice mutations use four storage reads.
- SyncPlay tests reject invalid timestamps, prevent an old join completing on
  a different account, retry failed automatic joins after a socket reconnect
  and refresh an active group's clock once per reconnect. ServerSocket and
  SyncPlay passed 37 tests. This covers group timing only.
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
- **Storage recovery** remains partial. All-invalid and unknown profile formats
  still stop at Retry to prevent accidental replacement. Repairing such data
  requires a separate recovery path. Onboarding still writes multiple keys
  independently with the completion marker last. The queues protect concurrent
  changes inside this JS process only.
- **Native stage** now reverses an interrupted fade-out when the same image
  returns, updates the fit of reused images, drops unused blur fills and releases
  parked listeners and animators. Build 2026121405 passed ARMv7 package checks
  and 84 related JS tests passed. Verify native fade timing, failed poster
  requests, and rapid park/remount sequences on Vega before closing.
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
- **Long-run A/V drift** has historical device evidence. Build 20260822.2
  drifted with adequate buffering and bounded source timestamps. Build
  20260822.3 passed the one-hour check with AC3 on the HEVC/MPEG-TS path.
  JellyfinStreamPolicy covers the capability-dependent workaround and fallback.
  Keep the 10-second forward and 30-second back buffer. Repeat the hour-long
  run on this revision and compare seeks, direct play, transcode, live streams,
  track changes and playback recovery. Check active group membership if a
  network interruption outlasts the server session.
- Repeat the #100 cold Genres and first-row captures with the changed focus path.
  Check poster-to-cover transitions, remote latency, dropped frames, texture
  residency and memory after background trim. The earlier 250 clear tile checks
  and historical playback memory samples apply to older builds only.

## Original pre-merge benchmark and build evidence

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
