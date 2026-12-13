# Astra 2.0 onboarding — design

Date: 2026-12-13 · Branch: `feat/onboarding-v2` from `integration/2.0` · PR targets `integration/2.0`

## Why

First run is the first thing anyone sees of Astra 2.0, and today it is the
oldest-looking part of the app: React Native forms (language picker, a
six-step Setup wizard, then a two-question server interview that appears
over Home). Home, Player and Settings are now drawn natively. Onboarding must
feel like a premium TV app getting set up for you, not configuration forms
on a TV, and it must match the 2.0 look (typography, spacing, accent colour,
focus ring, gradients).

It also has a job beyond looks: Astra plays best when it knows whether the
server can really transcode. Today that answer is often missing because
older installs never saw the interview.

## Goals

- A splash on **every** launch that hides Home's loading.
- A full-screen, natively drawn first-run flow: language → Tailscale →
  server → sign-in → questions with live previews → libraries on Home → Home.
- Upgraders keep everything and are walked once through the questions and
  library picker, preselected with what they already have.
- Find servers that are actually reachable: the TV's own subnet, and
  Jellyfin servers on the user's tailnet.
- Build pieces Settings can reuse later (choice list + live preview panel).

## Non-goals

- The Fire TV launcher hero picture (owner will do it in its own PR).
- Emby sign-in (still "coming soon"; the server-type step is dropped).
- Changing Settings in this PR beyond what the shared pieces need.
- Physical-device benchmarking, regression-suite cleanup and final polish:
  those happen in 2.0 stabilization.
- Feature freeze, changes to `main`, or any release.

## Anti-goals (a failure even if it works)

- An existing user ever sees language, Tailscale, server or sign-in after
  upgrading, or anything that reads as being signed out.
- A storage read failure being treated as "fresh install" (existing rule in
  `src/navigation/index.tsx` bootstrap — keep it).
- The splash staying up forever if loading hangs.
- Pop-up boxes or half-screen dialogs anywhere in the flow.
- Astra asking the server to transcode when the user said it has no video
  card (Jellyfin converting on its own as a last resort is allowed, with a
  warning).

## Constraints

- Fire TV sticks (armv7, ~1 GB, about 270–290 MB free while playing). Low
  memory, few allocations and redraws, release images as soon as they leave
  the screen.
- TV at ~9 ft on a ~30–36" screen: large type, one idea per screen, strong
  focus (see Home/Settings density).
- Text entry uses the Fire TV system keyboard, same as everywhere else in
  Astra (`TVTextInput`).
- Six UI locales: en, es, de, fr, it, pt. Every new string in all six.
- The Tailscale Rust source lives outside the public repo
  (`~/projects/astra-tailnet`); the repo gets only the prebuilt module via
  `build-module.sh` (paths remapped, licences regenerated, `module.stamp`).
- The shared ARMv7 view library in `packages/astra-home-native` must be
  rebuilt and committed with native changes, and every view name must match
  the native factory.
- Keep existing services: Jellyfin auth and Quick Connect, discovery,
  `serverCapabilities`, preferences/appearance storage, i18n, tailnet.

## Approaches considered

**A. One full-screen native onboarding view (chosen by the owner).** A single
C++ view (like `AstraSettingsViewManager` and the player views) draws every
page and runs every animation, including page transitions and live previews.
React Native owns the flow state, remote-key dispatch (a pure, Jest-tested
dispatcher like the player's `overlay/dispatch.ts`) and the real work
(discovery, sign-in, saving). It passes the native view a compact
description of the current page. Matches how Player and Settings already
work and reuses their drawing helpers, focus ring and accent handling.

**B. Same, plus key handling and flow in C++.** A few milliseconds per key
press; costs a second key-handling model, weaker tests, and every save or
sign-in still has to come back to JS. Not chosen.

**C. A native view per page, chained by React Native.** Each page change
mounts and unmounts a native view: memory churn and stutter on the stick,
and cross-page transitions are hard. Not chosen.

## The flow

### 0. Splash (every launch)

- Image: owner supplied 2026-12-13 (`owner-supplied image`,
  3840×2160: engraved gold compass with "Astra", "Ad Astra per Aspera", Earth's
  horizon), shipped
  as a 1920×1080 JPEG (~460 KB). Sticks draw at 1080p; the 4K original costs
  ~33 MB decoded for no visible gain.
- Shown immediately at launch: the same picture (without caption) becomes
  the Vega system splash (`assets/raw/SplashScreenImages.zip`, today the
  default black). Once bootstrap knows the language and whether this is a
  fresh install, the native splash view (same picture plus localized
  caption) mounts over the app and the system splash is hidden underneath
  it, so the swap is invisible. The existing hold logic
  (`navigation/splashGate.ts`, `useSplashHold.ts`) then drives the native
  splash's fade instead of the system hide.
- Caption under the "Ad Astra per Aspera" line, above the horizon glow:
  - fresh install: "Getting Astra ready for the first time"
  - every other launch: "Loading Astra"
  - Fresh install isn't known until bootstrap finishes; show no caption until
    it is, then fade the right one in.
- Stays up while Home renders behind it, then fades out once Home's hero and
  ordered rows have revealed (Home already has a "reveal together after
  loading" moment — hook into that). On a fresh install it holds about 1.5 s,
  then hands off to the language page.
- Startup screen set to a library instead of Home: dismiss when that screen
  has rendered.
- Safety: Home's existing 3 s cap after Home mounts still applies; if bootstrap
  itself hangs, after ~15 s the splash steps aside to the existing
  error/retry screen.
- The native view frees the decoded bitmap when the fade ends.

### 1. Language (fresh install only)

- Heading along the lines of "Which language should Astra speak?", shown in
  the Fire TV's system language if it's one of the six, otherwise English.
- Each language is listed in its own name: English, Español, Deutsch,
  Français, Italiano, Português. The system language starts highlighted.
- Choosing one switches the whole UI immediately and stores it
  (`astra.language.v1`). From then on everything is in that language until
  changed in Settings.
- Always shown on a fresh install, even if a locale happens to be stored and
  even if the Fire TV language matches one of the six.

### 2. Tailscale

- "Are you using Tailscale?" with **No** focused by default. One side of the
  screen explains in a sentence or two what Tailscale is (reach your home
  server from anywhere without opening ports).
- **No** → server page.
- **Yes** → Tailscale sign-in on this same page (the existing in-app tailnet:
  link/QR to approve the device, waiting state, joined state), then the
  server page, now also searching the tailnet.

### 3. Find your server

- Servers found are listed as they arrive; a typed address is always
  available (system keyboard) along with Search again.
- Discovery already scans the TV's own /24 (`services/network`
  `getLocalSubnetPrefixes`, falling back to `192.168.0`/`192.168.1` only when
  the TV's address can't be read). No change needed.
- If Tailscale is joined: list tailnet devices and probe each for Jellyfin
  (`/System/Info/Public` on 8096) from inside the Rust module, over the
  tailnet. tailscale-rs has no public "all peers" call (only `peer_by_name`,
  `peer_by_tailnet_ip`, `peers_with_route`), so the local tailscale-rs
  checkout gets a small `Device::peers()` addition, kept in
  `local-experiments.patch`. Then a C export, a TurboModule method, and a
  module rebuild via `build-module.sh`. Found servers use their 100.x
  address, which the existing per-address routing already sends through the
  tunnel. The tailnet's 100.x space is far too large to brute-force.
- Results from both sources appear in one list, labelled by how they were
  found, with duplicates removed (same server ID).

### 4. Sign in

- "Connected to {server}" with Quick Connect (recommended, when the server
  allows it) or username and password.
- Quick Connect: big code, three short steps, waits and signs in on its own.
  Existing expiry and failure handling kept.
- Password: native-drawn fields; the system keyboard opens via a hidden
  `TVTextInput`.
- Existing sign-in, profile saving and error messages reused.

### 5. Get the most out of your server (also shown to upgraders)

Each page is one question: choices on one side, a live example on the
other. A sensible default is already selected; Select moves on. Upgraders see
their current values selected.

1. **Video card** — "Does your server have a video card (GPU) for
   converting video?" **Yes** → `videoTranscode: 'hardware'` (Astra may ask
   the server to convert when the TV can't play a file directly). **No / not
   sure** → `'cpu'`: Astra only direct-plays or remuxes and never asks the
   server to convert. The 4K wording goes. The existing playback-learned
   verdict (`'unable'`) stays as is. *Default for a fresh answer: No / not
   sure.* `'cpu'` already stops Astra's forced transcodes
   (`suppressesForcedTranscode`).
   - Upgraders (builder's call): `'hardware'` preselects Yes; everything else
     preselects No. A measured result (`'unable'` or source `'detected'`) is
     noted on the page ("Astra found…") and kept if the user confirms the
     preselected choice; only changing the choice writes a stated answer.
   - Owner decision (2026-12-13), "last resort": Astra never asks a server
     answered No to convert, and the weekly re-test
     (`shouldProbeTranscode`) is off for a *stated* `'cpu'` (it stays for
     `'unknown'`). If Jellyfin still converts on its own because the TV can't
     direct-play or remux a file, playback continues, and the existing
     "may not play smoothly" warning (`player.decoderRisk`) is shown with
     wording that the server is converting on its processor. Detect this
     from the session's transcode reason/play method when the answer is
     `'cpu'`.
2. **Sound** — surround or stereo (existing question, same values).
3. **Subtitles** — when to show them (Default, Always on, Always off, Only
   for foreign speech/forced). Preview: a film still with a caption.
4. **Subtitle look** — size, colour, shadow or dark background. Preview
   updates live as the user moves through options.
5. **Audio language** — preferred audio language (existing options,
   including "from my account").
6. **Accent colour** — violet, emerald, amber, blue. The whole onboarding
   screen (focus ring, gradient) takes on the colour as the user moves.
7. **Watching** — autoplay next episode/film on or off; skip intros and
   credits mode.

All values write through the same storage the Settings screen uses, so
Settings shows them immediately afterwards.

### 6. Libraries on Home (also shown to upgraders)

- The server's libraries, each with an on/off mark; all on by default
  (upgraders: their current visibility).
- Controls whether each library's titles show in Home's rows. *Builder's
  call (2026-12-13):* a new per-server list of libraries excluded from Home
  rows. The combined rows (`latestMovies`/`latestShows`/`latestMusic`, built
  across libraries in `useHomeContent.ts`) skip excluded libraries, and
  generated `lib:<id>` rows are hidden for them. A combined row with every
  library excluded disappears. `hiddenRailLibraryIds` and the side rail are
  unchanged.
- Music goes to the bottom of Home's rows when onboarding sets them up. It's
  a starting order, not a rule: row order set later in Settings wins.
- Choosing none is allowed.

### 7. Done → Home

A short closing beat ("You're all set") then Home, with the splash's job
already done.

## Who sees what

*State model (builder's call):* one app-wide marker for the personal
questions (subtitles, subtitle look, audio language, accent, watching), and
a per-server flag for the server questions (video card, sound) and the
libraries page, since those differ per server.

- **Fresh install** = no saved server profiles **and** the onboarding marker
  not set. Sees everything from step 1.
- **Upgrader** = has a saved server profile and the 2.0 marker isn't set.
  Sees steps 5–6 once, at Home, for the server they're signed in to (the same
  place the old interview appears). Never steps 1–4.
- The marker is new and separate from the old `interviewCompleted` flag, so
  people who skipped or never saw the old interview still get the questions.
- After everything is done the marker is set and the flow never shows again.
  Settings remains the place to change answers.
- Adding another server or user later (Settings, profile switcher's "Add
  user", or the no-current-server fallback) uses the same native server and
  sign-in pages (steps 3–4) without language or Tailscale, so the old
  `SetupScreen`, `LanguagePickerScreen` and `ServerCapabilitiesScreen` can be
  removed in this PR. Any server whose per-server flag isn't set (new, or a
  saved one never asked) gets the video card, sound and libraries pages the
  first time it's opened at Home.
- Automatic sign-in off (`autoSignIn: 'disabled'`): today they land in the
  old wizard each launch. They get the native server page with their saved
  servers listed first; picking one signs in as today. Never language or
  Tailscale.
- Someone who removes every server: not a fresh install (marker set); they
  go to step 3, already in their language.
- Back works on every page and keeps the choices made so far. Back on the
  first page shows the existing exit prompt.

## Look

Follows the 2.0 language from Home, Player and Settings: their font sizes,
spacing, active accent gradient background, focus ring, icons and row
dividers. Full-screen pages, no dialogs. Pages slide or cross-fade
natively. The compass from the splash can appear small at the top of each
page as an anchor. Final visual refinement happens in stabilization.

## Settings reuse

The C++ choice list with a live preview panel is built as a reusable drawing
component (like `PlayerDraw`), so Settings can adopt it for subtitle and
accent choices later. Settings itself isn't switched over in this PR.

## Verification (this PR)

- Jest for the flow and key dispatcher, the who-sees-what rules (fresh,
  upgrader, failed reads, removed servers), discovery subnet selection and
  tailnet peer merging, and answers writing to the right stores.
- TypeScript, existing test suite, native ARMv7 library build, Release
  package build, view names matching the factory.
- A quick install on the Fire TV test stick to confirm it launches and the splash
  and first pages render is welcome but not required; full device testing is
  stabilization.

## Left to the builder

- Page layouts, animation timing and transitions within the 2.0 look.
- How the page description crosses from JS to C++ (props, like the player).
- Exact wording in all six languages, following the outcome-not-hardware
  rule already used in `ServerCapabilitiesScreen/questions.ts`.
- How to detect the TV's subnet on Vega.
- Which tailscale-rs call lists peers and its export shape.
- Removing the old Setup, LanguagePicker and ServerCapabilities screens (all
  their routes move to the native pages in this PR).
- The splash source image is copied into the repo from the owner's file
  (`owner-supplied image`); a
  copy is in the session scratchpad as `splash-v3.png`.
