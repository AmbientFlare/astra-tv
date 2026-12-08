# Pages PR 1: shared pieces Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Give every Home poster a native hold-for-menu (Select held 500 ms, or Menu) that opens the poster action pop-up, with a version picker for titles that have more than one version.

**Architecture:** A new focusable native container view, `AstraPressTarget`, in `packages/astra-home-native` owns the Select/Menu key events for one poster and emits `onPress` or `onLongPress`, never both. Pure TS modules decide which actions and versions to offer; thin RN components draw the glass panels; a hook applies the actions with an optimistic item patch. Home cards are the first user; later PRs reuse the same pieces.

**Tech Stack:** React Native 0.83 for Vega, C++ Kepler view managers (APMF), Jest + @testing-library/react-native, AsyncStorage.

**Spec:** `docs/superpowers/specs/2026-12-08-pages-redesign-design.md` (sections "Shared pieces (PR 1)", Constraints, Anti-goals).

## Global Constraints

- No new dependencies. Approved only: async-storage, vega-carousel ~1.0.1, flash-list ~2.1.0, local `@astra/home-native`.
- Style tokens: text #ffffff / #e4ecef / #b8c5cc / #8b97a5; accent #7B61FF; focused pill white with #0b0d10 text; glass panels rgba(30,33,40,.80 to .90).
- Hold threshold 500 ms. A long press never also fires the press.
- No media titles, server names or library names hard-coded; tests use invented names.
- No file over ~400 lines.
- Public repo: commit messages and code never name the private plugin, servers, lab hosts or devices.
- Stage files by name; never `git commit -a`; the tracked `.so` needs `git add -f`.
- Build: `npx react-native build-vega --build-type Release --target armv7 --build-number 20261208NN --build-version 1.7.1` with the SDK env from the Home plans; install with `vega device install-app`, never `vega run-app`.

## Review Focus

1. Select held on a poster while the row scrolls (key repeats arriving): exactly one `onLongPress`, no `onPress`, no row movement. Pinned in Task 5's native-source test and Task 8's stick check.
2. A pop-up action fails on the server (offline, 401): the optimistic patch is undone and the pop-up says so. Pinned in Task 4.
3. A title whose media sources lack names or video streams: the picker still lists one row per source with a fallback label ("Version 2"). Pinned in Task 1.
4. In a Watch Together group, Resume from the pop-up plays for the group (via `playItem`), and a remembered version still applies on this TV. Pinned in Task 3.
5. Back with the pop-up open closes the pop-up only and focus returns to the same poster. Pinned in Task 6 and Task 7.

---

### Task 1: Version options from media sources

**Files:**
- Modify: `src/services/jellyfin/types.ts` (`JellyfinMediaSource`)
- Create: `src/components/versionPicker/versions.ts`
- Test: `test/versions.spec.ts`

**Interfaces:**
- Produces:
  - `JellyfinMediaSource` gains `Id?: string; Name?: string; RunTimeTicks?: number;`
  - `interface VersionOption { id: string; name: string; detail: string }`
  - `versionOptions(item: JellyfinMediaItem): VersionOption[]` — one per media source with an `Id`, in server order.
  - `hasVersions(item: JellyfinMediaItem): boolean` — `versionOptions(item).length > 1`.

- [ ] **Step 1: Write the failing tests**

```ts
it('lists one option per media source in server order', () => {
  const item = movie([
    src('a', 'Invented Cut', 3840, 'HDR10', 'TrueHD 7.1', 60e9),
    src('b', 'Invented Broadcast', 1920, 'SDR', 'AAC 2.0', 4e9),
  ]);
  expect(versionOptions(item)).toEqual([
    {id: 'a', name: 'Invented Cut', detail: '4K · HDR10 · TrueHD 7.1 · 55.9 GB'},
    {id: 'b', name: 'Invented Broadcast', detail: '1080p · AAC 2.0 · 3.7 GB'},
  ]);
  expect(hasVersions(item)).toBe(true);
});
it('names an unnamed source by position and skips sources without an id', () => {
  expect(versionOptions(movie([{Id: 'a'}, {}, {Id: 'c'}])).map((o) => o.name))
    .toEqual(['Version 1', 'Version 2']);
});
it('uses length when size is unknown', () => {
  expect(versionOptions(movie([{Id: 'a', RunTimeTicks: 72e9}]))[0].detail).toBe('2h');
});
it('reports no versions for one source or none', () => {
  expect(hasVersions(movie([{Id: 'a'}]))).toBe(false);
  expect(hasVersions(movie([]))).toBe(false);
});
```

`movie(sources)` and `src(...)` are local test builders (Task 4's builders take seconds and convert to ticks). Resolution label: width ≥ 3200 → `4K`, ≥ 1800 → `1080p`, ≥ 1200 → `720p`, else `SD`. HDR label is `VideoRangeType` unless `SDR`. Audio is the first audio stream's `DisplayTitle`. Size in GB with one decimal (bytes / 1024³); length via the existing `formatRuntimeShort`.

- [ ] **Step 2: Run to verify they fail**

Run: `npx jest test/versions.spec.ts`
Expected: FAIL, cannot find module `versions`.

- [ ] **Step 3: Implement `versionOptions` and `hasVersions`; add the three fields to `JellyfinMediaSource`.** "Version N" comes from a new i18n key `version.fallbackName` (`'Version {n}'`).

- [ ] **Step 4: Run to verify they pass**

Run: `npx jest test/versions.spec.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/services/jellyfin/types.ts src/components/versionPicker/versions.ts src/i18n/locales/en.ts test/versions.spec.ts
git commit -m "feat(versions): describe each version of a title"
```

### Task 2: Remembered version per title

**Files:**
- Modify: `src/services/storage/index.ts`
- Test: `test/versionPicks.spec.ts`

**Interfaces:**
- Produces: `readVersionPick(itemId: string): Promise<string | undefined>`; `writeVersionPick(itemId: string, mediaSourceId: string): Promise<void>`. Key `astra.versionPicks.v1`, newest first, capped at 200 entries (same pattern as `SERIES_TRACK_PICKS_KEY`).

- [ ] **Step 1: Write the failing tests** — `writes then reads a pick`; `a newer pick for the same title replaces the old one`; `keeps only the 200 newest titles` (write 201, the first is gone); `a corrupt stored value reads as no pick`.
- [ ] **Step 2: Run** `npx jest test/versionPicks.spec.ts` — Expected: FAIL, functions not exported.
- [ ] **Step 3: Implement** both functions next to the series track picks.
- [ ] **Step 4: Run** the same — Expected: PASS.
- [ ] **Step 5: Commit** `feat(versions): remember the version picked for a title`.

### Task 3: Player plays a chosen version

**Files:**
- Modify: `src/navigation/index.tsx` (`'player'` route entry, `playItem`, `<PlayerScreen>` props)
- Modify: `src/screens/PlayerScreen/index.tsx` (props; the start path near line 1749)
- Test: `test/PlayerVersion.spec.tsx`

**Interfaces:**
- Consumes: `readVersionPick` (Task 2).
- Produces:
  - Route entry `{route: 'player'; ...; mediaSourceId?: string}`.
  - `playItem(item: JellyfinMediaItem, options?: {mediaSourceId?: string; fromStart?: boolean})`. `fromStart` plays from 0 (clears `resumePositionTicks` on the pushed item copy).
  - `PlayerScreenProps.mediaSourceId?: string`. The first stream load uses `streamInfo.current?.mediaSourceId ?? mediaSourceId ?? (await readVersionPick(item.id))`.

- [ ] **Step 1: Write the failing tests** — `the first stream asks for the chosen media source` (render with `mediaSourceId="b"`, assert the playback-info request carries `MediaSourceId=b`); `with no choice, the remembered pick is used`; `with neither, no MediaSourceId is sent` (today's behaviour). Mock the jellyfin services as existing player specs do.
- [ ] **Step 2: Run** `npx jest test/PlayerVersion.spec.tsx` — Expected: FAIL.
- [ ] **Step 3: Implement.** In a Watch Together group `playItem` still calls `syncPlay.requestPlay(item.id, ticks)` (0 when `fromStart`); the version applies on this TV through the remembered pick, so the movie page must write the pick before calling `playItem`. Keep `hasPlayableMediaSource` and the `fallbackMediaSourceId` path untouched.
- [ ] **Step 4: Run** the new spec and `npx jest test/Player` — Expected: PASS, no existing player spec broken.
- [ ] **Step 5: Commit** `feat(player): open a chosen version of a title`.

### Task 4: Poster actions and applying them

**Files:**
- Create: `src/components/posterActions/actions.ts`
- Create: `src/components/posterActions/usePosterActions.ts`
- Modify: `src/services/jellyfin/itemCollections.ts` (+ export from `index.ts`)
- Test: `test/posterActions.spec.ts`, `test/usePosterActions.spec.tsx`

**Interfaces:**
- Consumes: `hasVersions` (Task 1), `setPlayed`, `setFavorite` (`reporting.ts`).
- Produces:
  - `type PosterActionId = 'resume' | 'play' | 'restart' | 'markWatched' | 'markUnwatched' | 'favorite' | 'unfavorite' | 'details' | 'version' | 'resumeNext'`
  - `interface PosterAction { id: PosterActionId; label: string }`
  - `posterActions(item: JellyfinMediaItem, nextUp?: JellyfinMediaItem | null): PosterAction[]`
  - `getSeriesNextUp(serverUrl, accessToken, userId, seriesId): Promise<JellyfinMediaItem | null>` — `/Shows/NextUp` with `SeriesId`, `Limit: 1`.
  - `usePosterActions(session, onItemChanged: (patch: {id: string} & Partial<JellyfinMediaItem>) => void)` returning `run(action: PosterActionId, item): Promise<'done' | 'failed'>` for the four server actions.

- [ ] **Step 1: Write the failing tests** (`posterActions.spec.ts`), exact order and labels:

```ts
it('offers resume with time left, restart, watched, favorite, details for a part-watched movie', () => {
  expect(posterActions(movie({resume: 30 * 60, runtime: 120 * 60})).map((a) => a.id))
    .toEqual(['resume', 'restart', 'markWatched', 'favorite', 'details']);
  expect(posterActions(movie({resume: 1800, runtime: 7200}))[0].label).toBe('Resume · 1h 30m left');
});
it('offers play and no restart without progress', () => {
  expect(posterActions(movie({})).map((a) => a.id)).toEqual(['play', 'markWatched', 'favorite', 'details']);
});
it('offers unwatched and unfavorite when already set', () => {
  expect(posterActions(movie({played: true, fav: true})).map((a) => a.id))
    .toEqual(['play', 'markUnwatched', 'unfavorite', 'details']);
});
it('adds the version action last when there are several versions', () => {
  expect(posterActions(movie({sources: 2})).at(-1)?.id).toBe('version');
});
it('offers a show its next episode, favorites and details, never watched', () => {
  const actions = posterActions(show(), episode({season: 2, episode: 5}));
  expect(actions.map((a) => a.id)).toEqual(['resumeNext', 'favorite', 'details']);
  expect(actions[0].label).toBe('Resume S2 · E5');
});
it('leaves out resumeNext when a show has nothing unplayed', () => {
  expect(posterActions(show(), null).map((a) => a.id)).toEqual(['favorite', 'details']);
});
```

  And (`usePosterActions.spec.tsx`): `marks watched optimistically and keeps it on success` (patch `{isPlayed: true, resumePositionTicks: 0}` then no revert); `reverts the patch and returns failed when the server call rejects`; `favorite toggles isFavorite`.
- [ ] **Step 2: Run** `npx jest test/posterActions.spec.ts test/usePosterActions.spec.tsx` — Expected: FAIL.
- [ ] **Step 3: Implement.** Labels from new i18n keys `poster.resume` (`'Resume · {time} left'`), `poster.play`, `poster.restart` (`'Play from beginning'`), `poster.markWatched`, `poster.markUnwatched`, `poster.favorite` (`'Add to Favorites'`), `poster.unfavorite` (`'Remove from Favorites'`), `poster.details`, `poster.version` (`'Play another version…'`), `poster.resumeNext` (`'Resume S{season} · E{episode}'`). Time via `formatRuntimeShort`. A Movie, Episode, Video or MusicVideo is a "playable"; a Series is a "show"; anything else gets `['details']` only.
- [ ] **Step 4: Run** the same — Expected: PASS.
- [ ] **Step 5: Commit** `feat(posters): choose and apply poster actions`.

### Task 5: Native `AstraPressTarget`

**Files:**
- Create: `packages/astra-home-native/kepler/press/AstraPressTargetViewManager.h`, `.cpp`
- Modify: `packages/astra-home-native/kepler/ViewManagerFactory.cpp`, `packages/astra-home-native/CMakeLists.txt` (source list)
- Create: `packages/astra-home-native/src/AstraPressTargetSpec.ts`, `src/AstraPressTarget.tsx`; export from `src/index.ts`
- Modify: `test/__mocks__/astra-home-native.tsx` (export `AstraPressTarget` as a `View` with `testID="native-host"` that forwards children)
- Test: `test/AstraPressTarget.spec.tsx`

**Interfaces:**
- Produces: `<AstraPressTarget onPress onLongPress onFocus onBlur hasTVPreferredFocus? style? testID?>{children}</AstraPressTarget>`, a forwardRef usable wherever `HomeCard` used its `Pressable` ref (`CardFocusTarget`). Native events: `onPress`, `onLongPress` (payload `{reason: 'hold' | 'menu'}`), `onFocusChange` (`{focused: boolean}`).

Native behaviour (model on `AstraRailViewManager::onKey`, which arms Select on DOWN and fires on UP):
- Implements `IViewManager`, `IPropsDelegate`, `ILayoutDelegate`, `IContextDelegate` and `IMountDelegate` (`mountChild` / `unmountChild` add and remove RN children on the root view). Focusable.
- `constexpr int kHoldMs = 500;`
- Select/Enter/OK DOWN: arm, record time. REPEAT or a one-shot animator tick at `kHoldMs` while armed and not yet fired: emit `onLongPress {reason:'hold'}`, mark fired. UP: if armed and not fired, emit `onPress`; clear. All Select phases are consumed.
- MENU DOWN: emit `onLongPress {reason:'menu'}`; consume.
- Focus loss while armed: disarm without emitting.
- Every other key returns false (passes through to RN focus movement).

- [ ] **Step 1: Write the failing tests**

```ts
it('holds for half a second before a long press', () => {
  expect(constant('kHoldMs')).toBe(500);
});
it('never fires a press after a long press', () => {
  // State fields are named `armed` and `fired`; the release path checks both.
  expect(source).toMatch(/armed && !\w*fired/);
});
it('maps native events to callbacks', () => {
  fireEvent(host, 'onPress', {nativeEvent: {}});
  fireEvent(host, 'onLongPress', {nativeEvent: {reason: 'menu'}});
  fireEvent(host, 'onFocusChange', {nativeEvent: {focused: true}});
  expect(h.onPress).toHaveBeenCalledTimes(1);
  expect(h.onLongPress).toHaveBeenCalledWith('menu');
  expect(h.onFocus).toHaveBeenCalledTimes(1);
});
it('renders its children', () => { /* getByText('Invented') */ });
```

  (`constant`/`source` read the `.cpp` as `test/AstraRail.spec.tsx` does.)
- [ ] **Step 2: Run** `npx jest test/AstraPressTarget.spec.tsx` — Expected: FAIL.
- [ ] **Step 3: Implement** the view manager, spec (`registerGeneratedViewConfig`, `directEventTypes` for the three events, `focusable: true`), wrapper and mock.
- [ ] **Step 4: Run** the spec, then build the native package with the app build command. Expected: tests PASS; build succeeds with no new warnings from `kepler/press/`.
- [ ] **Step 5: Commit** (`git add -f` the rebuilt `.so` if the package's `dist/` is tracked) `feat(native): press target that tells a hold from a press`.

### Task 6: Pop-up panels and round button

**Files:**
- Create: `src/components/posterActions/PosterActionMenu.tsx`
- Create: `src/components/versionPicker/VersionPicker.tsx`
- Create: `src/components/RoundButton.tsx`
- Test: `test/PosterActionMenu.spec.tsx`, `test/VersionPicker.spec.tsx`, `test/RoundButton.spec.tsx`

**Interfaces:**
- Consumes: `PosterAction` (Task 4), `VersionOption` (Task 1).
- Produces:
  - `<PosterActionMenu actions anchor={{x, y, width, height}} onSelect={(id) => void} onClose />` — a 250 dp glass panel placed beside the anchor (right side, or left when it would leave the screen), a full-screen scrim rgba(0,0,0,.55) under it with a cut-out-free hole: the poster is re-drawn above the scrim by the caller (see Task 7). First action takes focus. Back calls `onClose`.
  - `<VersionPicker title="Play which version?" options onPick={(id) => void} onClose />` — centred glass panel, one row per option: name (bold) over detail (#8b97a5).
  - `<RoundButton icon label focused? onPress />` — 56 dp circle; label shows under it only while focused.

- [ ] **Step 1: Write the failing tests** — menu: `renders one row per action in order`, `first row has preferred focus`, `Back calls onClose` (fire the TV back event as other specs do), `selecting a row calls onSelect with its id`, `sits left of the poster when the poster is near the right edge`. Picker: `lists name and detail per option`, `picking calls onPick with the id`. Button: `label hidden until focused`.
- [ ] **Step 2: Run** `npx jest test/PosterActionMenu.spec.tsx test/VersionPicker.spec.tsx test/RoundButton.spec.tsx` — Expected: FAIL.
- [ ] **Step 3: Implement** with the style tokens above.
- [ ] **Step 4: Run** the same — Expected: PASS.
- [ ] **Step 5: Commit** `feat(posters): action pop-up, version picker and round button`.

### Task 7: Home posters use it

**Files:**
- Modify: `src/screens/HomeScreen/HomeCard.tsx` (swap `Pressable` for `AstraPressTarget`; add `onLongPress`)
- Create: `src/screens/HomeScreen/usePosterMenu.ts` (open/close state, anchor, next-up fetch for shows, action dispatch)
- Modify: `src/screens/HomeScreen/HomeRow.tsx`, `src/screens/HomeScreen/index.tsx` (pass `onLongPress`, render the menu and picker, apply patches to row items)
- Test: `test/HomeScreen.spec.tsx` (add cases)

**Interfaces:**
- Consumes: Tasks 1–6; `playItem(item, {mediaSourceId, fromStart})` (Task 3); existing `onOpenItem` for Details.
- Produces: nothing new for later tasks.

Dispatch: `resume`/`play` → `playItem(item)`; `restart` → `playItem(item, {fromStart: true})`; `resumeNext` → `playItem(nextUp)`; `details` → open item as Select does today; `version` → open `VersionPicker`, then `playItem(item, {mediaSourceId})`; the four server actions → `usePosterActions.run`, patch the item in every row that shows it, close the menu. On `'failed'` keep the menu open and show `poster.failed` (`"Couldn't update. Try again."`).

- [ ] **Step 1: Write the failing tests** — `holding a card opens its actions and does not open the item`; `Menu on a card opens its actions`; `mark watched updates the card's check mark without reloading`; `Back closes the menu and focus returns to the same card`; `a show's menu offers its next episode`. Existing HomeScreen cases must keep passing (focus refs: `CardFocusTarget` now points at the press target).
- [ ] **Step 2: Run** `npx jest test/HomeScreen.spec.tsx` — Expected: new cases FAIL.
- [ ] **Step 3: Implement.** Row 1's `RowStrip` keeps its own Select handling; give it the same hold behaviour only if its cards are `HomeCard`s, otherwise leave row 1 for PR 2 and record a ruling.
- [ ] **Step 4: Run** `npx jest` (whole suite), `npm run lint`, `npx tsc --noEmit` — Expected: all PASS.
- [ ] **Step 5: Commit** `feat(home): hold or Menu on a poster for quick actions`.

### Task 8: On-stick check (gate before the PR)

**Files:** none committed.

- [ ] **Step 1:** Build with the next free build number (78 or later, after the runtime fix is merged) and install with `Stick.install` on the default stick.
- [ ] **Step 2:** Check `inputd-cli --help` on the stick for a hold option. If there is one, hold Select 1 s on a Home poster; else ask Levi to hold it on the real remote.
  Expected: the pop-up opens, the item does not open, focus does not move.
- [ ] **Step 3:** Short Select on the same poster. Expected: the item opens as before.
- [ ] **Step 4:** Menu on a poster. Expected: the pop-up opens. Back closes it with focus on the same poster.
- [ ] **Step 5:** Mark watched from the pop-up. Expected: the card shows the change at once.
- [ ] **Step 6:** Restore any stick setting changed and say so. Screenshots stay private and are viewed downscaled.

If Step 2 fails (press also fires, or focus jumps), stop and debug with superpowers:systematic-debugging before opening the PR.
