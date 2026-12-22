# Library, detail, search and person pages: redesign

Date: 2026-12-08. Branch: `design/pages`, built on `design/home-part2`.

## Why

The Home redesign set a bar people describe as refined and Apple TV-like.
The library grid, movie page, series page, search and person page still use
the old look: always-visible toolbars, a small poster beside the text, an
on-screen Back button, and screens of 600 to 2,000 lines. This redesign
brings them up to the Home standard and splits them into small files.

Success: every page reads cleanly from about 7 ft on a ~30" TV, no toolbar
is always on screen, and every poster in the app offers the same quick
actions on a long press.

## Goals

- Library grid, movie page, series page, search and person page redesigned
  as below.
- One poster action pop-up, opened by holding Select or pressing Menu on any
  poster (library, Home rows, search, person page).
- Version choice per movie or episode, only when a title has more than one.
- No screen file over ~400 lines; split by responsibility the way
  `src/screens/HomeScreen/` is.

## Non-goals

- Voice search. Vega apps cannot open the microphone; searching through
  Alexa would leave the app. Revisit only if in-app voice input appears.
- Show-wide version choice. Versions are per movie or episode.
- Marking a whole series watched from the pop-up.
- New server features or endpoints.
- User-selectable UI styles (planned separately, later).

## Anti-goals (a failure even if it works)

- Any toolbar or row of filters always on screen.
- A long press that also fires the normal press.
- Losing behaviour the current screens have: sort/filter logic, hidden
  libraries left out of results, "More like this", Watch Together playing for
  the group, series whose seasons the server builds on demand, media sources
  resolved on demand, and episodes borrowing the series poster.
- Media titles, server names or library names hard-coded anywhere.

## Constraints

- Dependencies limited to what is already approved: async-storage,
  vega-carousel ~1.0.1, flash-list ~2.1.0, the local `@astra/home-native`
  package. No gradient, icon or blurhash libraries.
- Style tokens: text #ffffff / #e4ecef / #b8c5cc / #8b97a5; accent #7B61FF;
  star #f5c518; focused pill white with #0b0d10 text; glass panels
  rgba(30,33,40,.80 to .90).
- Merge order: the runtime fix in progress and Home part 2 (PR #94) merge
  before any of this. Each PR here is TV-tested before merge.

## Approaches

**Shipping.** Picked: one PR per page, shared pieces first. Rejected: one
large branch (too much to TV-test at once, hard to back out one page).

**Long-press detection.** Picked: native. Rejected: timing key down/up in
JS (`eventKeyAction`); on build 77 RN's `onLongPress` could not be told apart
from a press, and JS key phases arrive late enough to risk the press firing
too. A native view owns the key events, the same way `AstraRail` arms Select
on key down and fires on release.

**Pages.** Picked: regular RN screens, with flash-list for the library grid.
Rejected: native-drawn pages like the rail (much slower to build and change);
reconsider for a page only if it stutters on the stick.

## Design

### Shared pieces (PR 1)

**`AstraPressTarget` native view** in `packages/astra-home-native`
(`kepler/press/`, spec + wrapper in `src/`), registered in
`ViewManagerFactory`. It is focusable and wraps one poster.
- Select down arms it and notes the time. Releasing before 500 ms emits
  `onPress`. Held to 500 ms, it emits `onLongPress` once (on the repeat or
  a timer, whichever comes first) and swallows the release.
- Menu while focused emits `onLongPress`.
- It emits focus/blur so JS can scale the poster, and passes through every
  other key.

**Poster action pop-up** (`src/components/posterActions/`): a small glass
panel beside the poster. The rest of the page dims and the poster stays
lit. Back closes it.
- Movie or episode: Resume (time left) or Play; Play from beginning (only
  with progress); Mark watched / unwatched; Add to / Remove from Favorites;
  Details; "Play another version…" (only with more than one version).
- Show: "Resume S2 · E5" (next unplayed episode); Favorites; Details.
- Actions use the existing `setPlayed` and favorites calls. The badge, check
  mark and progress update at once without a reload.

**Version picker** (`src/components/versionPicker/`): "Play which
version?" panel. Each row shows the name, resolution, HDR, audio, and size or
length. It passes the chosen media source id to the player's
`loadStream(startTicks, context, mediaSourceId)`. The movie page remembers
the pick per title on this TV (async-storage).

**Round action buttons**: a circle with an icon; its label shows only when
focused.

### Library page (PR 2)

- No title. Posters only, with pills top right: Search (icon), Filter with
  active count ("Filter 3"), Sort with the current sort ("· Name ↑"). Each
  opens a glass panel.
- Backdrop blurred and darkened. Grid of 6 columns, title and year under each
  poster. Focused poster scales to 1.08 with a 1.5 px #7B61FF outline.
- A–Z bar on the right; "3 / 80" count at the bottom centre.
- Filter panel: drill-in rows Watched, Genres (multi-select, any of), Decade,
  Age rating, Quality; switches Favorites only, Has subtitles; Clear all.
- Sort panel: Name, Date added, Release date, Rating, Random; Ascending /
  Descending; Display poster or backdrop.
- TV libraries: corner badge with unplayed episodes; white check mark when
  fully watched.
- Keep the existing sort/filter logic and paging; drop `LibraryInfoPanel`.

### Movie page (PR 3)

- Logo art, or the title in large text. One info line: year, runtime, age
  rating, star rating, "Ends at". Then genres, quality badges (4K, HDR10,
  Atmos, CC), tagline, a 3-line overview, director.
- Wide Resume pill with time left and a progress bar under it (Play when no
  progress). Round buttons: Play from beginning, Mark watched, Favorite,
  Trailer. A Version button only with more than one version.
- Cast & Crew as round photos, then More like this.
- Dropped: the small poster and the on-screen Back button. Watch Together
  unchanged: Play plays for the group when in one.

### Series page (PR 4)

- Logo, one info line (years, seasons, age rating, star rating), genres,
  2-line overview.
- "Resume S2 · E5 / 18 min left" pill. Round buttons: random episode (dice),
  Shuffle, Mark season watched / unwatched (with a confirm dialog), Favorite,
  Trailer.
- Season pills show an unplayed count, or a check mark when fully watched.
- Episode thumbnail row: watched episodes get a check mark and faded
  picture; the one in progress gets a progress bar.
- Focusing an episode swaps the top of the page to that episode: the show's
  logo kept small, "SEASON 2 · EPISODE 6", the episode name, one info line
  (length, air date, star rating, "Ends at"), quality badges and a 3-line
  synopsis. Moving up to the buttons brings back the series description.
  This replaces the separate episode page (Levi, 2026-12-08).
- Select on an episode: one version plays at once; several open the version
  picker. Long press / Menu opens the poster pop-up.
- Cast & Crew follows focus: on an episode it shows that episode's directors
  and writers, then guest stars, then series regulars not already listed; on
  the buttons it shows the series cast. Episode lists already include People,
  so no extra requests.
- Then More like this.
- Keep the on-demand season retry in `loadSeriesChildren`.

### Search page (PR 5)

- Left: search box, then a 6-column letter grid (A–Z, 0–9), Space, ⌫,
  Clear, ⌨ Keyboard (Fire TV keyboard), Done. No mic button.
- Right, before typing: Recent searches (saved per profile on this TV,
  cleared by Clear) and Recently added.
- Right, with results: rows Movies, TV Shows, Episodes, People, Channels,
  then Other, each with a count. Other holds any video that is not a movie,
  show or episode, captioned with its library or length. Today's query asks
  only for `Movie,Series,Episode`; it widens to every video type.
- Hidden libraries stay out. No on-screen Back button.

### Person page (PR 6)

- Large round headshot, or initials when there is no image. Name; born,
  age, birthplace; died when known; biography.
- Their titles in this library as a poster row, with the poster pop-up.
- Fixes: birth date uses `PremiereDate` only (never `DateCreated`); the
  photo is requested only when the person has a primary image tag; when
  the bio and photo are empty, ask the server to refresh that one person
  in the background and fill in when it answers.

## File layout (each screen split like HomeScreen)

Screen folders keep `index.tsx` as a thin composition and move data loading
into `use*.ts` hooks, layout pieces into components, and pure logic into
`.ts` files with tests. `LibraryScreen/index.tsx` (2,007 lines),
`ItemDetailScreen/index.tsx` (823) and `EpisodeDetailScreen/index.tsx` (641)
are broken up this way as each page is redone.

## Calls made in writing this up

Confirmed by Levi:
- Episode "Details" (from the pop-up, Home or search) opens the series page
  with that episode focused. The separate episode page is retired.
- Random episode picks from the whole series; Shuffle plays the series in
  random order.
- Trailer keeps today's behaviour (the first remote trailer, opened outside the app).

Standing unless Levi objects:
- The A–Z bar shows only when sorting by Name.
- No minimum-star-rating filter for now.
- Select on a library or search poster opens its page, as today.

## Left to the builder

- Exact file names inside each screen folder.
- Panel animation timing, within the Home look.
- Which person-refresh call to use, provided it touches one person only.
