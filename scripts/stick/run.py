#!/usr/bin/env python3
"""On-stick playback tests. See README.md in this directory.

The steps run in order on one stick and share its state: each one starts
where the last one left the app. The run stops at the first failure, because
every later step would be starting from the wrong screen.
"""

import argparse
import os
import re
import shlex
import subprocess
import sys
import time
from typing import Callable, Dict, List, Optional, Tuple

from PIL import ImageStat

from stick import Stats, Stick, StickError

REPO = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
# From Row 1 (one Down from the hero), focus is the first Continue Watching
# card on the test fixture.
DEFAULT_ITEM_PATH = 'ENTER'
# Home opens on the hero; its More Info pill is the landmark.
HERO_LANDMARK = 'More Info'
HOME_LANDMARKS = (HERO_LANDMARK, 'Continue Watching', 'On Now')
# The library page: the old one says Sort by; the new one has Filter, and
# Shuffle in libraries that can shuffle.
LIBRARY_LANDMARKS = ('Sort by', 'Filter', 'Shuffle')
# The detail page: the old one spells out Favorite; the new one has icon
# buttons, with More Like This under them.
DETAIL_LANDMARKS = ('Favorite', 'More Like This')
RAIL_LABELS = ('Home', 'Search', 'Favorites', 'Watch Together', 'Settings')
# The Music page's two tabs.
MUSIC_LANDMARKS = ('Artists', 'Albums')
# Where its tiles are drawn, clear of the menu, the count and the letters.
MUSIC_TILES_BOX = (0.13, 0.15, 0.75, 0.9)


# Long enough for the system to suspend JS and look for a held decoder.
BACKGROUND_HOLD_SECONDS = 20
# Far enough into a two-hour film for the server to keep a resume point.
RESUME_MIN_SECONDS = 480
# Three steps back is about 30 s; less than half of that is not a seek.
SEEK_BACK_MIN_SECONDS = 12


# How long a pause must last before the server's sweep, run with a one-minute
# limit, counts the session as idle.
SWEEP_IDLE_SECONDS = 80


class Failed(Exception):
    pass


class Skipped(Exception):
    pass


class Server:
    """The media server's transcode folder, read over ssh.

    Only the steps that check what the server keeps on disk need it, and
    they are skipped when it is not configured.
    """

    def __init__(self) -> None:
        self.host = os.environ.get('ASTRA_STICK_SERVER')
        self.folder = os.environ.get('ASTRA_STICK_TRANSCODES')
        self.sweep_command = os.environ.get('ASTRA_STICK_SWEEP')

    def require(self, sweep: bool = False) -> None:
        if not self.host or not self.folder:
            raise Skipped('set ASTRA_STICK_SERVER and ASTRA_STICK_TRANSCODES')
        if sweep and not self.sweep_command:
            raise Skipped('set ASTRA_STICK_SWEEP')

    def run(self, command: str) -> str:
        result = subprocess.run(
            ['ssh', '-o', 'BatchMode=yes', '-o', 'ConnectTimeout=10',
             str(self.host), command],
            capture_output=True, text=True, timeout=90, check=False,
        )
        if result.returncode != 0:
            raise Failed(
                'Could not run a command on the server: '
                + (result.stderr.strip() or 'exit %d' % result.returncode)
            )
        return result.stdout

    def sessions(self) -> Dict[str, int]:
        """Files held per transcode session, keyed by the session's prefix."""
        counts: Dict[str, int] = {}
        listing = self.run('ls -- %s' % shlex.quote(str(self.folder)))
        for name in listing.split():
            if re.match(r'[0-9a-f]{32}', name):
                counts[name[:32]] = counts.get(name[:32], 0) + 1
        return counts

    def sweep(self) -> None:
        self.run(str(self.sweep_command))


def expected_build() -> str:
    with open(os.path.join(REPO, 'src', 'config', 'app.ts')) as source:
        match = re.search(r"BUILD_NUMBER = '([^']+)'", source.read())
    if not match:
        raise Failed('Could not read BUILD_NUMBER from src/config/app.ts')
    return match.group(1)


class Session:
    def __init__(self, stick: Stick, item_path: List[str]):
        self.stick = stick
        self.item_path = item_path
        # The process the run started with. A different one later means the
        # app crashed or was ended and came back, whatever the screen shows.
        self.pid: Optional[int] = None
        self.server = Server()
        self.home_landmark: Optional[str] = None

    def expect_same_process(self, state: str = 'VISIBLE') -> None:
        pid, now = self.stick.process()
        if pid is None:
            raise Failed('Astra is no longer running.')
        if pid != self.pid:
            raise Failed(
                'Astra restarted: process %s became %s.' % (self.pid, pid)
            )
        if now != state:
            raise Failed('Astra is %s, expected %s.' % (now, state))

    # -- helpers -----------------------------------------------------------

    def read(self, name: str, tries: int = 4) -> Stats:
        """Reads the stats panel, allowing for a frame the OCR cannot read."""
        stats = self.stick.stats(name)
        for _ in range(tries - 1):
            if stats.position is not None:
                break
            time.sleep(1)
            stats = self.stick.stats(name)
        return stats

    def position(self, name: str) -> int:
        stats = self.read(name)
        if stats.black:
            raise Failed('The screen is completely black.')
        if stats.position is None:
            raise Failed(
                'No position on screen. Is Settings > Stats for Nerds on, '
                'and is the player showing?'
            )
        if not stats.no_failure:
            raise Failed('The player recorded a failure:\n' + stats.text)
        return stats.position

    def expect_advancing(self, name: str, timeout: float = 45) -> int:
        deadline = time.time() + timeout
        last: Optional[int] = None
        while time.time() < deadline:
            stats = self.read(name, tries=1)
            if stats.position is not None:
                if last is not None and stats.position > last:
                    if not stats.no_failure:
                        raise Failed('The player recorded a failure:\n' + stats.text)
                    return stats.position
                last = stats.position
            time.sleep(2)
        raise Failed('Playback is not advancing (last position: %s).' % last)

    def expect_any(
        self, name: str, landmarks: Tuple[str, ...], timeout: float = 20
    ) -> str:
        """Wait until any one of the landmarks is on screen."""
        deadline = time.time() + timeout
        while True:
            text = self.stick.screen_text(name)
            if has_any(text, landmarks):
                return text
            if time.time() > deadline:
                raise Failed(
                    'Expected %s on screen.'
                    % ' or '.join('"%s"' % x for x in landmarks)
                )
            time.sleep(1.5)

    def expect_detail(self, name: str, timeout: float = 20) -> str:
        return self.expect_any(name, DETAIL_LANDMARKS, timeout)

    def expect_text(self, name: str, wanted: str, timeout: float = 30) -> str:
        text = self.stick.wait_for_text(name, wanted, timeout)
        if text is None:
            raise Failed('Expected "%s" on screen.' % wanted)
        return text

    def expect_home_landmark(self, name: str, timeout: float = 30) -> str:
        """Wait for visible Home content; On Now is the documented fallback."""
        deadline = time.time() + timeout
        text = ''
        while time.time() < deadline:
            text = self.stick.screen_text(name)
            for landmark in HOME_LANDMARKS:
                if landmark.lower() in text.lower():
                    self.home_landmark = landmark
                    return landmark
            time.sleep(1.5)
        raise Failed(
            'Home did not show the hero, Continue Watching or On Now. Check '
            'the Home rows and server content. Last screen text: ' + text
        )

    def to_row_one(self, name: str) -> None:
        """Down from the hero, if Home is showing it, onto Row 1."""
        if HERO_LANDMARK.lower() in self.stick.screen_text(name).lower():
            self.stick.press('DOWN')
            time.sleep(1.5)

    def require_continue_card(self, name: str) -> None:
        self.to_row_one(name + '-hero')
        text = self.stick.screen_text(name)
        if 'continue watching' not in text.lower():
            text += ' ' + self.stick.screen_text_crop(
                name + '-row-header', (205, 75, 550, 110)
            )
        if 'continue watching' not in text.lower():
            raise Failed(
                'Playback checks require the dedicated Continue Watching '
                'fixture card. The Home landmark was %s.'
                % (self.home_landmark or 'not detected')
            )

    def expect_rail_state(self, opened: bool, name: str, timeout: float = 8) -> str:
        deadline = time.time() + timeout
        text = ''
        while time.time() < deadline:
            text = self.stick.screen_text_left(name)
            # The focused item is white on the accent pill, which the OCR
            # often drops, so any three of the menu's labels will do.
            has_rail_labels = sum(
                label.lower() in text.lower()
                for label in RAIL_LABELS
            ) >= 3
            if has_rail_labels == opened:
                return text
            time.sleep(1)
        state = 'open' if opened else 'closed'
        raise Failed(
            'The left-side OCR did not prove the rail was %s. Last text: %s'
            % (state, text)
        )

    def open_rail(self, name: str) -> Tuple[bool, bool, bool]:
        """Left into the menu. Returns whether it lists Genres, Live TV and
        Music.

        Focus starts on Home. Genres follows Favorites on builds that have
        it; Live TV and Music come next, before Watch Together, only when
        the server has them.
        """
        self.stick.press('LEFT')
        text = self.expect_rail_state(True, name)
        # Whole, capitalised words: the hero's synopsis shows beside the
        # menu, and it could mention music in passing.
        words = text.split()
        return (
            'Genres' in words,
            bool(re.search(r'\bLive TV\b', text)),
            'Music' in words,
        )

    def back_home(self, name: str) -> None:
        self.stick.press('BACK')
        self.expect_rail_state(False, name + '-rail')
        self.expect_home_landmark(name, 15)

    def open_exit_prompt(self) -> None:
        # Back hides the controls first if they are up, then asks. A third
        # press would dismiss the prompt again, so look after each one.
        for attempt in range(3):
            self.stick.press('BACK')
            time.sleep(1)
            if self.stick.wait_for_text('exit-prompt', 'Stop Playback', 2):
                return
        raise Failed('Back did not bring up the Stop Playback prompt.')

    def leave_player(self) -> None:
        """Stops playback the way a viewer would, if the player is up.

        Ending the app instead never tells the server to stop, and its
        transcode keeps running there.
        """
        for attempt in range(3):
            text = self.stick.screen_text('cleanup')
            if 'Stop Playback' in text:
                self.stick.press('RIGHT', 'ENTER')
                return
            # The stats panel is only drawn over the player. A player that
            # never started closes on the first Back, without asking.
            if 'Stats for Nerds' not in text:
                return
            self.stick.press('BACK')
            time.sleep(1)

    def play_from_detail(self, name: str) -> None:
        self.play_from_start(name + '-buttons')
        self.expect_advancing(name)

    def detail_play_label(self, name: str) -> str:
        # The Resume pill is outside the centre OCR crop. Its adjacent
        # start-over control is icon-only until focused in Astra 2.0.
        # How far down it sits depends on how much is written above it.
        return self.stick.screen_text_bands(
            name, (55, 375), range(398, 640, 25), 57
        ).lower()

    def play_from_start(self, name: str) -> None:
        text = self.stick.screen_text(name).lower()
        if 'play from start' in text or 'resume' in self.detail_play_label(name + '-pill'):
            self.stick.press('RIGHT', 'ENTER')
        else:
            self.stick.press('ENTER')

    def finished_transcode(self, before: Dict[str, int]) -> Tuple[str, int]:
        """Waits for the server to finish transcoding what is playing.

        Returns the session's prefix and how many files it holds. A server
        that throttles never finishes early; these steps are about one that
        does not.
        """
        deadline = time.time() + 420
        last: Tuple[str, int] = ('', 0)
        while time.time() < deadline:
            new = {
                prefix: count
                for prefix, count in self.server.sessions().items()
                if prefix not in before
            }
            if new:
                current = max(new.items(), key=lambda item: item[1])
                if current == last:
                    return current
                last = current
            time.sleep(15)
        if not last[1]:
            raise Skipped('this title is not transcoded on the server')
        raise Skipped('the server did not finish the transcode in 7 minutes')

    # -- steps -------------------------------------------------------------

    def launch(self) -> None:
        stick = self.stick
        stick.wake_screensaver()
        if stick.process()[1] == 'VISIBLE':
            # Ending Astra mid-film leaves the server transcoding the rest
            # of it into its cache, about 10 GB a time on the lab server.
            self.leave_player()
        stick.terminate()
        time.sleep(1)
        stick.launch()
        time.sleep(6)
        if "what's new" in stick.screen_text('launch').lower():
            stick.press('ENTER')
        self.expect_text('home', HERO_LANDMARK, 30)
        self.home_landmark = HERO_LANDMARK
        self.pid, state = self.stick.process()
        if self.pid is None or state != 'VISIBLE':
            raise Failed('Astra is not in the foreground after launch.')

    def open_item(self) -> None:
        # Select plays directly from Home. Open the card's Details via Menu.
        self.require_continue_card('open-item-home')
        self.stick.press(*self.item_path[:-1])
        self.stick.press('MENU')
        time.sleep(1)
        menu = self.stick.screen_text('item-menu').lower()
        if 'details' in menu and 'mark as' in menu:
            # Details follows Play/Resume, optional Restart, Watched and Favorite.
            steps = 4 if 'play from beginning' in menu else 3
            self.stick.press(*(['DOWN'] * steps), 'ENTER')
            self.expect_any('detail-content', ('More Like This', 'Cast & Crew'))
        self.expect_detail('detail', 20)

    def hero_open(self) -> None:
        # Home opens with focus on the hero; Select opens its film, or its
        # grid when the hero happens to be a collection.
        self.stick.press('ENTER')
        self.expect_any('hero-detail', DETAIL_LANDMARKS + LIBRARY_LANDMARKS)
        self.stick.press('BACK')
        self.expect_text('hero-back', HERO_LANDMARK, 15)

    def rail(self) -> None:
        genres, live_tv, music = self.open_rail('rail-open')
        # Home, Search, Favorites, [Genres], [Live TV], [Music], Watch
        # Together, then Libraries, which folds out to list every library.
        self.stick.press(*['DOWN'] * (4 + genres + live_tv + music))
        self.stick.press('ENTER')
        time.sleep(1)
        self.stick.press('DOWN', 'ENTER')
        self.expect_rail_state(False, 'rail-closed')
        self.expect_any('rail-library', LIBRARY_LANDMARKS)
        self.back_home('rail-home')

    def rail_music(self) -> None:
        genres, live_tv, music = self.open_rail('music-rail')
        if not music:
            self.stick.press('RIGHT')
            self.expect_rail_state(False, 'music-rail-closed')
            raise Skipped('the server has no music library')
        self.stick.press(*['DOWN'] * (3 + genres + live_tv))
        self.stick.press('ENTER')
        for landmark in MUSIC_LANDMARKS:
            self.expect_text('music', landmark, 20)
        self.expect_music_tiles()
        self.back_home('music-home')

    def expect_music_tiles(self) -> None:
        """The tab names show even when the list under them draws nothing."""
        deadline = time.time() + 20
        while time.time() < deadline:
            if has_picture(self.stick.shot('music-tiles'), MUSIC_TILES_BOX):
                return
            time.sleep(1)
        raise Failed('Music opened, but its list is empty on screen.')

    def one_press_play(self) -> None:
        # require_continue_card moves Down off the hero onto Row 1.
        self.require_continue_card('one-press-home')
        self.stick.press(*self.item_path, gap=2.5)
        self.expect_advancing('one-press-play')
        self.open_exit_prompt()
        self.stick.press('RIGHT', 'ENTER')
        self.expect_home_landmark('one-press-home', 20)

    def start(self) -> None:
        self.play_from_start('detail-buttons')
        position = self.expect_advancing('start')
        if position > 60:
            raise Failed('Started at %d s, not at the beginning.' % position)
        stats = self.read('start-build')
        wanted = expected_build()
        if stats.build != wanted:
            raise Failed(
                'The stick is running build %s, not %s from this checkout. '
                'Install the current package first (--install).'
                % (stats.build, wanted)
            )

    def pause_and_resume(self) -> None:
        self.stick.press('PLAYPAUSE')
        time.sleep(2)
        first = self.position('paused-1')
        time.sleep(4)
        second = self.position('paused-2')
        if abs(second - first) > 1:
            raise Failed('Paused, but moved from %d s to %d s.' % (first, second))
        self.stick.press('PLAYPAUSE')
        self.expect_advancing('resumed')

    def seek_forward(self) -> None:
        before = self.position('seek-fwd-before')
        # No OK afterwards: the seek commits itself, and OK would then pause.
        self.stick.press('RIGHT', 'RIGHT', 'RIGHT')
        after = self.expect_advancing('seek-fwd-after')
        if after < before + 20:
            raise Failed(
                'Three steps forward went from %d s to only %d s.'
                % (before, after)
            )

    def seek_back(self) -> None:
        before = self.position('seek-back-before')
        read_at = time.time()
        self.stick.press('LEFT', 'LEFT', 'LEFT')
        after = self.expect_advancing('seek-back-after')
        # Playback runs on while the screen is being read, and over a slow
        # link that takes longer than the seek goes back. Compare with where
        # the film would have been had nothing been pressed.
        unseeked = before + int(time.time() - read_at)
        if after >= unseeked - SEEK_BACK_MIN_SECONDS:
            raise Failed(
                'Three steps back went from %d s to %d s, where playing on '
                'would have reached %d s.' % (before, after, unseeked)
            )

    def options_panel(self) -> None:
        self.stick.press('MENU')
        text = self.expect_text('options', 'Playback Options', 8)
        for label in ('Audio', 'Subtitles', 'Sleep timer'):
            if label not in text:
                raise Failed('The options panel is missing "%s".' % label)
        self.stick.press('BACK')
        time.sleep(1)
        if self.stick.wait_for_text('options-closed', 'Playback Options', 0):
            raise Failed('Back did not close the options panel.')
        self.expect_advancing('options-after')

    def exit_stay(self) -> None:
        self.open_exit_prompt()
        self.stick.press('ENTER')  # Stay has focus.
        self.expect_advancing('stayed')

    def exit_leave(self) -> None:
        self.open_exit_prompt()
        self.stick.press('RIGHT', 'ENTER')
        self.expect_detail('left', 15)

    def play_again(self) -> None:
        # A second session right after the first was torn down.
        self.stick.press('ENTER')
        self.expect_advancing('again')

    def resume(self) -> None:
        # The server keeps a resume point only past the first few percent of
        # a title, so go well in before leaving.
        saved = 0
        for attempt in range(6):
            self.stick.press_burst('RIGHT', 12)
            saved = self.expect_advancing('resume-far')
            if saved >= RESUME_MIN_SECONDS:
                break
        else:
            raise Failed('Could not seek far enough in (reached %d s).' % saved)
        self.open_exit_prompt()
        self.stick.press('RIGHT', 'ENTER')
        self.expect_detail('resume-detail', 15)
        if 'resume' not in self.detail_play_label('resume-pill'):
            self.expect_text('resume-label', 'Resume', 10)
        self.stick.press('ENTER')
        resumed = self.expect_advancing('resumed-at')
        # It may back up a little to a keyframe, and a few seconds pass
        # between the two readings.
        if not saved - 30 <= resumed <= saved + 90:
            raise Failed(
                'Left at %d s but Resume started at %d s.' % (saved, resumed)
            )

    def background(self) -> None:
        # Vega ends an app that still holds a decoder in the background, so
        # the same process still being there afterwards is the test of the
        # release path.
        self.stick.send_home()
        deadline = time.time() + 10
        while self.stick.process()[1] != 'NOT_VISIBLE':
            if time.time() > deadline:
                raise Failed('Home did not send Astra to the background.')
            time.sleep(1)
        time.sleep(BACKGROUND_HOLD_SECONDS)
        self.expect_same_process('NOT_VISIBLE')
        self.stick.bring_forward()
        # The player gives way to the page it was opened from.
        self.expect_detail('foreground', 20)
        self.expect_same_process()
        self.stick.press('ENTER')
        self.expect_advancing('after-background')
        self.open_exit_prompt()
        self.stick.press('RIGHT', 'ENTER')
        self.expect_detail('end', 15)


    def force_close(self) -> None:
        # An app ended mid-film never tells the server it stopped, and the
        # server keeps the whole transcode. The next launch has to say so.
        self.server.require()
        before = self.server.sessions()
        self.play_from_detail('force-close')
        prefix, files = self.finished_transcode(before)
        self.stick.terminate()
        time.sleep(20)
        if not self.server.sessions().get(prefix):
            raise Skipped('the server removed the transcode by itself')
        self.stick.launch()
        time.sleep(6)
        self.expect_home_landmark('relaunch', 30)
        self.pid, state = self.stick.process()
        if self.pid is None or state != 'VISIBLE':
            raise Failed('Astra is not in the foreground after relaunch.')
        deadline = time.time() + 45
        while self.server.sessions().get(prefix):
            if time.time() > deadline:
                raise Failed(
                    'The server still holds the %d files of the session '
                    'that was cut off.' % files
                )
            time.sleep(5)

    def sweep(self) -> None:
        # The server deletes transcodes nobody has read for a while. A
        # viewer who comes back to a paused film after that must still be
        # able to carry on.
        self.server.require(sweep=True)
        # The step before leaves Astra on Home, unless it was skipped.
        if not is_detail(self.stick.screen_text('sweep-where')):
            self.open_item()
        before = self.server.sessions()
        self.play_from_detail('sweep')
        prefix, files = self.finished_transcode(before)
        self.stick.press('PLAYPAUSE')
        time.sleep(2)
        paused = self.position('sweep-paused')
        time.sleep(SWEEP_IDLE_SECONDS)
        self.server.sweep()
        if self.server.sessions().get(prefix):
            raise Skipped('the sweep left the paused session in place')
        self.stick.press('PLAYPAUSE')
        # Well past what the player had buffered when it was paused.
        deadline = time.time() + 120
        reached = paused
        while reached < paused + 45:
            if time.time() > deadline:
                raise Failed(
                    'Paused at %d s; after the sweep playback only reached '
                    '%d s.' % (paused, reached)
                )
            time.sleep(5)
            stats = self.read('sweep-after', tries=1)
            if stats.position is not None:
                if not stats.no_failure:
                    raise Failed('The player recorded a failure:\n' + stats.text)
                reached = stats.position
        self.open_exit_prompt()
        self.stick.press('RIGHT', 'ENTER')
        self.expect_home_landmark('sweep-end', 15)


def has_any(text: str, landmarks: Tuple[str, ...]) -> bool:
    lower = text.lower()
    return any(mark.lower() in lower for mark in landmarks)


def has_picture(image, box: Tuple[float, float, float, float]) -> bool:
    """Whether that part of the screen holds more than plain background."""
    width, height = image.size
    left, top, right, bottom = box
    crop = image.crop((int(left * width), int(top * height),
                       int(right * width), int(bottom * height)))
    return ImageStat.Stat(crop.convert('L')).stddev[0] > 10


def is_detail(text: str) -> bool:
    return has_any(text, DETAIL_LANDMARKS)


STEPS: List[Tuple[str, str]] = [
    ('launch', 'Cold start reaches the Home hero'),
    ('hero_open', 'Select on the hero opens its detail page; Back returns'),
    ('rail', 'Libraries folds out in the menu and opens a library'),
    ('rail_music', 'Music in the menu opens the Music page'),
    ('one_press_play', 'Select on the launch card starts playback'),
    ('open_item', 'Home to a detail page'),
    ('start', 'Playback starts and advances, on this build'),
    ('pause_and_resume', 'Pause holds the position; resume moves on'),
    ('seek_forward', 'Seek forward lands ahead and keeps playing'),
    ('seek_back', 'Seek back lands behind and keeps playing'),
    ('options_panel', 'Menu opens Playback Options; Back closes it'),
    ('exit_stay', 'Back asks before stopping; Stay keeps playing'),
    ('exit_leave', 'Leave returns to the detail page'),
    ('play_again', 'A second session starts after the first'),
    ('resume', 'Leaving mid-film offers Resume, and it picks up there'),
    ('background', 'Home during playback: Astra survives and plays again'),
    ('force_close', 'Ended mid-film: the next launch frees the transcode'),
    ('sweep', 'Playback carries on after the server sweeps a paused film'),
]


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__.split('\n')[0])
    parser.add_argument('--install', metavar='VPKG', help='install this package first')
    parser.add_argument('--app-id', default='com.astra.tv.main',
                        help='application id to inspect or launch')
    parser.add_argument('--extended', action='store_true', help='include thread roles with --observe')
    parser.add_argument('--observe', action='store_true',
                        help='sample app and system memory without input or lifecycle changes')
    parser.add_argument('--count', type=int, default=12,
                        help='number of read-only samples in --observe mode')
    parser.add_argument('--interval', type=float, default=5.0,
                        help='seconds between samples in --observe mode')
    parser.add_argument('--list', action='store_true', help='list the steps and exit')
    args = parser.parse_args()
    from observe import valid_app_id
    if not valid_app_id(args.app_id):
        parser.error('--app-id must be a package/component identifier')
    if args.count <= 0 or args.interval <= 0:
        parser.error('--count and --interval must be positive')
    if args.extended and not args.observe:
        parser.error('--extended requires --observe')
    if args.observe:
        from observe import run_observer
        return run_observer(os.environ.get('ASTRA_STICK'), args.app_id,
                            args.count, args.interval, extended=args.extended)
    if args.list:
        for name, title in STEPS:
            print('%-18s %s' % (name, title))
        return 0

    out_dir = os.path.join(
        REPO, 'tmp', 'stick-test', time.strftime('%Y%m%d-%H%M%S')
    )
    selected_serial = os.environ.get('ASTRA_STICK')
    try:
        stick = Stick(selected_serial, out_dir, args.app_id)
        if args.install:
            print('Installing %s' % args.install)
            stick.install(args.install)
    except StickError as error:
        message = str(error)
        if selected_serial:
            message = message.replace(selected_serial, '[device]')
        print(message, file=sys.stderr)
        return 2
    item_path = os.environ.get('ASTRA_STICK_ITEM_PATH', DEFAULT_ITEM_PATH)
    session = Session(stick, [key.strip() for key in item_path.split(',')])

    print('Stick selected, build %s' % expected_build())
    print('Screenshots: %s\n' % out_dir)
    stick.start_log()
    try:
        return run_steps(stick, session)
    finally:
        try:
            log = stick.stop_log()
        except (StickError, OSError, subprocess.SubprocessError):
            log = None
        if log:
            print('Stick log: %s' % log)
            lost = stick.display_lost_time(log)
            if lost:
                print(
                    'The stick lost its TV at %s (stick time): the TV went '
                    'to standby or the HDMI link dropped. The stick ends '
                    'every app when that happens, so a failure after it is '
                    'not Astra\'s. Keep the TV on, on the stick\'s input, '
                    'and run again.' % lost
                )


def run_steps(stick: Stick, session: Session) -> int:
    skipped_steps = 0
    for index, (name, title) in enumerate(STEPS):
        step: Callable[[], None] = getattr(session, name)
        started = time.time()
        try:
            step()
            session.expect_same_process()
        except Skipped as reason:
            skipped_steps += 1
            print('skip  %s (%s)' % (title, reason))
            try:
                session.leave_player()
            except (Failed, StickError):
                pass
            continue
        except (Failed, StickError) as error:
            print('FAIL  %s' % title)
            message = str(error).replace(stick.serial, '[device]')
            print('      %s' % message.replace('\n', '\n      '))
            try:
                stick.shot('FAILED-' + name)
                session.leave_player()
            except (Failed, StickError):
                pass
            print(
                '\n%d passed, 1 failed, %d skipped, %d not run.'
                % (index - skipped_steps, skipped_steps,
                   len(STEPS) - index - 1)
            )
            return 1
        print('ok    %s (%.0f s)' % (title, time.time() - started))
    if skipped_steps:
        print(
            '\n%d steps passed, %d skipped.'
            % (len(STEPS) - skipped_steps, skipped_steps)
        )
    else:
        print('\nAll %d steps passed.' % len(STEPS))
    return 0


if __name__ == '__main__':
    sys.exit(main())
