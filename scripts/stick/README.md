# On-stick playback tests

Jest covers the player's logic. This covers what Jest cannot: a real decoder,
a real server and the real remote, on a Fire TV stick on the bench.

```bash
npm run test:stick                      # test the build already on the stick
npm run test:stick -- --install build/armv7-release/astra_armv7.vpkg
npm run test:stick -- --list
npm run test:stick -- --observe --app-id com.astra.validation.main --count 12 --interval 5
```

`--app-id` overrides the application id for the existing interaction suite and
for observation; it defaults to `com.astra.tv.main`. `--observe` runs a
read-only sampler for one minute by default (12 samples, 5 seconds apart);
`--count` and `--interval` change that schedule. It does not
install, launch, stop, click, or capture app content. It records monotonic and
UTC times, app PID and process state, RSS/PSS/private clean/private dirty
memory, thread count, CPU ticks, and process start ticks from `/proc` into
`tmp/stick-test/observe-<time>.jsonl`. Missing process stats are written as
null; command failures are recorded per sample. The device serial is not stored
in samples or emitted in errors. The command exits unsuccessfully if no sample
has app process stats. Set `ASTRA_STICK` to select a stick, as for the normal
suite. No server or account content is read. The observer can also be run
directly with `python3 scripts/stick/observe.py` and the same `--app-id`,
`--count`, and `--interval` options.

This run is a release gate: no version is submitted until it passes on the
package to be uploaded (section 0 of
[`docs/device-test-checklist-vega-2026.md`](../../docs/device-test-checklist-vega-2026.md)).

A run takes about twenty minutes and stops at the first failure. Screenshots
of every check go to `tmp/stick-test/<time>/`; the one named `FAILED-…` shows
the screen at the moment a step failed.

## What it checks

1. A cold start reaches the Home hero, identified by its More Info pill.
2. Select on the hero opens its film's detail page (Favorite or More Like
   This is on screen), or its grid when the hero is a collection, and Back
   returns to the hero.
3. Left opens the menu. OCR of the left side must find three of Home,
   Search, Favorites, Watch Together and Settings. Down to Libraries (one
   more for each of Genres, Live TV and Music when the menu has them),
   Select folds it out, Down and Select open the first library, whose Sort
   by, Filter or Shuffle button must show. Back returns to Home with the
   menu closed.
4. Music in the menu opens the Music page with its Artists and Albums tabs,
   and Back returns to Home. Skipped when the server has no music library.
5. Down from the hero onto Row 1, then Select on the focused Continue
   Watching card starts playback in one press. On a server without that row,
   On Now can still identify Home for the menu steps; playback checks require
   the test fixture.
6. Menu on the Continue Watching card opens its detail page.
7. Playback starts at the beginning (through Play from Start when the title
   has saved progress), the position advances, and the build on the stick is
   the one in `src/config/app.ts`.
8. Pause holds the position and resume moves on.
9. Seeking forward and back lands where it should and keeps playing.
10. Menu opens Playback Options and Back closes it.
11. Back asks before stopping; Stay keeps playing and Leave returns to the
   detail page.
12. A second session starts straight after the first was torn down.
13. Leaving well into the film makes the detail page offer Resume, and Resume
   picks up where it left off.
14. Home during playback: the same Astra process is still there 20 s later,
   returning to it shows the detail page, and it plays again.

15. Astra ended mid-film: the server is left holding the whole transcode,
    and the next launch of Astra makes it let go.
16. A film left paused until the server's clean-up deletes its transcode
    still carries on when Play is pressed.

Steps 15 and 16 look at the server's disk, so they need the server settings
below and are reported as skipped without them.

After every step it also checks that Astra is still the process the run
started with, so a crash and restart fails the run even if the screen looks
right.

Not covered yet: audio and subtitle switching, the next-episode countdown,
credits prompts, the sleep timer, and Live TV.

A failure is not always Astra's. If the stick's link to the server is slow
the player sits on "Stream loaded" and steps fail with "Playback is not
advancing"; the Bandwidth line in the failure screenshot shows the network
speed the player measured.

If the TV switches itself off mid-run it tells the stick to sleep over HDMI,
and if it wakes or changes input the HDMI link drops for a moment. Either way
the stick ends every app. That looks like Astra crashing. The run checks its
saved log for both and says so.

## What it needs

- The TV on and showing the stick for the whole run, with any auto power-off
  out of the way.

- One stick connected (`vega device list`). With several, set `ASTRA_STICK`
  to a serial.
- Finish onboarding and sign in with the dedicated development test profile.
  A fresh install goes through language, optional Tailscale, server, sign-in,
  playback questions and library visibility before Home. An upgrader keeps
  their existing server and sign-in, then sees the questions and library
  visibility selection with current values preselected. The harness does not
  modify these saved choices.
- Keep at least one playable test title in a visible movie or TV library and
  enable **Settings → Stats for Nerds** for playback checks. Onboarding can
  change which libraries and Home rows appear, so verify the test fixture is
  visible after onboarding; do not assume Continue Watching is the first row.
  This suite plays media and writes resume progress, so do not use a personal
  account.
- Use the English UI labels checked by the current OCR assertions.
- `tesseract` and Python 3 with Pillow on this machine.
- A playable Continue Watching card on Home for the playback-specific checks.
  `ASTRA_STICK_ITEM_PATH` is the remote presses from Row 1 to start it; the
  default, `ENTER`, selects the first card there. Confirm focus and row order
  on the configured Home before running because row visibility and ordering
  can vary by profile. The detail-page checks open that card with Menu.

## Bench connection layout

```text
TV HDMI input  <──  Fire TV Stick
USB power      ───> Stick power connector (bench power supply)
Test host      ───> Configured Vega device bridge ───> Stick
```

The USB lead supplies power; automation controls the stick through the
configured Vega device bridge. Keep the TV on the stick's HDMI input for the
whole run so a display sleep or HDMI disconnect does not end Astra.

For the two transcode steps, which are skipped otherwise:

- `ASTRA_STICK_SERVER`: an ssh host for the media server, reachable without
  a password prompt.
- `ASTRA_STICK_TRANSCODES`: the server's transcode folder on that host.
- `ASTRA_STICK_SWEEP`: a command on that host that deletes transcodes idle
  for a minute. It is run while the test film is paused, and it will also
  delete the transcode of anyone else who has been paused that long; their
  playback carries on the same way.
- A server that transcodes the test title and finishes well ahead of
  playback (throttling off). The steps skip themselves otherwise.

The title is played for a few minutes and left about ten minutes in, so the
server will show it as in progress for the signed-in user.

## How it works

`stick.py` drives the stick through the Vega CLI: `inputd-cli` for remote
presses, `gwsi-tool-screenshooter` for the screen, `vlcm list` for the app's
process and state. JS console output reaches no log the CLI can fetch, so
the screen is the only view of the player: each screenshot is read with
tesseract. The position is read twice, once in the whole panel and once on
its own line, and counts only when both agree.

Things learned the hard way:

- `KEY_HOME` is accepted and does nothing. `KEY_HOMEPAGE` is the Home button.
- `vega device launch-app` restarts a running app. `vlcm launch-app` on the
  stick returns to it, as picking the tile does.
- The navigation rail is an overlay. Its Search and Settings labels are not
  visible while collapsed, so the rail step OCRs the left side to prove both
  the expanded and collapsed states.
- A seek commits itself after 0.8 s. Pressing OK after that pauses.
- Ending Astra while it plays means the server is never told to stop. A
  server with throttling off has by then transcoded the whole film, and it
  keeps the files: about 10 GB a time on the lab server, where five of them
  filled the disk and nothing would play. Astra now sends the missing stop
  report at its next launch, which frees them, but the suite still leaves
  the player first, both after a failure and before a fresh start.
- The stick keeps only its last few seconds of log. The run records it as it
  goes and saves it as `stick.log` beside the screenshots; without that
  there is nothing to say why Astra went away.

## Isolated diagnostics

Use only the separate validation checkout with the validation package and
component IDs in manifest.toml and app.json, and a dedicated test profile.
The normal app rejects the validation build flag. The default build remains
unchanged. No production operator configuration is needed on the device.

On the collector host, check the existing private service with a loopback
GET to /health. Start the temporary relay with ASTRA_COLLECTOR_TOKEN supplied
by the host secret manager. Never put it in a command argument or bundle.
Use a fresh private capture file for each run.

```sh
umask 077
python3 -B scripts/stick/bridge.py --port 8788 --output "$CAPTURE" --max-output-bytes 8388608
```

The relay serializes short requests and validates both event names and scalar
fields against src/services/telemetry/validation-schema.json. It forwards to
the existing authenticated /ingest handler on loopback only. The optional
local JSONL contains one event per line with no network metadata. The relay
stops accepting records at the output bound. Keep that file private.

In another terminal, establish the per-device reverse forward and build the
isolated package. BUILD must match the ten-digit package build number.

```sh
vda -s "$ASTRA_STICK" reverse tcp:8788 tcp:8788
ASTRA_VALIDATION_BUILD="$BUILD" ASTRA_VALIDATION_PORT=8788 ASTRA_VALIDATION_SECONDS=15 \
  npm run build:release -- --build-number "$BUILD"
```

The interval controls foreground heap and request summaries (5–300 seconds).
Playback uses the existing adaptive heartbeat. Transport bounds are 400 queued
events and 40 per batch with backoff. No screen overlay or manual operator
gate is required in this isolated mode. No trace strings, session IDs, media
names, log tails or device identity are sent. Request timings aggregate JSON
requests only. The maximum is one request, total duration can include overlap.
The application start event marks the React mount effect. Home fully drawn
reports the splash gate and whether its cap fired, not a GPU presentation time.
The playing event marks the player callback, not the audible first sample.

After testing remove the forward, stop the relay and regenerate the ordinary
blank operator module in the isolated checkout. Never distribute the test
package. The public usage and crash routes are separate and are not used.

```sh
vda -s "$ASTRA_STICK" reverse --remove tcp:8788
node scripts/prepare-telemetry.cjs
```

## Offline comparisons

```sh
npm run test:stick -- --observe --extended --app-id com.astra.validation.main --count 60 --interval 20
python3 scripts/stick/analyze.py "$CAPTURE" --baseline "$EARLIER_CAPTURE"
```

The optional extended observer adds Linux thread role counts. Names are
classified in memory, limited to 256 entries and discarded. Kernel PSS
breakdowns are used directly when available. An anonymous mapping can hold
JS, native or other allocations. These values cannot identify GPU residency.

Analyze one capture type at a time. For private playback polls use elapsed
seconds, a local integer clip ordinal, position in seconds, paused and method.
Do not record server object IDs or titles. Clip transitions bridge empty polls.
The polling window measures uncertainty, while handoff_to_playing_ms uses
device events. Session startup includes preparation and decoder work.
Compare matched builds and conditions only. The analyzer uses 8,192 retained
samples per metric, exact extrema, nearest-rank percentiles and chronological
fifths. Counts include events, so error signals may describe the same failure.
A median increase over 15% with five samples on each side is a review prompt.
Growth thresholds are 8 MiB for PSS, private dirty or JS external memory and
two threads. These checks cannot establish a leak or statistical significance.

In an isolated instrumented build, Home cards opt into a native manager
snapshot at most once every two seconds during image activity or eviction.
The analyzer retains the last snapshot for the latest app process. Mount
and unmount counts describe reactivation and parking. Active and parked
counts are gauges. A cancellation attempt includes releasing a completed
request handle. An eviction removes a parked view from the manager. None
of these counters measures texture bytes or proves GPU memory was freed.
The snapshot can lag the last interaction when activity stops.

The handoff_start_to_playing_ms measurement begins before the previous
decoder is released. The older handoff_to_playing_ms measurement starts
at navigation. Waiting events can occur during startup and seeking.

Card snapshots also split failures by Vega's unsupported format, invalid
input, decoding and internal error categories. The fillFailures counter
overlaps these categories. Late failures from replaced requests count as
stale callbacks. Compare captures from the same instrumentation revision.
Run the card callback policy checks from the repository root with

```sh
c++ -std=c++17 -Wall -Wextra -Werror packages/astra-home-native/test/CardLoads.cpp -o /tmp/astra-card-loads
/tmp/astra-card-loads
```

For 100-transition captures, include a zero-based transitions count and the
process start_ticks with each sample. matched_private_dirty compares the
same clip at 10–40 seconds of unpaused playback. It takes a median per
session, then a median per clip in each group of 25 sessions. Only clips
present in all four groups contribute. Deltas compare the last group to
the first. A process change invalidates the comparison. No clip identifiers
are emitted. This controls clip mix and sampling density, but cannot
distinguish cached pages, allocator retention or live objects.

## Local viewing diagnostics

A private sideload can keep the validation measurements in the app's own
storage. Before bundling, run the following with the same ten-digit number
used to package that build.

```sh
ASTRA_LOCAL_DIAGNOSTICS_BUILD="$BUILD" node scripts/prepare-telemetry.cjs
```

This mode writes blank endpoint and token values and never creates a
network transport. No VDA forward is needed. The isolated remote-validation
mode still requires its separate package identity. Regenerate the normal
module with no diagnostic environment after bundling. Never distribute
an instrumented package.

Local pages contain allowlisted measurements, route and seek traces,
JS error categories, and the first four numbered segment responses per
player. They omit credentials, free-form console logs, media names and
request URLs. Playback sampling works with the overlay closed. Extended
Stats shows the local status. Sent counts network delivery and remains zero.

The recorder rotates 64 pages of up to 8,192 ASCII characters in dedicated
AsyncStorage keys. A full page, error, suspension or 30-second timer
triggers a write. A hard kill can lose the pending page. Heavy activity
shortens the history. The recorder starts on each launch of this build.
For a private review use readLocalPages from localRecorder in a diagnostic
session to consume only those newline-delimited JSON pages, oldest first.
There is no automatic export. Keep pages outside source control and avoid
copying the application database or account preferences.
