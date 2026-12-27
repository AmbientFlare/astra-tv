import os
import sys
import unittest

from PIL import Image

sys.path.insert(0, os.path.dirname(__file__))
from run import MUSIC_TILES_BOX, has_picture


class MusicTilesTests(unittest.TestCase):
    def setUp(self):
        self.screen = Image.new('RGB', (1920, 1080), (18, 16, 12))

    def test_a_blank_list_is_noticed_beside_the_menu_and_the_letters(self):
        self.screen.paste((255, 255, 255), (60, 100, 100, 900))
        self.screen.paste((255, 255, 255), (1800, 150, 1830, 900))
        self.assertFalse(has_picture(self.screen, MUSIC_TILES_BOX))

    def test_tiles_are_seen(self):
        for column in range(8):
            left = 245 + column * 152
            self.screen.paste((150, 140, 130), (left, 155, left + 140, 295))
        self.assertTrue(has_picture(self.screen, MUSIC_TILES_BOX))


if __name__ == '__main__':
    unittest.main()
