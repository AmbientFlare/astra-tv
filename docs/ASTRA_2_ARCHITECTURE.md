# Astra 2.0 architecture issue register

Reviewed 2026-12-13 on integration/2.0. PRs #101–106 landed in order.
Each remote merge tree matched the local computation. At 16e5a59 the
combined tree exactly matched the prior validation checkout. A fresh run
passed 2,502 tests across 251 suites, TypeScript, lint (103 warnings), native
compilation and ARMv7 Release package checks for build 2026121404.

The follow-ups below each started from the previous integrated revision.
The implementation revision at that checkpoint was fee7a5ab2071cf83d3cdb7f899c877f6133e21a5.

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

## Fire TV checkpoint 2026-12-14

Fire TV Stick 4K Select, Vega OS 2.1 TV Ship 534N release 28, 998,540 KiB
system RAM. The regular app was updated in place. A second application ID
kept the test profile and playback history separate. Its bundle has a
distinct registration name. Profile and server identifiers, captures and raw
logs remain outside the public repository.

| Change | Evidence | Status |
| --- | --- | --- |
| #116 eed3c34 process observer | The component shell returned RSS, PSS, dirty pages, thread count, process start time and CPU ticks. | Verified on device. These values do not isolate JS, decoder or GPU memory. |
| #117 f139c1e VOD bitrate picker | On isolated build 2026121413, selecting 2 Mbps from an 80 Mbps default produced a 1280×720 server transcode at 1,872,000 bps. The picker retained the check and the paused player resumed. | Verified on demand. Live TV keeps its previous limit. The server reported 14.183 s before switching and 12.012 s after reload. Check segment alignment during longer seeks. |
| #118 d91847d Home libraries | The Stick showed named movie, music, recording, show, clip and Trakt rows. Four excluded libraries remained off. Hook tests exercise selected movie and show libraries, server exclusions, empty results and more than four folders. Four workers bound simultaneous loads. | Verified beyond the fourth row. Slow sources and reordering still need checks. Aggregate rows can share titles with named rows. |
| #119 b07db9b picker clarity | The original panel showed source dimensions even after downscaling. Source text is now labeled and the control uses rising bars. | Checked source label, rising bars and selected 2 Mbps mark on build 2026121416. |
| #120 0977f5d Home row labels | A device capture showed remote instructions touching row titles. The shared stacked label layout separates them. | Verified separate lines in English on build 2026121416. Check long translations. |

Regular ARMv7 Release build 2026121415, source
`0977f5d729edb32abaafa92e60516b2dbb1ad606`, package SHA-256
`182232a514c2b585b784cf69bc4d3d8a537eb145b297a396aaad377ed3f2cdbb`.
Installed successfully. All 2,520 tests in 252 suites passed. TypeScript
and ESLint were clean. The package verifier checked native libraries against
Git, ARM ELF headers, 15 native view registrations, Hermes and splash assets.

### Remaining checks

- #123 combines rail and Home row exclusions for hero candidates. Tests
  verify refetch after selection changes. Confirm artwork across full rotations
  on device. Continue Watching and Favorites keep independent behavior.
  These presentation preferences do not impose access restrictions.
- Eight idle samples on the earlier isolated build after profile changes
  ranged from 130,874 to 130,911 KiB PSS. A single sample after navigating
  rows on build 2026121413 was 107,946 KiB. These are different workloads
  and do not establish an improvement.
- Tailscale pairing and recovery, perceptual sync, artwork strips, focus
  latency, precise startup timings, texture residency and GPU/frame timing
  still require evidence. The normal HTTPS route did not exercise Tailscale.

### Shuffle and resource recovery

Isolated ARMv7 build 2026121413 on d91847d, existing eight-clip library,
dedicated account, stereo output. After a separate manual quality change
and pause/resume exercise, a fresh observation window followed the ongoing
random order without further player input. The first sample was mid-title.
Jellyfin session polls counted only changes to another known clip with
positive position and unpaused playback. Component counters were sampled
alongside them every five seconds.

- 100 automatic transitions over 8,690 seconds. All eight clips appeared.
  There were 1,739 valid process samples with one process start time.
  All 29 polls without a matching title fell between distinct clips.
  No two consecutive active samples reported a frozen position.
  No manual skips counted. Polling cannot rule out short stalls or measure
  the gap between the last and first decoded frames.
- PSS median 164,518 KiB, peak 203,443 KiB. RSS median 226,104 KiB,
  peak 264,040 KiB. App user plus system CPU averaged 17.93 ticks/s.
  The tick frequency was not independently established. No GPU attribution.
- Median PSS in successive fifths rose from 158,933 to 167,651 KiB.
  Private dirty pages rose from 108,760 to 122,924 KiB and thread medians
  from 68 to 70. **Open** — repeat the test and compare allocation and
  thread lifetimes across complete stop/start cycles before claiming a
  plateau or a leak.
- Just before stopping, PSS was 155,609 KiB with 70 threads. Four seconds
  after exit it was 121,879 KiB with 49 threads. The later library sample
  was 121,984 KiB with 48 threads. The video decoder, audio callback and
  demux thread names were absent in the post-stop snapshot.
- The in-app diagnostic build label comes from a static source constant.
  Use the verified package build number for test attribution. These were
  internal development builds with unchanged application version metadata.

### Hour-long playback and active bitrate switching

Isolated build 2026121416 from 0977f5d, dedicated profile on HTTPS, 84-minute
SDR source. Jellyfin confirmed HEVC video copy and AC3 stereo conversion in
MPEG-TS. The capability-dependent audio workaround and buffer settings were
unchanged. All 362 observations over 3,610 seconds had an advancing session
on one process with no reported pauses or route changes. Median PSS was
169,453 KiB and peak PSS 197,525 KiB.

| Player elapsed | JS heap used | External | Buffer | Dropped | Stalls / errors |
| --- | ---: | ---: | ---: | ---: | ---: |
| 0:40 | 7 MB | 12 MB | 23.5 s | 0.00% | 0 / 0 |
| 28:53 | 7 MB | 14 MB | 26.3 s | 0.00% | 0 / 0 |
| 60:31 | 10 MB | 27 MB | 18.6 s | 0.00% | 0 / 0 |

One startup wait and 1.6 seconds cumulative buffering at all three checks.
**Partial** — playback continuity passed. Neither session position nor dropped
frames measure audio against visible lip movement. Perceptual sync needs an
observer or synchronized audio/video capture. Repeat the external-memory
measurement to distinguish buffering from retention.

After the hour the remote opened the bitrate panel during playback. The
2 Mbps choice delivered 1280×705 at 1,872,000 bps and position continued
advancing. Returning to the saved limit restored 1920×1058 video copy at
4,197,583 bps. Suspending dropped PSS from 151,552 KiB at the capped-stream
sample to 115,234 KiB in the background. Warm return used the same process
and showed the title page with Resume.

### Launch and library samples

Three cold launches of the isolated app after termination and three warm
returns after Home used device uptime around screenshot commands. The first
capture showing the active Home rail fell in 6.50–8.46, 6.38–8.12 and
6.56–8.20 seconds cold. The first warm captures already showed it at
0.10–1.55, 0.11–1.82 and 0.08–2.05 seconds. The first cold sequence
showed launcher, splash and Home in order. These are screenshot windows,
not first-frame, transition-gap or input-readiness timings. Capture itself
adds load. Cold Home PSS after sampling was 95,503–97,191 KiB and warm
PSS was 92,969–93,383 KiB.

Movies reached 111 of 111 beyond the 100-item page boundary. Additional
Down presses kept focus on the bottom row. Genres screenshots before and
after rapid navigation showed no obvious side strips. Intermittent
artwork failures and larger libraries remain open. A selected poster's
outline visibly crossed the title text in the final grid row.

### Library caption clearance

**Verified on the device.** On build 2026121416 the bottom outline crossed
the first line of text at item 111/111. The grid reserved only 4 dp although
the native art expands by 6% around the center with a further 5 dp of outline
and gap. Build 2026121418 reserved that extent plus 2 dp for every grid cell.
The same first and final rows now show the title completely below the ring.
This check concerns text clearance only. It does not close intermittent
artwork edge or texture-memory investigations.

## Repeat stress run

2026-12-14, same Stick and stereo output, dedicated validation profile over
HTTPS. #123 (2c7f7f4) corrected hero selection. #124 (68941a1) added isolated
anonymous telemetry using the existing collector. #125 (45717ab) added
extended sampling and offline analysis. #126 (42628cb) and #127 (7693aec)
added native artwork snapshots, both Home rendering paths and full handoff
timing. See [operating instructions](../scripts/stick/README.md).

Build 2026121421 used 2c7f7f4 plus the pre-merge #124 instrumentation.
It emitted session.start at both request and creation. Count the 101 player
ready and playing callbacks instead. #124 separates request from creation.
The existing eight clips all played during 100 automatic transitions over
8,645 seconds. One process, 1,730 five-second samples and 34 between-clip
polls. Four auxiliary thread/mapping polls failed. All 101 app decisions
were transcodes. The server briefly labeled 16 polls Direct Play. Independent
polls cannot establish precisely when the server committed to the stream.

| Measurement | Earlier 1413 | Repeat 1421 |
| --- | ---: | ---: |
| PSS median / peak KiB | 164,518 / 203,443 | 157,622 / 186,772 |
| RSS median / peak KiB | 226,104 / 264,040 | 214,666 / 243,452 |
| Process CPU ticks/s | 17.93 | 17.95 |
| Median threads first / last fifth | 68 / 70 | 68 / 69 |
| Private dirty KiB first / last fifth | 108,760 / 122,924 | 92,468 / 108,952 |

The earlier run followed quality switching. The repeat began after a reboot.
Different initial conditions prevent attributing lower peaks to code changes.

- **Verified on this run.** 101 ready callbacks and 101 completed cleanup
  barriers. Navigation to playing median 1,427 ms, p95 1,732 ms, p99 2,546 ms,
  maximum 2,749 ms. Cleanup median 153 ms, p95 181 ms. The final immediate
  stop took 3,201 ms including the bounded Shaka unload wait. This measures
  the whole barrier, not time holding a decoder. Ready median 402 ms.
  React mount to Home gate 2,978 ms without cap. No reported playback errors
  or JSON failures. Heartbeat deltas reported zero drops in 201,251 frames.
  Median buffered lead 20.82 s. No independent audio/video presentation
  clocks, GPU counters or end-to-end remote latency. The earlier hour-long
  HEVC test still needs perceptual confirmation.
- **Partial recovery.** PSS fifth medians 149,184 / 156,562 / 157,665 /
  163,566 / 161,483 KiB. Anonymous PSS climbed about 15 MiB in the auxiliary
  series. JS heap fifths went from 6 to 9 MiB, external from 13 to 15 MiB.
  Decoder and JS thread group medians stayed at eight. Two DMA buffer
  mappings totaled 10,000 KiB of virtual space during late sampling. This
  cannot measure GPU residency. Further matched runs and allocation tracing
  are needed to separate live objects from allocator retention.
- **Teardown.** PSS / threads immediately before stop 156,320 / 69, after
  five seconds 117,870 / 51, after about 30 seconds 117,967 / 48. Decoder
  role count fell to zero. Home 137,045 / 49, suspended 114,620 / 47,
  resumed 116,111 / 48 in the same process. Initial idle was 93,878 / 42
  before library navigation. Neither a leak nor bounded growth is proven.
- **New observations.** Builds 2026121425 and 2026121426 reached the Home
  splash cap around 3.08 seconds. Check first usable focus independently.
  Build 1425 missed strip events. Build 1426 recorded 235 load attempts,
  227 successes, six failures, one discarded stale callback, 128 parked
  cards and 75 evictions in a scrolling snapshot. The last callback may
  postdate a snapshot. Investigate load failures and intermittent strips
  separately. Avoid inferring image contents from anonymous counters.
- **Recovery verified for diagnostics only.** After an interrupted local
  relay, queued samples arrived with three failed batches and no reported
  drops. The isolated app did not have a paired Tailscale route. Tunnel
  recovery, actual texture bytes and perceptual A/V sync remain open.
- **Short repeat on 1426.** A full handoff from before release through the
  next playing callback took 1,342 ms (one observation). Two players were
  created and cleaned up. Library PSS was 139,613 KiB before playback and
  132,267 KiB about 25 seconds after stop. Threads went from 44 to 51.
  Closing snapshot showed 128 parked cards and 159 evictions. Removed
  the temporary relay and installed isolated build 2026121428 with
  instrumentation disabled. The regular application was untouched.

## Playback and artwork follow-up 2026-12-15

- **Reproduced and corrected in tests.** #129 (5491661) fixes a retained
  global MediaSource hook and partial player after configuration failure.
  A separate regression check caught one pending timeout after successful
  immediate unload. Both checks failed before the change and passed after.
  The hung unload deadline and decoder release order are unchanged.
- **Native logic verified, visual result pending.** #130 (dfc5df9) replaces
  callback URL copies with manager-wide request IDs. Late failures and
  successes for recycled requests are ignored. The decoded poster fills
  its own blurred backing until the small image arrives, including when
  that request fails. Host C++ checks cover callback ordering and stale
  IDs. Vega error categories and fill failures now have separate counters.
  Existing captures cannot identify their causes retrospectively. Verify
  actual card edges, blur cost and failure categories on the Stick.
- **Open retention issue.** Reanalysis of the first 100 sessions compares
  the same clips at 10–40 seconds, using per-session medians and 25-session
  quarters. Last versus first quarter private dirty memory rose for seven
  of eight clips in build 1413 (median change +11,421 KiB) and all eight in
  1421 (+14,062 KiB, range +8,143 to +20,854). Clip mix alone does not
  account for the growth. Neither cleanup defect is established as its cause.
  Repeat under matched conditions with complete teardown checkpoints.
- **Validation.** Build 2026121502 passed 2,527 Jest tests across 253 suites,
  TypeScript, ESLint, native ARMv7 compilation and package verification.
  All 18 Python observer tests passed. VDA reported the Stick offline on
  reconnect. No post-change device performance or visual claims.

## Resume and long seeks (issue #115)

Reproduced the reporting error with a full HLS timeline in the 2.0 player
test. A 996-second resume request and a 12-second media clock produced a
1,008-second stop report. The same path asked Shaka to start at zero on a
160-second seek reload. Both tests now pass. The full timeline uses the
requested start and reports the media clock directly. Only a successful
playlist rewrite resets Shaka to zero and enables offset calibration.
A Windows-style CRLF test verifies that the first retained six-second
segment at 16:36 is number 166.

The reporter's exact playlist and first segment request are unavailable.
Verify the picture and first segment on HEVC video copy with AC3 stereo
after resume and a long forward seek. A server progress value alone cannot
establish what played. The fix targets integration/2.0 only.

### Issue #115 hardware follow-up

Isolated Fire TV Stick 4K Select, HEVC video copy, AC3 stereo in MPEG-TS.
Temporary validation probes recorded segment numbers and buffer ranges.

- Build 2026121506 with #132 requested 3,738.930 s and received segment
  623 first (3,738.068 s). Long seek to 3,838.159 s fetched segment 638
  (3,834.331 s). Both entered playback. Segment alignment can start a few
  seconds before the target.
- Forcing the full playlist to bypass trimming fetched segment 644 for
  3,868.108 s, but the native buffer covered 5.578–11.338 s while the
  playhead stayed at 3,868.108 s. Zero decoded frames. Changing timestamp
  reconciliation also failed and was discarded.
- A failing text decoder had bypassed the trim in a controlled test.
  The previous CRLF rebuild also corrupted non-ASCII URI bytes. The fallback
  now reads control tags from bytes and copies the retained segment suffix.
  Build 2026121512 with an injected decoder exception skipped 644 segments
  (3,867.280 s), fetched 644 first and began playback in about three seconds.
  The initial media clock of 5.811 s was inside the buffer. The first five
  heartbeat intervals recorded 1,067 decoded frames and the logical clock
  advanced 40.023 s over about 40 s.
- The reporter's exact playlist was unavailable. The experiment establishes
  recovery from decoder exceptions on a valid Jellyfin playlist. A genuinely
  untrimmable or bypassed playlist can still stall on this hardware.
  No change to the existing MPEG-TS mode or audio policy.

### Integration validation, 2026-12-16 UTC

- **Partial, #83 / PR #135.** Two session cases demonstrated that a
  zero-position watchdog retry requested the same copied HE-AAC audio.
  They now request audio conversion while preserving the video policy.
  AAC-LC and MPEG-TS controls kept their original behavior. A synthetic
  timeout cannot prove recovery of the reporter's specific remux.
- **Verified within the isolated package.** Installed v1.7.1 (ee12c45)
  with a separate package ID and signed in via Quick Connect. Updating
  in place to 2.0 build 2026121602 retained the session and opened the
  new setup questions. Selected hardware conversion and stereo, hid four
  libraries, retained the tracked row and reached Continue Watching.
  The first launch after installation was backgrounded and required a
  second launch. Recheck under normal store upgrade conditions.
- **Corrected version mismatch.** The first 2.0 package still identified
  itself to Jellyfin as 1.7.1. After updating to 2026121603, Jellyfin
  reported 2.0.0 and the app displayed the revised notice and returned
  to Home without repeating setup. The isolated install differs from
  the distribution artifact. Production signing and store updates remain
  unverified.
- **Automation, PR #136.** Hosted run 49731380906 passed on 0375702.
  The 2026121603 local build passed 2,539 Jest tests in 255 suites,
  TypeScript, lint, ARMv7 native compilation and package inspection
  including all 15 native views. Hosted CI excludes private hardware
  and Vega packaging.

### Dedicated Play/Pause on Vega, 2026-12-16 UTC

**Resolved on the tested Stick.** In the isolated 2026121603 app the
transcoded test clip paused at 14.2 s. Pressing Play/Pause again advanced
to 14.4 s and left it paused. Select on the player control resumed playback.
The redesigned player accepted a second toggle via the D-pad after Vega
had claimed the same transport button. Three session tests reproduced
the duplicate toggle. Ignore that copy while native media focus is held,
keeping Select, wake and the focus-failure fallback available.

In build 2026121604 the same remote sequence held at 14.0 s across two
samples, then advanced to 21.8 s and 26.8 s after one resume. Confirming
exit cleared the active playback item on Jellyfin. The Home scan also
found the test library and tracked row without the four excluded rows.
This samples visible rows only. Rotating hero contents still need review.
Local validation passed 2,543 tests in 255 suites, TypeScript, ESLint,
native ARMv7 compilation and package inspection.

### Foreground and hero follow-up, 2026-12-16 UTC

- **Reproduced without an update.** On isolated build 2026121604, launching
  from the Vega screensaver brought the same app process forward, then the
  saver took foreground again by the 14-second check. Dismissing the saver
  first kept the same process visible through the 32-second check. The
  harness now checks the exact foreground component before sending Back
  and waits for the saver to leave. This explains a way to reproduce the
  symptom. The foreground owner during the original upgrade was not recorded.
- **Rotation observed.** Sampled the right side of the Home hero (56–97%
  across, 10–47% down) every five seconds. Of 25 samples over two minutes,
  12 changed by more than 10 mean absolute RGB levels after resizing to
  96 × 54. Detected changes were 9.0–11.4 seconds apart. No sample had
  more than 0.4% of pixels with all channels below 6. This cannot exclude
  brief flashes, narrow edge strips or incorrect title selection.
- **Library exclusions.** A hook test changes each exclusion source while
  Home stays mounted and checks the actual requested libraries and resulting
  hero items. Hardware title provenance and fast card transitions remain open.
