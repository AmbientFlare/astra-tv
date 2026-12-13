# Player Review (goals 1 to 5) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Chapter back/forward buttons, separate Audio & Subtitles and Options panels that stay open on a track pick, a Next button for films chosen by where playback started, and a chapters row with pictures on every card and Home's focus frame.

**Architecture:** All focus stays in the pure TS dispatcher (`overlay/dispatch.ts`) and the view models (`overlay/models.ts`); the C++ views stay display-only and learn new things through their existing string props. "What comes next" for films is a captured play order (ids the viewer saw, plus a source for more), carried from the library page through the detail page to the player exactly as the library shuffle carries `shuffleIds`/`shuffleSource`, and resolved with the existing `nextInShuffle`.

**Tech Stack:** RN 0.83 on Vega OS (Vega SDK 2.0.15159), TypeScript, Jest, C++ IViewManager views in `packages/astra-home-native/kepler/player/`.

**Spec:** `docs/superpowers/specs/2026-12-11-player-review-design.md` (worktree `/home/levi/projects/astra-player`, branch `design/player-part4`, PR #97).

## Global Constraints

- Gate before every commit: `npx jest && npx tsc --noEmit` pass; `npx eslint --resolve-plugins-relative-to /home/levi/projects/astra <changed files>` adds no new errors.
- Public repo: no real titles, server addresses, accounts or telemetry numbers in code, tests, commits or screenshots. Tests use invented titles ("Sample Film", "Sample Show").
- Stage files by name; never `git commit -a`. No attribution lines or AI mentions in commits. Never commit `docs/IMPLEMENTATION_STATUS.md`, `docs/deferred-work.md`, `crash-work/`, `__pycache__`, or the user-engagement `.so`.
- The native `.so` is tracked: after a native change, build (`export PATH=/home/levi/vega/sdk/vega-sdk/main/2.0.15159/bin:$PATH; cd packages/astra-home-native && vega build --target armv7 --buildType Release`) and commit it with `git add -f`.
- Off-limits: `loadStream`, `loadVideoSource`, `createFreshVideoPlayer`, `attachPlaybackEvents`, the shaka setup, the decoder, `services/videoSeeking`, the 350 ms dedupe, `packages/astra-tailnet`. No new dependencies. No WebViews. No RN-drawn player UI.
- The Menu pop-up's layout and font sizes do not change.
- Next never surprises: no suggestions; no clear next title means no Next button.
- New i18n keys go in all six locales (`src/i18n/locales/{en,de,es,fr,it,pt}.ts`); non-English strings are flagged in the PR for a native-speaker check.

## Review Focus

1. A title with no chapters: no chapter buttons, and Down still lands on Play/Pause (index shifts when chapter buttons exist). Test in Task 1.
2. The Audio & Subtitles panel when the title has no audio tracks: the Audio column shows its empty text and opening the panel does not throw (focus on column 0 with no row, as the Menu pop-up does today). Test in Task 2.
3. A library page whose cards after the picked film are all shows or folders: Next comes from the next page, or there is none. Test in Task 4.
4. A title played from a page with a play order but not in it (a trailer from the detail page): no Next, no error. Test in Task 5.
5. A second track pick while the stream is reloading: ignored (existing `trackReloadInProgress` guard), panel stays open, check mark follows the track actually playing. Checked on the stick in Task 7.

---

### Task 1: Chapter back and forward buttons

**Files:**
- Modify: `src/screens/PlayerScreen/overlay/contract.ts` (ButtonId)
- Modify: `src/screens/PlayerScreen/overlay/dispatch.ts` (`visibleButtons`, `pressButton`)
- Modify: `src/screens/PlayerScreen/overlay/PlayerOverlay.tsx` (button label switch)
- Modify: `src/i18n/locales/*.ts` (two keys)
- Modify: `packages/astra-home-native/kepler/player/AstraPlayerButtonsViewManager.cpp` (`isCentre`, icon mapping)
- Modify: `packages/astra-home-native/kepler/player/PlayerDraw.cpp` (`kIcons`)
- Test: `test/PlayerDispatch.spec.ts`

**Interfaces:**
- Produces: `ButtonId` gains `'prevChapter' | 'nextChapter'`. `visibleButtons(s)` order: `prevChapter` (with chapters), `skipBack`, `playPause`, `skipForward`, `nextChapter` (with chapters), `audioSubs`, `chapters` (with chapters), `next` (with a next title), `options`.
- Consumes: `chapterTarget(chapters, fromSec, dir)` from `overlay/chapters.ts`.

- [ ] **Step 1: Write the failing tests** in `test/PlayerDispatch.spec.ts`:
  - `visibleButtons` with 3 chapters equals `['prevChapter','skipBack','playPause','skipForward','nextChapter','audioSubs','chapters','options']`; with no chapters equals `['skipBack','playPause','skipForward','audioSubs','options']`.
  - Down from the seek bar with chapters lands on `buttonIndex === 2` (Play/Pause); without chapters on `1`.
  - Chapters at 0/600/1200 s, position 700: Select on `prevChapter` sends `[{type:'seekTo', seconds:600}]`; at position 601 sends `seconds:0`; Select on `nextChapter` at 700 sends `seconds:1200`; at 1250 sends `[]` and the overlay is unchanged.
- [ ] **Step 2: Run** `npx jest test/PlayerDispatch.spec.ts` — expect the new cases to FAIL.
- [ ] **Step 3: Implement** the ButtonId members, the new `visibleButtons` order, and `pressButton` cases issuing `{type:'seekTo', seconds}` from `chapterTarget(s.chapters, s.positionSec, ±1)` (null → no command). Labels: `player.previousChapter` = "Previous chapter", `player.nextChapter` = "Next chapter", in all six locales.
- [ ] **Step 4: Run** `npx jest test/PlayerDispatch.spec.ts test/PlayerOverlay.spec.tsx` — PASS.
- [ ] **Step 5: Native.** `isCentre` includes `prevChapter` and `nextChapter` (so the centre group is five). Add icons `chapterBack` and `chapterForward` to `kIcons` (24-unit grid, stroked like `chapters`: a vertical bar beside a double chevron, mirrored) and map the two ids to them at size 22. Build the native package; it must compile clean.
- [ ] **Step 6: Gate and commit**
```bash
git add src/screens/PlayerScreen/overlay/contract.ts src/screens/PlayerScreen/overlay/dispatch.ts src/screens/PlayerScreen/overlay/PlayerOverlay.tsx src/i18n/locales/*.ts test/PlayerDispatch.spec.ts packages/astra-home-native/kepler/player/AstraPlayerButtonsViewManager.cpp packages/astra-home-native/kepler/player/PlayerDraw.cpp
git add -f <the rebuilt astra-home-native .so>
git commit -m "feat(player): previous and next chapter buttons"
```

### Task 2: Separate Audio & Subtitles and Options panels; track picks keep the panel open

**Files:**
- Modify: `src/screens/PlayerScreen/overlay/contract.ts` (`OptionsPanel`, `OverlayState.optionsPanel`, `initialOverlay`)
- Modify: `src/screens/PlayerScreen/overlay/models.ts` (`optionsModel`)
- Modify: `src/screens/PlayerScreen/overlay/dispatch.ts` (`openOptions`, `pressButton`, Menu rule, `dispatchOptions`)
- Modify: `src/screens/PlayerScreen/overlay/optionsProps.ts` (encoder)
- Modify: `src/screens/PlayerScreen/overlay/PlayerOverlay.tsx` (pass the panel to `optionsModel`)
- Modify: `src/screens/PlayerScreen/index.tsx` (`reloadWithTrack`: drop the `closeOptionsPanel()` in the subtitle-only branch)
- Modify: `packages/astra-home-native/kepler/player/AstraPlayerOptionsViewManager.{h,cpp}` (parse `W`, narrower centred panel)
- Test: `test/PlayerModels.spec.ts`, `test/PlayerDispatch.spec.ts`, `test/PlayerOptionsProps.spec.ts`

**Interfaces:**
- Produces: `type OptionsPanel = 'all' | 'tracks' | 'settings'`; `OverlayState.optionsPanel: OptionsPanel` (initial `'all'`); `optionsModel(s: PlayerUiState, panel: OptionsPanel = 'all'): OptionsModel`; `OptionsModel.columnSlots: number` (always 4); AO1 gains record `W|<slots>` right after `S|`.
- Every call site of `optionsModel` (dispatch and overlay) passes `overlay.optionsPanel`.

- [ ] **Step 1: Write the failing tests.**
  - Models: `optionsModel(s,'tracks')` has column ids `['audio','subtitles']` and title `t('player.audioSubtitles')`; `'settings'` has `['sleep','diagnostics']` and title `t('player.options')`; `'all'` has all four and title `t('player.options')`; every audio and subtitle row (Off included) has `closes: false`; every sleep row has `closes: true` (the spec: "Sleep timer rows keep closing the panel"); diagnostics rows stay `closes: false`; `columnSlots === 4` for all three panels. A `'tracks'` model with no audio tracks still has two columns, the first with `emptyText`.
  - Dispatch: Select on `audioSubs` → `layer 'options'`, `optionsPanel 'tracks'`; on `options` → `'settings'`; Menu from hidden/controls → `'all'`. Select on a subtitle row in `'tracks'` → layer stays `'options'`, `optionsRow` unchanged, command sent. Back closes to controls; Menu while open closes to controls.
  - Encoder: `encodeOptionsModel` output's fourth line is `W|4`.
- [ ] **Step 2: Run** the three spec files — new cases FAIL.
- [ ] **Step 3: Implement.** Note: today sleep rows are `closes: false`; the spec says they close — set `closes: true` on sleep rows. `openOptions(o, s, panel)` sets `optionsPanel` and lands on column 0's selected row of that panel's model. In `reloadWithTrack`, remove only the `closeOptionsPanel()` call in the `subtitleOnly` branch (no other line in that function changes).
- [ ] **Step 4: Run** `npx jest test/PlayerModels.spec.ts test/PlayerDispatch.spec.ts test/PlayerOptionsProps.spec.ts test/AstraPlayerOptions.spec.tsx test/PlayerOverlay.spec.tsx` — PASS.
- [ ] **Step 5: Native.** Parse `W|<slots>` (default: the column count when absent). Column width is computed from `slots`, not the column count: `colW = (innerW4 - gap*(slots-1)) / slots`, where `innerW4` is today's full-panel inner width. The panel's width is `n*colW + gap*(n-1) + 2*pad`, centred horizontally (`panelX = (width - panelW)/2`), same `panelY`. Title and stream line wrap to the narrower inner width. With `n == slots` the layout must be pixel-identical to today. Build clean.
- [ ] **Step 6: Gate and commit** (`feat(player): own panels for Audio & Subtitles and Options`), with the rebuilt `.so`.

### Task 3: Chapters row — pictures on every card and Home's focus frame

**Files:**
- Create: `src/screens/PlayerScreen/overlay/chapterPictures.ts`
- Modify: `src/screens/PlayerScreen/overlay/PlayerOverlay.tsx` (replace the `imageUrl` prop with `pictures`; one trace)
- Modify: `src/screens/PlayerScreen/overlay/palette.ts` (+ `paletteCodec.ts` if keys are listed) — `cardOutline`
- Modify: `packages/astra-home-native/kepler/player/AstraPlayerChaptersViewManager.{h,cpp}`
- Test: `test/PlayerChapters.spec.ts`

**Interfaces:**
- Consumes: `chapterImageUrl(media, index, imageTag)` (`mediaUrls.ts`), `trickplayTile(info, seconds, sheetUrl)` (`trickplay.ts`), `trickplaySheetUrl` (`mediaUrls.ts`).
- Produces: `encodeChapterPictures(media: OverlayMedia, chapters: ChapterInfo[], trickplay: TrickplayInfo | null): string` — header `CP1`, then one line per chapter in order: `U|<url>` (server chapter image), `T|<sheetUrl>|x|y|w|h|sheetW|sheetH` (trickplay tile at `startSec`), or `-` (nothing). Fields escaped as in `optionsProps.ts` (reuse/export its `escapeField`). Native prop name: `pictures`. Palette key `cardOutline` = the colour Home's card outline uses (white).

- [ ] **Step 1: Write the failing tests** for `encodeChapterPictures`: a chapter with `imageTag` → `U|` line equal to `chapterImageUrl(...)`; one without, with valid trickplay → `T|` line whose numbers equal `trickplayTile(info, startSec, ...)`; one without either → `-`; empty chapters → just `CP1`.
- [ ] **Step 2: Run** `npx jest test/PlayerChapters.spec.ts` — FAIL.
- [ ] **Step 3: Implement** the encoder; in `PlayerOverlay`, pass `pictures` (memoised on chapters, media and trickplay info) instead of `imageUrl`, and log once per item `trace('chapters.images', \`count=${n} tagged=${m} trickplay=${yes|no}\`)`.
- [ ] **Step 4: Run** the overlay and chapters specs — PASS.
- [ ] **Step 5: Native.** Replace the single `imageBox` with one image slot per card slot (`kCards` = 8). Load rule: cards on screen plus one each side; a card leaving that range drops its image (`clearImage`, cancel request). `U` lines load the URL into the slot. `T` lines show a clip of the sheet like `AstraSeekBar`'s `thumbBox`; at most **two distinct sheet URLs** are held at once — those of the focused card and the nearest other visible card on a different sheet; cards on any other sheet show the placeholder until focus comes near. Keep the existing per-load debounce. Focused card: no `focusBox`; draw the normal `rowSurface` card and a `cardOutline` ring 3 dp wide, 2 dp outside the card (Home's `kOutlineWidth`/`kOutlineGap`), rounded to match. Build clean.
- [ ] **Step 6: Gate and commit** (`feat(player): chapter pictures on every card and a stronger focus frame`), with the `.so`.

### Task 4: Play order from the library page

**Files:**
- Create: `src/screens/LibraryScreen/playOrder.ts`
- Modify: `src/screens/LibraryScreen/index.tsx` (card press, poster-menu play)
- Modify: `src/screens/LibraryScreen/libraryScreenProps.ts` (`onSelectItem`, `onPlayItem` options)
- Modify: `src/screens/LibraryScreen/libraryScope.ts` only if `fetchPage` must be exported unchanged for the source (no behaviour change)
- Test: `test/LibraryPlayOrder.spec.ts` (new)

**Interfaces:**
- Produces:
  - `interface PlayOrder { ids: string[]; source?: ShuffleSource }` (re-use `ShuffleSource` from `shuffleSource.ts`: `next(): Promise<string[]>`, `restart(): void` — `restart` is a no-op here).
  - `isPlayableFilm(item: JellyfinMediaItem): boolean` — type `Movie` or `Video`, not virtual.
  - `playOrderFrom(items: JellyfinMediaItem[], index: number): string[]` — `[items[index].id, ...later playable films]`, duplicates by id dropped.
  - `createPageSource(fetchPage: (options: GetItemsOptions, fresh: boolean) => Promise<{page:{items: JellyfinMediaItem[]; totalRecordCount: number}; cursors: ScopeCursors | null}>, query: GetItemsOptions, startIndex: number, cursors: ScopeCursors | null): ShuffleSource` — each `next()` reads the next page (`LIBRARY_PAGE_SIZE`) after what the screen had loaded, keeps its own cursor copy, returns that page's playable film ids (skipping ids already returned), and `[]` at the end (`startIndex >= totalRecordCount`). A page with no films keeps reading until it finds some or reaches the end.
  - `libraryPlayOrder(args: {items; index; sort: LibrarySort; fetchPage; query; cursors}): PlayOrder | undefined` — `undefined` when `sort === 'random'` or the picked item is not a playable film.
  - `onSelectItem?: (item: JellyfinMediaItem, playOrder?: PlayOrder) => void`; `onPlayItem` options gain `playOrder?: PlayOrder`.

- [ ] **Step 1: Write the failing tests** with invented items ("Sample Film 1..n", a "Sample Show" series, a folder, a box set):
  - `playOrderFrom` skips series/folder/box set, keeps order, drops a repeated id.
  - `libraryPlayOrder` returns `undefined` for `random` and for a picked series.
  - `createPageSource`: with a fake `fetchPage` returning a films-free page then a page with two films, `next()` returns those two ids; a further `next()` past `totalRecordCount` returns `[]`.
- [ ] **Step 2: Run** `npx jest test/LibraryPlayOrder.spec.ts` — FAIL.
- [ ] **Step 3: Implement** `playOrder.ts`; in `LibraryScreen`, build the order at press time from the loaded `items`, the pressed index, the current sort/query, `fetchPage`, and a snapshot of `cursorsRef.current`, and pass it on `onSelectItem` and on the poster menu's `play`.
- [ ] **Step 4: Run** the new spec plus `test/Library*.spec.ts*` — PASS.
- [ ] **Step 5: Gate and commit** (`feat(library): capture the play order a film was picked from`).

### Task 5: Carry the play order to the player and resolve Next

**Files:**
- Modify: `src/navigation/index.tsx` (`RouteEntry` detail and player, `openItem`, `playItem`, library/detail/player branches)
- Modify: `src/screens/PlayerScreen/index.tsx` (props; `onPlayNext` options; pass to `useEpisodeContext`; the existing `nextShuffleIds` hand-off line gains the play-order ids)
- Modify: `src/screens/PlayerScreen/useEpisodeContext.ts`
- Create: `src/services/jellyfin/collections.ts`
- Test: `test/PlayerNextContext.spec.ts` (new), `test/CollectionNext.spec.ts` (new)

**Interfaces:**
- Consumes: `PlayOrder` (Task 4), `nextInShuffle({itemId, order, repeat: false, source})` (`shuffleNext.ts`).
- Produces:
  - Route entries `detail` and `player` gain `playOrder?: PlayOrder`. `openItem(item, playOrder?)` stores it on `detail` only. The detail branch's `onPlay` becomes `(item, options) => playItem(item, {...options, playOrder: current.playOrder})`. `playItem` options gain `playOrder` and push it on the player route; SyncPlay ignores it.
  - `PlayerScreen` prop `playOrder?: PlayOrder`; `onPlayNext` options gain `playOrderIds?: string[]`; the navigator's `onPlayNext` replaces with `playOrder: playOrderIds ? {ids: playOrderIds, source: current.playOrder?.source} : current.playOrder`.
  - `useEpisodeContext` takes `playOrder?: PlayOrder` and returns `{mediaSegments, nextEpisode, nextShuffleIds, nextPlayOrderIds}`. Precedence: shuffle → episode (an Episode always gets its next episode) → play order (`nextInShuffle` with `repeat: false`; `null` → no Next) → no play order and `item.type === 'Movie'` → `nextInCollection`. Each branch traces under `nextEpisode.*` like today (`nextEpisode.order`, `nextEpisode.collection`).
  - The Next button, the Fast forward 3 s hold and the Up next prompt already read `nextEpisode`; they need no change and pick up film Next through it.
  - `nextInCollection(serverUrl: string, accessToken: string, userId: string, movieId: string): Promise<string | null>` in `collections.ts`: a per-session, per-server+user cache mapping film id → collections (`{id, size}`), built once lazily: list BoxSets (recursive, limit 500; more than 500 → give up, return null), read each one's child ids four at a time. Pick the smallest collection holding the film (ties: first by name). Read its children sorted by `PremiereDate,ProductionYear,SortName` ascending; return the next playable film's id after `movieId`, or null.

- [ ] **Step 1: Write the failing tests.**
  - `PlayerNextContext.spec.ts` (render the hook with mocked services, as `PlayerShuffle.spec.tsx` does): play order `['a','b','c']` on item `a` → next is `b`; on item `c` with a source returning `['d']` → next `d` and `nextPlayOrderIds` `['d']`; item not in order (a trailer) → no next, no throw; an Episode with a play order → next comes from `getAdjacentEpisodes`; a Movie with no order → `nextInCollection` is called; a Movie with an order → `nextInCollection` is not called.
  - `CollectionNext.spec.ts` with a fake fetch: film in a 3-film and a 40-film collection → walks the 3-film one; last film → null; more than 500 box sets → null; second call does not refetch the box-set list.
- [ ] **Step 2: Run** both — FAIL.
- [ ] **Step 3: Implement** in the order listed under Interfaces. Do not change the `onPlayNext` call sites' behaviour beyond adding `playOrderIds`.
- [ ] **Step 4: Run** the two new specs plus `test/PlayerShuffle.spec.tsx test/EpisodePlayback.spec.ts test/LibraryNav.spec.ts` — PASS.
- [ ] **Step 5: Gate and commit** (`feat(player): Next for films from the page they were picked on`).

### Task 6: Autoplay label covers films

**Files:**
- Modify: `src/i18n/locales/{en,de,es,fr,it,pt}.ts` (`settings.nextEpisodeAutoplay`)

- [ ] **Step 1:** English value becomes "Play the next title automatically"; the five other locales get the equivalent. Keep the key name (stored preferences are untouched).
- [ ] **Step 2: Gate and commit** (`chore(i18n): autoplay label covers films`).

### Task 7: On the stick, and the PR

**Files:**
- Modify: PR #97 body (scratchpad `pr-body.md`), no repo files unless a fix is needed.

- [ ] **Step 1: Build and install.** Native `.so` current; `npx react-native build-vega --build-type Release --target armv7 --build-number 2026121124 --build-version 1.7.1` (or higher if the stick has newer); `vega device install-app -d 127.0.0.1:5557 -p build/armv7-release/astra_armv7.vpkg`. Never `vega run-app`; no settings changes.
- [ ] **Step 2: Note the test title's state.** The test title is the long chaptered film from part 4's runs, on the owner's profile. Before playing it, record its resume position and played state from the server (`Users/{userId}/Items/{id}` `UserData`); keep the numbers in the scratchpad only.
- [ ] **Step 3: Check, with screenshots to the scratchpad** (press keys before shooting; screenshots take ~6 s, longer than the 5 s auto-hide): the button row with chapter buttons; Previous/Next chapter jumps; Audio & Subtitles panel (two columns, centred, today's column width) stays open on a subtitle pick and an audio pick, Back closes; Options panel; Menu still shows all four columns identical to before; the chapters row shows pictures and the white frame moves with Right; read the `chapters.images` trace from the stick log; Next appears on a film opened from a library page and plays the following film.
- [ ] **Step 4: Memory run.** Repeat part 4's MemAvailable run (scratchpad `memrun.py`) for 10 minutes with the chapters row opened and scrolled each minute; it must stay flat against part 4's numbers (262–279 MB during playback).
- [ ] **Step 5: Restore** the test title's resume position and played state to the recorded values through the server's user-data endpoints; confirm by reading them back.
- [ ] **Step 6:** Push `design/player-part4`; update PR #97's body: new "Player review" section (what changed, checks, memory table row, the non-English strings needing review, and that Quality and scrub speed come in a follow-up PR). It stays not for merge.
