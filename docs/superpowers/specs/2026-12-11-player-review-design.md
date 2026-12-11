# Player review changes (part 4 follow-on)

Date: 2026-12-11. Owner review of the part 4 player on the TV.

## Why

The owner used the new player on the TV and found the control row thin, two
buttons that open the same panel, no way to keep playing past a film, a
chapters row that looks dead (no pictures, focus hard to see), no way to
lower the bitrate mid-film, and a hold-to-scrub that never gets far. The aim
is a player that does what the big TV players do, plus a few things they
don't (chapter buttons, continuous play for films), while staying consistent
with Home.

## Goals

1. More useful buttons on the main row: chapter back and forward.
2. Audio & Subtitles and Options each open their own panel.
3. Picking an audio or subtitle track keeps the panel open.
4. A Next button whenever there is a next title, for films as well as
   episodes, chosen by where playback started.
5. Chapter cards show pictures, and the focused card is obvious from the
   couch.
6. (Follow-up PR) A Quality button to step the bitrate down mid-title.
7. (Follow-up PR) Holding Left or Right scrubs faster the longer it is
   held, so a 5 to 10 s hold reaches the end of a film.

## Non-goals

- Skip intro (already a separate, later PR).
- User-orderable or hideable buttons (an idea from another player; later,
  with UI styles).
- An episodes list or queue row in the player.

## Anti-goals

- The Menu pop-up's layout and font sizes must not change. Only fonts,
  colours and backgrounds changed in part 4, and that stays.
- No RN-drawn player UI. Everything visible stays in the C++ views.
- Next must never surprise: no random suggestions. If the start point gives
  no clear next title, there is no Next button.

## Constraints

- Part 4's brief puts `loadStream`, `loadVideoSource`,
  `createFreshVideoPlayer` (beyond its one line), `attachPlaybackEvents`,
  the shaka setup, the decoder, `services/videoSeeking` and the 350 ms
  dedupe off-limits. Goals 6 and 7 need two of those (stream restart and
  `services/videoSeeking/acceleration.ts`), so they go in a separate
  follow-up PR that changes them on purpose and gets its own TV test. The
  owner agreed to this split.
- Public repo: no real titles, servers or accounts in code, tests or
  screenshots.
- TV at about 9 ft on a 30 to 36 inch screen: strong focus states.
- Memory on the stick must stay flat (part 4 measured MemAvailable; repeat
  that for the chapter pictures).

## Approaches considered

**Where the two-panel split happens.**
- (Picked) One native options view, fed a subset of columns. Audio &
  Subtitles sends the Audio and Subtitles columns, Options sends Sleep timer
  and Diagnostics, Menu sends all four. The view and its look stay as they
  are.
- Two separate native views. More code, and two places to keep in step.
- Rejected: changing the Menu key to open only one of them. The owner wants
  the pop-up kept as it is.

**How the player learns what comes next.**
- (Picked) A "play context" carried from the browsing page, through the
  detail page, to the player, in the same way the library shuffle already
  carries `shuffleIds`/`shuffleSource`. The player resolves the next title
  from it.
- The player guesses from the item alone (parent collection, genres). It
  can't know the library sort or which genre page the viewer came from.
- Rejected: suggestions (More Like This). Unpredictable; an anti-goal.

**Scope.** (Picked, owner agreed) Goals 1 to 5 in this PR; 6 and 7 in a
follow-up PR. Alternative: lift the off-limits rule and do all of it here.

## Design: this PR (goals 1 to 5)

### Button row

```
 ⏮ Ch   ⏪ 10   ⏯   10 ⏩   Ch ⏭        Audio & Subs   Chapters   Next ▶   Options
```

- Centre group: Previous chapter, Skip back, Play/Pause, Skip forward, Next
  chapter. The two chapter buttons show only when the title has chapters.
- Right group: Audio & Subtitles, Chapters (with chapters), Next (when a
  next title exists), Options. Quality joins in the follow-up PR, between
  Audio & Subtitles and Chapters.
- Previous chapter uses the existing `chapterTarget(…, -1)`: more than 3 s
  into a chapter it restarts that chapter, otherwise it goes to the one
  before. Next chapter uses `chapterTarget(…, 1)`; past the last chapter
  start it does nothing. Both issue the same `seekTo` command the chapters
  row uses, so no seek code changes.
- When Down opens the row, focus lands on Play/Pause, wherever it sits
  after the chapter buttons are added.
- Both new buttons need icons in the native buttons view, drawn in the
  same style as the existing ones.

### Panels

- Audio & Subtitles opens the pop-up with only the Audio and Subtitles
  columns, titled "Audio & Subtitles". Options opens it with Sleep timer and
  Diagnostics, titled "Options". The Menu key opens all four, as today.
- Each column keeps exactly today's width (the four-column width) and font
  sizes. A two-column panel is narrower, not wider-columned. It is centred
  horizontally at today's vertical position. (Builder's call on exact
  anchoring, within that rule.)
- Audio and subtitle rows no longer close the panel: the check mark moves
  straight away and focus stays on the picked row. Back or Menu closes it.
  Picking an audio track that restarts the stream leaves the panel open
  while it reloads.
- Sleep timer rows keep closing the panel (a one-off choice); Diagnostics
  rows already stay open.

### Next: continuous play by start point

The player gets an optional `playContext` route param:

| Started from | Next title |
|---|---|
| A series, season or episode | The next episode (today's logic, unchanged) |
| A collection page | The next film in that collection, in the sort the viewer chose there |
| A genre page | The next title on that genre page, in the order shown |
| A library page | The next title in that library, in the sort and filters the viewer had |
| A Home row | An episode: the next episode. A film in a collection: the next film in the collection. Otherwise no Next. |
| A library shuffle | The shuffle's next title (today's logic, takes precedence) |

- The browsing page builds the context (kind, parent id, sort, filters).
  The detail page passes it on when the viewer presses Play.
- The player resolves the next title with one server query in that order
  (the item after the current one), the same way the next episode is
  looked up today. Watched titles are not skipped: "next" means next in the
  list the viewer saw. (My call.)
- The Next button, the Fast forward 3 s hold and the Up next prompt all use
  this next title. The prompt already says "Up next" for non-episodes.
- Autoplay at the end follows the existing `nextEpisodeAutoplay`
  preference. Its English label changes to cover films too (e.g. "Play the
  next title automatically"); other locales get the same change and need a
  native-speaker check, as in part 4. (My call.)
- At the end of the list there is no Next.
- Lists that mix types (a genre page holds films and shows; some
  libraries hold folders or collections): after a film, Next skips to the
  next playable film in the list; shows, folders and collections are
  passed over. After an episode, Next is always the next episode. (My
  call: playing into a show from a film's genre page would surprise.)
- A page sorted by Random has no Next; Shuffle already covers random
  continuous play. (My call: re-asking the server gives a different
  order, so "next in the order shown" can't be reproduced.)
- A collection page is an ordinary library page with the collection as
  its library, so Next follows the sort the viewer chose there, like any
  library. From a Home row, a film's collection is walked in its default
  order (release date). (My call.)
- A film in more than one collection, started from a Home row, follows the
  smallest one (the franchise set rather than a broad themed set). (My
  call.)

### Chapters row

- Every card on screen loads its picture when the row opens, not only the
  focused one. Pictures off screen are released; at most the visible cards
  plus one each side are held.
- Source: the server's chapter image when the chapter has an image tag.
  Otherwise, the frame at the chapter's start cut from the trickplay sheets
  the seek bar already uses, holding at most two sheets at once.
- First, check why the test title showed no pictures: log whether its
  chapters carry image tags. If they do, the request is broken and that is
  fixed first. The test title is the long chaptered film from part 4's
  stick runs, on the owner's profile (the owner pointed to it). Before each
  stick session, note its resume point and watched state; put both back
  afterwards. The memory run and the follow-up PR's scrub test use the
  same film. (My call, from the owner pointing at that film.)
- The focused card uses the same focus frame as Home's cards (thick white
  frame), not the thin accent outline.
- The owner reported that Right on a chapter card didn't seem to move the
  highlight. Injected keys on the stick moved it (13 to 14) in part 4's
  test. After the stronger frame lands, the owner checks with the physical
  remote. If it still doesn't move, trace `ui.key` on the stick for that
  remote.
- Memory: repeat part 4's MemAvailable run with the chapters row opened
  and scrolled every minute. It must stay flat.

### Where it goes

More commits on PR #97 (`design/player-part4` into `tvtest/1210`), which
is still marked not for merge; its TV test then covers this too. The
follow-up PR for goals 6 and 7 is cut from #97's branch.

## Design: follow-up PR (goals 6 and 7)

### Quality button

- A Quality button opens a one-column panel in the pop-up style: "Auto
  (Settings: N Mbps)" first, then the caps from Settings (120, 80, 40, 20,
  12, 8, 4 Mbps). The current one has the check mark. The hint shows the
  stream's current bitrate.
- Picking a cap restarts the stream at the same position with that
  `maxStreamingBitrate`. A direct-played title becomes a transcode when the
  cap is below its bitrate; the hint says so.
- The cap holds for this player session, including titles that autoplay
  after it, and is not saved to Settings. (My call.)

### Scrub speed

- A tap still moves one step (the viewer's seek step, 10 s by default).
- While held, the scrub speed doubles every second and the 60 s cap goes,
  so a 2 h film's end is reachable in about 8 to 10 s. A target curve:
  about 15 s of film per second at first, about 2 min/s after 3 s, and
  about 30 min/s after 7 s.
- The speed is time-based, not per key repeat, so the stick's key repeat
  rate doesn't change it. Measure that rate and the effect of the 350 ms
  dedupe on the stick before tuning.
- Release ends the scrub as today; the end of the film is a hard stop.

## Left to the builder

- Icon shapes for the chapter buttons.
- Exact pixel anchoring of the narrower panels, within the rules above.
- The server query used to find "the item after this one" for each
  context.
- How the trickplay frame is cropped natively (the seek bar's thumbnail
  code is the model).
