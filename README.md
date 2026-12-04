# Astra

[![Latest release](https://img.shields.io/badge/release-1.7.1-c9a227?style=flat-square)](https://github.com/AmbientFlare/astra-tv/releases/latest)
[![Amazon Appstore](https://img.shields.io/badge/Amazon%20Appstore-download-232f3e?style=flat-square&logo=amazon)](https://www.amazon.com/gp/mas/dl/android?p=com.astra.tv)
[![Platform](https://img.shields.io/badge/platform-Fire%20TV%20%C2%B7%20Vega%20OS%201.2%2B-1f232d?style=flat-square)](https://developer.amazon.com/docs/vega/overview.html)
[![Backend](https://img.shields.io/badge/backend-Jellyfin-00a4dc?style=flat-square&logo=jellyfin&logoColor=white)](https://jellyfin.org)
[![License](https://img.shields.io/badge/license-source--available-8a8f9c?style=flat-square)](LICENSE.md)

**A Jellyfin app for the newer Fire TV devices that run Vega OS.**

Astra brings your own Jellyfin movies, shows, music and Live TV to the big
screen. It's built for the remote: big cards, clear focus, and no typing if you
can avoid it. It connects straight to your server. There's no account, no
subscription and no catalog of its own.

<p align="center">
  <img src="docs/images/home.jpg" alt="Astra's Home screen: library cards for Movies, TV Shows and Music, then a Continue Watching row" width="900">
</p>

**[Get it on the Amazon Appstore](https://www.amazon.com/gp/mas/dl/android?p=com.astra.tv)** ·
[Website](https://watchastra.com) ·
[Help](https://watchastra.com/help/) ·
[What's new](https://watchastra.com/releases/)

> Astra is an independent app. It is not made by or affiliated with Jellyfin
> or Amazon. The screenshots on this page use the public
> [Jellyfin demo server](https://demo.jellyfin.org/stable), which hosts
> public-domain films.

## Contents

- [Screenshots](#screenshots)
- [Will it work on my Fire TV?](#will-it-work-on-my-fire-tv)
- [Setting it up](#setting-it-up)
- [What it does](#what-it-does)
- [Privacy](#privacy)
- [Getting help](#getting-help)
- [What's new](#whats-new)
- [For developers](#for-developers)

## Screenshots

<table>
  <tr>
    <td width="50%"><img src="docs/images/library.jpg" alt="A movie library grid with a details panel for the focused film"><br><sub><b>Libraries.</b> Browse a grid with the focused title's details beside it. Each library has its own search and genre filter.</sub></td>
    <td width="50%"><img src="docs/images/movie-detail.jpg" alt="A film's page with Play, Unwatched, Favorite and Trailer buttons, then cast and crew"><br><sub><b>Film pages.</b> Description, rating, cast and similar titles, all from your server.</sub></td>
  </tr>
  <tr>
    <td width="50%"><img src="docs/images/episode-detail.jpg" alt="An episode page showing resume progress, format badges and the next episode"><br><sub><b>Episodes.</b> Resume where you stopped, see what's left in the season, and jump to the next episode.</sub></td>
    <td width="50%"><img src="docs/images/player.jpg" alt="The player with its controls up, showing the time of day and a Next Episode hint"><br><sub><b>The player.</b> The time of day shows while the controls are up. On an episode, press Down for the next one.</sub></td>
  </tr>
  <tr>
    <td width="50%"><img src="docs/images/playback-options.jpg" alt="The Playback Options menu with audio, subtitle, sleep timer and diagnostics choices"><br><sub><b>Playback Options.</b> Press Menu during a video to choose audio, subtitles and a sleep timer.</sub></td>
    <td width="50%"><img src="docs/images/settings.jpg" alt="The Settings screen: Login, Customization, Playback, Language, crash reports and About"><br><sub><b>Settings.</b> Servers and accounts, themes, playback, and six languages.</sub></td>
  </tr>
</table>

## Will it work on my Fire TV?

Astra runs on **Fire TV devices with Vega OS 1.2 or later**. That's the newer
generation of Fire TV, the ones where the official Jellyfin app isn't
available.

If your Fire TV runs Fire OS, which is Android-based and covers most older
sticks, Cubes and TVs, use the official Jellyfin app from the Appstore instead.
If Astra doesn't appear when you search the Appstore on your device, your
device probably runs Fire OS.

You also need:

- a **Jellyfin server** you can reach from the Fire TV, on your home network
  or over the internet;
- a Jellyfin **account** on that server. If someone else runs the server, ask
  them for one.

## Setting it up

The first run takes a couple of minutes, and only one person has to do it.

### 1. Install Astra

On the Fire TV, search for **Astra** and install it. Or open the
[Appstore listing](https://www.amazon.com/gp/mas/dl/android?p=com.astra.tv)
in a browser, sign in with the same Amazon account as your Fire TV, and send
it to the device.

The first time Astra opens, it asks which language to use: English, German,
Spanish, French, Italian or Portuguese.

### 2. Connect to your server

<img src="docs/images/setup-server-type.jpg" alt="The 'What are you connecting to?' screen with Jellyfin and Emby (coming soon)" width="560">

Choose **Jellyfin**. Astra then looks for Jellyfin servers on your home
network and lists any it finds. Pick yours.

If your server isn't listed, for example because it's somewhere else on the
internet, type its address **in full**, including `http://` or `https://`
and the port:

| Where the server is | What to type |
| --- | --- |
| On your home network | `http://192.168.1.50:8096`, using your server's own IP address |
| On the internet, behind a domain | `https://jellyfin.example.com` |

Tip: copy the address your phone or laptop uses to open Jellyfin in a
browser. If that works there, it will work in Astra.

### 3. Sign in

<img src="docs/images/setup-sign-in.jpg" alt="The sign-in choice: Quick Connect (recommended) or Username & password" width="560">

- **Quick Connect (recommended).** Astra shows a short code. On a phone or
  laptop that's already signed in to Jellyfin, open your profile, choose
  **Quick Connect**, and enter the code. You never type a password with the
  remote. If Astra says Quick Connect is off, a server admin can turn it on
  under **Dashboard > General**.
- **Username & password.** Type them with the on-screen keyboard.

### 4. Answer two questions

<img src="docs/images/setup-questions.jpg" alt="Step 1 of 2: Can your server convert video? Yes, No, or I don't know" width="560">

Astra asks whether your server has a graphics card for converting video, and
whether your sound is stereo or surround. **"I don't know" is fine**: Astra
works it out from your first few plays. You can change both later in
**Settings > Playback > Server transcoding** and **Audio output**.

### 5. Add the rest of the household (optional)

Each person can sign in with their own Jellyfin account, so everyone gets
their own Continue Watching and watch history. Press **Up** on Home, choose
the profile button at the top left, and pick **Add user**. You can add
accounts on other servers the same way.

That's it. If something doesn't work, the
[troubleshooting guide](https://watchastra.com/help/) covers the common
problems.

## What it does

**Movies and TV**

- Continue Watching, Next Up, and resume from where you stopped, kept in sync
  with your server.
- Search the whole server, or search one library and filter it by genre.
- Choose audio and subtitle tracks, with preferred languages and adjustable
  subtitle size, color and background. A track you pick during a series is
  kept for its next episodes.
- Skip Intro and Skip Credits using your server's markers, autoplay the next
  episode, and press Down in the player to jump to the next one.
- Seek with the arrows: presses add up into one jump, and holding speeds up.
  Trickplay thumbnails show if your server has them.
- A sleep timer, from 15 minutes to the end of the episode.
- Plays 4K and HDR where your Fire TV and server support it, and asks the
  server to convert anything the device can't play directly.

**Live TV (beta)**, for servers with a tuner or channel plugin:

- A channel list and guide, an On Now row on Home, and Up/Down to change
  channel.
- Record a programme or a series from the guide, and manage recordings.

**Music**

- Artists, albums, genres and playlists, with an A–Z jump rail.
- Music keeps playing while you browse or leave Astra.

**Watching together**

- Join or start a Jellyfin **SyncPlay** group to watch in step with friends on
  any Jellyfin app.

**Around the app**

- Several accounts and servers, switched from Home.
- Three themes (Midnight, Black and Ember) under **Settings > Customization**.
- Burn-in protection when music is playing or a video is paused.
- **Stats for Nerds**: a live overlay showing codecs, bitrate, buffer and
  what the device can decode. It's useful when something won't play.

Not yet supported: Emby and Kodi servers, editing the music queue, and
creating playlists.

## Privacy

Your libraries, artwork, playback and watch progress go only between Astra
and your own server.

Astra also sends crash reports and usage stats to its developer, so problems
can be found and fixed. This is on by default, and you can turn it off in
**Settings > Send crash reports and usage stats**. Reports describe what Astra
was doing and how videos played, such as formats, buffering and errors. They
**never** include titles, artwork, searches, server addresses, usernames or
account details. Reports are kept for up to 12 months and are never sold,
shared or used for advertising.

The full policy is at <https://watchastra.com/privacy/>.

## Getting help

- **Setup, settings and troubleshooting:** <https://watchastra.com/help/>
- **Report a problem or ask for a feature:**
  [open an issue](https://github.com/AmbientFlare/astra-tv/issues)

If a video won't play, please include these, because they make it far easier
to fix:

- the Astra version and build, from **Settings > About**;
- your Jellyfin server version, and whether it converts video on a graphics
  card;
- the file's container, video and audio formats and resolution. Stats for
  Nerds shows these;
- whether the same file plays in another Jellyfin app.

Turning on crash reports helps too. A crash then reaches the developer even
if nobody files an issue.

## What's new

**1.7.1** (December 4, 2026) adds a clock and Next Episode on Down in the
player, and fixes several crashes. See:

- [watchastra.com/releases](https://watchastra.com/releases/), the plain-English
  release notes;
- [GitHub Releases](https://github.com/AmbientFlare/astra-tv/releases), one
  per version tag;
- [CHANGELOG.md](CHANGELOG.md), the full history back to 1.0.0;
- [docs/release-validation.md](docs/release-validation.md), for how each
  release was tested on a device.

## For developers

Astra is React Native for Vega (Hermes), written in TypeScript. Package ID
`com.astra.tv`, main component `com.astra.tv.main`.

Install the [Vega SDK](https://developer.amazon.com/docs/vega/overview.html),
then:

```sh
npm install
npm run build:debug
```

Checks:

```sh
npm run lint
npx tsc --noEmit
npm test -- --runInBand
```

Store package:

```sh
PATH=/path/to/vega/bin:$PATH npm run build:submission
```

Fire TV sticks are armv7, so `build/armv7-release/astra_armv7.vpkg` is the
package to install on a device and to upload to the Appstore.
`npm run build:vvd` builds the x86_64 package, which is only for the Vega
Virtual Device: real sticks refuse it or can't load its native modules.

Install and launch on a device:

```sh
vega device install-app --device <deviceId> --packagePath <packageFile>
vega device launch-app --device <deviceId> --appName com.astra.tv.main
```

Never use `vega run-app` for an upgrade. It uninstalls the existing package
and deletes app data first.

`scripts/stick/` has a scripted test suite that drives a real stick:
playback, seeking, menus, leaving and resuming.

Further reading:

- [Implementation status and playback findings](docs/IMPLEMENTATION_STATUS.md)
- [Vega audio and music playback](AUDIO-EDITION.md)
- [Music playback research](docs/music-support-notes.md)
- [Crash and ANR analysis](docs/crash-investigation-2026-08-13.md)
- [Emby compatibility analysis](docs/emby-support-notes.md)
- [Deferred engineering work](docs/deferred-work.md)
- [Jellyfin Android TV reference inventory](docs/reference-inventory.md)

## Acknowledgements

Astra is developed by AmbientFlare. Code from outside contributors ships in
Astra. Each of them is thanked by name, with their pull requests, in
[CONTRIBUTORS.md](CONTRIBUTORS.md):

- [@gerritsa](https://github.com/gerritsa): faster seeking with Trickplay
  previews, and subtitle appearance (1.5.1)
- [@toomanybyt3s](https://github.com/toomanybyt3s): decoder width ceiling for
  HD-only devices (1.5.1)
- [@brontodev](https://github.com/brontodev): Skip Credits and Next Episode
  (1.2.1)

Thanks also to everyone who reported problems and tested builds on their own
hardware. They're credited there too.

## License

Astra is source-available under the Astra Source-Available License
(Reference-Only) v1.0. See [LICENSE.md](LICENSE.md) and
[NOTICES.md](NOTICES.md).
