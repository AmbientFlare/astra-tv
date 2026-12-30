# Changelog

Code from outside contributors is credited on its entry and, permanently,
in [CONTRIBUTORS.md](CONTRIBUTORS.md).

## 2.0.2 - 2026-12-29

### Fixed

- Moving down a large library quickly could skip a block of titles and show too small a count. Every title is now listed. (#147)
- After opening a library from the side menu, Right could do nothing, leaving no way to reach the titles. Right now always leaves the closed menu. (#146)
- On a server that cannot encode HEVC, a video that needed converting never started, or stopped where the converted part began. Astra now asks again for H.264 and, when the server reported an encoder error, remembers that until the app is closed. HEVC that needs no conversion is still sent untouched. (#148)

## 2.0.1 - 2026-12-27

### Added

- Next Up is its own row on Home again, below Continue Watching. Hide or move it under Settings → Home appearance → Home rows. While it is hidden, its episodes join the first row, which is then titled "Continue Watching & Next Up". If you had hidden Continue Watching, Next Up starts hidden too. (#144)

### Fixed

- Music could open on an empty page: the count was right, but no artist, album, genre or playlist was drawn.
- Resuming, or jumping far ahead in, a converted video could play from the beginning while the seek bar showed the later position. Astra now trims every copy of the playlist the player loads, not only the first. (#115)
- Rewinding a converted video past what is still loaded now goes to the requested position for MP4 streams too. 2.0.0 fixed this for MPEG-TS only.
- On a 720p TV, Jellyfin is now asked for converted H.264 and HEVC video no larger than 1280x720. Before, H.264 could still arrive at 1920x1080. (#140)
- Holding Right at the end of a row, such as the seasons, episodes, cast or buttons on a title's page, now stays on the last item instead of moving down the page. Holding Left on a movie or show page stays on the first item in the same way; everywhere else Left still opens the side menu.
- With Tailscale on, Astra could freeze when its built-in Tailscale was too busy to answer whether it reaches a server. Astra now waits at most a quarter of a second, then leaves it alone for five seconds before asking again.

### Changed

- Crash reports now say whether the picture had appeared, and whether the device restarted before Astra was opened again. A stick that lost power used to look the same as a crash. They also name first-time setup and the step it stopped at, instead of calling it Home, and note when you chose Exit. After you leave Astra and come back, they say whether the screen kept updating and whether the remote still worked, but not which buttons you pressed. Addresses are never included.

### Removed

- The old Home sections panel in Settings, which no longer changed anything on Home.

## 2.0.0 - 2026-12-22

### Added
- A new Home screen: a rotating hero picked from your libraries, rows where the focused card widens to a 16:9 picture with its details, and a side menu with Search, Favorites, Genres, Music, Watch Together, Live TV, a Libraries fold-out and a clock.
- Home, the player controls and the setup screens are drawn by native views on Vega OS.
- A new player overlay: peek strip for seeking with the controls hidden, a seek bar and button row, a chapters row with previous and next chapter, and a Bitrate button.
- Built-in Tailscale. Sign the TV in to your tailnet with a QR code. Servers on the tailnet connect through it, and setup lists Jellyfin servers found on the tailnet.
- Guided first-run setup: language, Tailscale, server, sign-in, then questions with live previews (subtitles, subtitle look, audio language, accent colour, how you like to watch, whether your server can convert video) and which libraries fill Home. Upgraders keep everything and are walked through the questions once.
- A splash screen on every launch.
- Poster quick actions: hold Select or press Menu on any poster.
- A version picker for titles with more than one version.
- Spoiler protection: blur unwatched episode thumbnails, or blur them and hide descriptions.
- Shuffle for a library or series, with "Ask if still watching in shuffle".
- A card asking for an Appstore rating, with a QR code to the review form. It asks at most twice.

### Changed
- Library, film, series, search and person pages redesigned, with no always-on toolbar.
- Built on React Native 0.83 and Vega SDK 2.0. Needs Vega OS 2.0 or later.

### Fixed

- Home shows one loading screen until the featured titles and rows are ready. Slow servers can show available content after eight seconds.
- Home retries the featured titles after a server failure when you return or retry.
- On Now refreshes expired listings and switches to the next scheduled programme.
- Live TV now applies category filters to On Now cards and channel switching.
  On Now and Guide show separate loading, error and empty states.
- Shuffle checks the library for playable titles when the first random batch is empty.
- Repeat shuffle continues when the first batch after a restart only contains the previous title.
- Player menus and prompts block transport keys and cancel pending hold actions.
- Rewinding a converted MPEG-TS video past what is still loaded goes to the requested position instead of jumping ahead.
- Home row titles keep a clear gap above the focused card's outline.
- Settings shows Tailscale's real state instead of "Connecting…" while it is idle.

## 1.7.1 - 2026-12-04

### Added

- The time of day in the top right of the player whenever the controls
  are up, including while paused. (#53)
- Next episode from the player at any time: with the controls up, an
  episode that has a next one shows "Next Episode", and Down plays it.
  (#53)

### Fixed

- Fewer crashes when leaving the player: Astra now releases the video
  decoder before the stream, in the order Amazon documents.
- A very large 4K title played without conversion no longer runs the
  stick out of memory, and recovering from an error mid-film no longer
  builds a second 4K pipeline on top of the first.

### Changed

- Usage stats also note the video frame rate and audio profile of what
  plays, and why a play failed to start, so playback problems can be traced
  to a format. Stalls are now counted correctly.

## 1.7.0 - 2026-11-17

### Added

- Live TV (beta), for servers with a tuner or a channel plugin: a channel
  list with what's on now and next, a guide grid, an On Now row on Home,
  and Up/Down to change channels while watching. Record from the guide,
  and see, cancel and delete recordings under Recordings. (#10)
- Search inside a library, and filter it by genre. Both stay set when you
  leave the library and come back. Genres and filtering come from the
  Jellyfin server. (#50)
- Subtitle size and color under Settings > Playback > Subtitle appearance,
  for text subtitles. (#51)
- A choice of themes under Settings > Customization > Theme. The choice
  applies the next time Astra starts.

### Changed

- A new look. Everything you can select shows focus the same way, colors
  come from one palette, the player's controls are redrawn with a title
  strip and a scrubber, and Home keeps the libraries on one rail and shows
  watch progress on cards. The remote works as before. (#53)

### Fixed

- If Astra was closed during a video, the server was never told it had
  stopped and kept the whole conversion on disk. Astra now reports the
  stop the next time it starts.
- A film left paused until the server cleared its conversion carries on
  when you press Play.
- The Live TV guide retries after a failed load, keeps less of the guide
  in memory, and loads long recording lists a page at a time.
- The episode page shows resume progress, and recording cards are no
  longer clipped.
- The remote stays inside the profile switcher.
- Card captions on Home are no longer clipped, and episode posters no
  longer come up blank.

## 1.6.3 - 2026-11-04

### Added

- Crash reports and usage stats, on by default, with a switch in
  Settings > Send crash reports and usage stats. After an unexpected exit,
  Astra sends the last actions it took and what was playing at a technical
  level. It also sends one summary per playback (formats, transcode reasons,
  start time, buffering, errors), daily counts of the screens and features
  used, and a random install ID that changes every month. Titles, searches,
  server addresses and names, and account details never leave the device.
  Web addresses, IP addresses and email addresses are removed before
  sending. Details: <https://watchastra.com/privacy/>.

### Fixed

- Leaving Astra during a video, with Home or another app, made Vega OS
  close it, because the video decoder was released too late. The decoder is
  now released before Astra goes to the background.
- After a video, Astra was the first app closed when the screensaver came
  on: memory it had already freed was still counted against it. Astra now
  leaves the player straight away and hands that memory back, using
  about 60–100 MB in the background instead of 210–250 MB.

## 1.6.2 - 2026-10-29

### Fixed

- If Astra couldn't read its saved settings at launch, it stayed on the
  Loading screen for good, which looked like a lost sign-in. It now shows
  Retry, and never sends you to Setup on a failed read.
- The Fire TV Stick HD is held to 1920-wide video from its model when its
  decoder check gives no answer, so 4K files are converted for it instead
  of failing. Stats for Nerds says where the limit came from.
- Returning to a big library no longer reloads every item up to where you
  were in one request, and libraries kept in the background are trimmed to
  save memory.
- Play on the sleep timer notice works even if the timer ran out on a
  "Couldn't start" screen, and one Back press leaves that screen.
- After a video handoff failed to release cleanly, seeking and play/pause
  could stay disabled.
- A finished video no longer shows "Paused".

### Changed

- The sign-in token is no longer added to the address of API requests. It
  still travels in the request headers, so it stays out of reverse-proxy and
  server access logs. Video, subtitles and artwork are unchanged.
- The player and settings screens are split into smaller files. Nothing
  changes on screen.

## 1.6.1 - 2026-10-29

### Fixed

- An episode whose stream stopped a second short of the end never finished,
  so the next episode didn't start, the End-of-episode sleep timer didn't
  fire and "Continue watching?" never counted it. It happened on converted
  (transcoded) streams started part-way through. Astra now treats a stall in
  the last seconds as the end.
- Holding Right to the end of a converted video showed "Couldn't start this
  episode". A jump into the last ten seconds now finishes the video instead.
- After the sleep timer ran out, Play reloaded the video but left it paused,
  so it took a second press.

## 1.6.0 - 2026-10-28

### Added

- Astra speaks German, Spanish, French, Italian and Portuguese as well as
  English (#40). A new install starts with a language picker; Settings →
  Language changes it later. Existing installs stay in English until changed.
  Titles and descriptions from Jellyfin are shown as the server has them.
- Each Fire TV model gets the H.264 bitrate limit Amazon publishes for it
  (30 Mbps on the 4K Select, 20 Mbps on the 2026 sticks and anything
  unrecognised). A file above it is converted by the server instead of
  failing to decode. HEVC keeps no limit, so 4K remuxes still play
  untouched.
- Settings → Playback → HLS segment length: an off-by-default experiment that
  sends 4K and HDR streams as fMP4 in 2-second segments instead of MPEG-TS.
- Settings → About and Stats for Nerds show the Fire TV model and OS version.
  Developer telemetry events carry them too.
- A "No connection" notice with Retry when the network drops for more than a
  few seconds. In a video it pauses first, and Retry starts again from the
  same point. On other screens, Retry reloads the screen.
- Sleep timer in the player's options (Menu): 15, 30, 60 or 90 minutes, or
  the end of the episode. When it runs out, Astra pauses and saves your place
  on the server; Play or Select picks up from there. It carries over into the
  next episode, and leaving the player cancels it.
- Settings → Playback → Second-choice language, used for audio (and for
  subtitles with All subtitles on) when a video has nothing in your preferred
  language.
- An audio or subtitle track you pick during a series is used for the next
  episodes of that series too. Picks are kept per account.
- After 25 videos, Astra shows a one-time card asking for support on Ko-fi,
  with a QR code. It never comes back once dismissed. There is no in-app
  purchase.
- Play/Pause on a card in a library grid starts it without opening the
  details page: a movie or episode from where you left off, a series at the
  episode you were part-way through, else its Next Up episode, else episode
  1. While music is playing, Play/Pause pauses and resumes the music
  instead.
- Settings → Playback → "Ask if still watching": after 3, 5 or 10 episodes
  in a row, or never. Before, "Continue watching?" always came after three.
  It shows while Next episode autoplay is on, and 3 stays the default.
- A Stop button on Now Playing ends the music and clears the queue, which
  also hides the Now Playing bar. "Stop" from the system media controls now
  does the same instead of pausing. The Now Playing buttons are now a
  column, so Up and Down reach them without Left or Right changing the song.

### Changed

- On the exit prompt, Back now closes Astra. Stay is still the focused button.
- Preferred audio language has a new first option, "Same as my Jellyfin
  account", which follows the audio language set for your user on the server.
  New installs start on it; existing installs keep the language they had.
- Commentary and audio-description tracks are no longer picked
  automatically, even when the file marks one as the default.
- The Ko-fi QR code on About is drawn by Astra instead of shipped as an
  image.

### Fixed

- Music, direct-play video and external subtitles failed on Jellyfin 12.0,
  which turns off the old way of passing the sign-in token in a link. Astra
  now sends it both ways, so old and new servers work.
- Leaving a video with the Home button reports the stop and position to
  Jellyfin straight away. Before, the report waited for the player to finish
  releasing, and could be lost if the system closed Astra first.
- A two-letter subtitle language from Settings (such as "en") now matches
  files tagged with three letters ("eng"), so All subtitles on finds the
  right track.

## 1.5.1 - 2026-10-26

### Added

- Next Up cards show how many episodes of that season are still unwatched,
  and an episode's page lists the rest of its season with the count in its
  info line, so you can tell how much is left (#28).
- Seeking: left/right and fast-forward/rewind add up into a visible target
  using the configured seek step. Astra seeks once after 800 ms without
  another press; Select jumps at once and Back cancels. Holding a direction
  speeds the step up after one second and again after 2.5 seconds, up to 60
  seconds a step. Scene thumbnails show while seeking when Jellyfin has
  generated Trickplay images. Paused playback stays paused (#31, by
  @gerritsa).
- Settings → Playback → Subtitle appearance: text with a shadow (the new
  default) or on a dark background. The playback controls hide again five
  seconds after playback resumes (#32, by @gerritsa).
- Bitrate caps of 4, 8, 12 and 20 Mbps. The lowest was 40 Mbps, too high to
  make the server downscale (#21, #26).
- Stats for Nerds shows what the device reported its video decoder can take
  and whether that capped the stream. The line that showed Jellyfin's
  transcode reason is now labelled "Server reason": it explains why the
  server converts the file, not why playback failed (#21).

### Fixed

- 4K files would not play on HD-only (1080p) sticks: the server offered the
  stream at full 4K, which the stick cannot decode. When the device reports a
  decoder narrower than 4K, Astra now asks the server to downscale (#21, #25,
  by @toomanybyt3s).
- When a Dolby Vision Profile 5 film fails to start, Astra says the server's
  conversion failed and points at tone mapping and the bitrate cap, instead
  of a generic error (#26).
- Home library tiles showed the newest posters from every library of that
  kind, so a private library's posters could appear on another tile. Each
  tile now shows only its own library.
- Crashes:
  - Leaving playback while video was still loading could crash the player.
    Stopping now waits for the data already being loaded, for up to three
    seconds.
  - A very large library loaded as one response, long enough for the system
    to kill Astra as unresponsive. The grid now loads 100 items at a time.
  - Astra frees cached library details when sent to the background or warned
    about memory, so the system is less likely to close it on 1 GB sticks.
  - The video surface is released as soon as it goes away, instead of after
    the rest of playback shuts down.
  - Moving quickly between items could swap the background image after the
    screen had moved on.

## 1.5.0 - 2026-10-26

### Added

- SyncPlay: watch together with other Jellyfin apps. Settings has a SyncPlay
  page that lists the server's groups to join and can start a new one. In a
  group, picking something to play opens it for everyone, and play, pause and
  seek from any member reach the whole group. Astra waits for the group when
  a member is still loading and follows the group's position.
- Astra rejoins its SyncPlay group after the app is closed or restarted, as
  long as the group still exists and it is the same server and account.
- The SyncPlay page follows the account's SyncPlay permission: join-only
  accounts are not offered "Start a group", and accounts without SyncPlay see
  why instead of a refused request.

### Fixed

- One play/pause press could reach a SyncPlay group as a pause followed at
  once by a play, undoing it. Group play/pause requests less than a second
  apart are now treated as the same press.

## 1.4.1 - 2026-10-20

### Fixed

- Astra would not install on the new Fire TV Stick 4K (2026). The store
  package was built for the PC virtual device (x86_64) instead of the ARM
  (armv7) chip every Fire TV stick uses. Vega OS 2.0 checks the package's
  architecture and refused it; older sticks installed it, but Astra's native
  modules -- including the engagement hold that keeps long films from being
  shut down -- could not load on them. The release package is now armv7, and
  the submission build rebuilds the native modules for that target and fails
  if the package carries a library for any other architecture.

## 1.4.0 - 2026-09-08

### Fixed

- A movie could be shut down partway through. Watching an uninterrupted film,
  the system lifecycle manager reclaimed Astra's media resources and took the
  foreground roughly an hour in -- one title died at 61 minutes, 47% of the
  way through. The platform notices video playback on its own, but that notice
  is not durable over a feature-length runtime. Astra now tells the system
  outright that the viewer is engaged, for as long as a video is open and
  unfinished. A 130-minute film has since played start to finish without a
  single interruption.
- The hold spans pause as well as playback, so pausing a film no longer risks
  the same shutdown, and it is released once a video plays out -- sitting on a
  finished end screen no longer keeps the device awake indefinitely.
- Turning on subtitles forced the server to re-encode the whole video. Astra
  asked for every subtitle to be burned into the picture, which also told the
  server it could not copy the video stream, so a file that needed no
  conversion at all became a full transcode the moment captions were switched
  on. On a server without hardware encoding that was the difference between
  smooth playback and constant buffering. Astra draws text subtitles itself
  again; burn-in is now reserved for the formats it cannot draw -- picture
  based subtitles and styled ASS/SSA. ([#20](https://github.com/AmbientFlare/astra-tv/issues/20))
- Subtitles in MP4 files (`mov_text`) were treated as a format Astra could not
  render, so they always burned in. They are text like any other and are now
  rendered in the app.
- Switching subtitle tracks, or turning them off, no longer reloads the video.
  A subtitle Astra draws itself changes nothing about the stream the server is
  sending, so the change is now instant.
- A stream the server handed back in a form Astra could not play -- seen with
  some MKV and AVI files -- is now asked for again properly instead of failing
  to start. ([#21](https://github.com/AmbientFlare/astra-tv/issues/21))

### Added

- Astra learns what each server can actually do and stops retrying what it has
  already proved it cannot. A first run asks two questions per server -- whether
  it has a graphics card and whether the room has surround sound, with "I don't
  know" as a real answer -- and playback then corrects those answers on its own.
  Settings gains a page to see and override any of it.
- The one-time notice after an update is now a "What's new" list for the build
  being installed, shown once and dismissed with a single press.
- Each subtitle track in the player options is marked Instant or Reloads. A
  release can carry twenty tracks whose titles differ only by language, and
  nothing in the title says whether picking one is free: the ones Astra draws
  itself switch on with no interruption, while picture-based ones need the
  server to rebuild the stream with them painted in.

## 1.3.0 - 2026-09-05

The playback release. Videos that used to stall, stick on a spinner or quit
partway through now recover on their own, HDR movies keep their HDR picture,
and large libraries open immediately and stay where you left them.

### Fixed

- HDR movies were re-encoded to washed-out SDR. Astra asked the server for a
  tone-mapped SDR stream on every HDR source, so an HDR10 or HLG movie arrived
  looking flat and cost the server a full video re-encode to get there. Astra
  now asks for the HDR variant its decoder has actually been shown to accept,
  and the picture that reaches the TV is the picture on the disc. Confirmed on
  a physical panel.
- Playback could stall partway through a video and behave as though it had
  ended, needing a manual track change to continue. Startup, seeks, track
  changes, chapter reloads and error recovery now run as one cancellable
  playback session instead of each driving the player directly, which removes
  the overlapping-session races behind the stalls and the stuck spinners.
- A video that ended early is now recognised as a failure and recovered from,
  rather than reported as a finished video.
- Progress, chapters and completion are measured against the item's real
  duration and position, so resumed playback no longer reports the wrong spot.
- Every installation now has its own stable Jellyfin device identity. Two Fire
  TVs signed into the same account no longer collide in the server's session
  list or evict each other's sessions.
- Backing out of a movie or episode returns to the library exactly where you
  left it -- same scroll position, same card focused -- instead of rebuilding
  the grid from the top with a spinner. The grid is now measured in rows
  rather than in cards, which is what put the list a third of the way down the
  alphabet regardless of where you actually were.

### Changed

- Library grids load roughly forty times faster. The grid used to request every
  field the detail screen needs for every item in the library: 2.7 seconds and
  2.04 MB for a 90-movie library, most of it cast and crew lists nothing on a
  card ever draws. It now requests what a card needs -- 0.06 seconds and 135 KB
  for the same library -- and fills in the details as focus settles, prefetching
  two rows ahead so the info panel is complete by the time you reach it.
- The player no longer re-renders four times a second while a video plays. JS
  contention is this platform's signature failure mode and this was paid every
  second of every playback.
- The diagnostics overlay reports dropped frames as a ratio. The platform's
  absolute frame counts are not believable -- roughly 4,600 fps on a 24 fps
  stream -- so the counts have been removed rather than shown as fact.

### Added

- Opt-in playback telemetry, off by default and inert unless an operator
  explicitly arms it with a build-time endpoint and token. Nothing is
  collected, buffered or sent otherwise, and the configuration is never
  committed to the repository.

## 1.2.1 - 2026-09-02

Adds a global subtitle preference and Skip Credits / Next Episode playback
controls, and fixes a resume stall found while validating them on hardware.

### Added

- A subtitle preference in Settings > Playback: Default (per video), All
  subtitles on, All subtitles off, or Only forced. Resolved against each
  video's PlaybackInfo response before its stream is built, so the choice
  applies to movies and episodes, initial playback and resume alike. A track
  chosen in the player affects only that video and does not change the
  preference.
- Skip Credits, from Jellyfin `Outro` media segments or a chapter named
  "Credits", with Ask / Auto-skip / Ignore in Settings > Playback.
- Next Episode, with an optional autoplay countdown (Settings > Playback:
  Next episode autoplay, countdown duration). Autoplay is capped at three
  episodes in a row before Astra pauses on a Continue Watching prompt; a
  manual Next Episode always resets the count, and a new playback session
  starts at zero.

### Fixed

- Playback could get stuck on "Buffering" with zero frames decoded when a
  transcoded session with burned-in subtitles resumed, jumped a long
  distance, or switched tracks partway into the video. The server's fMP4
  segments start at their source timestamp while the player's clock started
  at zero, so nothing lined up. Astra now starts that kind of session in
  Shaka's sequence mode, which places the first segment at the player's
  clock instead.

## 1.2.0 - 2026-08-29

Repairs playback on Fire TV devices that have taken the Vega OS 1.2 update.
Nothing in the app changed to cause the failures: the published 1.1.2 package
reproduces all of them on an updated device.

### Fixed

- Resuming a title from a saved position no longer exits to Home.
- Switching audio tracks during playback no longer exits to Home.
- Turning on burned-in subtitles during playback no longer exits to Home.
- Release logging no longer blocks the JavaScript thread. On Vega OS 1.2 the
  native logging bridge stalled the thread until the Fire TV thread monitor
  terminated the app; console output now goes to a bounded in-memory buffer,
  with `console.error` retained.
- The HLS resume trim copies the untouched playlist suffix with a native copy
  instead of rebuilding a 1.4-2.2 MB playlist character by character, removing
  about 5 seconds of synchronous work from every stream load.

### Changed

- Requires Vega OS `1.2`, as declared in the manifest and required by Vega
  SDK 0.24. Devices on an earlier Vega OS remain on 1.1.2.
- Built with Vega SDK `0.24.9914`; Amazon device libraries updated to the
  SDK 0.24 pins for the React Native 0.72 line. React and React Native are
  unchanged.

### Added

- Optional "Stats for Nerds with logs" view showing manifest handling and load
  timings, in Settings > Playback and the in-player Diagnostics column. Off by
  default. Vega exposes no JS console output to any retrievable log artifact,
  so this is the only on-device playback diagnostic.
- A one-time developer notice acknowledging the disruption, dismissed with a
  single OK.
- `npm run build:submission`, which sets the Vega package build number from
  `src/config/app.ts`. `npm run build:release` leaves it at 0, which sideloads
  but fails Amazon validation.

### Known limitations

- A double-arrow chapter jump still takes roughly 38 seconds. This predates the
  OS update and sits below the JavaScript thread.
- Subtitles rendered by the app can drift out of sync after a long seek that
  requires buffering.

## 1.1.2 - 2026-08-22

### Added

- Stats for Nerds now reports the HLS segment target, minimum segment count,
  exact app/build identity, and cumulative waiting, stalled, and error events.
- Stats for Nerds now distinguishes the current contiguous buffer from all
  buffered ranges and reports the next gap, so boundary gaps are not mistaken
  for late segment downloads.
- Playback health events emit privacy-safe structured container and delivery
  metadata without URLs, credentials, item IDs, or media titles.

### Fixed

- Playback settings now offer opt-in four-, three-, and two-second Jellyfin HLS
  segment targets on both fMP4 and MPEG-TS paths. Auto remains the default, so
  existing playback behavior is unchanged unless compatibility mode is chosen.
- HEVC video on Vega now uses Jellyfin HLS/MPEG-TS delivery, avoiding the
  duplicate open-GOP timestamps that caused visible MP4/MOV micro-stutter.
- Resuming an HLS/MPEG-TS title starts at the numbered Jellyfin segment that
  contains the saved position instead of processing every preceding segment.

### Changed

- The Vega W3C Media dependency moves from 2.1.99 / `IW3cmedia_1` to 2.2.21 /
  `IW3cmedia_2` for the next isolated long-playback stability and A/V-sync
  candidate.
- HLS/MPEG-TS returns to the previously accepted segments mode after a
  one-hour physical sequence-mode test still accumulated a roughly
  0.75–1.5-second audio lead. HLS/fMP4 remains in segments mode.
- HEVC/MPEG-TS requests AC3 audio when the device reports AC3 support. Two
  long AAC/TS hardware runs drifted while the generated transport-stream A/V
  timestamps remained stable; H.264/fMP4 retains the normal audio policy.

## 1.1.1 - 2026-08-04

### Fixed

- Text inputs now blur and dismiss the Vega keyboard before Search or Setup
  navigates away or unmounts.
- Shaka SourceBuffer appends, removes, and aborts are serialized before seeks
  and player teardown.
- Player and Library timers snapshot references and are cleared before those
  references are released.

## 1.1.0 - 2026-07-29

### Added

- Music library navigation for artists, albums, genres, and playlists, with
  paginated browsing, remembered poster/list layouts, and an A-Z jump rail.
- Artist, album, genre, and playlist detail screens with sequential playback
  and album shuffle.
- Persistent music playback with seeking, remote media controls, background
  playback, a docked player, and a simplified Now Playing screen.
- Three-minute audio idle visual with slowly drifting album art, because Vega
  suppresses its system screensaver while audio is active.
- Red unwatched-episode count badges on TV series posters, capped at `99+`.
- Multi-server URL normalization and HTTP/HTTPS connection recovery.
- Large Movies, TV Shows, and Music home cards backed by poster and album-cover
  collages from the connected Jellyfin server.
- Three-minute paused-video idle visual and Vega user-engagement integration to
  keep burn-in protection inside Astra.

### Fixed

- Cleartext LAN audio now uses AAC/TS HLS through ShakaPlayer. Vega rejects
  native-player HTTP media fetches even though JavaScript HTTP requests work.
- Source audio containers are excluded from HLS negotiation so Jellyfin cannot
  silently choose progressive direct play instead of returning a manifest.
- Remote key down/up duplication, slow-handler duplication, and dual
  D-pad/KMC command delivery no longer double-advance or immediately re-pause.
- Starting video stops music, unloads its adaptive stream, and removes stale
  track metadata from the bottom of the screen.
- Auto-capitalized server schemes and host casing no longer invalidate URLs.
- Video Next/Previous command declarations were restored in the Vega manifest.

### Changed

- HTTPS Jellyfin servers retain efficient progressive audio direct play; only
  HTTP servers use the compatibility HLS transcode path.
- Temporary on-screen audio URL and ready-state diagnostics are disabled for
  the release UI.
- Queue construction, per-track action popups, playlist creation, and
  music-specific long-press controls were removed after hardware testing showed
  they conflicted with reliable Vega focus navigation.
- D-pad Left/Right skips tracks only on Now Playing; it remains ordinary focus
  navigation everywhere else.

## 1.0.3 - 2026-07-21

### Added

- Quick user switching: the Home screen profile button opens a "Who's
  watching?" overlay for swapping between saved users or adding a new one —
  no sign-out required.
- Multiple users per server: signing in as another user keeps existing
  profiles instead of replacing them.
- The Home screen profile button now shows the signed-in username instead of
  a single initial.
- Settings > Manage servers groups accounts under their server (one entry per
  server with a user count) and supports per-account sign-out/removal.

### Fixed

- Libraries failed to load with "Jellyfin request failed 403" for non-admin
  users on Jellyfin 10.11+: the home screen used the admin-only
  `/Library/MediaFolders` endpoint. It now uses `/UserViews`, which also
  means each user sees exactly the libraries they have access to. (#6)
- Requests now send the standard `Authorization: MediaBrowser` header
  alongside the legacy `X-Emby-*` headers, keeping Astra compatible with
  Jellyfin 10.12/10.13 where legacy authorization is disabled/removed.

### Changed

- Updated release metadata and the About page to version 1.0.3, build
  20260721.1.

## 1.0.2 - 2026-07-18

### Added

- Jellyfin Quick Connect sign-in with a server-issued six-digit code.
- A guided setup flow with local server discovery and password-login fallback.
- Stats for Nerds playback diagnostics for codecs, stream-copy/transcode state,
  source and active resolution, container, bitrate, buffer, and frame health.
- Runtime audio capability probing for AC3, EAC3, MP3, and Opus delivery.

### Fixed

- Audio-track changes now reload a fresh Jellyfin stream and resume at the
  captured position instead of hanging indefinitely while buffering.
- Subtitle changes use the same clean reload-and-resume lifecycle.
- SubRip/SRT subtitles now render in Astra's own synchronized WebVTT overlay,
  independent of Fire TV's disabled system closed-caption renderer.
- PGS/PGSSUB and styled ASS/SSA subtitles are negotiated as video burn-in
  instead of unsupported external text tracks.
- Jellyfin WebVTT subtitle URLs with authentication query parameters are now
  identified with the correct `text/vtt` MIME type.
- Track navigation no longer changes streams until Select is released and the
  completed press is dispatched.
- DTS-HD audio uses stable AC3 conversion when Vega cannot accept DTS in the
  HLS/fMP4 playback path, while compatible HEVC video remains stream-copied.
- Removed the recovery bitrate cap that could unnecessarily reduce 4K video to
  1080p.
- Corrected playback diagnostics to report source and active video resolution
  and native frame-quality counters.

### Changed

- Emby is visible but disabled and marked Coming soon.
- Removed the periodic support/donation popup from application startup.
- Updated release metadata and the About page to version 1.0.2, build
  20260718.14.
- Added an in-app What's New section summarizing each release's user-visible
  improvements.

## 1.0.1 - 2026-07-07

### Added

- Astra Source-Available License and third-party notices.
- Public source and website links on the About page.

### Fixed

- Corrected About-page release information and support links.
- Replaced the placeholder support QR code with the final asset.

### Changed

- Finalized the first Amazon update package metadata.

## 1.0.0 - 2026-07-05

### Added

- Jellyfin server setup, authentication, and saved server profiles.
- Movie and television library browsing, search, detail pages, cast pages,
  seasons, and episodes.
- Resume playback, watch-progress reporting, and chapter navigation.
- Vega media playback with Jellyfin direct-play, stream-copy, and transcode
  fallback.
- Remote-first Fire TV navigation, settings, and Amazon submission assets.
