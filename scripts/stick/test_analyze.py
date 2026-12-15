import json
import tempfile
import unittest
from pathlib import Path

import analyze
from observe import parse_snapshot


class AnalysisTest(unittest.TestCase):
    def report(self, rows):
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / 'capture'
            path.write_text(''.join(json.dumps(x)+'\n' for x in rows))
            return analyze.summary(path)

    def test_transition_across_empty_polls(self):
        rows = []
        for i in range(101):
            if 0 < i <= 29:
                rows.append({})
            rows.append({'clip': i % 8})
        for i, row in enumerate(rows):
            row['elapsed'] = i * 5
        report = self.report(rows)
        self.assertEqual(report['counts']['clip_changes'], 100)
        self.assertEqual(report['counts']['between_clip_polls'], 29)
        self.assertEqual(report['metrics']['transition_poll_window_s']['max'], 10)

    def test_time_windows_and_privacy(self):
        report = self.report([{'app':{'Pss':i}, 'method':'private',
                               'error':'secret', 'ev':'private'} for i in range(20)])
        self.assertEqual(report['metrics']['Pss']['fifths'], [1.5,5.5,9.5,13.5,17.5])
        self.assertEqual(report['metrics']['Pss']['p95'], 18)
        self.assertNotIn('secret', str(report))
        self.assertNotIn('private', str(report))
        self.assertEqual(analyze.compare(report,report)['Pss'], 0)

    def test_event_phases_ignore_resume_and_duplicate_start(self):
        report = self.report([{'ts':n,'ev':ev} for n,ev in [
            (100,'app.start'), (900,'home.fullyDrawn'), (990,'handoff.navigate'),
            (1000,'session.start'), (1010,'session.start'), (1100,'playback.playing'),
            (1200,'playback.playing')]])
        self.assertEqual(report['metrics']['handoff_to_playing_ms']['median'],110)
        self.assertEqual(report['metrics']['startup_to_playing_ms']['median'],100)
        self.assertEqual(report['metrics']['mount_to_home_ms']['median'],800)
        self.assertEqual(report['metrics']['startup_to_playing_ms']['n'],1)

    def test_handoff_start_and_navigate_have_separate_timings(self):
        report = self.report([{'ts':n,'ev':ev} for n,ev in [
            (100,'handoff.start'), (120,'handoff.navigate'),
            (130,'session.start'), (190,'playback.playing')]])
        self.assertEqual(report['metrics']['handoff_start_to_playing_ms']['median'],90)
        self.assertEqual(report['metrics']['handoff_to_playing_ms']['median'],70)

    def test_card_summary_keeps_final_cumulative_snapshot_per_app_start(self):
        fields = ('loadAttempts', 'loadSuccesses', 'loadFailures', 'staleCallbacks',
                  'cancelAttempts', 'activeCards', 'parkedCards', 'focusChanges',
                  'mounts', 'unmounts', 'evictions', 'fillFailures',
                    'unsupportedFormat', 'invalidInput', 'decodeErrors', 'internalErrors')
        first = {key: 100 for key in fields}
        final = {key: 2 for key in fields}
        report = self.report([
            {'ts': 1, 'ev': 'app.start'},
            {'ts': 2, 'ev': 'card.summary', 'd': first},
            {'ts': 3, 'ev': 'app.start'},
            {'ts': 4, 'ev': 'card.summary', 'd': final},
            {'ts': 5, 'ev': 'playback.waiting'},
            {'ts': 6, 'ev': 'playback.stalled'},
        ])
        restarted = self.report([{'ts': 1, 'ev': 'card.summary', 'd': first},
                                 {'ts': 2, 'ev': 'app.start'}])
        self.assertNotIn('card_summary', restarted)
        self.assertEqual(report['card_summary'], final)
        self.assertEqual(report['counts']['playback.waiting'], 1)
        self.assertEqual(report['counts']['playback.stalled'], 1)

    def test_matched_memory_requires_same_process_and_all_quarters(self):
        rows = [{'clip': 0, 'position': 24, 'transitions': i,
                 'app': {'Private_Dirty': 100 + i, 'start_ticks': 10}}
                for i in (0, 25, 50, 75)]
        self.assertNotIn('matched_private_dirty', self.report(rows[:-1]))
        extras = [dict(rows[0], paused=True), dict(rows[0], position=50)]
        for row in extras:
            row['app'] = {'Private_Dirty': 999, 'start_ticks': 10}
        matched = self.report(rows + extras)['matched_private_dirty']
        self.assertEqual(matched['median_delta_kib'], 75)
        self.assertEqual(matched['increased'], 1)
        rows[-1]['app']['start_ticks'] = 11
        self.assertNotIn('matched_private_dirty', self.report(rows))

    def test_capture_bounds(self):
        s = analyze.Series()
        for i in range(analyze.CAPACITY+200):
            s.add(i)
        self.assertEqual(len(s.values), analyze.CAPACITY)
        self.assertEqual(s.report()['max'],analyze.CAPACITY+199)

    def test_extended_thread_categories_and_pss(self):
        row = parse_snapshot('__ASTRA_SMAPS_ROLLUP__\nPss_Anon: 15 kB\nPss_File: 9 kB\n'
                             '__ASTRA_THREADS__\nkepler_viddec_h\nJSThread:123\nsecret\n')
        self.assertEqual(row['app']['Pss_Anon'], 15)
        self.assertEqual(row['app']['Pss_File'], 9)
        self.assertEqual(row['app']['decoder'],1)
        self.assertEqual(row['app']['js'],1)
        self.assertEqual(row['app']['other'],1)
        self.assertNotIn('secret', str(row))
