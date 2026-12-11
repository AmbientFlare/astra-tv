# Astra 2.0 player overlay (part 4) — design

Part 4 replaces the player's on-screen interface. Playback logic stays as it is.
The new overlay reads one state snapshot (`PlayerUiState`) and sends a small set
of commands (`PlayerCommand`). A pure key dispatcher replaces the switch in the
key handler.

**The whole player interface is drawn in C++, written from scratch** (owner's
decision, 2026-12-11: earlier player UIs built other ways never looked or felt
right). Six display-only native views draw the chrome, the seek bar, the
button row, the Menu pop-up, the chapters row and the prompts. React Native
only mounts and positions them, runs the timers, and builds their text (so
translations stay in TS). Focus everywhere in the player is virtual: the TS
dispatcher owns it and the native views draw it.

Branch `design/player-part4`, built on `tvtest/1210` (PR #96, on top of #94 and
#93). Part 1's spec (sections 3 to 5) covers how native views are built and
registered; this part uses the same package and build.

## 1. Scope

In:

- Overlay layers: hidden, peek, controls, the Menu pop-up, chapters row.
- A focusable control bar: the seek bar, then a row of buttons.
- A peek strip for seeking while the controls are hidden.
- The Menu pop-up (Playback Options), kept exactly as it works today: same
  layout, same four columns, same choices and font sizes. Only its fonts,
  colours and backgrounds change, to match the rest of the app (owner's
  decision). It is redrawn in C++.
- A chapters row of cards, with an image on the focused card only.
- Restyled prompts: Skip credits pill, Up next card, Stop? card, still
  watching, sleeping, connection lost, startup error.
- Rewind and Fast forward: a tap jumps to the previous or next chapter. A 3 s
  hold starts over or plays the next title.

Out (unchanged, or later):

- Loading, shaka, decoder handling, startup retries, the seek controller and
  its acceleration, the 800 ms commit, reloads on long jumps,
  `reloadWithTrack`, the credits window, the countdown, the sleep timer,
  SyncPlay, reporting, telemetry, and the Media Controls registration.
- Skip intro. It goes in a separate PR later, by the owner's decision.
- Declaring Next and Previous for voice, and voice audio and subtitle changes.
  Both come after 2.0.
- Live TV's look. It keeps its channel banner and has no seek bar or buttons.
- Panels that are not player controls stay React Native as they are: the
  Stats for Nerds panel (the stick suite reads it), the paused idle visual,
  external subtitle drawing, and the live channel banner.

## 2. Behaviour changes (the only ones allowed)

1. Down on the controls only moves focus to the button row. It no longer plays
   the next episode. Next episode is a button.
2. Seeking while the controls are hidden shows the peek strip, not the full
   controls.
3. Play/Pause works while the Menu pop-up is open, and the pop-up stays open.
4. Play/Pause during a pending seek applies the seek, and plays if paused.
5. A Rewind or Fast forward tap jumps to the previous or next chapter start
   (section 5). With no chapters, it keeps its one-step seek.
6. Holding Rewind or Fast forward for **3 s** starts over or plays the next
   title (section 6). Repeats during the hold no longer scan faster. Held Left
   and Right still accelerate as today.

## 3. The contract

`src/screens/PlayerScreen/overlay/contract.ts` holds the types both sides use.

```ts
export type Layer = 'hidden' | 'peek' | 'controls' | 'options' | 'chapters';
export type ControlsFocus = 'seekbar' | 'buttons';
export type KeyPhase = 'press' | 'repeat' | 'release';
export type UiKey =
  | 'up' | 'down' | 'left' | 'right' | 'select' | 'back' | 'menu'
  | 'playpause' | 'rewind' | 'forward' | 'info' | 'more'
  | 'channel_up' | 'channel_down' | 'other';
export type ButtonId =
  | 'skipBack' | 'playPause' | 'skipForward'
  | 'audioSubs' | 'chapters' | 'next' | 'options';
export type OptionsColumn = 'audio' | 'subtitles' | 'sleep' | 'diagnostics';

export interface TrackOption {
  index: number;           // the stream index reloadWithTrack takes
  name: string;
  language?: string;
  codec?: string;
  isDefault: boolean;
  reloads: boolean;        // subtitles: true = a pick reloads the stream
}
export interface ChapterInfo { name: string; startSec: number; imageTag?: string }

export type PromptState =
  | {kind: 'none'}
  | {kind: 'credits'}
  | {kind: 'upNext'; secondsLeft: number | null}   // null = confirm, no countdown
  | {kind: 'exitConfirm'}
  | {kind: 'sleeping'}
  | {kind: 'connectionLost'; checking: boolean; stillOffline: boolean}
  | {kind: 'startupError'; message: string}
  | {kind: 'handoff'};                               // next title loading

export interface PlayerUiState {
  positionSec: number; durationSec: number;
  paused: boolean; buffering: boolean; starting: boolean; finished: boolean;
  live: boolean;
  seekPreviewSec: number | null; seekInProgress: boolean;
  scanStep: number | null; seekStepSec: number;
  title: string; subtitle?: string; statusText?: string;
  nextTitle: string | null; nextIsEpisode: boolean;
  audioTracks: TrackOption[]; subtitleTracks: TrackOption[];
  selectedAudioIndex: number | null; selectedSubtitleIndex: number | null;
  chapters: ChapterInfo[];
  prompt: PromptState;
  sleep: {choice: SleepTimerChoice; minutesLeft?: number};
  showStats: boolean; showTraces: boolean;
  streamInfoLine: string;
  isEpisode: boolean;
}

export type PlayerCommand =
  | {type: 'togglePlay'}
  | {type: 'seekStep'; direction: 1 | -1; phase: KeyPhase}
  | {type: 'commitSeek'} | {type: 'cancelSeek'}
  | {type: 'seekTo'; seconds: number}
  | {type: 'transportTap'; direction: 1 | -1}
  | {type: 'selectAudio'; index: number}
  | {type: 'selectSubtitle'; index: number | null}
  | {type: 'setSleep'; choice: SleepTimerChoice}
  | {type: 'toggleStats'} | {type: 'toggleTraces'}
  | {type: 'playNext'} | {type: 'startOver'}
  | {type: 'skipCredits'} | {type: 'dismissCredits'}
  | {type: 'declineUpNext'}
  | {type: 'changeChannel'; direction: 1 | -1}
  | {type: 'askStop'} | {type: 'cancelStop'} | {type: 'stop'}
  | {type: 'retry'};

export interface OverlayState {
  layer: Layer;
  focus: ControlsFocus;
  buttonIndex: number;
  optionsColumn: number;        // index into optionsModel(s).columns
  optionsRow: number;
  chapterIndex: number;
  promptIndex: number;          // focused button in the current prompt
}
```

`SleepTimerChoice` is the existing type from the sleep timer module. Names in
the adapter map are in section 8.

Two pure view models, in `overlay/models.ts`, turn the state into what the
native views draw and what Select does. The dispatcher and the views use the
same functions, so the focus index and the drawn rows can't drift apart:

- `optionsModel(s)`: the Menu pop-up. `{title, streamInfoLine, columns}`.
  Each column is `{id: OptionsColumn, heading, rows, emptyText?, hint?}`, and
  each row is `{label, selected, badge?: {label, tone: 'instant' | 'reload'},
  command, closes}`. The columns, rows, labels, badges and hints are exactly
  today's `PlaybackSettingsOverlay` (Audio, Subtitles with Off first, Sleep
  timer with Off, the minute choices and end of episode/video, Diagnostics
  with Stats for Nerds and Stats with logs). `closes` is true for audio and
  subtitle picks, because the reload closes the pop-up today.
- `promptModel(s)`: the prompt on screen, or null. `{kind, title, body?,
  buttons: [{label, command}], defaultIndex, progress?}`. The copy, the
  buttons, their order and the default button are exactly today's
  (`PlayerPanels.tsx`, `CreditsPrompt`, `EndOfEpisodePrompt`, the exit
  confirm). The stick suite presses Right then Select on "Stop Playback", so
  that order must not change.

## 4. Key dispatcher

`overlay/dispatch.ts` exports a pure function:

```ts
dispatchKey(o: OverlayState, s: PlayerUiState, key: UiKey, phase: KeyPhase,
            buttons: readonly ButtonId[]): DispatchResult
// DispatchResult = {overlay, commands, handled, restartHideTimer}
```

`handled` is false only for keys nothing in the player uses, so the handler
does nothing more. No native view takes focus.

The dispatcher works through these rules in order:

1. **Release:** a seek key's release sends `seekStep(dir, 'release')`, which
   ends acceleration. Any other release does nothing. (Rewind and Fast
   forward releases also reach the hold tracker. See section 6.)
2. **Prompts:** these carry over today's rules exactly.
   - `connectionLost`: Back sends `stop`. Prompt keys (below) work its
     buttons.
   - `sleeping`: Back sends `stop`. Select or Play/Pause sends `togglePlay`.
   - `handoff`: Back sends `stop`. Every other key is swallowed.
   - `upNext`: Back sends `declineUpNext`. Menu is swallowed.
   - `credits`: Back or Menu sends `dismissCredits`.
   - `exitConfirm`: Back sends `cancelStop`.
   - `startupError`: Back sends `stop`.
   - **Prompt keys**, for every prompt with buttons: Left/Right (or Up/Down
     for a vertical prompt) move `promptIndex`, clamped. Select sends that
     button's command. Play/Pause keeps today's rule for each prompt. Other
     keys are swallowed.
   - Seeking is blocked while any prompt shows.
3. **Pending seek** (`seekPreviewSec !== null`):
   - Select sends `commitSeek`, and Back sends `cancelSeek`.
   - Play/Pause sends `commitSeek`, plus `togglePlay` if paused.
   - Left and Right send `seekStep`.
   - Up, Down and Menu are swallowed until the commit.
   - Rewind and Fast forward taps follow rule 6.
4. **Menu or more:** toggles between the Menu pop-up and controls, as today.
   On open, focus is on the Audio column's selected row.
5. **Play/Pause:** sends `togglePlay` in every layer. Focus and layer stay.
6. **Rewind or Fast forward press**, when not live: sends `transportTap(dir)`.
   From hidden, the layer becomes peek. Repeats are swallowed, because the
   hold tracker owns them. In the options and chapters layers these keys are
   ignored.
7. **Live** (no pop-up open): Up or channel_up sends `changeChannel(1)`. Down
   or channel_down sends `changeChannel(-1)`.
8. **By layer:**
   - **hidden or peek:**
     - Left and Right (not live) send `seekStep`, and the layer becomes peek.
     - Back sends `askStop`.
     - Up, Down, Select and info open controls on the seek bar.
     - Any other key is swallowed.
   - **controls, seek bar focused:**
     - Left and Right send `seekStep`.
     - Down moves focus to the buttons, on Play/Pause.
     - Select sends `togglePlay`.
     - Up restarts the hide timer only.
     - Back hides the controls.
   - **controls, buttons focused:**
     - Left and Right move focus. They stop at the ends and don't wrap.
     - Up returns to the seek bar.
     - Select presses the focused button (see the table after this list).
     - Back hides the controls.
   - **options** (the Menu pop-up):
     - Up and Down move `optionsRow` in the column, clamped.
     - Left and Right move `optionsColumn`, clamped. Focus lands on that
       column's selected row, or its first row.
     - Select sends the row's command. If the row `closes`, the layer becomes
       hidden, as the reload does today. Otherwise the pop-up stays.
     - Back closes the pop-up to controls, on the seek bar.
   - **chapters:**
     - Left and Right move `chapterIndex`, clamped.
     - Select sends `seekTo(startSec)` and returns to controls on the seek bar.
     - Back returns to controls, with the Chapters button focused.
     - Opening the row puts focus on the current chapter.

What each button press does:

| Button | Press |
| --- | --- |
| Play/Pause | Sends `togglePlay`. |
| Skip back / Skip forward | Sends `seekStep(∓1, 'press')`. |
| Audio & Subtitles | Opens the Menu pop-up, focus on the Audio column. |
| Options | Opens the Menu pop-up, focus on the Audio column. |
| Chapters | Switches to the chapters layer. |
| Next | Sends `playNext`. |

`visibleButtons(s)` gives the row in this order: skipBack, playPause,
skipForward, audioSubs, chapters (if there are any), next (if there is a next
title), options. Number keys, page keys and `other` are swallowed. A held
Select arrives as repeats, so Select repeats are swallowed.

Focus is **virtual everywhere**: the dispatcher owns it and the native views
draw it from `OverlayState`. Real focusable views would act a second time on
the same key, because every key already reaches `useTVEventHandler`, and
`AstraPressTarget` turns Menu into a long press.

Every time the controls open, focus lands on the seek bar.

## 5. Chapter jumps

`overlay/chapters.ts` exports
`chapterTarget(chapters, fromSec, dir): number | null`. The chapters are
sorted by `startSec`.

- **Forward:** the first chapter start more than 0.5 s after `fromSec`. If
  there is none, it returns `null`.
- **Rewind:** finds the chapter that contains `fromSec`. If `fromSec` is more
  than 3 s past that chapter's start, the target is that start. Otherwise the
  target is the previous chapter's start, or 0 in the first chapter.
- **No chapters:** returns `null`.

The adapter handles `transportTap(dir)` this way:

1. `fromSec` is the pending seek target if there is one, otherwise the
   position.
2. If `chapterTarget` returns a value, the adapter cancels the pending preview
   and calls `seekToSeconds(target)`.
3. If it returns `null`, the adapter calls `requestSkip(undefined, dir)`. That
   is today's one-step seek, which also covers Fast forward in the last
   chapter.

## 6. Rewind and Fast forward hold

`overlay/transportHold.ts` is a small state machine, with time and timers
injected so tests run on a fake clock.

- **Press:** starts a hold for that direction. The tap was already sent by the
  dispatcher, or by Media Controls.
- **Ring:** at 400 ms the tracker shows the ring, `hold = {kind, fillMs:
  2600}`. Fast forward shows `next` ("Next episode", or "Up next" for a
  non-episode). Rewind shows `startOver` ("Start over").
- **Fire:** at 3000 ms it fires once.
  - Fast forward sends `cancelSeek` then `playNext`. If there is no next
    title, it shows "No next episode" for 2 s and sends nothing.
  - Rewind sends `cancelSeek` then `startOver`, which is `seekToSeconds(0)`.
  - Live TV never shows a ring or fires.
- **Repeats:** ignored. A press in the same direction while a hold is running
  is treated as a repeat.
- **Release before 3000 ms:** cancels the hold. The chapter jump stays.
- **Release after firing:** clears the ring.
- **Media Controls:** `handleFastForward` and `handleRewind` call
  `transportTap`. A call that arrives while a hold in that direction is
  already running is dropped, so a held key never chapter-jumps more than
  once.
- **Event source:** the hold is timed from the key's press, repeat and release
  events. That includes the D-pad copies that the seek path skips when Media
  Controls owns seeking.
- **If a remote sends no events:** if the stick shows that a remote delivers
  only the Media Controls command and no key events, the hold can't be
  detected. That remote keeps tap behaviour only.

## 7. Views

Every size below is in dp (960 × 540). The sizing follows the compact page
scale: text about 10 to 11 dp and headings about 13 to 14 dp. Focus is shown
by the accent ring and fill from `theme/focus.ts`, not by size. Motion is
limited to fades and slides of 150 to 200 ms.

### Shared rules for the native views

All six live in `packages/astra-home-native/kepler/player/`. They are display
only: never focusable, no events, props in and pixels out.

- **Fonts:** the same system font and text helper as `AstraStage` and
  `AstraRail`, with the weights Home uses (bold titles, regular body). No
  bundled fonts.
- **Colours and backgrounds:** every colour arrives in one `palette` prop
  that TS builds from the active theme (`overlay/palette.ts`, from
  `theme/colors.ts` and `theme/focus.ts`). Nothing is hard-coded in C++, so the
  player follows the theme exactly like Home and Settings do.
- **Focus look:** the app's focus fill and the 1.5 dp accent ring from
  `theme/focus.ts`, the same as Home's cards and rail. Focus never changes a
  size.
- **Motion:** fades and slides of 150 to 200 ms on the native animator. No
  per-frame JS props, and nothing animates while idle.
- **Icons:** drawn as vector paths, as `rail/Icons.h` does. No image files.

### The six views

**`AstraPlayerChrome`** draws the top and bottom bands.

- Both bands sit over a stepped-rectangle gradient, the three `scrim` steps
  used today. There is no blur.
- The top band shows the title (14 dp bold), the subtitle (9 dp, secondary)
  and the wall clock at the right. The clock is formatted natively and redrawn
  once a minute. The status line ("Buffering", "Paused" and so on) sits under
  the title.
- The hold ring and its label ("Start over", "Next episode", "Up next") and
  the 2 s "No next episode" notice are drawn here, beside the seek bar's
  target. `hold = {kind, fillMs, label} | null`; the fill runs on the native
  animator.
- Props: `title`, `subtitle`, `statusText`, `showTop`, `showBottom`, `hold`,
  `notice`, `palette`.

**`AstraSeekBar`** draws the bar, the time labels and the thumbnail.

- **Bar:** the full track, the played part, and the preview part in the
  accent colour. Chapter ticks sit on the bar.
- **Marker:** a large marker when `focused`, and a small one otherwise.
- **Labels:** elapsed time at the left and "-remaining" at the right. While a
  seek is pending, the target time and step ("+30 s", or "x3" while scanning)
  sit above the marker.
- **Variants:** `full` for the controls layer, and `peek` for a slim strip
  with no labels except the target.
- **Thumbnail:** a trickplay tile above the marker. The `thumb` prop is
  `{url, x, y, w, h, sheetW, sheetH}`, or null. The tile is drawn by the
  toolkit's image loader and clipped to its rectangle. At most two sheets are
  cached. A new URL evicts the older one, and `thumb = null` with
  `releaseImages` drops both.
- Position arrives at most 4 times a second.

**`AstraPlayerButtons`** draws the row under the seek bar.

- A centre group (Skip back, Play/Pause as the largest, Skip forward) and a
  right group (Audio & Subtitles, Chapters, Next, Options).
- Round buttons in the app's control surface, with vector icons. The skip
  icons carry the step number (10, 15, 30 or 60). Play/Pause swaps its icon
  with `paused`.
- The focused button gets the focus fill and ring, and its label shows under
  it. `focusIndex = -1` draws no focus (seek bar focused).
- Props: `buttons: {id, label}[]`, `focusIndex`, `paused`, `seekStepSec`,
  `palette`.

**`AstraPlayerOptions`** is the Menu pop-up, redrawn from today's
`PlaybackSettingsOverlay` with **the same layout and the same font sizes**:

| Part | Today's value, kept |
| --- | --- |
| Panel | absolute, top 22, left 26, right 26, max height 335, padding 12, radius 4 |
| Title "Playback Options" | 14 dp, heaviest weight, 2 dp under |
| Stream info line | 11 dp, 8 dp under |
| Columns | side by side, equal width, 9 dp gap: Audio, Subtitles, Sleep timer, Diagnostics |
| Column heading | 10 dp, heavy, 4 dp under |
| Row | min height 22, radius 4, 4 dp apart, 6 dp side padding |
| Radio | 9 dp circle, 1 dp ring, 4 dp dot when selected, 4.5 dp before the label |
| Row label | 9 dp bold, one line, ellipsis |
| Badge (Instant / Reloads) | 6.5 dp bold, radius 2, padding 3 × 1, right-aligned |
| Hint / empty text | 8 dp, line height 11 (empty text 9 dp) |
| Column scroll | max height 275; the focused row is kept in view |

- **What changes is only the look**, to match Home and Settings: the panel
  background, row surfaces, the selected and focused rows, the heading and
  accent colours, the badge tones and the font weights all come from
  `palette`. The focused row gets the app's focus fill and ring (today it uses
  the RN `FocusableItem` look). The selected row keeps its radio dot.
- The contents come from `optionsModel(s)`; focus is
  `{column, row}` from `OverlayState`.
- Props: `model`, `focusColumn`, `focusRow`, `palette`.
- The Stats for Nerds panel stays hidden while the pop-up is open, as today.

**`AstraPlayerChapters`** replaces the button row with a row of cards.

- Each card shows the chapter name and its start time. Only the focused card
  loads its image (`imageUrl` at display size, via the same loader as
  `AstraCardArt`); the others show a plain surface.
- Props: `chapters: {name, startLabel}[]`, `focusIndex`, `imageUrl`,
  `palette`, `releaseImages`.

**`AstraPlayerPrompt`** draws one prompt at a time from `promptModel(s)`.

- **Skip credits:** a pill at the bottom right. It hides after 8 s.
- **Up next:** a card at the bottom right with the title, a progress line
  that drains over `secondsLeft` on the native animator, and Play now and
  Cancel.
- **Stop?:** a small centred card with today's copy and button order.
- **Still watching, sleeping, connection lost, startup error, handoff:** the
  panels keep their content and get the new look.
- Props: `model`, `focusIndex`, `palette`.

### React Native (`src/screens/PlayerScreen/overlay/`)

**`PlayerOverlay`** draws nothing itself. It mounts the native views for the
current layer (one layer at a time, plus the prompt view), positions them,
and passes props built from `PlayerUiState`, `OverlayState` and the models.

- It owns the 5 s hide timer for controls and the 2 s fade for peek.
- The hide timer is pinned while paused, buffering, starting, finished, while
  a seek is pending, or while a prompt or the Menu pop-up shows.
- A seek preview that appears while the layer is hidden switches it to peek.
  This covers voice and Media Controls seeks. Peek returns to hidden 2 s
  after the preview clears.
- When the controls hide, focus resets to the seek bar.

## 8. Adapter (PlayerScreen)

`overlay/useOverlayAdapter.ts` builds `PlayerUiState` from the state the
screen already holds. `runCommand` maps each command to an existing function:

| Command | Existing function |
| --- | --- |
| togglePlay | `togglePlayPause` |
| seekStep press/repeat | `requestSkip.current(undefined, dir)` |
| seekStep release | `seekAcceleration.current.release(dir)` and `setScanStep(null)` |
| commitSeek / cancelSeek | `seekController.current.commit()` / `.cancelPreview()` |
| seekTo, startOver | `seekToSeconds(seconds)` / `seekToSeconds(0)` |
| transportTap | section 5 |
| selectAudio / selectSubtitle | `reloadWithTrack({audioTrack})` / `reloadWithTrack({subtitleTrack})` with the stream's track object |
| setSleep | `setSleepTimer`, with the existing `sleep.set` trace |
| toggleStats / toggleTraces | today's `onToggleStats` (with `writePlaybackPreferences`) / `onToggleTraces` |
| playNext | `playNextEpisode(nextEpisode)` when a next title and `onPlayNext` exist |
| skipCredits / dismissCredits | `skipCredits(creditsPrompt)` / `dismissCreditsPrompt(creditsPrompt)` |
| declineUpNext | the existing decline path (countdown: `cancelCountdown`, then `setEndPrompt(null)` and the finished status; confirm: `handleBack`) |
| changeChannel | `changeChannel` |
| askStop / cancelStop / stop | `setShowExitConfirm(true/false)` / `handleBack` |
| retry | `retryStartup` or `retryConnection` |

The key handler keeps its front half unchanged:

1. `classifyRemoteKey`.
2. The rule that a transport key arriving as a D-pad copy doesn't seek when
   Media Controls owns seeking. The copy still feeds the hold tracker.
3. The 350 ms dedupe for non-seek keys.

Then it maps the key to a `UiKey` and calls `dispatchKey`. `SeekMediaControlHandler`'s
`handleFastForward` and `handleRewind` call `transportTap`, so a key that
arrives as both a D-pad event and a Media Controls command still seeks once.

The old `ControlsBar`, `PlaybackSettingsOverlay` and the prompt components in
`PlayerPanels.tsx` stop being rendered. Their files are removed once nothing
imports them. `SeekThumbnail`'s tile math moves to a pure
`trickplayTile(info, sec)`, and `AstraSeekBar` draws the tile.

## 9. Memory rules

- One overlay layer is mounted at a time, plus the prompt layer.
- There is no blur, no per-frame shadows, and no colours sampled from the
  video.
- Trickplay info is fetched once. Sheets load on demand, at most two are kept,
  and they are dropped when the controls hide. Requests are debounced while a
  seek is held.
- Chapter images load only for the focused card, at display size.
- Position reaches the overlay at most 4 times a second. Nothing runs per
  frame while hidden.
- On background, the overlay drops its images along with the existing decoder
  release.

**Check:** play the same 1080p HEVC test clip for 10 minutes with the old UI
and with the new one, opening the controls, the Menu pop-up and the chapters row,
and holding Fast forward. Read app VmRSS and system free memory before and
after. The new UI must use equal or less memory. `npm run test:stick` must
pass.

## 10. Tests

- `dispatchKey`: one table test per row of the remote map, plus these:
  - Back during a pending seek cancels it and doesn't ask "Stop?".
  - Down never plays the next title.
  - A Rewind that arrives as both a D-pad copy and a Media Controls call
    seeks once.
  - A held Left ends its acceleration on release.
  - Menu during Up next does nothing.
- `chapterTarget`: forward, rewind more than 3 s and within 3 s into a
  chapter, the first chapter, the last chapter, and no chapters.
- Transport hold, on a fake clock:
  - A tap jumps one chapter.
  - A 3 s hold of Fast forward plays the next title exactly once.
  - A release at 2.5 s plays nothing.
  - A 3 s hold of Rewind seeks to 0.
  - A 3 s hold on a movie with no next title does nothing and shows the
    notice.
  - Live never fires.
  - The ring appears at 400 ms.
- `optionsModel`: today's columns, rows, labels, badges and hints, for an
  episode and a movie, with and without audio tracks. `promptModel`: today's
  copy, buttons, order and default button for every prompt.
- Dispatcher: moving and selecting in the Menu pop-up (column jumps land on
  the selected row; audio and subtitle picks close it; sleep and stats keep it
  open), in the chapters row, and in each prompt.
- Views: wrapper props for the six native components through the Jest mock,
  and `PlayerOverlay` mounting one layer at a time, passing an image URL to
  the focused chapter only.
- Gate before every commit: `npx jest && npx tsc --noEmit`, with no new lint
  errors.
