# Astra Part 1 design: Home screen and primary navigation

Status: draft for approval, 2026-12-06. Base: `main` at 1fa9221 (React Native 0.83, Vega SDK 2.0).

## 1. Intent

Astra's Home works but looks clunky, "somewhere in the middle" between the stock Jellyfin client and what the owner has in mind. Part 1 of a three-part overhaul (Home, then the menu system, then the player overlay) rebuilds Home, the navigation around it, and the screens reached from it: the Library grid (Movies, TV Shows, Collections), Search and Live TV (On Now and the EPG guide). Scope was set by the owner's Part 1 addendum on 2026-12-06. Music is deferred to the phase that designs the native player.

The target feel is **speed of stock plus polish of flagship**:

- Instant, zero-stutter D-pad focus (under 100 ms to visible response) and 60 fps scrolling on a Fire TV Stick.
- Home-cinema presentation: full-bleed fanart, clearlogos, codec pills.
- Built-in polish. It should look right out of the box, without themes, CSS or server plugins.

Astra's edge over Moonfin, which is a WebGL web wrapper, is feeling like a first-party OS app. When a choice trades flashy against snappy, snappy wins.

### Reference apps

- **Moonfin:** borrow the full-bleed fanart, clearlogos, pills and cinema look. Reject:
  - the 65%-height rotating hero that pushes Continue Watching below the fold;
  - inconsistent type and spacing;
  - heavy multi-layer rendering.
- **Wholphin:** borrow:
  - launch straight onto a playable Continue Watching card;
  - a Plex-style collapsible left rail;
  - Continue Watching and Next Up merged into one row;
  - anti-spoiler blur.
- **Dune:** borrow the backdrop that follows focus, clean hierarchy, legible contrast, high-visibility pills, and row customisation.
- **Official Jellyfin Android TV:** avoid cramped top-only navigation, libraries buried behind Back presses, split Resume and Next Up rows, and raw text where a clearlogo belongs.

## 2. Goals, non-goals, anti-goals

**Goals**

- On launch, Row 1 card 1 holds focus. One press of Select plays it.
- A collapsible left rail is the default navigation, with a top bar as an option. Libraries are one D-pad Left away.
- A dynamic context stage in the top 45% follows the focused card:
  - backdrop crossfade, 220 ms, with a 120 ms debounce;
  - clearlogo or title;
  - episode subtitle;
  - metadata and technical pills;
  - synopsis.
- A merged Continue Watching and Next Up row, then the configurable rows.
- Six appearance settings (section 7), persisted locally.
- The Library grid handles 5,000+ item libraries at 60 fps:
  - sort, filter and view are one press away, with no multi-level menus;
  - an A–Z jump rail when sorted by title.
- Search shows live results in categorised rows while you type, with no modal keyboard covering them.
- Live TV has On Now cards and an EPG guide with a preview of the focused programme. Selecting a programme that's on now tunes to it; selecting a future one offers recording.
- A built-in but **inactive** stage notice layer (section 5.7), ready for later use without reworking the screen.
- Lower memory and fewer JavaScript re-renders per key press than today's Home.

**Non-goals for Part 1**

- Redesigning Music. Music and Playlists keep their current screens and stay in the rail, because they already work with today's playback. Music is redesigned with the native player phase.

- Redesigning the detail page, the player overlay or the Settings menu. Parts 2 and 3 cover those. Part 1 only adds its new settings as rows in the existing Settings pages.
- Changing playback, Tailscale or sign-in behaviour.

**Anti-goals**: it counts as a failure even if it works when any of these happen:

- A hero banner pushes Row 1 below the fold or steals launch focus.
- Focus lags, or the stage visibly stutters, when holding the D-pad on a Fire TV Stick.
- VoiceView can no longer read the rail or the cards.
- The look depends on the user picking the right theme.

## 3. Constraints

- **Stack:** Vega OS 2.x, React Native 0.83, Hermes, SDK 2.0.15159. No WebViews.
- **Units:** layout is in dp, and on Vega TVs 1 dp is 2 physical pixels at 1080p. The screen is **960 × 540 dp**. Every pixel figure in the original spec is a 1080p pixel and is **halved** here. For example, the 48/32 px safe zone becomes 24/16 dp.
- **Approved new dependencies (2026-12-06):**
  - `@amazon-devices/vega-carousel` ~1.0.1;
  - `@shopify/flash-list` ~2.1.0. This is the upstream package; Amazon's notes say not to use their copy on 0.83.
  - Adding Astra's own C++ UI component package to the build.

  Anything else needs asking first.
- **Native UI:** C++ views use the Vega UI toolkit through `IViewManager`, the pattern in Amazon's `vega-native-component-sample` (Nov 2026). The toolkit (`com.amazon.kepler.uitoolkit`) provides:
  - image views with a loader and cache;
  - blur, colour and drop-shadow image filters;
  - linear and radial gradient shaders;
  - runtime shaders compiled from source;
  - drawable, opacity, transform and clip layers;
  - SVG paths;
  - a native animator with interpolators;
  - a focus manager;
  - an accessibility service.

  There are no raw OpenGL ES or Vulkan headers, so all GPU work goes through the toolkit.
- **Repo:** AmbientFlare/astra-tv is public. No private addresses, titles or account names may appear in code, tests, fixtures or screenshots committed to it.

## 4. Approaches considered

| | Approach | Trade-off | Verdict |
|---|---|---|---|
| A | React Native only: core 0.83 styles (`boxShadow`, `outline`, gradient `backgroundImage`), native-driver `Animated`, the carousel and FlashList | Least code. The rail's width animation forces a layout on every frame. Blur and gradients are limited to what Vega's RN renderer supports. The stage re-renders through JavaScript on every focus change. | Rejected |
| **B** | **Hybrid. C++ draws everything that is display-heavy or animates its geometry: the stage, the card artwork and the rail. React Native keeps the rows, focus between cards, data and settings.** | More code: a C++ package plus its JavaScript wrappers. Focus crosses the C++/RN boundary in one place only, at the rail's edge. | **Chosen** (the owner: "I'm letting you drive") |
| C | All of Home drawn in C++ | Highest ceiling, but it is a rewrite. It loses the TV's own focus handling, and VoiceView would have to be rebuilt by hand. It saves little RAM, because the other screens keep the React Native runtime loaded anyway. It recreates the detached feel of Moonfin's canvas. | Rejected |

The owner was open to a full rewrite if it were faster and lighter. C was rejected on those same grounds: most of Home's JavaScript cost today is re-rendering on focus, and B removes that without a rewrite.

## 5. Architecture

### 5.1 Screen layout (left rail mode, Dynamic Stage)

```
 0 ┌──┬─────────────────────────────────────────────────────────────┐
   │◉ │  [CLEARLOGO / Title]                          fanart ░░░░░░ │  Zone 1
   │⌂ │  S02 • E04 — "Episode Title"                     ░░░░░░░░░░ │  stage
   │⌕ │  2026  TV-MA  48m  ★ 8.4   [4K] [DV] [Atmos]       ░░░░░░░░ │  0–243 dp
   │▤ │  Synopsis, up to three lines …                              │
   │▦ │                                                              │
243├──┤ Continue Watching                                            │  Zone 2
   │📺│ ┌──────┐ ┌──────┐ ┌──────┐ ┌──────┐ ┌──────┐ ┌──────┐        │  rows
   │♪ │ │S02E04│ │      │ │      │ │      │ │      │ │      │        │
   │  │ └▬▬▬───┘ └──────┘ └──────┘ └──────┘ └──────┘ └──────┘        │
   │  │  Title · S02E04 • 24m left                                   │
   │● │ Recently Added Movies                                        │
   │⚙ │ ┌──┐┌──┐┌──┐┌──┐┌──┐┌──┐┌──┐┌──┐┌──┐┌──┐                   │
540└──┴─────────────────────────────────────────────────────────────┘
  rail: a floating panel, 56 dp collapsed / 220 dp expanded, which overlays the content
```

The safe zone is applied at the root: 24 dp left and right, 16 dp top and bottom. The rail sits inside it.

### 5.2 Components

**Package `packages/astra-home-native` (new, C++).** It is autolinked like `@astra/user-engagement`, with `components: [...]` in its `react-native.config.js`. The prebuilt `.so` is committed under `dist/` in the same way. Each component has a typed TypeScript wrapper and a spec file.

1. **`<AstraStage>`** is display-only and never focusable. It draws Zone 1 in one native view:
   - Two image layers crossfade with the native animator: 220 ms, ease-out.
   - New content waits **120 ms** after the last prop change before any image request goes out. That makes holding the D-pad costless.
   - A single gradient shader layer forms the scrim. It is transparent in the upper right and fades to the base background (`#0B0D12`) along the bottom edge and across the left 55%. That is one draw call, with no stacked semi-transparent views.
   - The metadata block takes at most 55% of the width:
     - clearlogo, at most 36 dp tall, left-aligned, sized to fit;
     - or a title fallback at 14–16 dp, bold, two lines at most;
     - the episode subtitle at 9 dp in the accent colour;
     - the pill row;
     - the synopsis at 8–9 dp in `#9CA3AF`, three lines at most.

     All of it is laid out with the toolkit's text layout, so a focus change is one prop update rather than an RN subtree reconcile.
   - Spoiler masking: in `blur_thumbs` mode the backdrop always uses the series fanart for unplayed Next Up episodes. In `blur_thumbs_and_hide_synopsis` mode the synopsis is replaced with the localised "Episode description hidden to prevent spoilers."
   - Props:
     - `item` (title, logo URL, subtitle, year, rating, runtime, community rating, badges, synopsis, spoiler flag);
     - `backdropUrl`;
     - `prefetchUrls` (the next 2 cards in each direction);
     - `variant` (`dynamic` | `compact` | `featured`);
     - `accent`.
   - Events: `fullyDrawn`, emitted on the first backdrop, which feeds the launch KPI marker.
   - It publishes a polite live-region label so VoiceView can read the focused item's details on demand. It does not announce every focus move, because the card already does that.

2. **`<AstraCardArt>`** is the artwork inside each card, and display-only. It draws:
   - the image, with corner radius 4 dp;
   - the bottom progress bar: 2 dp track, accent fill over a translucent dark track;
   - the top-left `S02E04` pill (7 dp bold on `#0B0D12CC`) or the top-right unwatched-count or 4K pill;
   - the spoiler blur, using the toolkit's blur image filter on the image layer only;
   - the focus treatment, driven by a `focused` prop:
     - scale to 1.06 over 150 ms with the native animator;
     - a 1 dp outline at 1.5 dp offset in the accent colour, or white;
     - a soft drop shadow.

   Requests are sized to the card: Jellyfin `fillWidth` and `fillHeight` at 2× the dp size, `quality=80`. Full-size posters are never decoded.

3. **`<AstraRail>`** is the left rail, a **focusable** native view. It owns:
   - **Shape (revised 2026-12-06 after the owner viewed it on a 30-inch TV from 7 ft):** a self-contained rounded panel (18 dp radius, 1 dp hairline border) that floats 8 dp in from the safe zone, is sized to its items and centred vertically. A hairline divides the main and bottom groups. Rows are 40 dp, shrinking to no less than 30 dp only when the items cannot fit. Icons are 24 dp, labels 16 dp. The bottom group is pinned to the panel's foot; when the items cannot fit, only the main group scrolls, and a row that would be cut off is not drawn. The view is 228 dp wide (`RAIL_EXPANDED`), and the content leaves 64 dp (`RAIL_COLLAPSED`) for it.
   - **Collapsed state:** 56 dp wide, monochrome icons only.
   - **Expanding:** it opens to 220 dp when focus enters. The expansion is a clip and translate animation of about 180 ms on the native animator. The panel **overlays** the rows, with a background panel and a scrim over the content, so nothing re-lays-out.
   - **Up and Down inside the rail:** handled natively, with its own focus highlight. JavaScript is not involved.
   - **Select:** emits `onSelect(id)` and collapses.
   - **Right or Back:** emits `onExit` and collapses. React Native then returns focus to the remembered card.
   - **Item order:**
     1. the profile (avatar and name; Select opens the profile switcher);
     2. Home;
     3. Search;
     4. the libraries, in the user's order, minus hidden ones;
     5. Live TV, if available;
     6. Music and Playlists, if music is on;
     7. bottom group: the Tailscale status dot and Settings.

     The Tailscale status dot is green for running, amber for connecting or not running, and hidden when Tailscale is off. Expanded, it shows "Connected" and similar labels. It can be focused and opens the Tailscale settings page.
   - **Icons:** drawn from SVG path data bundled in the package. The set is ISC- or MIT-licensed, for example Lucide, with its licence added to `THIRD_PARTY_LICENSES.md`.
   - **Accessibility:** it publishes a label and button role for each item through the accessibility service, as Amazon's sample does.
   - **Props:** `items[]` (id, label, icon, badge), `activeId`, `status`, `profile`, `accent`, `expandedWidth`.
   - **Events:** `onSelect`, `onExit`, `onExpandedChange`.

**React Native side**

4. **`<AstraGuideGrid>`** is the EPG timeline grid in C++, and like the rail it is **one focusable view**. React Native's lists are one-dimensional, but a guide is a two-dimensional grid of cells sized by programme duration, so this is the piece C++ suits best.
   - It draws only the visible channel rows and time window, using the toolkit's text layout and drawable layers:
     - the sticky channel column, 90 dp wide, with channel number, logo and name;
     - 30-minute time headers;
     - an accent "now" line;
     - programme cells with 0.5 dp borders, text at least 9 dp, and a highlight on the focused cell.
   - Moving between cells is handled natively. Up and Down keep the time position; Left and Right go to the neighbouring programme. When focus nears the edge of the loaded window, it emits `onNeedRange(channelStart, channelEnd, timeStart, timeEnd)`.
   - JavaScript pages programme data in through the existing `getGuidePrograms` call and passes it as a prop.
   - Events: `onFocusProgram(id)` feeds the preview strip, and `onSelectProgram(id)` triggers a tune or a record.
   - Up from the top row emits `onExit('up')` so focus can return to the sub-tabs.
   - It publishes each focused cell (channel, title, time) to VoiceView.

5. **`AppShell`** wraps the routes that carry primary navigation: `home`, `library`, `search`, `liveTv` and `music`. Music is in the shell for the rail only; its screen content is unchanged.
   - It renders the rail (left-rail mode) or `<TopBar>` (top-bar mode), plus the safe-zone padding.
   - It routes `onSelect` through the existing `navigation/index.tsx` stack. Selecting an item resets the stack to that destination, the same as the current `reset` helper.
   - The detail, player and settings routes keep their own layouts. Parts 2 and 3 cover them.
6. **`<TopBar>`** is plain React Native, with no width animation, so it doesn't need C++. It is 28 dp tall:
   - the Astra mark on the left;
   - pill tabs in the centre (Home, Search, libraries);
   - Tailscale and Settings icons on the right.

   Up from Row 1 enters the bar, and Down returns to Row 1 card 1. The stage moves down 28 dp in this mode.
7. **`HomeScreen` (rewritten).**
   - A vertical `FlashList` of rows, each with a fixed height by row type. Each row is a `vega-carousel` of cards.
   - **Fixed-stage scroll:** when focus moves to another row, the list scrolls with `scrollToIndex(index, viewOffset)` so the focused row's top sits on the 243 dp anchor line. Zone 1 stays put.
   - The focused item is held in a ref plus one small state slice that only `<AstraStage>` reads. A focus change re-renders the stage wrapper and the two cards whose `focused` flag changed, and nothing else. All row and card components are memoised.
   - Launch focus goes to Row 1 card 1. If Row 1 is empty, it goes to the first card of the first non-empty row. If there are no rows at all, it goes to the rail.
   - Card footers are plain React Native `Text` and never change with focus:
     - landscape cards show the title at 8 dp semibold, plus a muted subtitle such as "S02E04 • 24m left";
     - posters show the title at 8 dp plus the year at 7 dp in `#9CA3AF`.

### 5.3 Rows

| # | Row | Shape | Source |
|---|---|---|---|
| 1 | Continue Watching & Next Up | 16:9, 176 × 99 dp, 8 dp gutter | merged, see below |
| – | On Now | existing live TV channel cards | only when live TV exists and the row is enabled |
| 2 | Recently Added Movies | 2:3, 100 × 150 dp | `getLatestItems` |
| 3 | Recently Added TV Shows | 2:3 | `getLatestItems` |
| 4… | Pinned collections and playlists | 2:3 | one row per pin |
| … | Favorites | 2:3 | hidden when empty |
| … | Other libraries' latest rows | 2:3 | existing `selectExtraLibraryRows` |

**Row 1 merge:**

1. Request `Items/Resume` and `Shows/NextUp`, with `Fields` including `Overview`, `MediaStreams` and the image tags (`Logo`, `ParentLogoImageTag`, backdrop tags).
2. Take the Resume items in `LastPlayedDate` order, newest first.
3. Append the Next Up items, dropping any episode whose `SeriesId` already appears in Resume and any duplicate item id.
4. Cap the row at 24 items.

Today's separate rows and their `homeSections` toggles fold into this row.

**At launch:** Row 1 and the first poster row are fully on screen. The second poster row's labels may peek below the fold.

**Badges** come from the item's media streams:

- **4K:** video width ≥ 3800.
- **DV / HDR10 / HDR10+ / HLG:** from `VideoRangeType`.
- **Atmos:** an audio `Profile` or title containing Atmos.
- **TrueHD / DTS-HD:** from the audio codec.

Badges show when `showTechnicalBadges` is on. If adding `MediaStreams` to the row queries makes them measurably slower on the stick, the builder may instead fetch streams for the focused item only, debounced with the stage and cached by id.

### 5.4 Library grid (Movies, TV Shows, Collections)

```
┌──┬──────────────────────────────────────────────────────────────┐
│  │ Movies • 1,420        [Sort: Date Added ▾] [Filter] [View: Posters] [⌕] │
│▤ │ ┌──┐┌──┐┌──┐┌──┐┌──┐┌──┐┌──┐┌──┐┌──┐┌──┐                    # │
│  │ └──┘└──┘└──┘└──┘└──┘└──┘└──┘└──┘└──┘└──┘                    A │
│  │ ┌──┐┌──┐┌──┐ …                                               B │
│  │ Title · 2019 · 2h 14m   [4K] [DV] [Atmos]      ← info strip  … │
└──┴──────────────────────────────────────────────────────────────┘
```

- **Control strip:** a single row above the grid.
  - **Left:** the library title and an item-count badge.
  - **Right:** focusable pills:
    - **Sort** opens a compact popover: Title A–Z, Date Added, Release Date, Community Rating, Random. This adds Random to today's options. The sort direction toggles when the active option is selected again.
    - **Filter** opens a popover of toggles: Unwatched only, 4K / HDR, Favorites and Genre, which opens a list. These are today's filters plus 4K/HDR. The server side uses Jellyfin's `Is4K` flag; HDR uses the server's video range filter if it has one, otherwise it is applied to the loaded page and the builder notes it.
    - **View** toggles 2:3 posters (the default) and 16:9 backdrop cards.
    - **⌕** keeps today's search-within-library. *My call: it exists today and removing it would be a regression.*

  Choices persist per library, as today's restore state does.
- **Grid:** `FlashList` with `numColumns`, using the same card component as Home (`<AstraCardArt>` with the 1.06 focus scale and outline) and an 8 dp gutter. It pages 100 items at a time, as today.
- **Focus info strip:** a bottom strip showing the full title, year, runtime and codec pills for the focused card. It reuses `<AstraStage variant="strip">`, so the pills look the same everywhere. *My call: on by default. The spec marked it optional, but it replaces the clutter of labels under every poster.*
- **A–Z jump rail:** shown only when sorted by Title A–Z.
  - It is a slim column (`#`, A–Z) along the right safe margin.
  - Right from the rightmost column focuses the letter of the current position. Up and Down scroll the grid to that letter immediately, and Left returns to the grid on the first item of that letter.
  - Offsets come from the server: a `NameLessThan=<letter>` query with `Limit=0` returns the index of the first item for that letter as its total count. The rail fetches and caches all 27 offsets once per sort or filter.
  - It is plain React Native, since it is a simple column.

### 5.5 Search

```
┌──┬──────────────────────────────────────────────────────────────┐
│  │ ⌕ star wa▌                                                     │
│⌕ │ A B C D … Z 0 1 … 9 ␣ ⌫ Clear 🎤                               │
│  │ Movies    ┌──┐┌──┐┌──┐                                         │
│  │ TV Shows  ┌──┐┌──┐                                             │
│  │ Episodes  ┌────┐┌────┐                                        │
│  │ People    ◯ ◯ ◯ ◯                                             │
│  │ Channels  ┌────┐                                              │
└──┴──────────────────────────────────────────────────────────────┘
```

- **Input:** the query line at the top, with one horizontal character bar under it: A–Z, 0–9, Space, Backspace, Clear, and a key that opens the system or voice keyboard (today's `TVTextInput`).
  - The bar is about 40 keys at roughly 21 dp each, so it fits without scrolling.
  - Typing on either keyboard updates the same query, and results show under the bar the whole time.
- **Live query:** debounced **250 ms**, down from today's 350. Stale responses are dropped.
- **Result rows**, with empty categories hidden:
  1. Movies (2:3);
  2. TV Shows (2:3);
  3. Episodes (16:9 with an `S02E04` pill);
  4. People (circular avatars; Select opens the existing person screen);
  5. Live TV Channels (only when the server has live TV; Select tunes).

  Today's single search call covers Movie, Series and Episode. People and channels are added as parallel queries.
- **Keys:** Down from the character bar enters the first result row, and Up from the first row returns to the bar. Launch focus is on the bar's "A".

### 5.6 Live TV

- **Rail entry:** Live TV appears only when the server reports at least one channel.
- **Tabs:** On Now (the default), Guide, and Recordings.
  - *My call: keep Recordings as a third tab, because the screen has it today and the addendum didn't mention removing it.*
  - Today's category filter pills stay, on the same strip, to the right of the tabs.
- **On Now:**
  - A virtualised grid of 16:9 cards using `<AstraCardArt>`:
    - the programme image, falling back to the channel logo;
    - a channel number and logo badge at the top left;
    - a live progress bar, 2 dp, in the accent colour.
  - The footer shows the title (8 dp bold) and "Ends 9:30 PM".
  - Favourite channels come first, then channel number order.
- **Guide:**
  - The top preview strip, about 22% of the height (≈119 dp), shows:
    - the title;
    - the airing time;
    - a `LIVE` or `NEW` pill;
    - a two-line synopsis.

    It updates from `onFocusProgram` with the same 120 ms debounce as the stage.
  - Below it is `<AstraGuideGrid>`, about 78% of the height.
  - Selecting a programme that's on now tunes through the existing `onPlayChannel`. Selecting a future one opens the existing `RecordPanel` (Record / Series Record), restyled to match.

### 5.7 Stage notice layer (framework only, ships inactive)

`<AstraStage>` reserves an optional notice layer for future use. Part 1 builds the slot and its rules but shows nothing.

- It is drawn inside the stage as its own layer: along the top of the stage, at most ≈60 dp tall, fading in and out over 220 ms. The details block below stays visible.
- It never takes focus. D-pad navigation works normally while it is visible.
- It appears at most once per app launch, on the first focus move after Home loads, and hides itself after a configured duration (`NOTICE_VISIBLE_MS`). Leaving Home while it shows counts as shown.
- Content comes from a provider: `getNotice(): Promise<NoticeContent | null>`, where `NoticeContent` is `{id, title, body?, imageUrl?, a11yLabel}`. Part 1 ships a provider that returns `null` and `NOTICE_ENABLED = false` in `src/config/app.ts`; with either off nothing is fetched, drawn or timed. Content not ready by the first focus move is skipped for that launch.
- A provider request carries nothing about the user, the server or the library.
- VoiceView announces it once, politely, with `a11yLabel`.
- `onNoticeShown(id)` and `onNoticeHidden(id)` callbacks exist as no-ops.
- Logic lives in a `useStageNotice` hook (trigger, in-memory once-per-launch flag, timer) so it is testable without the native view. `<AstraStage>` takes a `notice` prop and only draws it.

## 6. Focus and keys

| Where | Key | Result |
|---|---|---|
| Row card, column 1 | Left | The rail takes focus and expands |
| Rail | Up / Down | Moves between rail items, natively |
| Rail | Select | Navigates; the rail collapses |
| Rail | Right / Back | The rail collapses; focus returns to the remembered card |
| Row card | Up / Down | Previous or next row, landing on the remembered column or the nearest one; the list re-anchors |
| Row 1 | Up | Top bar (top-bar mode); nothing in rail mode |
| Home, rail collapsed | Back | Existing behaviour: if focus is below Row 1, jump to Row 1 card 1; otherwise the existing exit prompt |
| Row 1 card | Select | **Plays immediately** through the existing `playItem` (SyncPlay-aware), resuming at the saved position. Today this opens the detail page, so this is a deliberate change the spec asks for. |
| Row 1 card | Menu, or long-press Select | Opens the detail page (existing `openItem`). *Builder's call, flagged for the owner.* |
| Any other card | Select | Existing `openItem`, which opens the detail page |

React Native's `TVFocusGuideView` handles the boundary between the rail and the content. The rail is one focus target with `autoFocus`-style entry, and the content keeps `nextFocusLeft` pointing at it from column 1 only.

## 7. Settings

These are added to `UserPreferences` and persisted through the existing storage service. They appear as new rows on the existing Settings → Customization page under an "Appearance" heading. Part 2 restyles that page.

| Key | Values | Default |
|---|---|---|
| `navigationLayout` | `left_rail` / `top_bar` | `left_rail` |
| `startupScreen` | `home` / a library id | `home` |
| `homeHeaderStyle` | `dynamic_stage` / `compact` / `featured_hero` | `dynamic_stage` |
| `spoilerProtection` | `off` / `blur_thumbs` / `blur_thumbs_and_hide_synopsis` | `off` |
| `showTechnicalBadges` | boolean | `true` |
| `accentColor` | `jellyfin_blue` `#00A4DC` / `astra_violet` `#7B61FF` / `emerald` / `amber` | `astra_violet` |

- **Header styles:**
  - **`compact`** collapses Zone 1 to a 32 dp bar with the focused row's title, a clock and the Tailscale badge. The rows start right under it.
  - **`featured_hero`** is the same stage at 60% height, with no auto-rotation, and launch focus still on Row 1. It is the cinema look without the hero trap.
- **Startup screen:** if `startupScreen` is a library id that no longer exists, Home opens instead.
- **Accent vs. themes:** `accentColor` sets the accent and focus colours on top of the existing background themes (midnight, black, ember). Themes keep backgrounds and surfaces only, so ember's amber accent becomes the user's to choose.
- **Migrations, run once:**
  - `focusedBackdropEnabled: false` becomes `homeHeaderStyle: 'compact'`;
  - `homeSections.continueWatching` and `homeSections.nextUp` both false hides Row 1;
  - `latestMovies`, `latestShows` and `onNow` carry over as row visibility.
- **Home Rows page:** a "Home rows" row opens a list page where the user can show, hide and move rows (Select toggles, Left and Right move) and pin or unpin collections and playlists from a list fetched from the server. Library order and visibility in the rail use the same kind of page.

## 8. Memory and performance budgets

These are measured on the test Fire TV Stick with a release build:

- **Library:** holding Down through a 5,000-item library sorted by title, and jumping with the A–Z rail, drops no frames.
- **Guide:** holding Right and Down in the guide with 100+ channels drops no frames.
- **Key-to-visible-focus:** under 100 ms (Vega KPI tool, key latency).
- **Scrolling:** no dropped frames while holding Right across a 24-card row, or Down through all rows. Measured with a Perfetto trace.
- **Launch:** time to fully drawn (first backdrop plus Row 1) no worse than today's Home.
- **Memory:**
  - The stage keeps at most 2 decoded backdrops. They are requested at `maxWidth=1280`, `quality=80` and drawn scaled.
  - The image cache is bounded by the toolkit's cache.
  - The app's PSS on Home after scrolling every row, in Stats for Nerds or `vega device` memory tools, should be no higher than today's Home. Record before and after numbers in the PR.

## 9. Testing

- **Jest:**
  - the Row 1 merge and dedupe;
  - badge derivation;
  - preference defaults and migrations;
  - the rail item list (gating for Live TV, Music, Tailscale and hidden libraries);
  - the focus-target helpers;
  - A–Z offset calculation;
  - `useStageNotice`:
    - nothing shown when disabled or when the provider returns null;
    - shown on the first focus move only;
    - hidden at `NOTICE_VISIBLE_MS`;
    - never shown twice in one launch;
    - counted as shown when the user leaves Home early;
    - a slow provider is skipped;
  - search result grouping and stale-response dropping;
  - On Now ordering;
  - guide range paging;
  - TypeScript wrappers for the native components, with the native side mocked.
- **On stick:** `npm run test:stick` must pass on the test stick.
  - Update the Home navigation in `scripts/stick` and the default `ASTRA_STICK_ITEM_PATH`, now that the library tiles are gone. Libraries are reached through the rail.
  - Add a step that opens and closes the rail, and one that checks launch focus plays Row 1 with a single Select.
- **Manual on the stick:**
  - VoiceView reads rail items and cards;
  - both navigation modes;
  - all three header styles;
  - spoiler modes;
  - accent colours.

  Screenshots are blurred or downscaled with no titles in anything shared.

## 10. Build order

1. Settings schema, migrations and Row 1 merge (pure TypeScript, test-first).
2. `astra-home-native` package scaffold with `<AstraCardArt>`. This is the smallest component, so it proves the build, autolink and on-stick rendering.
3. `<AstraStage>`, including the inactive notice layer and `useStageNotice`.
4. `<AstraRail>` and `AppShell`, then `<TopBar>`.
5. `HomeScreen` rewrite on FlashList and vega-carousel.
6. The Settings rows and the Home Rows page.
7. Library grid: control strip, popovers, info strip, A–Z rail.
8. Search: character bar, categorised rows.
9. Live TV: On Now, then `<AstraGuideGrid>` with the preview strip, then the restyled record panel.
10. Measure against section 8, fix, then open the PR. The merge waits for the owner's yes and a TV test.

## 11. Calls made in this design (for the owner to check)

- Spec pixel values are halved into dp.
- Rows: On Now goes after Row 1, and Live TV, Music, Playlists and the profile go in the rail. Agreed with the owner.
- **Row 1 Select plays immediately.** Menu or long-press Select opens details.
- The expanded rail overlays the content instead of pushing it.
- The top bar is plain React Native.
- `featured_hero` is a taller stage that never rotates and never takes launch focus.
- Accent colour is separate from the themes; themes keep backgrounds only.
- The old Home toggles migrate into the new row settings.
- Library keeps its in-library search pill; the focus info strip is on by default.
- Live TV keeps its Recordings tab and category filters.
- The guide grid is C++.
- Search uses a one-row character bar.
- Music stays in the rail and opens today's screens.
- The stage notice layer ships disabled, with a null provider.

## 12. Left to the builder

- Exact animation curves within the stated durations, and the shadow parameters.
- Whether `vega-carousel` can host the card component cleanly. If its item API fights the `focused` prop or the remembered column, fall back to a horizontal `FlashList` and note it in the PR.
- The internal C++ structure, and whether the stage text uses one text view or several.
- Choosing the concrete icon glyphs within the licensed set.
