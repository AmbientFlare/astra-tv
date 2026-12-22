import os
import tempfile
import sys
import unittest
from contextlib import redirect_stdout
from io import StringIO
from unittest.mock import patch

sys.path.insert(0, os.path.dirname(__file__))
from observe import main_loop, parse_meminfo, parse_proc_stat, parse_snapshot, parse_smaps_rollup


class ObserveParserTests(unittest.TestCase):
    def test_smaps_fields_are_kilobytes_and_missing_fields_stay_missing(self):
        parsed = parse_smaps_rollup(
            "Rss: 1234 kB\nPss: 900 kB\nPrivate_Clean: 100 kB\n"
            "Private_Dirty: 200 kB\n"
        )
        self.assertEqual(parsed["Rss"], 1234)
        self.assertEqual(parsed["Pss"], 900)
        self.assertEqual(parsed["Private_Clean"], 100)
        self.assertEqual(parsed["Private_Dirty"], 200)
        self.assertIsNone(parsed["Threads"])

    def test_stat_handles_spaces_and_right_parens_in_process_name(self):
        # Fields after comm begin at state (field 3); utime/stime are 14/15.
        tail = ["S"] + ["0"] * 10 + ["321", "654"] + ["0"] * 6 + ["9876"]
        parsed = parse_proc_stat("42 (astra ) renderer) " + " ".join(tail))
        self.assertEqual(parsed, {"pid": 42, "process_state": "S",
                                  "utime_ticks": 321, "stime_ticks": 654,
                                  "start_ticks": 9876})

    def test_snapshot_splits_sections_and_keeps_missing_app_stats_nullable(self):
        stat = "42 (astra) " + " ".join(
            ["S"] + ["0"] * 10 + ["7", "8"] + ["0"] * 6 + ["13579"]
        )
        text = (
            "__ASTRA_SMAPS__\nRss: 400 kB\nPss: 250 kB\n"
            "Private_Clean: 20 kB\nPrivate_Dirty: 30 kB\n"
            "__ASTRA_STAT__\n" + stat + "\n"
            "__ASTRA_STATUS__\nThreads: 5\n"
            "__ASTRA_MEMINFO__\nMemTotal: 1000 kB\nMemAvailable: 450 kB\n"
        )
        parsed = parse_snapshot(text)
        self.assertEqual(parsed["app"]["pid"], 42)
        self.assertEqual(parsed["app"]["Threads"], 5)
        self.assertEqual(parsed["app"]["utime_ticks"], 7)
        self.assertEqual(parsed["app"]["start_ticks"], 13579)
        self.assertEqual(parsed["system"]["MemAvailable"], 450)
        self.assertIsNone(parsed["system"]["SwapTotal"])

    def test_meminfo(self):
        parsed = parse_meminfo("MemTotal: 2048 kB\nMemFree: 12 kB\n")
        self.assertEqual(parsed["MemTotal"], 2048)
        self.assertEqual(parsed["MemFree"], 12)
        self.assertIsNone(parsed["Cached"])

    def test_observer_redacts_device_serial_and_fails_when_every_sample_is_unavailable(self):
        with tempfile.TemporaryDirectory() as directory:
            output = os.path.join(directory, "samples.jsonl")
            console = StringIO()
            with patch("observe.sample", side_effect=RuntimeError("failed at SERIAL-SECRET")), \
                    patch("observe.time.sleep"), redirect_stdout(console):
                result = main_loop("SERIAL-SECRET", "com.astra.validation.main", output,
                                   count=2, interval=0.01)
            with open(output, encoding="utf-8") as samples:
                contents = samples.read()
            self.assertEqual(result, 1)
            self.assertNotIn("SERIAL-SECRET", contents)
            self.assertNotIn("SERIAL-SECRET", console.getvalue())
            self.assertIn("[device]", contents)


if __name__ == "__main__":
    unittest.main()
