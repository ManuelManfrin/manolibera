import unittest

from gestures import GestureTracker


def hand(gap, x=0.5):
    points = [(0.5, 0.5)] * 21
    points[5] = points[9] = (x, 0.6)
    points[0] = (0.5, 0.8)
    points[4] = (0.5 - gap / 2, 0.5)
    points[8] = (0.5 + gap / 2, 0.5)
    return points


class GestureTest(unittest.TestCase):
    def test_pinch_needs_two_frames_and_has_hysteresis(self):
        t = GestureTracker()
        self.assertFalse(t.update(hand(0.02), 0.0)["pinch"])
        self.assertTrue(t.update(hand(0.02), 0.03)["pinch"])
        # tra le due soglie resta chiuso
        for i in range(3):
            self.assertTrue(t.update(hand(0.055), 0.1 + i)["pinch"])
        t.update(hand(0.2), 4.0)
        self.assertFalse(t.update(hand(0.2), 4.03)["pinch"])

    def test_cursor_is_locked_during_pinch_until_real_drag(self):
        t = GestureTracker()
        start = t.update(hand(0.2), 0.0)
        t.update(hand(0.02), 0.03)
        t.update(hand(0.02), 0.06)
        jitter = t.update(hand(0.02, 0.51), 0.09)
        self.assertEqual((jitter["x"], jitter["y"]), (start["x"], start["y"]))
        for i in range(20):
            dragged = t.update(hand(0.02, 0.7), 0.1 + i * 0.03)
        self.assertGreater(dragged["x"], start["x"] + 0.2)

    def test_short_dropout_is_tolerated(self):
        t = GestureTracker()
        t.update(hand(0.2), 0.0)
        self.assertTrue(t.update(None, 0.1)["hand"])
        self.assertFalse(t.update(None, 1.0)["hand"])


if __name__ == "__main__":
    unittest.main()
