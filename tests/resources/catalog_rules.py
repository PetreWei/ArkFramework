"""Catalog regression cases that run without the game data checkouts."""
from pathlib import Path
import sys
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "tools/catalog"))
from build_stage_order import family_id, event_category
from build_previews import record_kind


class CatalogRules(unittest.TestCase):
    def test_variants(self):
        for key, parent in [
            ("main_00-01#f#", "main_00-01"), ("main_15-01#s", "main_15-01"),
            ("tough_10-01", "main_10-01"), ("lt_05_01_ex", "lt_05_01"),
            ("act1bossrush_fin04", "act1bossrush_04")
        ]:
            self.assertEqual(family_id(key, {parent, key}), parent)
            self.assertEqual(family_id(key, {key}), key)
        self.assertEqual(family_id("hard_17-04", {"main_17-04"}), "hard_17-04")

    def test_assets(self):
        self.assertEqual(record_kind("AUTOCHESS", "map_act1autochess_autochess_enemy_data", True), "internal")
        self.assertEqual(record_kind("COOP", "map_act2multi_act2multi_raft_mid", True), "asset")
        self.assertEqual(record_kind("COOP", "act2multi_raft", False), "operation")
        self.assertEqual(record_kind("CRISIS", "map_rune_rune_02-02", True), "layout")
        self.assertEqual(record_kind("SANDBOX", "s2_tr01", False), "layout")

    def test_event_priority(self):
        self.assertEqual(event_category("act4d0", "TYPE_ACT4D0", "MINISTORY"), "VIGNETTE")
        self.assertEqual(event_category("act2autochess", "DEFAULT", "SIDESTORY"), "AUTOCHESS")
        self.assertEqual(event_category("act2multi", "MULTIPLAY_V3", "SIDESTORY"), "COOP")


if __name__ == "__main__":
    unittest.main()
