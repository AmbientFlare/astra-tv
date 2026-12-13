# Pages PR 6: person page Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A person page with a large round headshot (or initials), name, born / age / birthplace, died when known, biography, and their titles in this library as a poster row with the poster pop-up; plus three data fixes.

**Architecture:** Fix `getPerson` in the service, add a one-person refresh, then rebuild `src/screens/PersonDetailScreen/` as `index.tsx` + `usePerson.ts` + `PersonHeader.tsx` + `personModel.ts`.

**Tech Stack:** React Native 0.83 for Vega, `@astra/home-native` (`HomeCard`), Jest.

**Spec:** `docs/superpowers/specs/2026-12-08-pages-redesign-design.md` ("Person page (PR 6)").

**Depends on:** PR 1 (`usePosterMenu`), PR 4 (episodes open the series page).

## Global Constraints

- No new dependencies. Style tokens as in PR 1–5. No on-screen Back button.
- Birth date uses `PremiereDate` only, never `DateCreated`. The photo URL is built only when the person has a Primary image tag.
- The background refresh touches one person only and never blocks the page; a failure (for example a non-admin account) is silent.
- No real names in tests. No file over ~400 lines. Public repo and staging rules as in PR 1.

## Review Focus

1. A person with no birth date: no "Born" line and no age, not "Born Invalid Date". Pinned in Task 1.
2. A person who has died: age is at death ("1932–2001 (aged 68)"), not today's. Pinned in Task 1.
3. Leaving the page before the refresh answers: no state update after unmount, no error. Pinned in Task 2.
4. A person with 0 titles in the visible libraries (all in hidden ones): the row is left out, with a line saying no titles here. Pinned in Task 3.
5. A long biography: shown in full in a scrollable block the D-pad can reach, not cut off mid-sentence without a way to read on. Pinned in Task 3.

---

### Task 1: Person data fixes

**Files:**
- Modify: `src/services/jellyfin/items.ts` (`getPerson`), `src/services/jellyfin/types.ts` (`JellyfinPerson`), export a new `refreshPerson` from `src/services/jellyfin/index.ts`
- Create: `src/screens/PersonDetailScreen/personModel.ts`
- Test: `test/PersonData.spec.ts`, `test/PersonModel.spec.ts`

**Interfaces:**
- Produces:
  - `JellyfinPerson` gains `deathDate?: string; birthPlace?: string; hasImage: boolean`; `imageUrl` is set only when `ImageTags.Primary` exists; `birthDate` = `PremiereDate` only. Request `Fields` that carry `ProductionLocations`, `EndDate`, `ImageTags` if the endpoint needs them.
  - `refreshPerson(serverUrl, accessToken, personId): Promise<void>` — `POST /Items/{personId}/Refresh` with metadata and image refresh mode `FullRefresh`, `ReplaceAllMetadata=false`.
  - `lifeLine(person, now: Date): {born?: string; died?: string; age?: number}` and `initials(name: string): string` ("Ada Example" → "AE", one word → first letter, empty → "?").

- [ ] **Step 1: Write the failing tests** — `birth date ignores DateCreated`; `no Primary image tag means no imageUrl`; `birthplace from ProductionLocations[0]`; `refreshPerson posts to the one person`; `age at death for a person who died`; `no birth date gives no age`; `initials` cases above.
- [ ] **Step 2: Run** `npx jest test/PersonData.spec.ts test/PersonModel.spec.ts` — Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** the same — Expected: PASS.
- [ ] **Step 5: Commit** `fix(person): birth date, photo and birthplace from the right fields`.

### Task 2: Person data hook

**Files:**
- Create: `src/screens/PersonDetailScreen/usePerson.ts`
- Test: `test/PersonHook.spec.tsx`

**Interfaces:**
- Consumes: `getPerson`, `refreshPerson`, `getItemsByPerson`, the hidden-library scope used by search (`scopeParentIds`).
- Produces: `usePerson({personId, personName, serverProfile, libraries, hiddenLibraryIds})` → `{person, titles, state: 'loading'|'ready'|'error', retry()}`. When `overview` is empty and `hasImage` is false, call `refreshPerson` once, wait 4 s, reload `getPerson` once, and update if anything arrived. Titles leave out hidden libraries, newest first, episodes grouped under their series once.

- [ ] **Step 1: Write the failing tests** — `empty bio and photo trigger one refresh and one reload`; `refresh failure is silent`; `unmounting before the reload updates nothing`; `hidden-library titles are left out`; `episodes of one series appear as that series once`.
- [ ] **Step 2: Run** `npx jest test/PersonHook.spec.tsx` — Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** the same — Expected: PASS.
- [ ] **Step 5: Commit** `feat(person): load, refresh once when empty, and filter hidden titles`.

### Task 3: Person page layout

**Files:**
- Create: `src/screens/PersonDetailScreen/PersonHeader.tsx`
- Modify: `src/screens/PersonDetailScreen/index.tsx`, `src/navigation/index.tsx` (pass `libraries`, `hiddenLibraryIds`; drop `onSelectEpisode` once episodes open the series page)
- Test: `test/PersonScreen.spec.tsx`

**Interfaces:**
- Consumes: Tasks 1–2; PR 1 `usePosterMenu`; `HomeCard`.

Layout: headshot circle 260 dp on the left (initials 96 pt on #2a2f38 when no photo); right: name 48, life line 20 (#b8c5cc), biography 20/28 in a focusable scroll block max 6 lines tall that scrolls on D-pad down. Below: "In your library" poster row (hold/Menu opens the pop-up), or a #8b97a5 line when empty.

- [ ] **Step 1: Write the failing tests** — `no photo shows initials`; `died person shows the age at death`; `no titles shows the empty line, no row`; `long bio scrolls with D-pad down`; `Select on a title opens it; hold opens the pop-up`; `no Back button`.
- [ ] **Step 2: Run** `npx jest test/PersonScreen.spec.tsx` — Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `npx jest`, `npm run lint`, `npx tsc --noEmit` — Expected: PASS.
- [ ] **Step 5: Commit** `feat(person): new person page`.

### Task 4: On-stick check (gate before the PR)

- [ ] Build and install as in PR 1. Open a cast member from a movie and a series: photo or initials, life line, bio scrolls, titles row opens items and the pop-up works; a person with an empty bio fills in after a few seconds if the account may refresh. Restore any stick setting changed and say so.
