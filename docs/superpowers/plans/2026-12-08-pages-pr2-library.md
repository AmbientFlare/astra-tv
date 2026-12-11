# Pages PR 2: library page Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Redesign the library grid: posters only, three pills top right (Search, Filter with count, Sort with current sort) that open glass panels, a 6-column grid, an A–Z bar only when sorting by Name, a "3 / 80" count, TV badges, and the poster pop-up on hold or Menu.

**Architecture:** First split `LibraryScreen/index.tsx` (2,007 lines) into hooks with no behaviour change, then extend the filter model, then add the panels and the new layout. Paging, session restore, the A–Z index, detail prefetch, quick play and the cross-library scope all keep their current logic; they only move.

**Tech Stack:** React Native 0.83 for Vega, `@shopify/flash-list` ~2.1.0 (already used), `@astra/home-native` (`HomeCard`, `AstraStage`, `AstraPressTarget` from PR 1), Jest.

**Spec:** `docs/superpowers/specs/2026-12-08-pages-redesign-design.md` ("Library page (PR 2)", Constraints, Anti-goals).

**Depends on:** PR 1 (`AstraPressTarget`, `src/components/posterActions/`, `usePosterMenu`). Branch from the PR 1 branch.

## Global Constraints

- No new dependencies. Approved only: async-storage, vega-carousel ~1.0.1, flash-list ~2.1.0, local `@astra/home-native`.
- Style tokens: text #ffffff / #e4ecef / #b8c5cc / #8b97a5; accent #7B61FF; star #f5c518; focused pill white with #0b0d10 text; glass panels rgba(30,33,40,.80 to .90).
- No toolbar or filter row always on screen. A long press never also fires the press.
- Keep: sort/filter logic, hidden libraries left out, cross-library scope, paging, session restore, A–Z jump, quick play (Play key), detail prefetch, Watch Together via `onPlayItem`.
- No media titles, server names or library names hard-coded; tests use invented names.
- No file over ~400 lines.
- Public repo rules and staging rules as in PR 1.

## Review Focus

1. A library with 0 items after filtering: the grid shows "Nothing matches these filters" with a focusable Clear all, never a blank page. Pinned in Task 4.
2. Changing sort away from Name while focus is on the A–Z bar: focus moves to the first poster, not into nothing. Pinned in Task 4.
3. Returning from a title page restores the same filters, sort, scroll and focused poster (the existing session restore, now with the wider filter object). Pinned in Task 1 and Task 2.
4. A server with no age ratings or years: those filter rows are left out, not shown empty. Pinned in Task 3.
5. Cross-library views (several libraries at once): filters apply to every library paged. Pinned in Task 1.

---

### Task 1: Wider filter model

**Files:**
- Modify: `src/screens/LibraryScreen/libraryQuery.ts`
- Modify: `src/services/jellyfin/types.ts` (`GetItemsOptions`)
- Modify: `src/services/jellyfin/items.ts` (`getItems`/`getItemsPage` query params; new `getLibraryFilterValues`), export from `src/services/jellyfin/index.ts`
- Test: `test/LibraryQuery.spec.ts` (extend), `test/LibraryFilterValues.spec.ts`

**Interfaces:**
- Produces:
  - `type WatchedFilter = 'all' | 'unwatched' | 'watched'`
  - `type QualityFilter = 'any' | '4k' | 'hd'`
  - `interface LibraryFilters { watched: WatchedFilter; genreIds: string[]; decades: number[]; ratings: string[]; quality: QualityFilter; favorites: boolean; hasSubtitles: boolean }` (replaces the old `unwatched`/`fourKHdr`/`genreId` fields)
  - `EMPTY_FILTERS: LibraryFilters`
  - `activeFilterCount(f: LibraryFilters): number` — one per non-default field (each list counts once).
  - `toItemsQuery(sort, ascending, filters)` additionally sets `filters: ['IsPlayed']` for watched, `genreIds`, `years` (every year of each decade), `officialRatings`, `is4K`/`isHD`, `hasSubtitles`.
  - `GetItemsOptions` gains `years?: number[]; officialRatings?: string[]; isHD?: boolean; hasSubtitles?: boolean;` and `filters` allows `'IsPlayed'`.
  - `getLibraryFilterValues(serverUrl, accessToken, userId, parentId?, includeItemTypes?): Promise<{ratings: string[]; decades: number[]}>` from `/Items/Filters`; decades derived from `Years` (1990, 2000…), newest first; ratings in server order.
  - `initialLibraryState` maps the old `initialFilters` keys (`unwatched`, `favorites`, `fourKHdr`) onto the new shape so existing entry points keep working.

- [ ] **Step 1: Write the failing tests**

```ts
it('counts each active filter once', () => {
  expect(activeFilterCount({...EMPTY_FILTERS, genreIds: ['g1', 'g2'], watched: 'unwatched', hasSubtitles: true})).toBe(3);
});
it('turns a decade into its ten years', () => {
  expect(toItemsQuery('name', true, {...EMPTY_FILTERS, decades: [1990]}).years)
    .toEqual([1990, 1991, 1992, 1993, 1994, 1995, 1996, 1997, 1998, 1999]);
});
it('asks for played items when filtering watched', () => {
  expect(toItemsQuery('name', true, {...EMPTY_FILTERS, watched: 'watched'}).filters).toEqual(['IsPlayed']);
});
it('maps quality and subtitles', () => {
  const q = toItemsQuery('name', true, {...EMPTY_FILTERS, quality: 'hd', hasSubtitles: true});
  expect(q.isHD).toBe(true); expect(q.is4K).toBeUndefined(); expect(q.hasSubtitles).toBe(true);
});
it('keeps old entry-point filters working', () => {
  expect(initialLibraryState(undefined, undefined, {unwatched: true, fourKHdr: true}).filters)
    .toMatchObject({watched: 'unwatched', quality: '4k'});
});
```

  `getItems` test: the request URL carries `Years=1990,1991,…`, `OfficialRatings=PG|PG-13` (pipe-joined), `GenreIds=a|b`, `IsHD=true`, `HasSubtitles=true`. `getLibraryFilterValues` test: `Years [1994, 2003, 2008, 2021]` → decades `[2020, 2000, 1990]`; missing `OfficialRatings` → `[]`.
- [ ] **Step 2: Run** `npx jest test/LibraryQuery.spec.ts test/LibraryFilterValues.spec.ts` — Expected: FAIL.
- [ ] **Step 3: Implement.** Update every reader of the old filter fields inside `LibraryScreen/index.tsx` and its session entry state (`filterUnwatched`, `filterFavorites`, `filterFourKHdr` → one `filters` field). Old toolbar toggles keep working until Task 4 replaces them.
- [ ] **Step 4: Run** the two specs, then `npx jest test/Library` — Expected: PASS, including `LibrarySessionRestore`, `LibraryScope`, `LibraryEntry`.
- [ ] **Step 5: Commit** `feat(library): filter by watched, genres, decade, rating, quality and subtitles`.

### Task 2: Split the screen into hooks (no behaviour change)

**Files:**
- Create in `src/screens/LibraryScreen/`: `useLibraryItems.ts` (items, totals, paging, `loadItems`, `loadNextPage`, `jumpToOffset`, session save/restore), `useAlphaIndex.ts` (`loadAlphaIndex`, `jumpToLetter`, active letter), `useLibraryDetails.ts` (`ensureDetails`, prefetch radius, cache limit, backdrop queue), `useLibraryKeys.ts` (the `useTVEventHandler` body), `librarySessions.ts` (the module-level session map, `resetLibrarySessions`, `detailPrefetchIds`, `LIBRARY_RESTORE_LIMIT`)
- Modify: `src/screens/LibraryScreen/index.tsx`
- Test: existing `test/Library*.spec.tsx`, `test/AlphaIndex.spec.ts` unchanged

**Interfaces:**
- Produces: the hooks above; their return objects are whatever `index.tsx` needs, typed explicitly. Public exports of `index.tsx` stay importable from the same path (re-export from the new files).

- [ ] **Step 1:** Run `npx jest test/Library test/AlphaIndex test/HomeLibraryRows` and record the pass count. Expected: all PASS.
- [ ] **Step 2:** Move code into the new files in the order listed, running the same command after each file. Expected: same pass count every time.
- [ ] **Step 3:** `wc -l src/screens/LibraryScreen/*.ts*` — Expected: no file over 600 lines yet (Task 4 brings `index.tsx` under 400 when the old toolbar and info panel go).
- [ ] **Step 4:** `npx jest`, `npm run lint`, `npx tsc --noEmit` — Expected: PASS.
- [ ] **Step 5: Commit** `refactor(library): split the screen into hooks`.

### Task 3: Filter and Sort panels

**Files:**
- Create: `src/screens/LibraryScreen/FilterPanel.tsx`, `src/screens/LibraryScreen/SortPanel.tsx`, `src/components/GlassPanel.tsx` (shared right-side glass sheet; PR 1's menu may adopt it later)
- Test: `test/LibraryFilterPanel.spec.tsx`, `test/LibrarySortPanel.spec.tsx`

**Interfaces:**
- Consumes: `LibraryFilters`, `EMPTY_FILTERS`, `getLibraryFilterValues` (Task 1); `getLibraryGenres`.
- Produces:
  - `<GlassPanel title onClose>{children}</GlassPanel>` — 360 dp sheet at the right edge, full height, rgba(30,33,40,.88), Back calls `onClose`.
  - `<FilterPanel filters genres ratings decades onChange={(f: LibraryFilters) => void} onClose />` — top level rows: Watched (value shown: All/Unwatched/Watched), Genres (count or "Any"), Decade, Age rating, Quality (drill-in each); switches Favorites only, Has subtitles; Clear all (only when `activeFilterCount > 0`). A drill-in replaces the list inside the same sheet with a back row; Back returns to the top level, not closing the sheet. Genres, Decade and Age rating are multi-select (any of); Watched and Quality single.
  - `<SortPanel sort ascending view onChange={({sort, ascending, view}) => void} onClose />` — Name, Date added, Release date, Rating, Random; Ascending / Descending (hidden for Random); Display: Posters / Backdrops.

- [ ] **Step 1: Write the failing tests** — filter: `top level shows each row's current value`; `rows with no values are left out` (ratings `[]` → no Age rating row); `choosing two genres reports both ids`; `Back inside a drill-in returns to the top level`; `Clear all resets to EMPTY_FILTERS and hides itself`. Sort: `picking Rating keeps the order`, `Random hides the order choice`, `Backdrops sets view`.
- [ ] **Step 2: Run** `npx jest test/LibraryFilterPanel.spec.tsx test/LibrarySortPanel.spec.tsx` — Expected: FAIL.
- [ ] **Step 3: Implement** with new `library.*` i18n keys in `en.ts`. Changes apply as they are made (no Apply button); the grid reloads after 300 ms of no further change.
- [ ] **Step 4: Run** the same — Expected: PASS.
- [ ] **Step 5: Commit** `feat(library): filter and sort panels`.

### Task 4: New layout

**Files:**
- Create in `src/screens/LibraryScreen/`: `LibraryPills.tsx`, `LibraryGrid.tsx`, `AlphaBar.tsx`, `libraryCard.ts` (pure: item → HomeCard props incl. badges)
- Modify: `src/screens/LibraryScreen/index.tsx` (compose; drop the old toolbar, image size option and `LibraryInfoPanel`)
- Test: `test/LibraryLayout.spec.tsx`, `test/LibraryCard.spec.ts`

**Interfaces:**
- Consumes: Tasks 1–3; PR 1 `usePosterMenu` / `PosterActionMenu` / `VersionPicker` from `src/components/posterActions/`; `HomeCard` (`onLongPress`, `countPill`).
- Produces: nothing for later PRs.

Layout: no title. Pills top right: Search (icon only), `Filter` or `Filter 3`, `Sort · Name ↑`. Backdrop of the focused item, `blurRadius` 12 and darkened (if the stick stutters in Task 5, drop the blur and keep the darkening). Grid: 6 columns for posters, 4 for backdrops; title and year under each card; focused card scale 1.08 with a 1.5 dp #7B61FF outline. A–Z bar on the right only when sort is Name (either order) and there is no search term. Count "3 / 80" bottom centre (focused position / total). TV items: `countPill` = unplayed episode count; white check mark when `isPlayed`.

- [ ] **Step 1: Write the failing tests** — card: `a show with 4 unplayed shows a 4 badge`; `a watched movie shows the check mark`; `subtitle is the year`. Layout: `no toolbar text is on screen until a pill is pressed`; `Filter pill shows the active count`; `A–Z bar only with Name sort`; `count shows position of the focused poster`; `empty result shows the message and Clear all`; `switching sort away from Name while on the A–Z bar moves focus to the first poster`; `hold on a poster opens the pop-up and does not open the item`.
- [ ] **Step 2: Run** `npx jest test/LibraryLayout.spec.tsx test/LibraryCard.spec.ts` — Expected: FAIL.
- [ ] **Step 3: Implement.** Search pill opens the existing in-library search in a `GlassPanel`. Menu key on a poster opens the pop-up (PR 1); the old Menu-opens-options behaviour moves to the Filter pill. Keep `onPlayItem` for the Play key.
- [ ] **Step 4: Run** `npx jest`, `npm run lint`, `npx tsc --noEmit`; `wc -l src/screens/LibraryScreen/index.tsx` — Expected: all PASS; under 400 lines.
- [ ] **Step 5: Commit** `feat(library): poster grid with filter and sort pills`.

### Task 5: On-stick check (gate before the PR)

- [ ] Build and install as in PR 1. On a movie library and a TV library: pills open and close with Back; Filter 2 filters and the count updates; A–Z bar appears only with Name; scrolling 200+ posters stays smooth (if the blurred backdrop stutters, drop blur, keep darkening); hold and Menu open the pop-up; returning from a title restores focus. Restore any stick setting changed and say so.
