# Pages PR 3: movie page Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A new movie page: logo or large title, one info line, genres, quality badges, tagline, 3-line overview, director, a wide Resume pill with progress, round buttons, Cast & Crew as round photos, More like this.

**Architecture:** Shared detail pieces go in `src/components/detail/` (pure helpers with tests, small layout components) so the series page (PR 4) reuses them. Movies move to a new `src/screens/MovieScreen/`; `ItemDetailScreen` keeps serving series until PR 4 replaces it. The `detail` route picks the screen by item type.

**Tech Stack:** React Native 0.83 for Vega, `@astra/home-native` (`AstraStage`, PR 1's round buttons and version picker), Jest.

**Spec:** `docs/superpowers/specs/2026-12-08-pages-redesign-design.md` ("Movie page (PR 3)", Shared pieces, Anti-goals).

**Depends on:** PR 1 (`RoundButton`, `VersionPicker`, `versionOptions`/`hasVersions`, `readVersionPick`/`writeVersionPick`, `playItem(item, {mediaSourceId, fromStart})`, `usePosterActions`).

## Global Constraints

- No new dependencies (approved only: async-storage, vega-carousel ~1.0.1, flash-list ~2.1.0, local `@astra/home-native`).
- Style tokens: text #ffffff / #e4ecef / #b8c5cc / #8b97a5; accent #7B61FF; star #f5c518; focused pill white with #0b0d10 text.
- No on-screen Back button; Back key pops as today.
- Keep: "More like this", Watch Together (Play plays for the group when in one, via `onPlay`), media sources resolved on demand, trailer behaviour (today: first remote trailer opened with `Linking.openURL`).
- No media titles hard-coded; tests use invented titles.
- No file over ~400 lines. Public repo and staging rules as in PR 1.

## Review Focus

1. A movie with no logo, no backdrop, no overview and no people: title text shows, the page still has a focusable Play pill, and no empty rows or blank gaps appear. Pinned in Task 3.
2. Runtime unknown (`runTimeTicks` missing): no "Ends at", no length, no "left" text, Resume shows "Resume" alone. Pinned in Task 1.
3. A remembered version that the movie no longer has (source removed on the server): Play uses the default source and forgets the pick. Pinned in Task 3.
4. Mark watched or Favorite failing on the server: the button returns to its earlier state (PR 1 `usePosterActions` revert). Pinned in Task 3.
5. "Ends at" near midnight and in 12/24-hour locales: uses the device's time format, not a fixed "h:mm a". Pinned in Task 1.

---

### Task 1: Detail helpers

**Files:**
- Create: `src/components/detail/infoLine.ts`, `src/components/detail/qualityBadges.ts`
- Modify: `src/services/jellyfin/shared.ts` (`itemFields` gains `Taglines`; map `Taglines` → `taglines?: string[]`), `src/services/jellyfin/types.ts`
- Test: `test/DetailInfoLine.spec.ts`, `test/QualityBadges.spec.ts`

**Interfaces:**
- Produces:
  - `endsAt(item: Pick<JellyfinMediaItem,'runTimeTicks'|'resumePositionTicks'>, now: Date): string | undefined` — remaining time added to `now`, formatted with the same time formatter the Home clock uses (find it in `src/screens/HomeScreen/`; reuse, don't copy).
  - `movieInfoParts(item, now): string[]` — `[year, runtime ("2h 4m" via formatRuntimeShort), officialRating, endsAt label]`, leaving out missing parts. Star rating is not in the list; layout draws it with a #f5c518 star from `item.communityRating` (one decimal).
  - `qualityBadges(item): string[]` — from the default media source's streams: `4K` (width ≥ 3800) or `HD` (width ≥ 1200), then `HDR10`/`HDR10+`/`Dolby Vision`/`HLG` from `VideoRangeType`, `Atmos` when any audio stream's `DisplayTitle` or `Profile` contains "Atmos", `5.1`/`7.1` from the best audio channel count when no Atmos, `CC` when any subtitle stream exists. Order as listed.
  - `JellyfinMediaItem.taglines?: string[]`.

- [ ] **Step 1: Write the failing tests** — `endsAt` with 2 h runtime and 30 min resume at 21:10 → the formatter's text for 22:40; missing runtime → `undefined`; `movieInfoParts` without rating or runtime leaves them out; badges for a 3840-wide HDR10 video with an Atmos TrueHD track and one subtitle → `['4K','HDR10','Atmos','CC']`; 1920-wide SDR with 6-channel audio → `['HD','5.1']`; an item with no media sources → `[]`. Mapper: `Taglines: ['An invented tagline']` → `taglines`.
- [ ] **Step 2: Run** `npx jest test/DetailInfoLine.spec.ts test/QualityBadges.spec.ts` — Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** the same — Expected: PASS.
- [ ] **Step 5: Commit** `feat(detail): info line, ends-at and quality badge helpers`.

### Task 2: Shared detail components

**Files:**
- Create in `src/components/detail/`: `DetailHeader.tsx` (logo or title text, info line with star, genres, badges, optional tagline, overview with `numberOfLines`), `ResumePill.tsx`, `CastRow.tsx` (round 120 dp photos, name and role under, initials on a #2a2f38 circle when no image), `SimilarRow.tsx` (poster row using `HomeCard` + PR 1 `usePosterMenu`), `DetailBackdrop.tsx` (full-bleed backdrop with the Home stage's left and bottom darkening, using `AstraStage` the way Home does)
- Test: `test/DetailHeader.spec.tsx`, `test/ResumePill.spec.tsx`, `test/CastRow.spec.tsx`

**Interfaces:**
- Consumes: Task 1 helpers; PR 1 `usePosterMenu`, `PosterActionMenu`.
- Produces:
  - `<DetailHeader item logoSize?: 'large'|'small' infoParts badges overviewLines tagline? />`
  - `<ResumePill item onPress focusRef? preferredFocus? />` — label `Resume` + `{time} left` (`home.timeLeft`) and a 4 dp progress bar when `resumePositionTicks > 0`; otherwise `Play`. Focused: white pill, #0b0d10 text.
  - `<CastRow people onSelectPerson />` — Directors and Writers first, then actors, max 20; hidden when empty.
  - `<SimilarRow items onSelectItem onPlayItem />` — hidden when empty.

- [ ] **Step 1: Write the failing tests** — header: `shows the logo image when logoUrl is set, else the title text`; `leaves out the tagline row when there is none`; resume: `90 min movie at 60 min shows "30m left" and a progress bar`; `no progress shows Play and no bar`; cast: `person without an image shows initials`; `empty list renders nothing`.
- [ ] **Step 2: Run** `npx jest test/DetailHeader.spec.tsx test/ResumePill.spec.tsx test/CastRow.spec.tsx` — Expected: FAIL.
- [ ] **Step 3: Implement.** Sizes: title text 56, logo max 520×160 (large) or 260×80 (small), info 20, overview 20 with line height 28, text block max width 900.
- [ ] **Step 4: Run** the same — Expected: PASS.
- [ ] **Step 5: Commit** `feat(detail): shared header, resume pill, cast and similar rows`.

### Task 3: Movie screen

**Files:**
- Create in `src/screens/MovieScreen/`: `index.tsx`, `useMovieDetail.ts` (load detail, similar items, version pick), `MovieActions.tsx` (Resume pill + round buttons)
- Modify: `src/navigation/index.tsx` (the `detail` route renders `MovieScreen` for `type === 'Movie'`, `ItemDetailScreen` otherwise)
- Test: `test/MovieScreen.spec.tsx`

**Interfaces:**
- Consumes: Tasks 1–2; PR 1 `RoundButton`, `VersionPicker`, `hasVersions`, `readVersionPick`/`writeVersionPick`, `usePosterActions`; `getSimilarItems`; the item detail loader `ItemDetailScreen` uses today (move its movie part into `useMovieDetail`; do not change the service).
- Produces: `MovieScreen` with the same props as `ItemDetailScreen` minus `onSelectEpisode`.

Round buttons, in order: Play from beginning (only with progress), Mark watched / unwatched, Favorite, Trailer (only with a remote trailer; opens it with `Linking.openURL`, as today), Version (only when `hasVersions`). Resume pill gets first focus. Director line: `detail.directedBy`.

- [ ] **Step 1: Write the failing tests** — `Resume plays with the remembered version`; `a remembered version the movie no longer has plays the default and clears the pick`; `Play from beginning only with progress and plays fromStart`; `Version button only with two or more sources`; `failed Mark watched reverts the button`; `bare movie (no logo, overview, people, similar) shows the title, Play, and no empty rows`; `no Back button on screen`; `Trailer button only with a remote trailer`.
- [ ] **Step 2: Run** `npx jest test/MovieScreen.spec.tsx` — Expected: FAIL.
- [ ] **Step 3: Implement.** Play goes through `onPlay` (navigation's `playItem`) so Watch Together still plays for the group.
- [ ] **Step 4: Run** `npx jest`, `npm run lint`, `npx tsc --noEmit` — Expected: PASS; every new file under 400 lines.
- [ ] **Step 5: Commit** `feat(movie): new movie page`.

### Task 4: On-stick check (gate before the PR)

- [ ] Build and install as in PR 1. A movie with progress: Resume resumes; Play from beginning starts at 0; Mark watched flips and the library badge updates on return; Favorite flips; a two-version movie shows Version and the pick is remembered; Trailer opens when the movie has one; cast photo opens the person page; More like this opens another movie; Back returns to where you came from with focus kept. Restore any stick setting changed and say so.
