# Astra 2.0 Onboarding Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the React Native first-run screens with a splash on every launch and a full-screen, natively drawn onboarding flow (language → Tailscale → server → sign-in → questions with live previews → libraries → Home), and walk upgraders once through the questions and libraries.

**Architecture:** Two new C++ views in `packages/astra-home-native`: `AstraSplash` (picture + caption, fades, frees its bitmap) and `AstraOnboarding` (draws every page, transitions and live previews from a tab-separated model string, like `AstraSettings`). React Native keeps the flow state, a pure key dispatcher (like `PlayerScreen/overlay/dispatch.ts`) and all real work (discovery, sign-in, saving). Tailscale server search is a new Rust export in the Tailnet module.

**Tech Stack:** React Native for Vega 0.83, TypeScript, Jest, C++17 Vega UI toolkit (`IViewManager`, `PlayerDraw` helpers), Rust (tailscale-rs) for the Tailnet module, Vega SDK 2.0.15159.

**Spec:** `docs/superpowers/specs/2026-12-13-onboarding-design.md`

## Global Constraints

- Worktree `/home/levi/projects/astra-integration`, branch `feat/onboarding-v2`, PR into `integration/2.0`. Never touch `main`, no release, no feature freeze.
- Gate before every commit: `npx jest && npx tsc --noEmit` (run `node scripts/prepare-telemetry.cjs` first if tsc complains about telemetry inputs).
- Native build: `export PATH=/home/levi/vega/sdk/vega-sdk/main/2.0.15159/bin:$PATH; cd packages/astra-home-native && vega build --target armv7 --buildType Release`; commit the rebuilt `.so` with `git add -f`, and keep `dist/kepler/tm-manifest.json` and every view name in `ViewManagerFactory.cpp` in step.
- App build: `export PATH=/home/levi/vega/sdk/vega-sdk/main/2.0.15159/bin:$PATH && npx react-native build-vega --build-type Release --target armv7 --build-number 2026121401 --build-version 1.7.1`.
- Every new string in all six locales (`src/i18n/locales/{en,de,es,fr,it,pt}.ts`). Wording describes the outcome, not hardware (rule in `ServerCapabilitiesScreen/questions.ts`).
- Server-supplied text going into a native model string passes through the `record()` sanitiser pattern in `SettingsScreen/encode.ts` (no `\t`, `\n`, `\r`).
- Text entry uses `TVTextInput` (system keyboard). No pop-up dialogs anywhere in the flow.
- The Tailnet Rust source stays in `~/projects/astra-tailnet` (never in the public repo). Rebuild with `~/projects/astra-tailnet/build-module.sh`; `check-drift.sh` must exit 0 afterwards.
- A failed storage read is never treated as a fresh install (existing bootstrap rule in `src/navigation/index.tsx`).
- Splash ships as 1920×1080: JPEG ~460 KB for the native view, PNG frame for the system splash zip. Source: `the owner-supplied 4K image` (3840×2160; owner's `owner-supplied image`).

## Review Focus

1. **Upgrader with a stored locale but `autoSignIn: 'disabled'`** — must land on the server page with saved servers listed first, never language or Tailscale. Test in Task 1.
2. **Storage read fails at launch** — Retry screen, never the fresh-install flow. Test in Task 1.
3. **Back on every onboarding page** keeps earlier answers; Back on the first page asks to exit. Test in Task 7.
4. **Server returns odd names** (tabs/newlines, very long) in discovery, Quick Connect, library names — must not break the native model. Test in Task 6.
5. **Quick Connect expires or the server goes away mid-flow** — back to the sign-in choice with the existing message; flow state kept. Test in Task 8.

---

### Task 1: Who sees what (onboarding state)

**Files:**
- Create: `src/services/onboarding/index.ts`
- Modify: `src/services/serverCapabilities/types.ts`, `defaults.ts` (new field)
- Test: `test/OnboardingState.spec.ts`

**Interfaces:**
- Produces:
  - `ONBOARDING_KEY = 'astra.onboarding.v2'` (AsyncStorage, value `'done'` once personal questions are answered).
  - `readOnboardingDone(): Promise<boolean>` (throws on storage error, so the caller's bootstrap can show Retry); `markOnboardingDone(): Promise<void>`.
  - `ServerCapabilities.serverSetupDone: boolean` (default `false`; set true after the video card, sound and libraries pages for that server).
  - `type LaunchFlow = 'fresh' | 'pickServer' | 'questions' | 'serverQuestions' | 'home'`
  - `decideLaunchFlow(i: {profiles: number; onboardingDone: boolean; hasCurrentServer: boolean; serverSetupDone: boolean | null}): LaunchFlow`
    - `profiles === 0 && !onboardingDone` → `'fresh'`
    - `!hasCurrentServer` → `'pickServer'` (no servers left, or automatic sign-in off)
    - `!onboardingDone` → `'questions'` (all of steps 5–6)
    - `serverSetupDone === false` → `'serverQuestions'` (video card, sound, libraries only)
    - else `'home'`; `serverSetupDone === null` (capabilities not read yet) → `'home'` for now, re-decided when read.

- [ ] **Step 1: Write failing tests** `describe('decideLaunchFlow')`: fresh install; upgrader with servers and no marker → `'questions'`; marker set, all servers removed → `'pickServer'`; marker set, autoSignIn off (hasCurrentServer false, profiles 2) → `'pickServer'`; marker set, server never asked → `'serverQuestions'`; all done → `'home'`. `readOnboardingDone` rejects when AsyncStorage `getItem` rejects; returns false for missing key.
- [ ] **Step 2: Run** `npx jest test/OnboardingState.spec.ts` — FAIL (module missing).
- [ ] **Step 3: Implement** the module and the new capability field (`defaults.ts`: `serverSetupDone: false`; stored records without it read as `false`).
- [ ] **Step 4: Run** the spec plus `npx jest test/ServerCapabilities.spec.ts` — PASS.
- [ ] **Step 5: Commit** `feat(onboarding): launch flow rules and onboarding markers`.

### Task 2: Fire TV language

**Files:**
- Modify: `src/i18n/index.ts`
- Test: `test/I18nSystemLocale.spec.ts`

**Interfaces:**
- Produces: `systemLocale(): Locale` — first two letters of `Intl.DateTimeFormat().resolvedOptions().locale`, lower-cased, if `isLocale`; otherwise `'en'`. Never throws.

- [ ] **Step 1: Failing tests** mocking `Intl.DateTimeFormat` to return `'es-MX'` → `'es'`, `'pt-BR'` → `'pt'`, `'ja-JP'` → `'en'`, throwing → `'en'`.
- [ ] **Step 2: Run** — FAIL.
- [ ] **Step 3: Implement.** No new dependency.
- [ ] **Step 4: Run** — PASS.
- [ ] **Step 5: Commit** `feat(i18n): read the Fire TV language`.

### Task 3: Video card answer — last resort policy

**Files:**
- Modify: `src/services/serverCapabilities/defaults.ts` (`shouldProbeTranscode`), `src/services/playbackHealth/decoderRisk.ts`, `src/screens/PlayerScreen/index.tsx` (~1717 and ~2854), six locale files
- Test: `test/ServerCapabilities.spec.ts`, `test/DecoderRisk.spec.ts`

**Interfaces:**
- Change: `shouldProbeTranscode(capability, lastProbeAtMs, nowMs, source: CapabilitySource)` — returns `false` when `capability === 'cpu' && source === 'stated'`; otherwise unchanged. Update both callers (`useServerTranscodeCapability.ts`, `shouldAttemptServerTranscode`).
- Produces: `shouldWarnServerConverting(capability: VideoTranscodeCapability, stream: Pick<JellyfinStreamInfo, 'videoDeliveryMethod'>): boolean` — true when `capability === 'cpu'` and `videoDeliveryMethod === 'Transcode'`.
- New string `player.serverConverting` (en): "Your server is converting this video on its processor, so it may not play smoothly. A file your TV can play directly will look better."

- [ ] **Step 1: Failing tests:** stated `'cpu'` never probes even at `lastProbeAtMs = 0`; detected/default `'cpu'` and `'unable'` keep the weekly rule; `shouldWarnServerConverting` true/false matrix.
- [ ] **Step 2: Run** — FAIL.
- [ ] **Step 3: Implement.** In the player, show the existing warning banner with `player.serverConverting` text when `shouldWarnServerConverting` is true for the started stream (same 12 s timer); the decoder-risk text keeps priority if both apply.
- [ ] **Step 4: Run** both specs and `npx jest test/Player` — PASS.
- [ ] **Step 5: Commit** `feat(playback): respect a stated no-video-card answer and warn on server CPU conversion`.

### Task 4: Libraries on Home

**Files:**
- Modify: `src/services/storage/appearance.ts`, `src/screens/HomeScreen/useHomeContent.ts`, `src/screens/SettingsScreen/HomeRowsPage.tsx`, locale files
- Create: `src/services/storage/homeLibraries.ts`
- Test: `test/HomeLibraries.spec.ts`, extend `test/AppearancePrefs.spec.ts`

**Interfaces:**
- `AppearancePrefs.homeRowHiddenLibraries: Record<string, string[]>` keyed by `serverCapabilityKey(serverUrl)`; default `{}`; invalid stored values dropped by the existing validator.
- `homeRowHiddenFor(prefs: AppearancePrefs, serverKey: string): string[]`
- `withHomeLibraries(prefs, serverKey, hiddenIds: string[]): Partial<AppearancePrefs>`
- `musicLast(rows: HomeRowSetting[]): HomeRowSetting[]` — moves `latestMusic` and `lib:<id>` rows of music libraries to the end, otherwise stable. Takes `musicLibraryIds: string[]` as a second parameter.
- `useHomeContent(..., hiddenIds, librariesReady, rowHiddenIds: readonly string[] = NO_HIDDEN)` — the combined rows (`scope.movies/shows/music`) and generated `lib:` rows skip `rowHiddenIds ∪ hiddenIds`; hero and rail keep using `hiddenIds` only. A combined row whose scope becomes empty is omitted.

- [ ] **Step 1: Failing tests:** two movie libraries, one hidden → `latestMovies` loads only the other's parent id; all movie libraries hidden → no `latestMovies` row; hidden extra library → no `lib:` row; hero candidates unchanged; `musicLast` ordering; prefs round-trip and invalid-value drop.
- [ ] **Step 2: Run** — FAIL.
- [ ] **Step 3: Implement**, wiring `rowHiddenIds` from navigation where `useHomeContent` is called. In `HomeRowsPage`, add a "Libraries in Home rows" group with one toggle per server library writing `withHomeLibraries` (string keys `settings.homeLibrariesGroup`, `settings.homeLibrariesHint`).
- [ ] **Step 4: Run** specs plus `npx jest test/Home test/AppearanceSettings` — PASS.
- [ ] **Step 5: Commit** `feat(home): choose which libraries feed Home rows`.

### Task 5: Find Jellyfin servers on the tailnet

**Files:**
- Modify (local, not in repo): `~/projects/astra-tailnet/tailscale-rs/src/lib.rs` (+ peer tracker message), `~/projects/astra-tailnet/astra_tailnet/src/lib.rs`; refresh `local-experiments.patch`
- Modify: `packages/astra-tailnet/include/astra_tailnet.h`, `kepler/turbo-modules/AstraTailnet.{h,cpp}`, `src/index.ts`, prebuilt module files from `build-module.sh`
- Modify: `src/services/tailnet/index.ts`, `src/services/jellyfin/types.ts` (`DiscoveredServer.via?: 'lan' | 'tailnet'`)
- Test: `test/TailnetDiscovery.spec.ts`

**Interfaces:**
- Rust: `Device::peers(&self) -> Result<Vec<NodeInfo>, Error>` (new `ts_runtime::peer_tracker::AllPeers` ask).
- C: `int32_t astra_tailnet_find_servers(uint16_t port, uint32_t timeout_ms, char* buf, size_t len)` — for every peer, concurrently, TCP to `<peer ipv4>:port` over the tailnet and `GET /System/Info/Public`; writes JSON `[{"address":"http://100.x.y.z:8096","id":"…","name":"…"}]`; returns bytes written, `-1` not running, `-2` buffer too small. Whole call bounded by `timeout_ms`.
- TurboModule: `findServers(port: number, timeoutMs: number): string`.
- TS: `findTailnetServers(timeoutMs = 4000): Promise<DiscoveredServer[]>` (empty when not running or on any error; each `via: 'tailnet'`); `mergeDiscovered(lan: DiscoveredServer[], tailnet: DiscoveredServer[]): DiscoveredServer[]` — dedupe by `id`, LAN entry wins, order LAN then tailnet.

- [ ] **Step 1: Failing TS tests:** parse of the native JSON (bad JSON → `[]`), not-running → `[]`, merge dedupe and order.
- [ ] **Step 2: Run** — FAIL.
- [ ] **Step 3: Implement Rust** additions; `cargo build` for host passes; then `build-module.sh`; `check-drift.sh` exits 0.
- [ ] **Step 4: Implement** header, TurboModule method and TS wrappers.
- [ ] **Step 5: Run** spec and `npx jest test/Tailnet` — PASS.
- [ ] **Step 6: Commit** (repo only) `feat(tailnet): find Jellyfin servers on the tailnet`.

### Task 6: Native views — AstraSplash and AstraOnboarding

**Files:**
- Create: `packages/astra-home-native/kepler/splash/AstraSplashViewManager.{h,cpp}`, `kepler/onboarding/AstraOnboardingViewManager.{h,cpp}`, `kepler/onboarding/ChoicePanel.{h,cpp}` (reusable choice list + live preview drawing, Settings can adopt later)
- Create: `packages/astra-home-native/src/AstraSplash{Spec.ts,.tsx}`, `AstraOnboarding{Spec.ts,.tsx}`; export from `src/index.ts`
- Modify: `ViewManagerFactory.cpp`, `CMakeLists.txt`, `react-native.config.js`, prebuilt `.so`, `dist/kepler/tm-manifest.json`, Jest mocks for native views
- Create: `src/screens/Onboarding/encode.ts`
- Create: `assets/image/splash_1080.jpg`, `assets/raw/SplashScreenImages.zip` (`_loop/loop00000.png` 1920×1080 + `desc.txt` = `1920 1080 30\nc 0 0 _loop\n`)
- Test: `test/OnboardingEncode.spec.ts`, `test/AstraSplash.spec.tsx`

**Interfaces:**
- `AstraSplash` props: `source: string` (resolved asset URI of `splash_1080.jpg`), `caption: string`, `shown: boolean` (false → 400 ms fade, then releases the image). Event: `onHidden`.
- `AstraOnboarding` props: `model: string`, `palette: string` (same format as `AstraSettings`), `page: string`, `focus: number`, `direction: number` (−1 back, 1 forward, 0 none: slide/cross-fade direction).
- Model records (tab-separated, one per line), produced by `encodeOnboarding(page: OnboardingPage, s: OnboardingState): string`:
  - `header\t<title>\t<subtitle>\t<step label>`
  - `choice\t<label>\t<detail>\t<badge>\t<selected 0|1>`
  - `field\t<label>\t<value>\t<masked 0|1>`
  - `side\t<kind>\t…` where kind is `text` (paragraphs), `caption` (subtitle sample: text, size, colour, style), `accent` (hex), `code` (Quick Connect code), `qr` (url)
  - `button\t<label>\t<primary 0|1>`
- Uses `PlayerDraw` (`Painter`, `TextSlot`, `DrawLayer`, `PlayerAnim`, `Palette`, `LifecycleHook`, `ViewStates`) exactly as `AstraSettingsViewManager` does.

- [ ] **Step 1: Failing tests:** `encodeOnboarding` for the language page lists six languages in their own names with the system language selected; a server name containing `\t` and `\n` comes out as one field; caption side record carries size/colour/style. `AstraSplash` wrapper renders with `shown` and calls `onHidden` from the mock.
- [ ] **Step 2: Run** — FAIL.
- [ ] **Step 3: Implement** encoder and JS specs; make assets (PIL: resize `splash-v3.png` to 1920×1080, JPEG q88; PNG for the zip).
- [ ] **Step 4: Implement C++ views**, register, build the native library; confirm view names match the factory.
- [ ] **Step 5: Run** `npx jest && npx tsc --noEmit` — PASS.
- [ ] **Step 6: Commit** `feat(native): splash and onboarding views`.

### Task 7: Onboarding flow and key dispatcher

**Files:**
- Create: `src/screens/Onboarding/flow.ts`, `src/screens/Onboarding/dispatch.ts`
- Test: `test/OnboardingDispatch.spec.ts`

**Interfaces:**
- `type OnboardingPage = 'welcome' | 'language' | 'tailscale' | 'tailscaleSignIn' | 'server' | 'address' | 'signInMethod' | 'quickConnect' | 'password' | 'videoCard' | 'sound' | 'subtitles' | 'subtitleLook' | 'audioLanguage' | 'accent' | 'watching' | 'libraries' | 'done'`
- `pagesFor(flow: 'fresh' | 'questions' | 'serverQuestions' | 'pickServer'): OnboardingPage[]` — fresh: all; questions: `videoCard`…`done`; serverQuestions: `videoCard`, `sound`, `libraries`, `done`; pickServer: `server`…`password` then the serverQuestions pages if that server isn't set up.
- `OnboardingState` holds page, focus, history stack, and every answer (`locale`, `useTailscale`, `serverUrl`, `videoTranscode`, `maxAudioChannels`, `subtitleMode`, `subtitleSize`, `subtitleColor`, `subtitleAppearance`, `audioLanguage`, `accentColor`, `nextEpisodeAutoplay`, `skipIntroCredits`, `homeHiddenLibraries`).
- `initialState(flow, current: {prefs: UserPreferences; capabilities: ServerCapabilities; systemLocale: Locale; hiddenLibraries: string[]}): OnboardingState` — preselects current values (upgraders) and defaults: Tailscale No, video card No (`'hardware'` preselects Yes), language = system locale.
- `dispatchOnboardingKey(s: OnboardingState, key: 'up'|'down'|'left'|'right'|'select'|'back'): {state: OnboardingState; effect?: OnboardingEffect}`; `type OnboardingEffect = {kind: 'setLocale'; locale: Locale} | {kind: 'scan'} | {kind: 'connect'; url: string} | {kind: 'startQuickConnect'} | {kind: 'openKeyboard'; field: 'address' | 'username' | 'password'} | {kind: 'signIn'} | {kind: 'tailscaleJoin'} | {kind: 'preview'} | {kind: 'finish'} | {kind: 'exitPrompt'}`.
- Moving focus on a question page changes the answer live (`effect: 'preview'`) so previews and accent follow focus; Select advances.

- [ ] **Step 1: Failing tests:** language page down/select emits `setLocale`; Tailscale default focus is No and No skips `tailscaleSignIn`; Back from `sound` returns to `videoCard` with the earlier answer kept; Back on the first page emits `exitPrompt`; accent focus change updates `accentColor`; `pagesFor` lists per flow; upgrader `initialState` preselects stored values and `'unable'` preselects No.
- [ ] **Step 2: Run** — FAIL.
- [ ] **Step 3: Implement** (pure, no React).
- [ ] **Step 4: Run** — PASS.
- [ ] **Step 5: Commit** `feat(onboarding): flow and remote key rules`.

### Task 8: Onboarding screen

**Files:**
- Create: `src/screens/Onboarding/index.tsx`, `src/screens/Onboarding/effects.ts`
- Modify: six locale files (`onboarding.*` keys)
- Test: `test/OnboardingScreen.spec.tsx` (reuse the `test/settingsNativeMock.ts` pattern: read `model`/`page` from the native host, drive keys through the mocked `useTVEventHandler`)

**Interfaces:**
- `OnboardingScreen({flow, profile?, onConnected(profile: ServerProfile), onFinished(), onLocale(locale: Locale)})`
- `effects.ts` runs dispatcher effects with existing services: `discoverServers` + `getLocalSubnetPrefixes` merged with `findTailnetServers` via `mergeDiscovered`; `connect`/`verifyServerAddress`; `isQuickConnectEnabled`/`initiateQuickConnect`/`pollQuickConnect`/`authenticateWithQuickConnect` (3000 ms poll, expiry handling as in `SetupScreen`); `authenticate`; `connectTailnet`/`tailnetStatus`; profile saving as `SetupScreen.saveProfile` does. `finish` writes user prefs, appearance (accent, `withHomeLibraries`, `musicLast`), capabilities (`videoTranscode` per Task 3 rule: confirming a preselected measured value writes nothing; source `'stated'` otherwise; `maxAudioChannels`; `serverSetupDone: true`; `interviewCompleted: true`), and `markOnboardingDone()` unless the flow was `serverQuestions`.
- On `videoCard`, when the stored answer came from playback (`'unable'`, or source `'detected'`), the side panel says so (`onboarding.videoCardMeasured`: "Astra found that {name} can't convert video" / "…can convert video").
- Hidden `TVTextInput`s (address, username, password) are focused on `openKeyboard`; their text flows into the `field` records.

- [ ] **Step 1: Failing tests:** fresh flow end to end with mocked services (pick language → No Tailscale → found server → password → defaults through → libraries → `onFinished`), stores written once each; Quick Connect expiry returns to `signInMethod` with the error and keeps the server; server unreachable shows the message on the `address` page; upgrader flow never renders language/Tailscale/server pages; `serverQuestions` doesn't touch `astra.onboarding.v2`.
- [ ] **Step 2: Run** — FAIL.
- [ ] **Step 3: Implement**, with all `onboarding.*` strings in six locales.
- [ ] **Step 4: Run** — PASS.
- [ ] **Step 5: Commit** `feat(onboarding): native onboarding screen`.

### Task 9: Launch, splash and navigation

**Files:**
- Modify: `src/navigation/index.tsx`, `src/navigation/useSplashHold.ts`, `src/navigation/splashGate.ts`
- Create: `src/navigation/LaunchSplash.tsx`
- Delete: `src/screens/SetupScreen/`, `src/screens/LanguagePickerScreen/`, `src/screens/ServerCapabilitiesScreen/` and their tests (`test/SetupTailscale.spec.tsx`, `test/ServerCapabilitiesScreen.spec.tsx`, others that only cover them); move any still-valid assertions into the onboarding tests
- Test: `test/LaunchFlow.spec.tsx`, update `test/SplashHold.spec.tsx`, `test/AppShell.spec.tsx`, `test/App.spec.tsx`

**Interfaces:**
- Bootstrap also reads `readOnboardingDone()` (failure → existing Retry). `decideLaunchFlow` picks the route.
- `LaunchSplash({caption, shown, onHidden})` wraps `AstraSplash` with the resolved `splash_1080.jpg` URI. Caption: `t('splash.firstTime')` "Getting Astra ready for the first time" when flow is `'fresh'`, else `t('splash.loading')` "Loading Astra"; no caption until the flow is known.
- `useSplashHold` keeps `usePreventHideSplashScreen()` but calls the system `hide()` as soon as `LaunchSplash` has mounted (it covers the screen), and returns `splashShown: boolean` driven by the existing `shouldHideSplash` rule; `home.fullyDrawn` trace and `markLaunchSettled()` stay at the moment `splashShown` turns false. Fresh install: `splashShown` turns false 1500 ms after the flow is known. A 15 000 ms bootstrap cap turns it false and shows the existing Retry.
- Routes `addServer` and the no-current-server fallback render `OnboardingScreen` with flow `'pickServer'`; the old capability interview block (~line 1105) is replaced by `'questions'`/`'serverQuestions'` flows at Home.

- [ ] **Step 1: Failing tests:** fresh install renders splash with first-time caption then the language page; upgrader renders questions at Home and never `language`; marker failure renders Retry; autoSignIn off renders the server page; splash hides only after Home ready (existing gate cases still pass); 15 s bootstrap cap.
- [ ] **Step 2: Run** — FAIL.
- [ ] **Step 3: Implement** and delete the old screens; `grep -rn "SetupScreen\|LanguagePickerScreen\|ServerCapabilitiesScreen" src test` returns nothing.
- [ ] **Step 4: Run** `npx jest && npx tsc --noEmit` — PASS.
- [ ] **Step 5: Commit** `feat(onboarding): splash on every launch and onboarding routes`.

### Task 10: Verify and open the PR

- [ ] **Step 1:** `npx jest` (all suites) and `npx tsc --noEmit` — PASS; record counts.
- [ ] **Step 2:** Lint the changed files with the React Native plugin directory as in `docs/IMPLEMENTATION_STATUS.md`; no new errors.
- [ ] **Step 3:** Native library build, then the Release app build (Global Constraints); confirm the package contains `assets/raw/SplashScreenImages.zip` and `splash_1080.jpg`, and all view names match the factory.
- [ ] **Step 4:** Optional quick install on the Fire TV test stick (`vega device install-app -p build/armv7-release/astra_armv7.vpkg -d <device>`) to see the splash and first pages render; restore the stick to the previous build only if the owner asks.
- [ ] **Step 5:** Add an "Astra 2.0 onboarding" section to `docs/IMPLEMENTATION_STATUS.md` (what changed, checks run, what's left for stabilization).
- [ ] **Step 6:** Push `feat/onboarding-v2` and open a PR into `integration/2.0` titled "Astra 2.0 onboarding", body summarising the flow, upgrade behaviour, the Tailnet module change, and checks run.
