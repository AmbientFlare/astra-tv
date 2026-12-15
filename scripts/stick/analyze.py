"""Bounded, offline analysis of observer, playback and validation JSONL.

No input strings, paths, device identities or server metadata appear in output.
Percentiles use a deterministic reservoir. Process trends use equal sample
counts in chronological order. Only compare equivalent devices and workloads.
"""
import argparse
from collections import Counter, defaultdict
import json
import math
from pathlib import Path
import random
import statistics

LIMIT = 2_000_000
LINE = 262144
CAPACITY = 8192
SOURCES = ('Pss', 'Rss', 'Private_Dirty', 'Threads', 'Pss_File', 'Pss_Anon',
           'Pss_Shmem', 'SwapPss', 'decoder', 'render', 'js', 'network', 'audio',
           'other', 'MemAvailable', 'heapMb', 'externalMb', 'allocatedMb')
FAILURES = ('session.failed', 'report.error', 'shaka.load.error', 'playback.error',
            'playback.stalled', 'http.failure')
KNOWN = ('app.start', 'app.background', 'app.foreground', 'home.fullyDrawn',
         'launch.splashHidden', 'decoder.release', 'decoder.ready', 'session.end',
         'playback.playing', 'playback.decision', 'handoff.navigate', 'handoff.released',
         'handoff.start', 'card.summary', 'playback.waiting',
         'shaka.load.start', 'shaka.load.done', 'session.request', 'session.start',
         'request.summary', 'tailnet.start', 'tailnet.stop', 'tailnet.state',
         'hb', 'resources', 'app.memoryWarning', 'memory.trim') + FAILURES


def numeric(x):
    return type(x) in (int, float) and abs(x) < 1e20 and math.isfinite(x)


class Series:
    def __init__(self):
        self.values = []
        self.count = 0
        self.rng = random.Random(0)
        self.minimum = math.inf
        self.maximum = -math.inf

    def add(self, value):
        if not numeric(value):
            return
        self.count += 1
        self.minimum = min(self.minimum, value)
        self.maximum = max(self.maximum, value)
        if self.count <= CAPACITY:
            self.values.append((self.count, value))
        else:
            j = self.rng.randrange(self.count)
            if j < CAPACITY:
                self.values[j] = (self.count, value)

    def report(self, trend=False):
        values = sorted(x for _, x in self.values)
        result = {'n': self.count, 'min': self.minimum, 'max': self.maximum,
                  'median': statistics.median(values)}
        for p in (95, 99):
            result['p'+str(p)] = values[math.ceil(len(values)*p/100)-1]
        if trend and self.count >= 10:
            windows = [[] for _ in range(5)]
            for i, val in self.values:
                windows[5*(i-1)//self.count].append(val)
            if all(windows):
                med = [statistics.median(w) for w in windows]
                result['fifths'] = med
                result['last_minus_first'] = med[-1] - med[0]
        return result


def records(path):
    with open(path, 'rb') as stream:
        for _ in range(LIMIT):
            line = stream.readline(LINE + 1)
            if not line:
                return
            if len(line) > LINE:
                while line and not line.endswith(b'\n'):
                    line = stream.readline(LINE)
                yield None
                continue
            try:
                obj = json.loads(line)
                yield obj if isinstance(obj, dict) else None
            except (ValueError, UnicodeError, RecursionError):
                yield None
        if stream.read(1):
            raise ValueError('capture exceeds row limit')


class MatchedMemory:
    """Compare identical clip windows across the first 100 playing sessions."""

    def __init__(self):
        self.sessions = {}
        self.start = None
        self.invalid = False

    def observe(self, row, app):
        clip, index = row.get('clip'), row.get('transitions')
        pos, dirty = row.get('position'), app.get('Private_Dirty')
        start = app.get('start_ticks')
        if numeric(start):
            if self.start is not None and start != self.start:
                self.invalid = True
            self.start = start
        if (type(clip) is not int or type(index) is not int or not 0 <= index < 100
                or not numeric(pos) or not 10 <= pos <= 40 or row.get('paused')
                or not numeric(dirty) or not numeric(start)):
            return
        # Bound storage even for malformed or unusually frequent polls.
        prior, samples = self.sessions.setdefault(index, (clip, []))
        if prior != clip:
            self.invalid = True
        elif len(samples) < 64:
            samples.append(dirty)

    def report(self):
        if self.invalid:
            return None
        clips = defaultdict(lambda: [[], [], [], []])
        for index, (clip, samples) in self.sessions.items():
            clips[clip][index // 25].append(statistics.median(samples))
        changes = []
        for quarters in clips.values():
            if all(quarters):
                changes.append(statistics.median(quarters[3]) - statistics.median(quarters[0]))
        if changes:
            return {'matched_clips': len(changes), 'increased': sum(x > 0 for x in changes),
                    'min_delta_kib': min(changes), 'median_delta_kib': statistics.median(changes),
                    'max_delta_kib': max(changes)}
        return None


def summary(path):
    matched = MatchedMemory()
    values = defaultdict(Series)
    counts = Counter()
    marks = {}
    prior_clip = prior_time = previous_cpu = None
    last_pos = last_poll = None
    empty = 0
    playing = False
    card_snapshot = None
    for row in records(path):
        if row is None:
            counts['malformed'] += 1
            continue
        counts['rows'] += 1
        if row.get('error'):
            counts['observer_error'] += 1
        app = row.get('app') if isinstance(row.get('app'), dict) else row
        matched.observe(row, app)
        system = row.get('system') if isinstance(row.get('system'), dict) else {}
        details = row.get('d') if isinstance(row.get('d'), dict) else {}
        for key in SOURCES:
            value = app.get(key, details.get(key, system.get(key)))
            if numeric(value):
                values[key].add(value)
        elapsed = row.get('elapsed')
        if numeric(row.get('monotonic_start_ns')):
            elapsed = row['monotonic_start_ns']/1e9
        if numeric(elapsed):
            if prior_time is not None and elapsed > prior_time:
                values['sample_interval_s'].add(elapsed-prior_time)
            prior_time = elapsed
            if all(numeric(app.get(k)) for k in ('utime_ticks','stime_ticks','start_ticks')):
                ticks = app['utime_ticks'] + app['stime_ticks']
                if previous_cpu:
                    start, at, old = previous_cpu
                    if start != app['start_ticks']:
                        counts['process_changes'] += 1
                    elif elapsed > at and ticks >= old:
                        values['cpu_ticks_per_s'].add((ticks-old)/(elapsed-at))
                previous_cpu = app['start_ticks'], elapsed, ticks
        if row.get('method') in ('DirectPlay','DirectStream','Transcode'):
            counts[row['method']] += 1
        if row.get('paused') is True:
            counts['paused_samples'] += 1
        clip = row.get('clip')
        if numeric(row.get('position')):
            values['position_s'].add(row['position'])
        if numeric(clip):
            if prior_clip is not None and clip != prior_clip:
                counts['clip_changes'] += 1
                counts['between_clip_polls'] += empty
                if numeric(elapsed) and numeric(last_poll):
                    values['transition_poll_window_s'].add(elapsed-last_poll)
            elif prior_clip is not None:
                counts['unexplained_empty_polls'] += empty
                if numeric(last_pos) and last_pos == row.get('position') and not row.get('paused'):
                    counts['repeated_positions'] += 1
            prior_clip, last_poll, last_pos = clip, elapsed, row.get('position')
            empty = 0
        elif prior_clip is not None and numeric(elapsed):
            empty += 1
        ev, ts = row.get('ev'), row.get('ts')
        if ev not in KNOWN or not numeric(ts):
            continue
        counts[ev] += 1
        def finish(start, label):
            began = marks.pop(start, None)
            if began is not None and ts >= began:
                values[label].add(ts-began)
        if ev == 'resources' and numeric(details.get('heapMb')):
            values['playing_heapMb' if playing else 'idle_heapMb'].add(details['heapMb'])
        if ev == 'app.start':
            marks.clear()
            card_snapshot = None
            playing = False
            marks['app'] = ts
        elif ev == 'home.fullyDrawn':
            finish('app', 'mount_to_home_ms')
            counts['splash_cap'] += int(details.get('capped') is True)
        elif ev == 'shaka.load.start':
            marks['load'] = ts
        elif ev == 'shaka.load.done':
            finish('load','shaka_load_ms')
        elif ev == 'handoff.navigate':
            marks['handoff'] = ts
        elif ev == 'handoff.start':
            marks['handoff_start'] = ts
        elif ev in ('session.request','session.start'):
            marks.setdefault('start', ts)
            playing = False
        elif ev == 'playback.playing':
            if not playing and 'start' not in marks:
                counts['playing_without_start'] += 1
            if not playing:
                finish('start','startup_to_playing_ms')
                finish('handoff','handoff_to_playing_ms')
                finish('handoff_start','handoff_start_to_playing_ms')
            playing = True
        elif ev in ('session.end','session.failed','app.background'):
            playing = False
            marks.pop('start', None)
            if ev != 'session.end':
                marks.clear()
        elif ev == 'playback.decision':
            mode = details.get('playMethod')
            if mode in ('DirectPlay', 'DirectStream', 'Transcode'):
                counts['decision_'+mode] += 1
        elif ev == 'request.summary':
            for key in ('completed','failures','timeouts','cancelled','routed'):
                if numeric(details.get(key)):
                    counts['requests_'+key] += details[key]
            values['max_request_per_interval_ms'].add(details.get('maxMs'))
        elif ev in ('decoder.ready','decoder.release'):
            values[ev+'_ms'].add(details.get('elapsedMs'))
        elif ev == 'hb':
            for key in ('ahead','bwEst','bitrate','width','height','dropRatio','bufferingTimeSec','stallsDetected','gapAhead','segP95'):
                values[key].add(details.get(key))
            for key in ('dDecoded','dDropped'):
                if numeric(details.get(key)):
                    counts[key] += details[key]
        elif ev == 'resources':
            for key in ('dropped','failedBatches'):
                if numeric(details.get(key)):
                    counts[key+'_peak'] = max(counts[key+'_peak'],details[key])
        elif ev == 'card.summary':
            keys = ('loadAttempts', 'loadSuccesses', 'loadFailures', 'staleCallbacks',
                    'cancelAttempts', 'activeCards', 'parkedCards', 'focusChanges',
                    'mounts', 'unmounts', 'evictions', 'fillFailures',
                    'unsupportedFormat', 'invalidInput', 'decodeErrors', 'internalErrors')
            snapshot = {key: details[key] for key in keys if numeric(details.get(key))}
            if snapshot:
                # These values are cumulative within one app process. Keep only
                # the newest snapshot; app.start clears process-local counters.
                card_snapshot = snapshot
    if empty:
        counts['trailing_empty_polls'] += empty
    stats = {k: v.report(k in SOURCES) for k,v in values.items() if v.count}
    flags = []
    for k, threshold in [('Pss',8192), ('Private_Dirty',8192), ('Threads',2), ('externalMb',8)]:
        if stats.get(k,{}).get('last_minus_first',0) >= threshold:
            flags.append(k+' growth warrants matched teardown samples')
    result = {'counts':dict(counts),'metrics':stats,'review':flags}
    comparison = matched.report()
    if comparison:
        result['matched_private_dirty'] = comparison
    if card_snapshot is not None:
        result['card_summary'] = card_snapshot
    return result


def compare(a,b):
    return {k: round(v['median']-b['metrics'][k]['median'],4)
            for k,v in a['metrics'].items() if k in b['metrics']}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('input',type=Path)
    parser.add_argument('--baseline',type=Path)
    args = parser.parse_args()
    try:
        result = summary(args.input)
        if args.baseline:
            baseline = summary(args.baseline)
            result['median_delta'] = compare(result,baseline)
            for name in ('handoff_to_playing_ms','startup_to_playing_ms','mount_to_home_ms','Pss','Private_Dirty'):
                before = baseline['metrics'].get(name)
                after = result['metrics'].get(name)
                if (before and after and min(before['n'], after['n']) >= 5 and
                        before['median'] > 0 and after['median'] > 1.15 * before['median']):
                    result['review'].append(name + ' median increased over 15%')
        print(json.dumps(result,sort_keys=True,indent=2))
    except (OSError,ValueError):
        parser.error('unable to read bounded capture')


if __name__ == '__main__':
    main()
