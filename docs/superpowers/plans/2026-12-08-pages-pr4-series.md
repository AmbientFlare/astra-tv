# Pages PR 4: series page Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A new series page that also replaces the episode page: series header, Resume pill, round buttons (random episode, Shuffle, mark season, Favorite, Trailer), season pills with counts, an episode row, a top area that swaps to the focused episode, Cast & Crew that follows focus, More like this.

**Architecture:** `src/screens/SeriesScreen/` with pure logic in `seriesModel.ts`, data in `useSeriesData.ts`, and layout pieces as small components; it reuses PR 3's `src/components/detail/`. The player gains an optional shuffle order. `ItemDetailScreen` and `EpisodeDetailScreen` are deleted once nothing routes to them.

**Tech Stack:** React Native 0.83 for Vega, `@astra/home-native` (`AstraPressTarget`, `AstraStage`), Jest.

**Spec:** `docs/superpowers/specs/2026-12-08-pages-redesign-design.md` ("Series page (PR 4)", Calls made, Anti-goals).

**Depends on:** PR 1 (press target, poster menu, version picker, `getSeriesNextUp`, `playItem` options) and PR 3 (`DetailHeader`, `ResumePill`, `CastRow`, `SimilarRow`, `DetailBackdrop`, `endsAt`, `qualityBadges`).

## Global Constraints

- No new dependencies (approved only: async-storage, vega-carousel ~1.0.1, flash-list ~2.1.0, local `@astra/home-native`).
- Style tokens: text #ffffff / #e4ecef / #b8c5cc / #8b97a5; accent #7B61FF; star #f5c518; focused pill white with #0b0d10 text; glass panels rgba(30,33,40,.80 to .90).
- Keep: the on-demand season retry in `loadSeriesChildren` (`isIncompleteSeasonList`, `CHILD_ITEMS_RETRY_MS`, `CHILD_ITEMS_MAX_RETRIES`), the flat episode list when a series has no seasons, episodes borrowing the series poster, Watch Together via `onPlay`, "More like this", trailer behaviour (first remote trailer via `Linking.openURL`).
- Versions are per episode, never show-wide. No "mark whole series watched".
- Random episode picks from the whole series. Shuffle plays the whole series in random order.
- No media titles hard-coded; tests use invented names. No file over ~400 lines. Public repo and staging rules as in PR 1.

## Review Focus

1. A series whose seasons the server is still building: the page shows the loading state, retries, then fills in, and focus lands on an episode without a second key press. Pinned in Task 3.
2. Episode "Details" from Home, search or the person page for an episode in season 3: the page opens with season 3 selected and that episode focused and shown on top. Pinned in Task 5.
3. Mark season watched, then cancel in the confirm dialog: nothing changes and focus returns to the button. Pinned in Task 4.
4. A season with 0 episodes or a failed episode load: a message and a Retry, never a blank row the D-pad can fall into. Pinned in Task 4.
5. An episode with no people and a series with no people: the Cast & Crew row is left out, not shown empty, and the page height doesn't jump while moving along the row. Pinned in Task 4.

---

### Task 1: Series model

**Files:**
- Create: `src/screens/SeriesScreen/seriesModel.ts`
- Test: `test/SeriesModel.spec.ts`

**Interfaces:**
- Produces:
  - `seasonBadge(season: JellyfinMediaItem): {kind: 'count'; count: number} | {kind: 'done'} | null` — `done` when `isPlayed`, `count` when `unplayedItemCount > 0`, else null.
  - `seriesInfoParts(series: JellyfinMediaItem, seasonCount: number): string[]` — years ("2015–2019", "2015–" when continuing per `status`/`endDate` if present, else production year alone), "3 seasons"/"1 season" (`series.seasonCount` i18n with {n}), official rating.
  - `episodeLabel(ep): string` — "SEASON 2 · EPISODE 6" via i18n `series.episodeLabel` {season}{episode}; "SPECIAL" when season 0.
  - `episodeInfoParts(ep, now): string[]` — length (`formatRuntimeShort`), air date (locale short date from `premiereDate`), "Ends at" (PR 3 `endsAt`).
  - `castForEpisode(ep, series): Person[]` — episode Directors, Writers, then GuestStars, then series actors not already listed (match by id, else name); max 20.
  - `pickRandom<T>(list: T[], rand: () => number): T | undefined`; `shuffled<T>(list: T[], rand: () => number): T[]` (Fisher–Yates, input not mutated).
  - `JellyfinMediaItem` gains `endDate?: string` and `status?: string` if the mapper lacks them (map `EndDate`, `Status`).

- [ ] **Step 1: Write the failing tests** — `fully watched season shows done`; `season with 4 unplayed shows 4`; `ended series shows a year range`; `special shows SPECIAL`; `cast lists directors, writers, guests, then regulars once each`; `shuffled keeps every item exactly once and does not mutate`; `pickRandom of [] is undefined`.
- [ ] **Step 2: Run** `npx jest test/SeriesModel.spec.ts` — Expected: FAIL.
- [ ] **Step 3: Implement**, with i18n keys in all six locales (`Messages` requires every key).
- [ ] **Step 4: Run** the same — Expected: PASS.
- [ ] **Step 5: Commit** `feat(series): season badges, info lines, cast order and shuffling`.

### Task 2: Player shuffle order

**Files:**
- Modify: `src/navigation/index.tsx` (`playItem` options gain `shuffleIds?: string[]`; player route carries it), `src/screens/PlayerScreen/index.tsx` (prop), `src/screens/PlayerScreen/useEpisodeContext.ts`
- Test: `test/PlayerShuffle.spec.tsx`

**Interfaces:**
- Produces: `playItem(item, {shuffleIds})`. With `shuffleIds`, the "next episode" is the episode whose id follows the current one in `shuffleIds` (fetched by id with the existing single-item loader); after the last one there is no next episode. Advancing keeps passing `shuffleIds` on. Without it, today's next-episode logic is unchanged.

- [ ] **Step 1: Write the failing tests** — `with a shuffle order the next episode is the next id in it`; `the last id in the order has no next episode`; `without a shuffle order the next episode is today's`.
- [ ] **Step 2: Run** `npx jest test/PlayerShuffle.spec.tsx` — Expected: FAIL.
- [ ] **Step 3: Implement.** In a Watch Together group, Shuffle plays the first pick for the group only (no queue sharing); note it in the report.
- [ ] **Step 4: Run** the spec and `npx jest test/Player test/EpisodePlayback` — Expected: PASS.
- [ ] **Step 5: Commit** `feat(player): play a series in a shuffled order`.

### Task 3: Series data hook

**Files:**
- Create: `src/screens/SeriesScreen/useSeriesData.ts`
- Test: `test/SeriesData.spec.tsx` (move or adapt the cases in `test/SeriesLazyTree.spec.tsx` that cover the retry; keep that spec passing until Task 5 deletes `ItemDetailScreen`)

**Interfaces:**
- Consumes: `getSeasons`, `getEpisodes`, `getSimilarItems`, `getSeriesNextUp` (PR 1), the detail loader `ItemDetailScreen` uses.
- Produces: `useSeriesData({seriesId, initialSeasonId?, serverProfile})` returning `{series, seasons, seasonId, selectSeason(id), episodes, episodesState: 'loading'|'ready'|'empty'|'error', retry(), nextUp, similar, allEpisodes(): Promise<JellyfinMediaItem[]>, patchEpisode(id, patch), patchSeason(id, patch)}`. `allEpisodes` fetches the whole series once (`getEpisodes` without a season) and caches it. Moves `loadSeriesChildren` with its retry unchanged.

- [ ] **Step 1: Write the failing tests** — `incomplete season list retries then fills in`; `no seasons shows the series' episodes flat`; `initialSeasonId selects that season`; `allEpisodes fetches once and caches`; `failed episode load reports error and retry reloads`.
- [ ] **Step 2: Run** `npx jest test/SeriesData.spec.tsx` — Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** the same — Expected: PASS.
- [ ] **Step 5: Commit** `feat(series): data hook with the on-demand season retry`.

### Task 4: Series components

**Files:**
- Create in `src/screens/SeriesScreen/`: `SeriesTop.tsx`, `SeasonPills.tsx`, `EpisodeRow.tsx`, `EpisodeCard.tsx`, `SeriesActions.tsx`, `ConfirmDialog.tsx` (or `src/components/ConfirmDialog.tsx` if one does not exist already)
- Test: `test/SeriesTop.spec.tsx`, `test/EpisodeRow.spec.tsx`, `test/SeriesActions.spec.tsx`

**Interfaces:**
- Consumes: Task 1; PR 3 `DetailHeader`, `ResumePill`; PR 1 `RoundButton`, `AstraPressTarget`, `usePosterMenu`.
- Produces:
  - `<SeriesTop series episode? />` — no episode: logo large, `seriesInfoParts` + star, genres, 2-line overview. With episode: logo small, `episodeLabel`, episode name, `episodeInfoParts` + star, `qualityBadges`, 3-line overview. Fixed height so the page does not jump.
  - `<SeasonPills seasons selectedId onSelect />` — pill text "Season 2", badge from `seasonBadge` (count in a #7B61FF circle, or a check).
  - `<EpisodeRow episodes state onFocusEpisode onSelectEpisode onRetry initialFocusId? />` — 16:9 cards 384×216 with "6. Name" and length under; watched: check mark and 50% picture opacity; in progress: 4 dp bar. `state` empty or error: a message and a focusable Retry.
  - `<SeriesActions nextUp onResume onRandom onShuffle onMarkSeason seasonPlayed onFavorite isFavorite trailerUrl? />` — ResumePill labelled "Resume S2 · E5" + "{time} left" (or "Play S1 · E1"); round buttons dice, shuffle, check (season), heart, film (only with a trailer). Mark season opens `ConfirmDialog` ("Mark season 2 as watched?" / unwatched; Cancel first focused).

- [ ] **Step 1: Write the failing tests** — top: `shows the series overview with no episode`; `shows SEASON · EPISODE label, name and synopsis for a focused episode`; row: `watched episode is faded with a check`; `in-progress episode shows a bar`; `empty season shows a message and Retry`; `hold on an episode opens the pop-up, not playback`; actions: `cancel in the confirm dialog changes nothing and refocuses the button`; `confirm marks the season and calls onMarkSeason`; `Trailer only with a trailer`.
- [ ] **Step 2: Run** `npx jest test/SeriesTop.spec.tsx test/EpisodeRow.spec.tsx test/SeriesActions.spec.tsx` — Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** the same — Expected: PASS.
- [ ] **Step 5: Commit** `feat(series): top area, season pills, episode row and actions`.

### Task 5: Series screen and routes

**Files:**
- Create: `src/screens/SeriesScreen/index.tsx`, `src/screens/SeriesScreen/useSeriesFocus.ts` (which episode is focused; null when focus is on the buttons or above)
- Modify: `src/navigation/itemRoute.ts` (`Episode` → series page with `focusEpisodeId`, `Season` → series page with `initialSeasonId`), `src/navigation/index.tsx` (`detail` route: `Movie` → `MovieScreen`, everything else that went to `ItemDetailScreen` → `SeriesScreen`; drop the `episodeDetail` route; Person page and others that pushed `episodeDetail` now push the series route)
- Delete: `src/screens/ItemDetailScreen/`, `src/screens/EpisodeDetailScreen/` and the specs that only test them (move any still-valid case into the new specs first)
- Test: `test/SeriesScreen.spec.tsx`, update `test/LibraryNav.spec.ts` / `test/RowDetailsItem.spec.ts` for the new routes

**Interfaces:**
- Consumes: Tasks 1–4; PR 3 `CastRow`, `SimilarRow`, `DetailBackdrop`; PR 1 `VersionPicker`, `hasVersions`, `writeVersionPick`, `usePosterActions`.
- Produces: `SeriesScreen` props `{seriesId, initialSeasonId?, focusEpisodeId?, onPlay, onSelectItem, onSelectPerson, serverProfile}`.

Behaviour: Select on an episode plays it when it has one version, else opens `VersionPicker` (pick is written, then played). Random: `pickRandom(await allEpisodes())`. Shuffle: `shuffled(await allEpisodes())`, play the first with `shuffleIds`. Mark season: `setPlayed` on the season id, then `patchSeason` and every episode in it. Cast & Crew: `castForEpisode(focused, series)` while an episode is focused, series people otherwise. Backdrop: the series backdrop (focused episode's still is on its card).

- [ ] **Step 1: Write the failing tests** — `opening an episode selects its season and focuses it, showing it on top`; `moving up to the buttons brings back the series overview`; `one-version episode plays at once; two versions open the picker`; `random picks from all episodes, not just the season`; `shuffle plays with a shuffle order of every episode`; `cast follows the focused episode`; `a Season opens on that season`; `no episodeDetail route remains`.
- [ ] **Step 2: Run** `npx jest test/SeriesScreen.spec.tsx` — Expected: FAIL.
- [ ] **Step 3: Implement**, then delete the old screens.
- [ ] **Step 4: Run** `npx jest`, `npm run lint`, `npx tsc --noEmit`; `grep -rn "EpisodeDetailScreen\|ItemDetailScreen\|episodeDetail" src test` — Expected: PASS; grep empty.
- [ ] **Step 5: Commit** `feat(series): new series page replaces the episode page`.

### Task 6: On-stick check (gate before the PR)

- [ ] Build and install as in PR 1. A series with several seasons: Resume plays the next-up episode; dice plays some episode (try twice, different seasons possible); Shuffle plays and the next episode after the end comes from the shuffle; season pills show counts and a check; mark season watched with confirm, then unwatched; focusing episodes swaps the top, moving up brings back the series text; cast follows focus; hold/Menu on an episode opens the pop-up; Details from a Home episode opens the series on that episode. Restore any stick setting changed and say so.
