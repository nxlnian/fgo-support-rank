"""Tests for scripts/scoring.py — FGO support scoring rules."""
import json
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))

import scoring  # noqa: E402

DATA_PATH = ROOT / "fgo-support-rank" / "data" / "nice_servant_cn.json"


def _sv(value=None, turn=None, count=-1):
    d = {"Turn": turn, "Count": count}
    if value is not None:
        d["Value"] = value
    return d


def fn(func_type, target_type, team, values=None, turn=3, count=-1, buffs=(), functvals=()):
    svals = [_sv(v, turn, count) for v in (values or [None])]
    return {
        "funcType": func_type,
        "funcTargetType": target_type,
        "funcTargetTeam": team,
        "functvals": [{"id": 0, "name": nm} for nm in functvals],
        "svals": svals,
        "buffs": [{"type": bt, "name": nm} for bt, nm in buffs],
    }


def skill(num, name, functions, priority=1, cd=6):
    return {
        "num": num,
        "name": name,
        "priority": priority,
        "coolDown": [cd] * 10,
        "functions": functions,
    }


def make_servant(skills=(), nps=None, **extra):
    sv = {
        "id": 900001,
        "collectionNo": 1,
        "name": "测试从者",
        "className": "caster",
        "rarity": 5,
        "type": "normal",
        "skills": list(skills),
        "noblePhantasms": list(nps or []),
    }
    sv.update(extra)
    return sv


def np(card, name, functions, priority=101, num=1, np_num=1):
    return {
        "num": num,
        "npNum": np_num,
        "card": card,
        "name": name,
        "priority": priority,
        "functions": functions,
    }


def zeros(**over):
    s = {d: 0.0 for d in scoring.DIMENSIONS}
    s.update(over)
    return s


class TestTargetFiltering(unittest.TestCase):
    def test_self_buff_is_ignored(self):
        sv = make_servant([
            skill(1, "自身强化", [fn("addStateShort", "self", "playerAndEnemy", [500], buffs=[("upAtk", "攻击力提升")])]),
        ])
        res = scoring.evaluate_servant(sv)
        self.assertEqual(res["score"], zeros())
        self.assertEqual(res["tags"], [])
        self.assertEqual(res["has"], [])
        self.assertEqual(res["sources"], [])

    def test_enemy_def_down_is_self_select_only(self):
        sv = make_servant([
            skill(1, "敌方减益", [fn("addState", "enemyAll", "enemy", [300], buffs=[("downDefence", "防御力下降")])]),
        ])
        res = scoring.evaluate_servant(sv)
        self.assertEqual(res["score"], zeros())
        self.assertEqual(res["has"], [])
        self.assertEqual(len(res["sources"]), 1)
        self.assertEqual(res["sources"][0]["fx"], [{
            "cat": "atk", "pts": 30.0, "text": "敌方全体 防御力下降 30%（3回合）",
            "k": "def_down", "self_only": True,
        }])

    def test_enemy_card_resist_down_and_multi_color_merge(self):
        sv = make_servant([
            skill(1, "三色耐性下降", [
                fn("addStateShort", "enemyAll", "playerAndEnemy", [100], buffs=[("downDefencecommandall", "迅指令卡耐性下降")]),
                fn("addStateShort", "enemyAll", "playerAndEnemy", [100], buffs=[("downDefencecommandall", "技指令卡耐性下降")]),
                fn("addStateShort", "enemyAll", "playerAndEnemy", [100], buffs=[("downDefencecommandall", "力指令卡耐性下降")]),
                fn("addStateShort", "enemyAll", "playerAndEnemy", [500], buffs=[("downDefencecommandall", "暴击攻击耐性下降")]),
            ]),
        ])
        res = scoring.evaluate_servant(sv)
        self.assertEqual(res["score"], zeros())
        fx = res["sources"][0]["fx"]
        self.assertEqual(len(fx), 1)
        self.assertEqual(fx[0]["k"], "res_down")
        self.assertEqual(fx[0]["color"], "multi")
        self.assertEqual(fx[0]["colors"], ["quick", "arts", "buster"])
        self.assertEqual(fx[0]["pts"], 10.0)
        self.assertEqual(fx[0]["text"], "敌方全体 Quick / Arts / Buster指令卡耐性下降 10%（3回合）")
        self.assertTrue(fx[0]["self_only"])

    def test_ally_target_type_but_enemy_team_buff_is_ignored(self):
        # e.g. Merlin S2 敌方暴击率提升: ptAll + funcTargetTeam=enemy
        sv = make_servant([
            skill(1, "敌方暴击率提升", [fn("addStateShort", "ptAll", "enemy", [100], buffs=[("upCriticalrate", "暴击率提升")])]),
        ])
        res = scoring.evaluate_servant(sv)
        self.assertEqual(res["score"], zeros())
        self.assertEqual(res["sources"], [])

    def test_select_playable_filters_non_dex_and_non_playable(self):
        a = make_servant()
        b = make_servant(collectionNo=0)
        c = make_servant(type="enemyCollectionDetail")
        d = make_servant(type="heroine", collectionNo=2)
        got = scoring.select_playable([a, b, c, d])
        self.assertEqual([x["collectionNo"] for x in got], [1, 2])


class TestScoringDimensions(unittest.TestCase):
    def test_attack_and_np_damage_add_into_atk(self):
        sv = make_servant([
            skill(1, "攻击与宝威", [
                fn("addStateShort", "ptAll", "playerAndEnemy", [200], turn=3, buffs=[
                    ("upAtk", "攻击力提升"),
                    ("upNpdamage", "宝具威力提升"),
                ]),
            ]),
        ])
        res = scoring.evaluate_servant(sv)
        self.assertEqual(res["score"]["atk"], 40.0)
        self.assertEqual(res["score"]["charge"], 0.0)
        self.assertEqual([e["cat"] for e in res["sources"][0]["fx"]], ["atk", "atk"])
        self.assertEqual(res["sources"][0]["fx"][0]["text"], "己方全体 攻击力提升 20%（3回合）")
        self.assertEqual(res["sources"][0]["fx"][1]["text"], "己方全体 宝具威力提升 20%（3回合）")

    def test_gain_np_goes_to_charge_not_atk(self):
        sv = make_servant([
            skill(1, "充能", [fn("gainNp", "ptAll", "player", [3000], turn=None)]),
        ])
        res = scoring.evaluate_servant(sv)
        self.assertEqual(res["score"], zeros(charge=30.0))
        self.assertEqual(res["sources"][0]["fx"][0]["k"], "charge")

    def test_team_and_single_direct_charge_sum_for_one_ally(self):
        sv = make_servant([
            skill(1, "群体充能", [fn("gainNp", "ptAll", "player", [3000], turn=None)]),
            skill(2, "单体充能", [fn("gainNp", "ptOne", "player", [2000], turn=None)]),
        ])
        res = scoring.evaluate_servant(sv)
        # 单个队友同时吃到群体 30 + 单体 20，不乘队伍人数
        self.assertEqual(res["score"], zeros(charge=50.0))
        self.assertEqual([e["pts"] for e in res["sources"][0]["fx"]], [30.0])
        self.assertEqual([e["pts"] for e in res["sources"][1]["fx"]], [20.0])

    def test_regain_np_is_tag_only(self):
        sv = make_servant([
            skill(1, "回合充能5T", [fn("addStateShort", "ptAll", "player", [500], turn=5, buffs=[("regainNp", "每回合宝具值获得")])]),
            skill(2, "回合充能8T", [fn("addStateShort", "ptAll", "player", [500], turn=8, buffs=[("regainNp", "每回合宝具值获得")])]),
        ])
        res = scoring.evaluate_servant(sv)
        self.assertEqual(res["score"]["charge"], 0.0)
        self.assertEqual(res["tags"], ["回合充能"])
        self.assertIn("regain_np", res["has"])
        fx = [e for s in res["sources"] for e in s["fx"]]
        self.assertEqual(len(fx), 2)
        for e in fx:
            self.assertEqual(e["cat"], "tag")
            self.assertEqual(e["pts"], 0)
        self.assertIn("己方全体 每回合获得宝具值 5%（5回合）", [e["text"] for e in fx])
        self.assertIn("己方全体 每回合获得宝具值 5%（8回合）", [e["text"] for e in fx])

    def test_crit_buffs(self):
        sv = make_servant([
            skill(1, "暴击", [fn("addStateShort", "ptAll", "playerAndEnemy", [500], buffs=[
                ("upCriticaldamage", "暴击威力提升"),
                ("upCriticalrate", "暴击率提升"),
                ("upCriticalpoint", "暴击星掉落提升"),
            ])], cd=6),
        ])
        # 500/10*3 = 150
        res = scoring.evaluate_servant(sv)
        self.assertEqual(res["score"]["crit"], 150.0)

    def test_survival_and_utility_dims_are_independent(self):
        sv = make_servant([
            skill(1, "生存", [fn("addStateShort", "ptAll", "playerAndEnemy", [300], buffs=[
                ("upDefence", "防御力提升"),
                ("upTolerance", "弱化耐性提升"),
                ("upGainHp", "生命回复量提升"),
            ])]),
            skill(2, "功能", [fn("addStateShort", "ptAll", "player", [200], buffs=[
                ("upGrantstate", "强化成功率提升"),
            ])], cd=5),
        ])
        res = scoring.evaluate_servant(sv)
        self.assertEqual(res["score"]["def"], 90.0)
        self.assertEqual(res["score"]["util"], 20.0)
        self.assertEqual(res["score"]["atk"], 0.0)
        self.assertEqual(res["score"]["charge"], 0.0)
        self.assertEqual(res["score"]["crit"], 0.0)

    def test_card_up_special_damage_and_drop_np_tag(self):
        sv = make_servant([
            skill(1, "魔放与特攻", [fn("addStateShort", "ptOne", "playerAndEnemy", [500], buffs=[
                ("upCommandall", "技提升"),
                ("upDamage", "威力提升〔人类的威胁〕"),
            ])]),
            skill(2, "NP获取", [fn("addStateShort", "ptAll", "player", [300], buffs=[
                ("upDropnp", "宝具值获取提升"),
            ])]),
        ])
        res = scoring.evaluate_servant(sv)
        self.assertEqual(res["score"]["atk"], 100.0)
        self.assertEqual(res["score"]["charge"], 0.0)
        self.assertIn("宝具值获取提升", res["tags"])
        self.assertIn("np_gain", res["has"])
        texts = [e["text"] for s in res["sources"] for e in s["fx"]]
        self.assertIn("己方单体 Arts指令卡性能提升 50%（3回合）", texts)
        self.assertIn("己方单体 特攻威力提升 50%（3回合）（人类的威胁）", texts)
        self.assertIn("己方全体 宝具值获取提升 30%（3回合）", texts)
        drop_fx = next(e for s in res["sources"] for e in s["fx"] if e["k"] == "np_gain")
        self.assertEqual(drop_fx["cat"], "tag")
        self.assertEqual(drop_fx["pts"], 0)
        card_fx = next(e for s in res["sources"] for e in s["fx"] if e["k"] == "card_up")
        self.assertEqual(card_fx["color"], "arts")
        special_fx = next(e for s in res["sources"] for e in s["fx"] if e["k"] == "special_dmg")
        self.assertEqual(special_fx["target"], "人类的威胁")

    def test_card_colors_and_generic_special_target(self):
        sv = make_servant([
            skill(1, "三种魔放与通用特攻", [fn("addStateShort", "ptOne", "playerAndEnemy", [200], buffs=[
                ("upCommandall", "力提升"),
                ("upCommandall", "迅提升"),
                ("upCommandall", "额外攻击提升"),
                ("upCommandall", "死之渊"),
                ("upDamage", "威力提升"),
            ])]),
        ])
        res = scoring.evaluate_servant(sv)
        card_fx = [e for s in res["sources"] for e in s["fx"] if e["k"] == "card_up"]
        self.assertEqual(sorted(e["color"] for e in card_fx), ["extra", "multi"])
        merged = next(e for e in card_fx if e["color"] == "multi")
        self.assertEqual(merged["colors"], ["quick", "buster", "all"])
        self.assertEqual(merged["pts"], 20.0)
        special_fx = next(e for s in res["sources"] for e in s["fx"] if e["k"] == "special_dmg")
        self.assertEqual(special_fx["target"], "通用")

    def test_multi_color_card_up_counts_highest_once(self):
        sv = make_servant([
            skill(1, "三色魔放", [fn("addStateShort", "ptAll", "playerAndEnemy", [200], buffs=[
                ("upCommandall", "迅提升"),
                ("upCommandall", "技提升"),
                ("upCommandall", "力提升"),
            ])]),
        ])
        res = scoring.evaluate_servant(sv)
        self.assertEqual(res["score"]["atk"], 20.0)
        card_fx = [e for s in res["sources"] for e in s["fx"] if e["k"] == "card_up"]
        self.assertEqual(len(card_fx), 1)
        self.assertEqual(card_fx[0]["color"], "multi")
        self.assertEqual(card_fx[0]["colors"], ["quick", "arts", "buster"])
        self.assertEqual(card_fx[0]["pts"], 20.0)
        self.assertEqual(card_fx[0]["text"], "己方全体 Quick / Arts / Buster指令卡性能提升 20%（3回合）")

    def test_same_color_duplicate_card_up_counts_once(self):
        sv = make_servant([
            skill(1, "重复蓝放", [fn("addStateShort", "ptAll", "playerAndEnemy", [200], buffs=[("upCommandall", "技提升")]),
                                  fn("addStateShort", "ptAll", "playerAndEnemy", [200], buffs=[("upCommandall", "技提升")])]),
        ])
        res = scoring.evaluate_servant(sv)
        self.assertEqual(res["score"]["atk"], 20.0)
        card_fx = [e for s in res["sources"] for e in s["fx"] if e["k"] == "card_up"]
        self.assertEqual(len(card_fx), 1)
        self.assertEqual(card_fx[0]["color"], "arts")
        self.assertEqual(card_fx[0]["pts"], 20.0)

    def test_trait_conditioned_effects_are_excluded(self):
        sv = make_servant([
            skill(1, "基础攻击", [fn("addStateShort", "ptAll", "playerAndEnemy", [200], buffs=[("upAtk", "攻击力提升")])]),
            skill(2, "特性限定", [
                fn("addStateShort", "ptAll", "playerAndEnemy", [200], buffs=[("upAtk", "攻击力提升")], functvals=["divine"]),
                fn("gainNp", "ptAll", "player", [3000], turn=None, functvals=["divine"]),
                fn("addState", "ptAll", "playerAndEnemy", [None], turn=1, buffs=[("invincible", "无敌")], functvals=["divine"]),
            ]),
        ])
        res = scoring.evaluate_servant(sv)
        self.assertEqual(res["score"]["atk"], 20.0)
        self.assertEqual(res["score"]["charge"], 0.0)
        self.assertEqual(res["has"], ["atk_up"])
        self.assertNotIn("charge", res["has"])
        self.assertEqual(res["tags"], [])
        excluded = [e for s in res["sources"] for e in s["fx"] if e.get("exclude") == "trait"]
        self.assertEqual(len(excluded), 3)
        for e in excluded:
            self.assertEqual(e["cond"], ["divine"])


class TestVersionSelection(unittest.TestCase):
    def test_latest_skill_version_used(self):
        sv = make_servant([
            skill(1, "旧技能", [fn("addStateShort", "ptAll", "playerAndEnemy", [100], buffs=[("upAtk", "攻击力提升")])], priority=1),
            skill(1, "强化后", [fn("addStateShort", "ptAll", "playerAndEnemy", [300], buffs=[("upAtk", "攻击力提升")])], priority=2),
        ])
        res = scoring.evaluate_servant(sv)
        self.assertEqual(res["score"]["atk"], 30.0)
        self.assertEqual(len(res["sources"]), 1)
        self.assertEqual(res["sources"][0]["name"], "强化后")

    def test_skill_values_use_max_level_and_np_uses_min_level(self):
        sv = make_servant(
            [skill(1, "成长技能", [fn("addStateShort", "ptAll", "playerAndEnemy", [200, 220, 300], buffs=[("upAtk", "攻击力提升")])])],
            [np(2, "蓝卡宝具", [fn("addStateShort", "ptAll", "playerAndEnemy", [300, 350, 400], buffs=[("upAtk", "攻击力提升")])])],
        )
        res = scoring.evaluate_servant(sv)
        self.assertEqual(res["score"]["atk"], 60.0)  # 30 (skill Lv10) + 30 (NP1)

    def test_multi_card_nps_keep_latest_per_card(self):
        sv = make_servant(
            [],
            [
                np(1, "旧绿卡", [fn("addStateShort", "ptAll", "playerAndEnemy", [100], buffs=[("upAtk", "攻击力提升")])], priority=101),
                np(1, "新绿卡", [fn("addStateShort", "ptAll", "playerAndEnemy", [200], buffs=[("upAtk", "攻击力提升")])], priority=103),
                np(2, "蓝卡", [fn("addStateShort", "ptAll", "playerAndEnemy", [300], buffs=[("upAtk", "攻击力提升")])], priority=102),
                np(2, "无优先级宝具", [fn("addStateShort", "ptAll", "playerAndEnemy", [900], buffs=[("upAtk", "攻击力提升")])], priority=0),
                np(3, "特殊编号宝具", [fn("addStateShort", "ptAll", "playerAndEnemy", [900], buffs=[("upAtk", "攻击力提升")])], num=90),
            ],
        )
        res = scoring.evaluate_servant(sv)
        self.assertEqual(res["cards"], [1, 2])
        self.assertEqual(res["score"]["atk"], 50.0)  # 20 + 30
        self.assertEqual([s["name"] for s in res["sources"]], ["新绿卡", "蓝卡"])


class TestTagsAndEffectKeys(unittest.TestCase):
    def test_non_percent_effects_become_tags_not_score(self):
        sv = make_servant([
            skill(1, "防护", [fn("addState", "ptAll", "playerAndEnemy", [None], turn=1, buffs=[("invincible", "无敌")])]),
            skill(2, "解除", [
                fn("subState", "ptAll", "playerAndEnemy", [None], turn=None),
                fn("shortenSkill", "ptOne", "player", [2], turn=None),
                fn("gainStar", "ptAll", "player", [15], turn=None),
            ]),
            skill(3, "贯通", [fn("addStateShort", "ptOne", "playerAndEnemy", [None], buffs=[
                ("pierceInvincible", "无敌贯通"),
                ("pierceDefence", "无视防御"),
            ])]),
        ])
        res = scoring.evaluate_servant(sv)
        self.assertEqual(res["score"], zeros())
        self.assertEqual(res["sources"][0]["fx"][0]["pts"], 0)
        self.assertEqual(res["sources"][0]["fx"][0]["cat"], "tag")
        for tag in ("无敌", "弱化解除", "冷却缩减", "出星", "无敌贯通", "无视防御"):
            self.assertIn(tag, res["tags"])
        for key in ("invincible", "cleanse", "cdr", "star", "pierce"):
            self.assertIn(key, res["has"])

    def test_tags_are_deduped(self):
        inv = fn("addState", "ptAll", "playerAndEnemy", [None], turn=1, buffs=[("invincible", "无敌")])
        sv = make_servant([skill(1, "防护1", [inv]), skill(2, "防护2", [inv])])
        res = scoring.evaluate_servant(sv)
        self.assertEqual(res["tags"].count("无敌"), 1)

    def test_has_keys_collected_from_scored_effects(self):
        sv = make_servant([
            skill(1, "增伤", [fn("addStateShort", "ptAll", "playerAndEnemy", [200], buffs=[
                ("upAtk", "攻击力提升"),
                ("upCommandall", "力提升"),
                ("upNpdamage", "宝具威力提升"),
                ("upDamage", "威力提升〔龙〕"),
                ("upCriticaldamage", "暴击威力提升"),
            ])]),
            skill(2, "充能", [fn("gainNp", "ptAll", "player", [2000], turn=None)]),
        ])
        res = scoring.evaluate_servant(sv)
        self.assertEqual(set(res["has"]), {"atk_up", "card_up", "np_dmg", "special_dmg", "crit_dmg", "charge"})
        self.assertEqual(len(res["has"]), len(set(res["has"])))


class RealDataIntegration(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        with open(DATA_PATH, encoding="utf-8") as f:
            cls.servants = json.load(f)
        cls.dex = scoring.select_playable(cls.servants)

    def _eval_no(self, no):
        sv = next(s for s in self.dex if s.get("collectionNo") == no)
        return scoring.evaluate_servant(sv)

    def test_dex_has_448_servants(self):
        self.assertEqual(len(self.dex), 448)

    def test_oberon(self):
        res = self._eval_no(316)
        self.assertEqual(res["score"], zeros(atk=180.0, charge=70.0))

    def test_castoria(self):
        res = self._eval_no(284)
        self.assertEqual(res["score"], zeros(atk=150.0, charge=50.0))
        self.assertIn("无敌", res["tags"])
        self.assertIn("对肃正防御", res["tags"])
        self.assertIn("弱化解除", res["tags"])
        self.assertIn("宝具值获取提升", res["tags"])
        self.assertIn("np_gain", res["has"])
        self.assertEqual(
            [e["pts"] for s in res["sources"] for e in s["fx"] if e["cat"] == "charge"],
            [30.0, 20.0],
        )
        card_fx = next(e for s in res["sources"] for e in s["fx"] if e["k"] == "card_up")
        self.assertEqual(card_fx["color"], "arts")
        special_fx = next(e for s in res["sources"] for e in s["fx"] if e["k"] == "special_dmg")
        self.assertEqual(special_fx["target"], "人类的威胁")

    def test_merlin_enemy_team_buff_excluded(self):
        res = self._eval_no(150)
        self.assertEqual(res["score"], zeros(atk=70.0, charge=30.0, crit=200.0))
        self.assertIn("无敌", res["tags"])
        self.assertIn("每回合回复生命", res["tags"])
        self.assertIn("最大生命值提升", res["tags"])
        self.assertIn("回合充能", res["tags"])
        self.assertIn("regain_np", res["has"])

    def test_olga_marie_direct_charge_only(self):
        res = self._eval_no(444)
        self.assertEqual(res["score"], zeros(atk=160.0, charge=40.0, crit=50.0))
        self.assertIn("宝具过充能", res["tags"])
        self.assertIn("宝具值获取提升", res["tags"])
        charge_fx = [e for s in res["sources"] for e in s["fx"] if e["cat"] == "charge"]
        self.assertEqual([e["pts"] for e in charge_fx], [30.0, 10.0, 10.0])
        excluded = [e for e in charge_fx if e.get("exclude") == "trait"]
        self.assertEqual(len(excluded), 1)
        self.assertEqual(excluded[0]["cond"], ["attributeHuman", "attributeStar", "livingHuman"])
        self.assertTrue(excluded[0]["text"].startswith("己方全体 宝具值增加 10%"))

    def test_stheno_multi_color_and_trait_conditioned_buff(self):
        res = self._eval_no(41)
        self.assertEqual(res["score"]["atk"], 40.0)
        s2 = next(s for s in res["sources"] if s["kind"] == "S2")
        card_fx = [e for e in s2["fx"] if e["k"] == "card_up"]
        self.assertEqual(len(card_fx), 1)
        self.assertEqual(card_fx[0]["pts"], 20.0)
        self.assertEqual(card_fx[0]["color"], "multi")
        self.assertEqual(card_fx[0]["colors"], ["quick", "arts", "buster"])
        self.assertEqual(card_fx[0]["text"], "己方全体 Quick / Arts / Buster指令卡性能提升 20%（3回合）")
        s3 = next(s for s in res["sources"] if s["kind"] == "S3")
        self.assertEqual(len(s3["fx"]), 2)
        normal = [e for e in s3["fx"] if not e.get("exclude")]
        excluded = [e for e in s3["fx"] if e.get("exclude") == "trait"]
        self.assertEqual(len(normal), 1)
        self.assertEqual(len(excluded), 1)
        self.assertEqual(excluded[0]["cond"], ["divine"])
        self.assertEqual(excluded[0]["pts"], 20.0)

    def test_nemo_same_color_duplicate_card_up_counts_once(self):
        res = self._eval_no(296)
        s3 = next(s for s in res["sources"] if s["kind"] == "S3")
        card_fx = [e for e in s3["fx"] if e["k"] == "card_up"]
        self.assertEqual(len(card_fx), 1)
        self.assertEqual(card_fx[0]["pts"], 20.0)
        self.assertEqual(card_fx[0]["color"], "arts")

    def test_enemy_debuff_self_select_fields_real_data(self):
        nero = self._eval_no(5)
        self.assertEqual(nero["score"], zeros())
        fx = [e for s in nero["sources"] for e in s["fx"]]
        self.assertEqual(len(fx), 1)
        self.assertEqual((fx[0]["k"], fx[0]["pts"], fx[0].get("self_only")), ("def_down", 20.0, True))
        self.assertEqual(fx[0]["text"], "敌方全体 防御力下降 20%（1回合）")
        okita = self._eval_no(68)
        self.assertEqual(okita["score"], zeros())
        fx68 = [e for s in okita["sources"] for e in s["fx"]]
        self.assertEqual([(e["k"], e["pts"], e.get("color") if "color" in e else None, e.get("self_only")) for e in fx68], [
            ("def_down", 30.0, None, True),
            ("res_down", 10.0, "quick", True),
        ])
        richard = self._eval_no(432)
        self.assertEqual(richard["score"]["atk"], 20.0)
        self.assertEqual(richard["score"]["crit"], 20.0)
        res_fx = [e for s in richard["sources"] for e in s["fx"] if e["k"] == "res_down"]
        self.assertEqual(len(res_fx), 1)
        self.assertEqual(res_fx[0]["color"], "multi")
        self.assertEqual(res_fx[0]["colors"], ["quick", "arts", "buster"])
        self.assertEqual(res_fx[0]["pts"], 10.0)
        self.assertEqual(res_fx[0]["text"], "敌方全体 Quick / Arts / Buster指令卡耐性下降 10%（3回合）")

    def test_cards_for_multi_color_servants(self):
        self.assertEqual(self._eval_no(312)["cards"], [1, 2])
        self.assertEqual(self._eval_no(394)["cards"], [1, 2])


if __name__ == "__main__":
    unittest.main()