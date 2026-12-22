import unittest
from unittest.mock import Mock, patch

from stick import Stick, StickError


SAVER = 'com.amazon.screensaver.main I 123 456 VISIBLE'
APP = 'com.astra.validation.main I 456 789 VISIBLE'


class WakeTests(unittest.TestCase):
    def setUp(self):
        self.stick = Stick('test', '.', 'com.astra.validation.main')
        self.stick.cmd = Mock()
        self.stick.press = Mock()

    def test_no_back_when_already_awake(self):
        self.stick.cmd.return_value = SAVER.replace('VISIBLE', 'NOT_VISIBLE') + '\n' + APP
        self.stick.wake_screensaver()
        self.stick.press.assert_not_called()

    @patch('stick.time.sleep')
    def test_waits_for_saver_to_leave_before_foregrounding(self, _sleep):
        self.stick.cmd.side_effect = [SAVER, SAVER, APP, '']
        self.stick.bring_forward()
        self.stick.press.assert_called_once_with('BACK')
        self.assertEqual(self.stick.cmd.call_count, 4)
        self.stick.cmd.assert_called_with('vlcm launch-app pkg://com.astra.validation.main')

    @patch('stick.time.sleep')
    def test_stuck_saver_blocks_launch_without_repeating_back(self, _sleep):
        self.stick.cmd.return_value = SAVER
        self.stick.vega = Mock()
        with self.assertRaises(StickError):
            self.stick.launch()
        self.stick.press.assert_called_once_with('BACK')
        self.stick.vega.assert_not_called()
