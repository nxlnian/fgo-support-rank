"""Tests for scripts/build_data.py — payload for the website."""
import json
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))

import build_data  # noqa: E402
import scoring  # noqa: E402

DATA_PATH = ROOT / "fgo-support-rank" / "data" / "nice_servant_cn.json"
JP_DATA_PATH = ROOT / "fgo-support-rank" / "data" / "nice_servant_jp.json"
TRAITS_PATH = ROOT / "src" / "traits_zh.json"

REQUIRED_KEYS = {
    "no", "id", "name", "cls", "r", "cards", "attr", "gender", "align1", "align2",
    "traits", "face", "graph", "atk", "hp", "score", "tags", "has", "sources",
    "skills", "nps",
}


class TestBuildPayload(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        with open(DATA_PATH, encoding="utf-8") as f:
            cls.raw = json.load(f)
        with open(TRAITS_PATH, encoding="utf-8") as f:
            cls.cfg = json.load(f)
        cls.payload = build_data.build_payload(cls.raw, cls.cfg, "2026-12-28")
        cls.by_no = {s["no"]: s for s in cls.payload["servants"]}

    def test_meta_and_count(self):
        self.assertEqual(self.payload["meta"]["dex"], 448)
        self.assertEqual(len(self.payload["servants"]), 448)
        self.assertEqual(self.payload["meta"]["date"], "2026-12-28")
        self.assertIn("Atlas", self.payload["meta"]["source"])

    def test_trait_mapping_covers_all_raw_traits(self):
        raw_names = set()
        for s in scoring.select_playable(self.raw):
            for t in s.get("traits") or []:
                raw_names.add(t["name"])
        visible = self.payload["traits"]
        hidden = set(self.cfg["hidden"])
        self.assertEqual(set(visible) & hidden, set())
        self.assertEqual(raw_names - set(visible) - hidden, set())
        self.assertEqual(set(visible) - raw_names, set())
        self.assertEqual(hidden - raw_names, set())
        for raw, (zh, group) in visible.items():
            self.assertTrue(zh, raw)
            self.assertTrue(group, raw)

    def test_castoria_record(self):
        rec = self.by_no[284]
        self.assertEqual(rec["name"], "阿尔托莉雅·卡斯特")
        self.assertEqual(rec["cls"], "caster")
        self.assertEqual(rec["r"], 5)
        self.assertEqual(rec["cards"], [1])
        self.assertEqual(rec["score"], {"atk": 150.0, "charge": 50.0, "crit": 0.0, "def": 0.0, "util": 0.0})
        self.assertTrue(rec["face"].startswith("https://static.atlasacademy.io/CN/Faces/"))
        self.assertTrue(rec["graph"].startswith("https://static.atlasacademy.io/CN/CharaGraph/"))
        for key in ("atk_up", "charge", "np_gain", "invincible", "special_invincible", "cleanse"):
            self.assertIn(key, rec["has"])
        self.assertIn("宝具值获取提升", rec["tags"])
        self.assertTrue(set(rec["traits"]).issubset(set(self.payload["traits"])))

    def test_skills_and_nps_detail(self):
        castoria = self.by_no[284]
        self.assertEqual([s["num"] for s in castoria["skills"]], [1, 2, 3])
        self.assertEqual(castoria["skills"][0]["name"], "希望的魅力 B")
        self.assertEqual(castoria["skills"][0]["cd"], 6)
        self.assertIn("己方全体的攻击力提升", castoria["skills"][0]["detail"])
        self.assertEqual(len(castoria["nps"]), 1)
        np1 = castoria["nps"][0]
        self.assertEqual(np1["card"], 1)
        self.assertEqual(np1["name"], "环抱着你的希望之星")
        self.assertEqual(np1["rank"], "A")
        self.assertEqual(np1["type"], "对军宝具")
        self.assertIn("对肃正防御", np1["detail"])
        # 没有己方辅助效果的从者也要有完整技能/宝具数据
        gilles = self.by_no[9]
        self.assertEqual(len(gilles["skills"]), 3)
        self.assertEqual(gilles["nps"][0]["name"], "集结于圣旗之下怒吼吧")
        self.assertIn("自身攻击力大幅提升", gilles["nps"][0]["detail"])

    def test_all_records_have_required_fields(self):
        for rec in self.payload["servants"]:
            self.assertTrue(REQUIRED_KEYS.issubset(rec), rec.get("no"))
            self.assertEqual(set(rec["score"]), set(scoring.DIMENSIONS))
            for v in rec["score"].values():
                self.assertIsInstance(v, (int, float))
                self.assertGreaterEqual(v, 0)
            self.assertTrue(set(rec["cards"]).issubset({1, 2, 3}))
            self.assertIsInstance(rec["sources"], list)

    def test_only_visible_traits_are_listed(self):
        hidden = set(self.cfg["hidden"])
        for rec in self.payload["servants"]:
            self.assertEqual(set(rec["traits"]) & hidden, set())
            self.assertEqual(len(rec["traits"]), len(set(rec["traits"])))

    def test_servants_sorted_by_collection_no(self):
        nos = [s["no"] for s in self.payload["servants"]]
        self.assertEqual(nos, sorted(nos))

    def test_alignment_parse(self):
        self.assertEqual(build_data.parse_alignment(["alignmentLawful", "alignmentGood"]), ("lawful", "good"))
        self.assertEqual(build_data.parse_alignment(["alignmentChaotic", "alignmentEvil"]), ("chaotic", "evil"))
        self.assertEqual(build_data.parse_alignment(["alignmentNeutral", "alignmentBalanced"]), ("neutral", "balanced"))
        self.assertEqual(build_data.parse_alignment(["alignmentSummer", "alignmentMadness"]), ("other", "other"))

    def test_compact_json_is_serializable_and_reasonable_size(self):
        compact = json.dumps(self.payload, ensure_ascii=False, separators=(",", ":"))
        self.assertLess(len(compact.encode("utf-8")), 2_500_000)
        self.assertNotIn("</script>", compact.lower())


@unittest.skipUnless(JP_DATA_PATH.exists(), "JP raw data not downloaded")
class TestMultiServer(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        with open(TRAITS_PATH, encoding="utf-8") as f:
            cls.cfg = json.load(f)
        with open(JP_DATA_PATH, encoding="utf-8") as f:
            cls.raw_jp = json.load(f)
        cls.combined = build_data.build_all(cls.cfg, "2026-12-28")
        cls.cn = cls.combined["servers"]["cn"]
        cls.jp = cls.combined["servers"]["jp"]

    def test_build_all_shape(self):
        self.assertEqual(set(self.combined["servers"]), {"cn", "jp"})
        self.assertIn("traits", self.combined["traitCfg"])
        self.assertIn("hidden", self.combined["traitCfg"])
        self.assertEqual(self.cn["meta"]["server"], "cn")
        self.assertEqual(self.jp["meta"]["server"], "jp")
        self.assertIn("CN", self.cn["meta"]["source"])
        self.assertIn("JP", self.jp["meta"]["source"])
        self.assertEqual(self.cn["meta"]["dex"], 448)
        self.assertEqual(self.jp["meta"]["dex"], 477)
        self.assertGreater(self.jp["meta"]["dex"], self.cn["meta"]["dex"])

    def test_jp_traits_mapped(self):
        raw_names = set()
        for s in scoring.select_playable(self.raw_jp):
            for t in s.get("traits") or []:
                raw_names.add(t["name"])
        visible = self.jp["traits"]
        hidden = set(self.cfg["hidden"])
        self.assertEqual(set(visible) & hidden, set())
        self.assertEqual(raw_names - set(visible) - hidden, set())
        self.assertEqual(set(visible) - raw_names, set())
        # traits_zh.json 本身已覆盖全部日服特性（不依赖运行时兜底）
        self.assertEqual(raw_names - set(self.cfg["traits"]) - hidden, set())

    def test_jp_records_valid(self):
        nos = [s["no"] for s in self.jp["servants"]]
        self.assertEqual(nos, sorted(nos))
        for rec in self.jp["servants"]:
            self.assertTrue(REQUIRED_KEYS.issubset(rec), rec.get("no"))
            self.assertEqual(set(rec["score"]), set(scoring.DIMENSIONS))
            self.assertTrue(set(rec["cards"]).issubset({1, 2, 3}))
            self.assertIsInstance(rec["sources"], list)
            self.assertTrue(set(rec["traits"]).issubset(set(self.jp["traits"])))

    def test_jp_name_overlay_and_jp_only_servants(self):
        cn_by_id = {r["id"]: r["name"] for r in self.cn["servants"]}
        shared = [r for r in self.jp["servants"] if r["id"] in cn_by_id]
        jp_only = [r for r in self.jp["servants"] if r["id"] not in cn_by_id]
        self.assertGreaterEqual(len(shared), 448)
        for rec in shared:
            self.assertEqual(rec["name"], cn_by_id[rec["id"]])
        self.assertEqual(len(jp_only), 29)
        self.assertTrue(any(r["no"] == 461 for r in jp_only))
        self.assertEqual(max(r["no"] for r in self.jp["servants"]), 489)

    def test_jp_castoria_and_oberon(self):
        by_no = {r["no"]: r for r in self.jp["servants"]}
        castoria = by_no[284]
        self.assertEqual(castoria["name"], "阿尔托莉雅·卡斯特")
        self.assertEqual(castoria["score"], {"atk": 150.0, "charge": 50.0, "crit": 0.0, "def": 0.0, "util": 0.0})
        self.assertEqual(castoria["cards"], [1])
        self.assertTrue(castoria["face"].startswith("https://static.atlasacademy.io/JP/Faces/"))
        oberon = by_no[316]
        self.assertEqual(oberon["name"], "奥伯龙")
        self.assertEqual(oberon["score"]["atk"], 180.0)
        self.assertEqual(oberon["score"]["charge"], 70.0)

    def test_unknown_trait_fallback(self):
        fake = [{
            "collectionNo": 1, "id": 1, "name": "测试", "className": "caster",
            "rarity": 5, "type": "normal", "skills": [], "noblePhantasms": [],
            "traits": [{"name": "brandNewTrait"}], "extraAssets": {},
        }]
        payload = build_data.build_payload(fake, self.cfg, "2026-12-28")
        self.assertEqual(payload["traits"], {"brandNewTrait": ["brandNewTrait", "其他特性"]})
        self.assertEqual(payload["servants"][0]["traits"], ["brandNewTrait"])

    def test_main_output_shape(self):
        out = json.loads(build_data.OUT_PATH.read_text(encoding="utf-8"))
        self.assertIn("traitCfg", out)
        self.assertEqual(set(out["servers"]), {"cn", "jp"})
        self.assertEqual(out["servers"]["jp"]["meta"]["dex"], 477)


if __name__ == "__main__":
    unittest.main()