# Astra Home part 2 design: rotating hero, focus-expanding rows, side menu with Libraries

Status: draft for approval, 2026-12-07. Base: branch `design/home-part1` (PR #93) at 7d387ca. This work lives on `design/home-part2`, which is built on it; PR #93 stays as it is.

## 1. Intent

Part 1 rebuilt Home's plumbing (native stage, card art, rail, FlashList rows) and made it faster than main. On the TV it still doesn't look clean enough. The owner's aim for this step: **make the Home screen look clean and high-end, in the style of Netflix and Moonfin, with the side menu kept on the left.**

Three changes:

1. A **rotating hero** at the top of Home, showing random movies and TV shows from the user's libraries. Selecting it opens that title's page, for when you're not sure what to watch.
2. **Rows where the selected card opens up to a wide 16:9 picture** with its details underneath, while every other card is a narrow portrait case of the same height.
3. A **side menu** with a short list of destinations and a **Libraries** entry that folds out in place to list every library.

Loading is part of the look: Home appears complete, not piece by piece.

The Library page (sorting, grouping, filters, display options) is the **next** project and is out of scope here, apart from the small entry points this design needs (section 5.4).

### Reference apps

- **Netflix:** the hero (logo, one line of facts, short synopsis), the darker edge behind the text, the side menu that slides over the page.
- **Moonfin:** the row behaviour. The selected card sits wide at the row's left edge, the row slides under it, and a sliver of the previous card stays visible at the edge so the row feels connected. The side menu's collapsed icons, labels, clock, and the Libraries fold-out. Reject Moonfin's blank black hero when an item has no fan art, and its hero picks from every library.
- **Jellyfin web (current):** the Libraries entry with a down arrow that fills in the library list below it when selected.

## 2. Goals, non-goals, anti-goals

**Goals**

- Launch lands on the hero. One Select opens the page of the movie or show it is showing.
- One press of Down hides the hero and lands on Row 1.
- Holding Right along a row and Down through rows stays smooth on a Fire TV Stick.
- Every hero frame is filled with good-looking art. Never an empty black frame.
- Every library is reachable from the side menu: Libraries folds out the full list in place, with no extra screen.
- The splash stays up until Home is ready, so nothing pops in.

**Non-goals**

- The Library page redesign (next project).
- A shuffle or random-episode button. The owner wants it for long series; it belongs on the series page, later.
- Changing playback, Watch Together (SyncPlay), Tailscale or sign-in behaviour.
- Redesigning detail pages, the player or Settings.

**Anti-goals**: a failure even if it works:

- The hero shows a black or half-empty frame.
- The hero shows items from a library the user has hidden in Astra.
- Pressing Right along a row stutters, or the row visibly re-lays-out on each press.
- Pieces of Home pop in after the splash goes away (rows above the fold, the hero art, the menu).
- Watch Together is no longer reachable from the menu.
- Text that can't be read from a couch: see the legibility sizes in section 3.

**A deliberate reversal:** Part 1 listed "a hero that steals launch focus" as an anti-goal. The owner has now asked for a hero with launch focus. The hero is one Down press from Row 1, which keeps the cost low.

## 3. Constraints

- **Stack:** Vega OS 2.x, React Native 0.83, Hermes, SDK 2.0.15159. Screen is **960 × 540 dp**; safe zone 24 dp left and right, 16 dp top and bottom.
- **Legibility:** the owner watches a ~30-inch TV from about 7 ft. Icons at least 24 dp; labels and body text at least 14 dp, titles 18–22 dp. Check on a stick screenshot at TV scale before calling any visual done.
- **Dependencies:** no new ones without asking. Approved so far: async-storage, vega-carousel ~1.0.1, flash-list ~2.1.0, the local `@astra/home-native` package. Not approved: expo-linear-gradient, any JavaScript icon library, any blurhash decoder.
- **Native UI:** C++ views through the Vega UI toolkit, as in Part 1 (image views, blur filter, gradient shaders, native animator, focus manager, accessibility service).
- **Performance baseline** (Part 1 branch, release build, test stick): time to first frame ~0.91 s, foreground PSS 102 MB, 1.13% of frame gaps over 40 ms while scrolling. Part 1 already scrolls slightly behind main, so this design must not make scrolling worse.
- **Repo:** AmbientFlare/astra-tv is public. No server addresses, account names or media titles in code, tests, fixtures or committed screenshots.

## 4. Approaches considered (how the selected card opens up)

|       | Approach                                                                                                                                                                                                                                                               | Trade-off                                                                                                                                                                                                                        | Verdict                                                                                                                                                    |
| ----- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **1** | **Fixed wide spot at the row's left edge.** The selected item always shows in a wide 16:9 spot at a fixed position. The narrow cases after it are all one size and slide one step per press. A sliver of the previous item stays visible to the left of the wide spot. | Nothing changes size on a Right press: one picture swaps, the details text changes, the strip slides. Cheapest for the stick. Passed cards scroll off the left, except for the sliver. The sliver needs a little custom drawing. | **Chosen** by the owner, with the sliver ("you could still see the corner of the previous one… so it felt connected… that's okay" if it needs custom code) |
| 2     | The selected card grows where it is and its neighbours shuffle over (Netflix's animation).                                                                                                                                                                             | Livelier, but every press re-lays the whole row: the likeliest source of stutter on the stick.                                                                                                                                   | Rejected                                                                                                                                                   |
| 3     | The whole row as one native C++ view, like the rail and guide grid.                                                                                                                                                                                                    | Smoothest ceiling, but the most work, and every later tweak needs a native rebuild.                                                                                                                                              | Rejected for now. Kept as the fallback if approach 1 can't meet the budget in React Native (section 11).                                                   |

The hero, the menu and the loading hold each had one sensible way, recorded in section 5.

## 5. Architecture

### 5.1 Screen states

Home has two states. Moving between them is one animated slide (~250 ms, native driver), not a re-mount.

**Hero state (launch):**

```
 0 ┌────────────────────────────────────────────────────────────────┐
   │ [notice slot: 0 dp tall while inactive]                        │
   │◉ ░░░░░░░░░░░░░░░░░░ full-bleed fan art ░░░░░░░░░░░░░░░░░░░░░░░ │
   │⌂  [CLEARLOGO or Title]                     ░░░░░░░░░░░░░░░░░░ │
   │⌕  Drama · 2019 · 2h 14m · PG-13 · ★ 7.8      ░░░░░░░░░░░░░░░ │
   │♡  Synopsis, two to three lines, on a darker                   │
   │👥 edge so it reads cleanly …                                    │
   │▤                                                               │
   │   [ ⓘ More Info ]                              ● ○ ○ ○ ○ ○ ○ ○ ○ ○ │
   │⚙  Continue Watching                                             │  ← Row 1 title
540└────────────────────────────────────────────────────────────────┘     peeks
```

**Rows state (after Down):** the hero slides away; the focused row sits near the top.

```
 0 ┌────────────────────────────────────────────────────────────────┐
   │◉  Continue Watching                                             │
   │⌂ ▌╔════════════════════╗ ┌──┐┌──┐┌──┐┌──┐┌──┐                   │
   │⌕ ▌║  selected, 16:9    ║ │  ││  ││  ││  ││  │  narrow cases     │
   │♡ ▌║  ▬▬▬▬▬───          ║ │  ││  ││  ││  ││  │  same height      │
   │👥▌╚════════════════════╝ └──┘└──┘└──┘└──┘└──┘                   │
   │▤  [LOGO or Title]                                              │
   │   Drama · 2019 · 2h 14m · PG-13 · ★ 7.8   [4K] [HEVC] [HDR]     │
   │   Synopsis, two lines …                                         │
   │   Recently Added Movies                                         │
   │⚙  ┌──┐┌──┐┌──┐┌──┐┌──┐┌──┐┌──┐┌──┐                               │
540└────────────────────────────────────────────────────────────────┘
   ▌ = the sliver of the previous card (absent at column 0)
```

The side menu floats over both states, as in Part 1 (collapsed footprint 64 dp).

### 5.2 Hero

**What it picks**

- Up to **10 random titles**, movies and TV shows mixed, picked once per app launch, no repeats within the set. ("Movie" below means either.)
- Only from libraries whose collection type is `movies` or `tvshows` (owner, 2026-12-07) **and** that are not hidden in Astra (section 5.7).
- Query: one `Items` request per eligible library in parallel (`IncludeItemTypes=Movie` for movie libraries, `Series` for TV libraries, `Recursive=true`, `SortBy=Random`, `Limit=10`, `Fields` with `Overview`, `Genres`, `PrimaryImageAspectRatio`, and image tags). Pool the results, drop duplicates, shuffle, take 10. Every library gets the same chance, whatever its size. The server's own parental controls still apply.
- Skip items with no usable art at all (no backdrop, thumb or primary image).
- If there are no eligible titles, the hero is not shown and launch focus goes to Row 1 card 1 (Part 1's rule, falling back to the menu if there are no rows).

**Art, in order of preference**

1. **Fan art** (the first backdrop). Most movies have it. It fills the frame (cover), anchored top-right so faces aren't hidden behind the text.
2. **A wide Jellyfin image:** the `Thumb` image, or a `Primary` image whose aspect ratio is at least 1.3 (Jellyfin's own extracted frame for files with no poster). Fills the frame like fan art. The owner confirmed these generated images are fine.
3. **Only a tall poster:** the poster is shown **whole**, centred at full hero height. Behind it, a heavily blurred and darkened copy of the same poster is scaled to fill the frame, so its own colours fade out to the sides. The crisp poster is never cropped or stretched. _My call: use the toolkit's blur filter on a small copy rather than a blurhash, which would need a new decoder dependency._

Requests are sized: backdrops at `maxWidth=1280`, `quality=80`; the blurred fill from a ~96 px wide copy.

**Overlay**

- Left side, at most ~55% of the width, on a gradient scrim (dark at the left and bottom, clear at the top right), drawn natively as in Part 1:
  - clearlogo, at most ~64 dp tall and ~360 dp wide; or the title at 26 dp bold, two lines at most;
  - one facts line at 15 dp: genre(s) · year · runtime (or season count for a show) · official rating · ★ community rating, skipping any that are missing;
  - synopsis at 15 dp, three lines at most;
  - one **[ⓘ More Info]** pill: the hero's single React Native focus target, 40 dp tall, filled white with dark text while the hero has focus, translucent when not. There is **no Play button**: the hero is for browsing, and the page it opens has Play.
- Page dots at the bottom right: one per movie, the current one filled. Not focusable.

**Behaviour**

- Advances to the next movie every **10 s** with a ~500 ms crossfade. The next movie's art is prefetched before the switch, so a slow image never shows a blank frame; if it isn't ready, the hero waits on the current movie.
- Any key press on the hero restarts the 10 s count, so the movie never changes while the user is deciding.
- Rotation pauses whenever the hero is not on screen (rows state, another screen, the player, the app in the background) and resumes on the same movie when the hero comes back.
- After the 10th movie it wraps to the first. The set is not re-picked until the next launch.

**Keys**

| Where | Key    | Result                                                                                      |
| ----- | ------ | ------------------------------------------------------------------------------------------- |
| Hero  | Select | Opens the title's page: the movie page, or the series page for a show (existing `openItem`) |
| Hero  | Right  | Next title (restarts the count). _My call: a manual way through the set._                   |
| Hero  | Left   | Side menu                                                                                   |
| Hero  | Down   | Rows state, Row 1, remembered column or column 0                                            |
| Hero  | Up     | Nothing                                                                                     |
| Hero  | Back   | Existing exit prompt                                                                        |

**Notice slot above the hero**

The Part 1 stage notice layer moves to a slot **above** the hero. It reserves a band at the top of the screen that is **0 dp tall while inactive**; when active, the hero lays out below it rather than under it. Everything else from Part 1 section 5.7 is unchanged: `useStageNotice`, `NOTICE_ENABLED = false`, the null provider, nothing fetched, drawn or timed while off.

### 5.3 Rows

**Layout**

- Card height **150 dp** for every card in a row.
- **Wide spot:** 267 × 150 dp (16:9) at a fixed x position. It shows the selected item's wide art: backdrop or Thumb for movies and series, the episode's own image for episodes, using the same fallbacks as the hero (a poster-only item gets the centred poster on its blurred fill). Progress bar and the `S02E04` pill as in Part 1's card art.
- **Narrow cases:** 100 × 150 dp (2:3), 10 dp apart, showing the poster. Episodes show their **series** poster, with the progress bar at the bottom.
- **The sliver:** a 20 dp gutter to the left of the wide spot shows the right-hand edge of the previous item's poster, dimmed slightly. At column 0 the gutter is empty. The wide spot never moves; the gutter is always reserved.
- **Details under the selected card,** starting at the wide spot's left edge, at most 480 dp wide:
  - clearlogo at most 36 dp tall, or the title at 20 dp bold;
  - facts line at 14 dp: genre · year · runtime, or season count for a series, or `S02E04 · 24m left` for an episode · official rating · ★;
  - optional file badges at 12 dp bold on pills: **4K**, **HEVC / H.264 / AV1**, **HDR / DV**, **1080p / 720p** (shown when `showTechnicalBadges` is on);
  - synopsis at 14 dp, two lines at most. Spoiler protection applies as in Part 1.
- **Row title** at 17 dp semibold, above the cards.
- **Rows you're not on** show narrow cases only, scrolled to their remembered column, with no details block.
- The focused row's top is anchored about 16 dp below the safe top. The next row shows in full below the details. Rows above the focused one scroll off.

**Exceptions**

- **Recently Added Music** (new row, asked for by the owner): the latest albums across the user's visible music libraries (`getLatestItems` with `IncludeItemTypes=MusicAlbum`). Shown only when a visible music library exists. Its cards are **square, 150 × 150 dp**; the selected one gets the focus outline and the details block (album, artist · year · track count), but no wide spot, because album art is square. Select opens the album (existing album screen). New `HomeRowId` `latestMusic`, visible by default, placed after Recently Added TV Shows in the default order; existing saved row orders get it appended after their last recently added row.
- **On Now** keeps its Part 1 equal-width channel cards. _My call: channels have logos, not posters._

**Movement (approach 1)**

- Right or Left changes the selected index. The wide spot swaps its art (crossfade ~150 ms) and its details; the narrow strip and the sliver slide one step (~180 ms, native driver). **No card changes size and the row's list does not re-lay-out on a Right or Left press.**
- Image requests for the wide spot and the details' badge lookup wait 120 ms after the last press, as the Part 1 stage does, so holding the D-pad costs nothing. The strip moves immediately.
- Left at column 0 opens the side menu.
- Up and Down move to the row above or below, landing on that row's remembered column. Up from Row 1 returns to the hero. On a row change only the two rows involved re-render.
- Back on any row returns to the hero. _My call, replacing Part 1's "jump to Row 1"._
- VoiceView reads the selected item (title, facts, position "3 of 20") whenever it changes.

**Length and See all**

- About **20 items per row**, then a **See all** tile in the narrow size (label and arrow, 16 dp). Selecting it opens the Library page already sorted to match the row:

| Row                              | See all opens                                                                                                                                 |
| -------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| A library's own row (`lib:<id>`) | That library, sorted by date added, newest first                                                                                              |
| Recently Added Movies            | If the user has one movie library, that library; otherwise the cross-library view (section 5.4) of movies, sorted by date added, newest first |
| Recently Added TV Shows          | The same rule for TV libraries. The view lists **series** sorted by date added, even though the row can hold episodes                         |
| Favorites                        | The favorites view (section 5.4)                                                                                                              |
| A pinned collection or playlist  | That collection or playlist, as Select on it opens today                                                                                      |
| Recently Added Music             | The Music screen, on its albums tab                                                                                                           |
| On Now                           | Live TV                                                                                                                                       |
| Continue Watching & Next Up      | No tile; the row stays capped at 24 (Part 1)                                                                                                  |

**Rows, data and order** are unchanged from Part 1: the merged Continue Watching and Next Up row first, then On Now, the recently added rows, pins, Favorites and other libraries' rows, in the user's Home rows order. Row 1 Select still plays immediately; Menu or long-press opens details.

### 5.4 Library page entry points (minimum for this step)

- The `library` route gains optional `initialSort` (`{by: LibrarySort; descending: boolean}`) and `initialFilters` (`Partial<LibraryFilters>`). When given, they override the restored per-library state for that visit only.
- A **cross-library view**: the `library` route may carry, instead of one `JellyfinLibrary`, a scope `{kind: 'all'; itemTypes: ('Movie' | 'Series')[]; title: string}` that queries every visible library (hidden ones excluded) with those item types. It has its own saved state key per scope and supports the same `initialSort` and `initialFilters`. _My call: one mode serves the favorites view and the cross-library See all tiles; the Library project restyles it._
- The **favorites view** is that scope with `itemTypes: ['Movie', 'Series']`, the favorites filter on, sorted by name. It is reached from the Favorites menu item and the Favorites row's See all.

### 5.5 Side menu

Built on Part 1's native `<AstraRail>` (floating rounded panel, 40 dp rows, 24 dp icons, 16 dp labels, overlays the page).

**Collapsed:** icons only, as today.

**Open** (focus enters the menu): it slides over the page, the page dims behind it, and labels appear. A **clock** sits at the foot of the panel.

**Items, top to bottom:**

1. Profile (avatar and name; Select opens the profile switcher)
2. Home
3. Search
4. Favorites (heart)
5. Live TV (only when the server has live TV)
6. **Music** (music note): opens Astra's Music screen. Shown when a visible music library exists. Astra keeps its own music player because Fire TV has no good one, so Music stays a top-level destination (owner, 2026-12-07).
7. **Watch Together** (people icon): opens the existing Watch Together (SyncPlay) page. The `settings` route gains `page: 'syncPlay'` so it opens straight there; Back returns to Home.
8. **Libraries ▾**
9. Bottom group: Settings

Tailscale no longer has a menu item or status dot; it stays under Settings (owner, 2026-12-07: the Settings menu is being redone later). Tailscale's own behaviour is unchanged.

**Libraries fold-out**

- Select on Libraries toggles it open or closed; the arrow flips. Right on Libraries opens it, and does nothing more when it is already open.
- The menu still opens with its highlight on the current destination (Part 1). _My call: Libraries keeps its place in the order the owner gave._
- When open, the libraries appear directly below it as **text-only, indented** rows (no icons), in the user's library order, minus hidden libraries. Music and playlist libraries are not repeated here: Music has its own item, and playlists are a tab on the Music screen. _My call: Playlists loses its separate menu item for that reason._
- Up and Down move through the libraries natively. If the list is longer than the panel, the panel's main group scrolls; the bottom group stays pinned (Part 1 rule).
- Select on a library opens it and closes the menu. It lands on the same Library page a See all tile opens, with that library's saved sort and filters.
- The open or closed state is remembered for the session. The current library is highlighted when it is open.
- All of it is handled inside the native rail: toggling and moving don't round-trip through JavaScript. The item list gains a parent/child relation; children are drawn only when their parent is open and the panel is expanded.

**Not in the menu:** Tailscale, Shuffle, Genres, Watch Parties wording, per-library icons.

### 5.6 Loading

- On a cold start that lands on Home, the Vega splash is held with `usePreventHideSplashScreen` (from `@amazon-devices/react-native-kepler`) until **all** of these are ready:
  - the side menu's items;
  - the hero's first art drawn (the stage's `fullyDrawn` event), or the decision that there is no hero;
  - Rows 1 and 2 loaded with their first visible art requested.
- Then `useHideSplashScreenCallback()` hides it, and Home appears complete.
- **Cap:** the splash is hidden at most **3 s** after Home mounts, ready or not. Whatever happens before Home mounts (server check, sign-in restore) keeps today's behaviour and timeouts.
- If launch goes to setup, sign-in or a startup library instead of Home, the splash is hidden as soon as that screen is ready.
- Rows below the first two load afterwards and are appended **below the fold**, so nothing visible moves.
- Report fully drawn to the KPI marker at the moment the splash hides.

### 5.7 Hidden libraries mean hidden everywhere

The owner's ruling (2026-12-07): a library hidden in Astra's library settings is hidden **everywhere** in Astra, not just in the menu.

- Excluded from: the side menu and its Libraries list, the hero, every Home row (its own `lib:<id>` row, the recently added rows, Continue Watching & Next Up, Favorites), the cross-library and favorites views, Search, and the startup screen choices (already the case).
- Its items can still be reached by someone who opens them another way (a direct link from a person page, for example). This is a tidiness setting, not a lock; parental controls stay on the server.
- **Queries:** when nothing is hidden, rows and Search use today's single queries. When something is hidden, a query that spans libraries runs once per visible library with `ParentId` (Jellyfin has no exclude-library parameter) and the results are merged, deduped and re-sorted the same way as today. Resume and Next Up both take `ParentId`.
- The setting's label changes from "hidden from the menu" wording to **"Hidden in Astra"**, with a one-line hint: "Hidden libraries don't appear on Home, in search or in the menu."
- One shared helper decides visibility (`visibleLibraries(libraries, hiddenIds)`), so every caller uses the same rule.

### 5.8 Settings

- **Removed:** `navigationLayout` (top bar) and `homeHeaderStyle` (`dynamic_stage` / `compact` / `featured_hero`), their Settings rows, `<TopBar>`, and the compact and featured code paths. The new Home is the only layout. Stored values for these keys are ignored and dropped on the next save.
- **Kept:** accent colour, spoiler protection, `showTechnicalBadges` (now also controls the row file badges), Home rows (show, hide, order, pins), startup screen, library order and hidden libraries.
- No new settings.

## 6. Focus and keys (summary)

| Where                | Key              | Result                                      |
| -------------------- | ---------------- | ------------------------------------------- |
| Launch               | –                | Hero                                        |
| Hero                 | Down             | Row 1                                       |
| Hero                 | Select           | The title's page                            |
| Row                  | Up from Row 1    | Hero                                        |
| Row                  | Left at column 0 | Side menu                                   |
| Hero                 | Left             | Side menu                                   |
| Side menu            | Right or Back    | Closes; focus returns to where it came from |
| Side menu, Libraries | Select or Right  | Fold out or fold in                         |
| Row                  | Back             | Hero                                        |
| Hero                 | Back             | Existing exit prompt                        |

## 7. Memory and performance budgets

Measured on the test stick with a release build, compared with the Part 1 branch baseline (section 3):

- **Holding Right across a 20-item row:** no dropped frames; key-to-visible change under 100 ms.
- **Holding Down through all rows:** no worse than the Part 1 branch (1.13% of gaps over 40 ms) and aim for main's 0.78%.
- **Hero rotation:** no dropped frames during a crossfade.
- **Launch:** splash down within 3 s of Home mounting; time to fully drawn on a cool start well inside Amazon's 8 s guideline.
- **Memory:** foreground PSS after visiting the hero and every row no more than 15 MB above the Part 1 branch (102 MB). The hero holds at most 2 decoded full-size images plus the small blurred fill.

Record before-and-after numbers in the PR.

## 8. Testing

- **Jest:**
  - hero picking: only visible `movies` and `tvshows` libraries, both types mixed, at most 10, no duplicates, items without art skipped, empty case;
  - hero art choice: backdrop, then Thumb, then wide Primary (aspect ≥ 1.3), then poster-with-fill;
  - the rotation hook: 10 s advance, restart on key press, pause when hidden, resume on the same movie, wrap after 10, waits when the next art isn't ready;
  - the row focus model: index clamping, sliver item (none at column 0), See all tile placement and targets, remembered column per row;
  - `library` route `initialSort` and `initialFilters` override restored state for one visit;
  - menu item list: order, Live TV gating, Music present only with a visible music library, Watch Together present, libraries as children (hidden ones excluded, music and playlist libraries not repeated), no Tailscale item;
  - splash gate: hides when all three are ready, hides at the 3 s cap, hides immediately for non-Home launches;
  - settings: removed keys ignored, others unchanged, `latestMusic` added to old saved row orders;
  - hidden libraries: `visibleLibraries`; with a library hidden, Row 1, the recently added rows, Favorites, Search and the cross-library view leave out its items, and with nothing hidden they use one query;
  - Recently Added Music: built only when a visible music library exists, square shape, See all target;
  - native component wrappers with the native side mocked.
- **On stick:** `npm run test:stick` passes. Update its steps: launch focus on the hero; Select opens a detail page; the menu's Music item opens the Music screen; Down lands on Row 1; the menu opens, Libraries folds out, and a library opens.
- **Manual on the stick** (the owner photographs the TV): hero with fan art, with a wide Jellyfin image, and with a poster-only movie; rows with the sliver; badges on and off; menu open with Libraries folded out; launch with no pop-in. Shared screenshots are downscaled or blurred, with no titles.

## 9. Build order

1. Pure TypeScript first, test-first: hero picking and art choice, the rotation hook, the row focus model, menu items, the splash gate, settings removal, `library` route params, the hidden-libraries rule and its per-library queries, the Recently Added Music row.
2. `<AstraStage>` hero variant: cover and poster-with-blurred-fill art, slower crossfade, page dots, prefetch; move the notice slot above it.
3. The row: wide spot, narrow strip, sliver, details block, See all tile. Measure on the stick before going further (section 11).
4. `<AstraRail>` changes: new items, Libraries fold-out, clock, dimming.
5. Home screen: the two states and the slide between them, launch focus, keys.
6. Splash hold.
7. Remove the top bar and header styles.
8. Measure against section 7, fix, open the PR. Merging waits for the owner's yes and a TV test.

## 10. Calls made in this design (for the owner to check)

- Hero titles are picked evenly per library; the hero has one More Info pill and no Play button.
- Hidden libraries are also left out of Search, not only Home and the menu.
- Recently Added Music shows albums, on square cards, after the TV row.
- Poster-only hero art uses a blurred copy of the poster for the fill, not a blurhash (no new dependency).
- Right on the hero steps to the next title; any key press restarts the 10 s count.
- Back from any row returns to the hero.
- Rows use a plain background (no backdrop following focus), so the details under the card do the work.
- Episodes use their series poster in the narrow cases.
- On Now keeps its channel cards; Continue Watching has no See all tile.
- Recently Added Movies and TV Shows open a cross-library view when there's more than one library of that type; the TV one lists series.
- Watch Together opens straight to its page, and Back goes to Home.
- Tailscale leaves the side menu (owner's call); it's reached through Settings.
- Playlists loses its own menu item; it's the playlists tab inside Music.
- Favorites opens the Library screen filtered to favorites across all libraries.
- The top bar layout and the three header styles are removed.

## 11. Left to the builder

- **How the row keeps one focus target.** The plan is one focusable wide spot per row that handles Left and Right itself, with the narrow strip not focusable. If Vega's focus engine fights this, the builder may try a focusable-per-card list whose sizes still never change. If neither meets the section 7 budget, stop and raise approach 3 (a native row) with the owner before building it.
- Exact animation curves within the stated durations; scrim gradient stops; shadow and outline details.
- Exact row anchor offset and gaps, within the legibility sizes.
- How the hero's buttons layer over the native stage.
- The internal C++ structure of the rail's fold-out and the stage's hero variant.
- Icon glyphs for Favorites, Watch Together and Libraries from the existing licensed icon set.
