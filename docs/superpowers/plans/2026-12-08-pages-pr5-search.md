# Pages PR 5: search page Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A two-column search page: on the left a search box over a 6-column letter grid (A–Z, 0–9) with Space, ⌫, Clear, ⌨ Keyboard and Done; on the right Recent searches and Recently added before typing, and grouped result rows (Movies, TV Shows, Episodes, People, Channels, Other) with counts after.

**Architecture:** Keep `searchModel.ts`/`searchMedia.ts` and the debounced runner; widen the query, add an `other` category, add recent-search storage, and replace the layout with `LetterGrid.tsx`, `SearchResultsPane.tsx` and `SearchIdlePane.tsx`. `CharacterBar.tsx` is replaced by `LetterGrid.tsx`.

**Tech Stack:** React Native 0.83 for Vega, `@astra/home-native` (`HomeCard`, `AstraPressTarget` via PR 1's poster menu), async-storage, Jest.

**Spec:** `docs/superpowers/specs/2026-12-08-pages-redesign-design.md` ("Search page (PR 5)", Non-goals: voice search).

**Depends on:** PR 1 (`usePosterMenu`, `PosterActionMenu`), PR 4 (episode Details opens the series page).

## Global Constraints

- No new dependencies. No mic button, no voice search.
- Style tokens: text #ffffff / #e4ecef / #b8c5cc / #8b97a5; accent #7B61FF; focused key white with #0b0d10 text.
- Hidden libraries stay out of results (keep `searchMedia`'s `scopeParentIds`). No on-screen Back button.
- Recent searches are per server profile on this TV, max 10, newest first, cleared by Clear recent.
- No media titles hard-coded; tests use invented terms. No file over ~400 lines. Public repo and staging rules as in PR 1.

## Review Focus

1. Typing fast: results for an older term never replace results for a newer one (keep `createSearchRunner`'s ordering). Pinned in Task 3.
2. A term with no results: "No results for “term”" in the right pane, and focus can still move back to the letters. Pinned in Task 3.
3. A search that fails (server down): an error line with Retry, the letters keep working. Pinned in Task 3.
4. Two server profiles on one TV: each sees only its own recent searches. Pinned in Task 1.
5. A recent search that is selected runs again and moves to the top of the list without duplicating. Pinned in Task 1.

---

### Task 1: Wider search and recent searches

**Files:**
- Modify: `src/services/jellyfin/items.ts` (`searchItems`: `IncludeItemTypes: 'Movie,Series,Episode,Video,MusicVideo,Trailer'`), `src/screens/SearchScreen/searchModel.ts` (category `'other'` after `channels`: items whose type is none of movie/series/episode), `src/services/storage/index.ts`
- Test: `test/SearchModel.spec.ts` (extend), `test/RecentSearches.spec.ts`

**Interfaces:**
- Produces:
  - `SearchCategory` gains `'other'`.
  - `readRecentSearches(profileKey: string): Promise<string[]>`, `addRecentSearch(profileKey, term): Promise<string[]>` (trims, ignores under 2 characters, case-insensitive de-dupe, newest first, max 10), `clearRecentSearches(profileKey): Promise<void>`. Key `astra.recentSearches.v1`, stored as `{[profileKey]: string[]}`. `profileKey` = `${serverId ?? serverUrl}:${userId}` — use whatever stable server id `ServerProfile` carries.

- [ ] **Step 1: Write the failing tests** — `a Video item lands in other`; `other comes after channels`; `adding a term twice keeps one copy at the top`; `keeps at most 10`; `two profiles keep separate lists`; `clear empties only that profile`; `searchItems asks for the wider type list`.
- [ ] **Step 2: Run** `npx jest test/SearchModel.spec.ts test/RecentSearches.spec.ts` — Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** the same and `npx jest test/SearchHidden.spec.ts` — Expected: PASS.
- [ ] **Step 5: Commit** `feat(search): other videos in results and recent searches`.

### Task 2: Letter grid

**Files:**
- Create: `src/screens/SearchScreen/LetterGrid.tsx`
- Delete: `src/screens/SearchScreen/CharacterBar.tsx` (after Task 3 stops using it; delete in Task 3's commit)
- Test: `test/LetterGrid.spec.tsx`

**Interfaces:**
- Consumes: `CHARACTER_KEYS`, `applyKey` (unchanged).
- Produces: `<LetterGrid onKey={(key: string) => void} onKeyboard onDone focusRef? />` — 6 columns, keys 64×56 dp, A–Z then 0–9, then a wide row: Space (2 columns), ⌫, Clear, ⌨, Done. Right from the last column moves to the results pane (TVFocusGuideView, as Home does between rail and rows).

- [ ] **Step 1: Write the failing tests** — `renders 36 character keys in rows of 6`; `pressing B calls onKey('B')`; `⌨ calls onKeyboard`; `Done calls onDone`; `no mic key`.
- [ ] **Step 2: Run** `npx jest test/LetterGrid.spec.tsx` — Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** the same — Expected: PASS.
- [ ] **Step 5: Commit** `feat(search): letter grid`.

### Task 3: Search page layout

**Files:**
- Create in `src/screens/SearchScreen/`: `SearchIdlePane.tsx` (Recent searches as pills, Clear recent; Recently added as a poster row using the same latest-items call Home uses), `SearchResultsPane.tsx` (rows with "Movies 12" style headers; posters for movies/shows, 16:9 cards for episodes and other, round photos for people as PR 3's `CastRow` does, channel logos)
- Modify: `src/screens/SearchScreen/index.tsx`, `src/navigation/index.tsx` (only if props change)
- Test: `test/SearchScreen.spec.tsx`

**Interfaces:**
- Consumes: Tasks 1–2; PR 1 `usePosterMenu`; PR 3 `CastRow` styles.
- Produces: nothing for later PRs.

Layout: left column 420 dp (search box showing the term with a caret, then `LetterGrid`); right column the rest. Done or Select on a result saves the term with `addRecentSearch`. Other row caption: the item's length, else its type. Hold/Menu on a movie, show or episode opens the poster pop-up.

- [ ] **Step 1: Write the failing tests** — `before typing shows recent searches and recently added`; `selecting a recent search runs it and moves it to the top`; `results show a row per category with counts`; `no results shows the no-results line`; `failed search shows Retry and the letters still work`; `a slower older search never replaces a newer one`; `no Back button and no mic button`.
- [ ] **Step 2: Run** `npx jest test/SearchScreen.spec.tsx` — Expected: FAIL.
- [ ] **Step 3: Implement.** Delete `CharacterBar.tsx` and its spec if any.
- [ ] **Step 4: Run** `npx jest`, `npm run lint`, `npx tsc --noEmit` — Expected: PASS.
- [ ] **Step 5: Commit** `feat(search): two-column search page`.

### Task 4: On-stick check (gate before the PR)

- [ ] Build and install as in PR 1. Type with the grid and with ⌨; results group and count; hidden libraries absent; recent searches appear, rerun and clear; hold on a result opens the pop-up; an episode's Details opens its series page on that episode. Restore any stick setting changed and say so.
