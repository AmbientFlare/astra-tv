# Release validation

How each Astra release was checked before it shipped. Every release also
passes the automated checks: Jest, ESLint, TypeScript, the Vega manifest
check and the Vega ABI check. The full list of changes in each release is in
the [changelog](../CHANGELOG.md).

| Release | Checked on a device |
| --- | --- |
| 2.0.2 | The scripted on-stick suite passed 16 steps on a Vega OS stick with build 20261229.02; the 2 steps that need server access were skipped. The next build changed only how Astra decides that a server cannot encode HEVC, and an episode was resumed on the stick with it. The final build, 20261229.04, adds only the version number: it was installed on the same stick and passed the first 3 suite steps (cold start, a detail page, and opening a library from the menu), and the full suite was not repeated on it. Type check, lint and all 2,618 Jest tests pass. By hand on an earlier 2.0.2 build: Right straight after opening a library from the menu, and a fast scroll to the end of libraries of 116 and 26 titles. A library of more than 200 titles was checked only in an automated test, and the H.264 retry only against simulated failures, not on a server that cannot encode HEVC. |
| 2.0.1 | The scripted on-stick suite passed 16 steps on a Vega OS 2.1 stick with build 20261227.01; the 2 steps that need server access were skipped. Type check, lint and all 2,594 Jest tests pass. Leaving with Home and reopening, and exiting and reopening, were repeated on that stick with the same build and Astra came back each time, except when it was opened again about a tenth of a second after exiting, which left the Fire TV home screen showing. By hand on the same stick: holding Right and Left on a long season list, and Right on movie, cast, similar, Search, Genres and library rows; Left opening the side menu from Home, Music and a library; every Music tab, and playing a song; the Next Up row; and jumps of about 7 and 15 minutes in a converted film. Some of these hand checks were on earlier 2.0.1 builds. The 720p limit was checked against a Jellyfin server, not on a 720p TV. Live TV rows were not checked on a stick. |
| 2.0.0 | Build 20261221.01 ran on a Vega OS 2.0 stick: Home, libraries, film and series pages, quick actions, the player, Settings and the start of setup were opened, and the rating card appeared on return to Home. An earlier 2.0 build was installed over 1.7.1 as a separate test package; it kept the sign-in and opened the new setup questions. The final build, 20261221.02, adds three small fixes: type check, lint and all 2,558 Jest tests pass, and it was installed over an earlier build on a Vega OS 2.0 stick, launched twice, kept the sign-in and showed the new setup questions. The rewind and row-gap fixes were not checked on a stick, and the scripted on-stick suite was not run on either build. |
| 1.7.1 | The scripted on-stick suite (`scripts/stick/`) passed 12 steps on a Vega OS 2.0 stick with the final build. The 2 steps that need server access were skipped. |
| 1.7.0 | The on-stick suite passed all 14 steps on a Vega OS 2.0 stick with the Live TV build, including the server clean-up after Astra is closed mid-film. The final build with the new look passed the playback, seek, Playback Options, leave and resume steps. |
| 1.6.3 | Crash reports, playback stats and feature counts were received from a Vega OS 2.0 stick. Two sticks stayed open in the background after leaving a playing or paused video and after five minutes of screensaver. |
| 1.6.2 | Sign-in across the update, libraries, Settings, the connection test, the player's menus and autoplay into the next episode were rechecked. |
| 1.6.1 | Converted episodes played to their end into the next episode. Holding Right to the end worked, and playback resumed from the sleep timer with one press. |
| 1.6.0 | Quick play, music Stop, per-series track picks, the sleep timer menu, the still-watching setting and music on a Jellyfin 12.0 server were checked on a Fire TV Stick 4K (3rd Gen) running Vega OS 2.0. |
| 1.5.1 | The crash fixes were exercised: fast focus moves on Home and the grids, pressing Home mid-playback, and leaving playback twice in a row. |
| 1.5.0 | SyncPlay was exercised on a Vega OS 2.0 stick alongside Jellyfin Web: joining, hosting, play, pause, seek, rejoining after a restart, and each SyncPlay permission level. |
| 1.4.0 | An uninterrupted 130-minute film was played start to finish to confirm the engagement fix. |
| 1.3.0 | HDR picture quality, playback recovery, resume, track selection, library navigation and music browsing were accepted on a physical Fire TV Stick. |

Older releases have their own notes in this folder, for example
[1.2.1](release-1.2.1.md) and [1.2.0](release-1.2.0.md).
