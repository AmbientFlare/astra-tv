# Astra 2.0 player overlay (part 4) — design

Part 4 replaces the player's on-screen interface. Playback logic stays as it is.
The new overlay reads one state snapshot (`PlayerUiState`) and sends a small set
of commands (`PlayerCommand`). A pure key dispatcher replaces the switch in the
key handler. Two new display-only C++ views draw the chrome and the seek bar.
React Native draws the buttons, the options sheet, the chapters row and the
prompts.

Branch `design/player-part4`, built on `tvtest/1210` (PR #96, on top of #94 and
#93). Part 1's spec (sections 3 to 5) covers the hybrid C++ and React Native
approach this part follows.

## 1. Scope

In:

- Overlay layers: hidden, peek, controls, options sheet, chapters row.
- A focusable control bar: the seek bar, then a row of buttons.
- A peek strip for seeking while the controls are hidden.
- An options sheet that slides in from the right and uses the settings rail
  pattern.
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

## 2. Behaviour changes (the only ones allowed)

1. Down on the controls only moves focus to the button row. It no longer plays
   the next episode. Next episode is a button.
2. Seeking while the controls are hidden shows the peek strip, not the full
   controls.
3. Play/Pause works while the options sheet is open, and the sheet stays open.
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
export type SheetPane = 'rail' | 'choices';
export type KeyPhase = 'press' | 'repeat' | 'release';
export type UiKey =
  | 'up' | 'down' | 'left' | 'right' | 'select' | 'back' | 'menu'
  | 'playpause' | 'rewind' | 'forward' | 'info' | 'more'
  | 'channel_up' | 'channel_down' | 'other';
export type ButtonId =
  | 'skipBack' | 'playPause' | 'skipForward'
  | 'audioSubs' | 'chapters' | 'next' | 'options';
export type SheetSection = 'audio' | 'subtitles' | 'sleep' | 'stats';
export type StatsLevel = 'off' | 'on' | 'logs';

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
  statsLevel: StatsLevel;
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
  | {type: 'setStats'; level: StatsLevel}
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
  sheetPane: SheetPane;
  sheetSection: SheetSection;   // focus memory for the session
}
```

`SleepTimerChoice` is the existing type from the sleep timer module. Names in
the adapter map are in section 8.

## 4. Key dispatcher

`overlay/dispatch.ts` exports a pure function:

```ts
dispatchKey(o: OverlayState, s: PlayerUiState, key: UiKey, phase: KeyPhase,
            buttons: readonly ButtonId[]): DispatchResult
// DispatchResult = {overlay, commands, handled, restartHideTimer}
```

`handled: false` means a focused native view (a sheet list, the chapters row,
or a prompt's buttons) owns the key, and the handler does nothing more.

The dispatcher works through these rules in order:

1. **Release:** a seek key's release sends `seekStep(dir, 'release')`, which
   ends acceleration. Any other release does nothing. (Rewind and Fast
   forward releases also reach the hold tracker. See section 6.)
2. **Prompts:** these carry over today's rules exactly.
   - `connectionLost`: Back sends `stop`. Every other key is handled: false,
     and the panel's buttons own it.
   - `sleeping`: Back sends `stop`. Select or Play/Pause sends `togglePlay`.
   - `handoff`: Back sends `stop`. Every other key is swallowed.
   - `upNext`: Back sends `declineUpNext`. Menu is swallowed. Other keys are
     handled: false.
   - `credits`: Back or Menu sends `dismissCredits`. Other keys are handled:
     false.
   - `exitConfirm`: Back sends `cancelStop`. Other keys are handled: false.
   - `startupError`: Back sends `stop`. Other keys are handled: false.
   - Seeking is blocked while any prompt shows.
3. **Pending seek** (`seekPreviewSec !== null`):
   - Select sends `commitSeek`, and Back sends `cancelSeek`.
   - Play/Pause sends `commitSeek`, plus `togglePlay` if paused.
   - Left and Right send `seekStep`.
   - Up, Down and Menu are swallowed until the commit.
   - Rewind and Fast forward taps follow rule 6.
4. **Menu or more:** toggles between the options sheet and controls. On open,
   the pane is `rail` and the section is the remembered one.
5. **Play/Pause:** sends `togglePlay` in every layer. Focus and layer stay.
6. **Rewind or Fast forward press**, when not live: sends `transportTap(dir)`.
   From hidden, the layer becomes peek. Repeats are swallowed, because the
   hold tracker owns them. In the options and chapters layers these keys are
   ignored.
7. **Live** (no sheet open): Up or channel_up sends `changeChannel(1)`. Down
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
   - **options:**
     - Back from choices sets the pane to `rail`.
     - Back from the rail closes the sheet to controls, on the seek bar.
     - Every other key is handled: false, and the sheet's native focus owns
       it.
   - **chapters:**
     - Back returns to controls, with the Chapters button focused.
     - Every other key is handled: false.

What each button press does:

| Button | Press |
| --- | --- |
| Play/Pause | Sends `togglePlay`. |
| Skip back / Skip forward | Sends `seekStep(∓1, 'press')`. |
| Audio & Subtitles | Opens the options sheet on the Audio section. |
| Options | Opens the options sheet on the remembered section. |
| Chapters | Switches to the chapters layer. |
| Next | Sends `playNext`. |

`visibleButtons(s)` gives the row in this order: skipBack, playPause,
skipForward, audioSubs, chapters (if there are any), next (if there is a next
title), options. Number keys, page keys and `other` are swallowed. A held
Select arrives as repeats, so Select repeats are swallowed.

Focus on the seek bar and the buttons is **virtual**: the dispatcher owns it
and the views draw it from `OverlayState`. Real focusable buttons would act a
second time on the same key, because every key already reaches
`useTVEventHandler`, and `AstraPressTarget` turns Menu into a long press. The
sheet, the chapters row and the prompts keep native focus, as today's prompts
do.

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

### C++ (packages/astra-home-native, display only, never focusable)

**`AstraPlayerChrome`** draws the top and bottom bands.

- Both bands sit over a stepped-rectangle gradient, the three `scrim` steps
  used today. There is no blur.
- The top band shows the title (14 dp bold), the subtitle (9 dp, secondary)
  and the wall clock at the right. The clock is formatted natively and redrawn
  once a minute.
- Props: `title`, `subtitle`, `showTop`, `showBottom`, `accentColor`, `theme`.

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
- **Hold ring:** drawn beside the target when the `hold` prop is
  `{kind, fillMs, label}`. The fill runs on the native animator, not from
  per-frame JS props.
- Position arrives at most 4 times a second.

### React Native (`src/screens/PlayerScreen/overlay/`)

**`PlayerOverlay`** mounts one layer tree that swaps content, plus a small
prompt layer.

- It owns `OverlayState`, the 5 s hide timer for controls, and the 2 s fade
  for peek.
- The hide timer is pinned while paused, buffering, starting, finished, while
  a seek is pending, or while a prompt shows.
- A seek preview that appears while the layer is hidden switches it to peek.
  This covers voice and Media Controls seeks. Peek returns to hidden 2 s
  after the preview clears.
- When the controls hide, focus resets to the seek bar.

**`ButtonRow`** has its centre group (Skip back, Play/Pause as the largest,
Skip forward) and its right group (Audio & Subtitles, Chapters, Next, Options).

- The skip icons carry the step number (10, 15, 30 or 60).
- The buttons look like the detail pages' `RoundButton`: a 34 dp glass circle
  with a text glyph, the focus fill and ring, and the label under it only
  while focused. They are display-only twins (`PlayerButton`), not
  touchables. No new image files.
- Focus is drawn from `focusIndex`.

**`OptionsSheet`** slides in from the right. It is 38% wide (365 dp) and full
height, over a scrim on that side only.

- **Header:** the title and the `streamInfoLine`.
- **Rail:** Audio, Subtitles, Sleep timer and Stats for Nerds. Each row shows
  its current value under its name.
- **Choices:** a list for the focused rail row, with a check on the current
  choice. Subtitle choices keep small grey Instant and Reloads tags. One line
  under the list says that a reload restarts the stream from the same spot.
- **Focus:** Right or Select moves into the choices, on the current choice.
  Select applies and keeps focus. Left/Right on the Sleep timer and Stats rows
  step the value in place.
- **Pane reporting:** the sheet reports pane changes through `onPaneChange`,
  and the dispatcher's Back follows them.
- **Reuse:** the rows reuse the `VersionPicker` row look and `tracks.ts`
  helpers, so the sheet matches the Movie and Series pages.
- The bottom band hides while the sheet is open.

**`ChaptersRow`** replaces the button row with `AstraCardArt` cards showing
the name and start time.

- Only the focused card gets an image URL, at display size using `maxWidth`.
- Select sends `seekTo(startSec)` and returns to controls on the seek bar.

**`Prompts`** carry today's prompt rules and buttons with a new look.

- **Skip credits:** a pill at the bottom right. It takes focus and hides after
  8 s.
- **Up next:** a card at the bottom right with one small still, the title, a
  progress line that drains during the countdown, and Play now and Cancel.
- **Stop?:** a small centred card.
- **Startup, error, connection lost and sleeping:** the panels keep their
  content and get the new look.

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
| setStats | the existing stats and traces state setters, and `writePlaybackPreferences` for stats |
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
and with the new one, opening the controls, the sheet and the chapters row,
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
- Views: wrapper props for the two C++ components through the Jest mock;
  render tests for `PlayerOverlay` layers, `ButtonRow` focus, `OptionsSheet`
  focus memory and stepping, and `ChaptersRow` loading an image for the
  focused card only.
- Gate before every commit: `npx jest && npx tsc --noEmit`, with no new lint
  errors.
