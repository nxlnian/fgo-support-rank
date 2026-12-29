"""FGO support scoring core.

Turns Atlas Academy ``nice_servant`` records into five independent
percentage-point scores plus tag-only feature labels:

    atk (增伤) / charge (充能) / crit (暴击) / def (生存) / util (功能)

Rules live in the design doc:
docs/superpowers/specs/2026-12-28-fgo-support-rank-design.md
"""
from __future__ import annotations

import re

DIMENSIONS = ("atk", "charge", "crit", "def", "util")

ALLY_TARGET_TYPES = {"ptOne", "ptAll", "ptOther", "ptFull", "ptOneOther"}
PARTY_TARGET_TYPES = {"ptAll", "ptOther", "ptFull"}

# buff type -> (dimension, filter key)
SCORED_BUFFS = {
    "upAtk": ("atk", "atk_up"),
    "upCommandall": ("atk", "card_up"),
    "upNpdamage": ("atk", "np_dmg"),
    "buffRate": ("atk", "np_dmg"),
    "upDamage": ("atk", "special_dmg"),
    "upCriticaldamage": ("crit", "crit_dmg"),
    "upCriticalrate": ("crit", "crit_rate"),
    "upCriticalpoint": ("crit", "star_drop"),
    "upDefence": ("def", "def_up"),
    "upTolerance": ("def", "tolerance"),
    "downCriticalRateDamageTaken": ("def", "crit_resist"),
    "upGainHp": ("def", "heal_gain"),
    "upGrantstate": ("util", "grant_up"),
}

# buff type -> (tag label, filter key) — never scored
TAG_BUFFS = {
    "invincible": ("无敌", "invincible"),
    "specialInvincible": ("对肃正防御", "special_invincible"),
    "avoidance": ("回避", "avoid"),
    "guts": ("毅力", "guts"),
    "subSelfdamage": ("被伤害减免", "damage_cut"),
    "regainHp": ("每回合回复生命", "regain_hp"),
    "addMaxhp": ("最大生命值提升", "max_hp"),
    "avoidState": ("弱化无效", "debuff_immune"),
    "avoidInstantdeath": ("即死无效", "instant_death_immune"),
    "upToleranceSubstate": ("强化解除耐性", "buff_removal_resist"),
    "upResistInstantdeath": ("即死耐性", "instant_death_resist"),
    "upHate": ("目标集中", "target_focus"),
    "regainStar": ("每回合暴击星", "regain_star"),
    "upStarweight": ("暴击星集中度提升", "star_weight"),
    "upChagetd": ("宝具过充能", "overcharge"),
    "upDropnp": ("宝具值获取提升", "np_gain"),
    "pierceInvincible": ("无敌贯通", "pierce"),
    "pierceDefence": ("无视防御", "pierce"),
    "breakAvoidance": ("必中", "pierce"),
}

_SCORED_LABELS = {
    "upAtk": "攻击力提升",
    "upNpdamage": "宝具威力提升",
    "buffRate": "宝具威力提升",
    "upCriticaldamage": "暴击威力提升",
    "upCriticalrate": "暴击率提升",
    "upCriticalpoint": "暴击星掉落率提升",
    "upDefence": "防御力提升",
    "upTolerance": "弱化耐性提升",
    "downCriticalRateDamageTaken": "被暴击耐性提升",
    "upGainHp": "生命回复量提升",
    "upGrantstate": "强化付与成功率提升",
}


def _n(x) -> str:
    """Compact number formatting: 20.0 -> '20', 2.5 -> '2.5'."""
    return f"{float(x):g}"


def _values(fn) -> list:
    return [s["Value"] for s in (fn.get("svals") or []) if isinstance(s, dict) and "Value" in s]


def skill_value(fn):
    vals = _values(fn)
    return max(vals) if vals else None


def np_value(fn):
    vals = _values(fn)
    return min(vals) if vals else None


def _turn(fn):
    svals = fn.get("svals") or []
    if svals and isinstance(svals[0], dict):
        return svals[0].get("Turn")
    return None


def _count(fn):
    svals = fn.get("svals") or []
    if svals and isinstance(svals[0], dict):
        return svals[0].get("Count")
    return None


def _cd(sk):
    cd = sk.get("coolDown") or []
    if cd and isinstance(cd, list):
        return cd[-1]
    if isinstance(cd, int):
        return cd
    return None


def select_playable(servants: list) -> list:
    """Playable servants in the collection dex."""
    return [
        s for s in servants
        if (s.get("collectionNo") or 0) > 0 and s.get("type") in ("normal", "heroine")
    ]


def latest_skills(sv: dict) -> list:
    """Latest (highest priority) version of each of the three skill slots."""
    by_num = {}
    for sk in sv.get("skills") or []:
        n = sk.get("num") or 0
        if n not in (1, 2, 3):
            continue
        if n not in by_num or (sk.get("priority") or 0) > (by_num[n].get("priority") or 0):
            by_num[n] = sk
    return [by_num[k] for k in sorted(by_num)]


def latest_nps(sv: dict) -> list:
    """Latest version of every noble phantasm, keyed by (npNum, card color)."""
    best = {}
    for n in sv.get("noblePhantasms") or []:
        if not ((n.get("priority") or 0) > 0 and (n.get("num") or 0) < 90):
            continue
        key = (n.get("npNum") or 1, int(n.get("card") or 0))
        if key not in best or (n.get("priority") or 0) > (best[key].get("priority") or 0):
            best[key] = n
    return sorted(best.values(), key=lambda x: int(x.get("card") or 0))


def _fx(cat: str, pts: float, text: str, key: str, tag: str | None = None, **extra) -> dict:
    out = {"cat": cat, "pts": round(float(pts), 1), "text": text, "k": key}
    if tag is not None:
        out["tag"] = tag
    for ek, ev in extra.items():
        if ev is not None:
            out[ek] = ev
    return out


def _card_color(bname: str) -> str:
    s = bname or ""
    if s.startswith("力") or s.startswith("Buster"):
        return "buster"
    if s.startswith("技") or s.startswith("Arts"):
        return "arts"
    if s.startswith("迅") or s.startswith("Quick"):
        return "quick"
    if "额外攻击" in s or "Extra Attack" in s:
        return "extra"
    return "all"


def _special_target(bname: str) -> str:
    s = re.sub(r"^威力(?:提升|アップ)[:：]?", "", bname or "").strip()
    if len(s) >= 2 and s[0] in "〔（(" and s[-1] in "〕）)":
        s = s[1:-1].strip()
    return s or "通用"


def _scored_text(bt: str, bname: str, scope: str, pct: float, dur: str) -> str:
    if bt == "upCommandall":
        if bname.startswith("力"):
            label = "Buster指令卡性能提升"
        elif bname.startswith("技"):
            label = "Arts指令卡性能提升"
        elif bname.startswith("迅"):
            label = "Quick指令卡性能提升"
        else:
            label = bname or "指令卡性能提升"
        return f"{scope} {label} {_n(pct)}%{dur}"
    if bt == "upDamage":
        label = bname.replace("威力提升", "").strip("〔〕").strip()
        suffix = f"（{label}）" if label else ""
        return f"{scope} 特攻威力提升 {_n(pct)}%{dur}{suffix}"
    label = _SCORED_LABELS.get(bt, bname or bt)
    return f"{scope} {label} {_n(pct)}%{dur}"


def _tag_text(bt: str, bname: str, scope: str, dur: str, v, count, label: str) -> str:
    if bt == "invincible":
        return f"{scope} 无敌{dur}"
    if bt == "specialInvincible":
        hits = count if count and count > 0 else 1
        return f"{scope} 对肃正防御（{hits}次）"
    if bt == "avoidance":
        return f"{scope} 回避{dur}"
    if bt == "guts":
        return f"{scope} 毅力（回复 {_n(v)}）" if v else f"{scope} 毅力"
    if bt == "subSelfdamage":
        return f"{scope} 被伤害减免 {_n(v)}" if v is not None else f"{scope} 被伤害减免"
    if bt == "regainHp":
        return f"{scope} 每回合回复生命 {_n(v)}{dur}" if v is not None else f"{scope} 每回合回复生命{dur}"
    if bt == "addMaxhp":
        return f"{scope} 最大生命值提升 {_n(v)}" if v is not None else f"{scope} 最大生命值提升"
    if bt == "avoidState":
        return f"{scope} {bname or '弱化无效'}"
    if bt == "avoidInstantdeath":
        return f"{scope} 即死无效"
    if bt == "upToleranceSubstate":
        return f"{scope} 强化解除耐性提升{dur}"
    if bt == "upResistInstantdeath":
        return f"{scope} 即死耐性提升{dur}"
    if bt == "upHate":
        return f"{scope} 目标集中{dur}"
    if bt == "regainStar":
        return f"{scope} 每回合获得暴击星 {_n(v)}{dur}" if v is not None else f"{scope} 每回合获得暴击星{dur}"
    if bt == "upStarweight":
        return f"{scope} 暴击星集中度提升{dur}"
    if bt == "upChagetd":
        return f"{scope} 宝具过充能阶级提升 +{_n(v)}" if v is not None else f"{scope} 宝具过充能阶级提升"
    if bt == "upDropnp":
        return f"{scope} 宝具值获取提升 {_n(v / 10.0)}%{dur}" if v is not None else f"{scope} 宝具值获取提升{dur}"
    if bt == "pierceInvincible":
        return f"{scope} 无敌贯通{dur}"
    if bt == "pierceDefence":
        return f"{scope} 无视防御{dur}"
    if bt == "breakAvoidance":
        return f"{scope} 必中{dur}"
    return f"{scope} {label}{dur}"


_CARD_COLORS = ("quick", "arts", "buster", "all")
_CARD_LABELS = {"quick": "Quick", "arts": "Arts", "buster": "Buster", "all": "全部指令卡"}


def _trait_cond(fn: dict) -> list:
    """特定特性/性别/阵营等目标限制（functvals）：这些增益不计分。"""
    out = []
    for x in fn.get("functvals") or []:
        name = x.get("name") if isinstance(x, dict) else None
        if name and name not in out:
            out.append(name)
    return out


def _res_color(bname: str):
    """色卡耐性下降的颜色；暴击攻击耐性等非色卡耐性返回 None。"""
    s = bname or ""
    if s.startswith("力") or s.startswith("Buster"):
        return "buster"
    if s.startswith("技") or s.startswith("Arts"):
        return "arts"
    if s.startswith("迅") or s.startswith("Quick"):
        return "quick"
    return None


_ENEMY_DEBUFF_TARGETS = {"enemy", "enemyAll", "ptOne", "ptOther"}


def _merge_card_fx(fx_list: list) -> list:
    """同一技能/宝具内多种指令卡魔放/耐性下降只按单张指令卡可获得的最高值计一次。"""
    groups = {}
    for i, e in enumerate(fx_list):
        k = e.get("k")
        if k not in ("card_up", "res_down") or e.get("cat") != "atk":
            continue
        if k == "card_up" and (e.get("color") or "all") == "extra":
            continue
        gkey = (k, e.get("exclude") or "", tuple(e.get("cond") or []))
        groups.setdefault(gkey, []).append(i)
    multi = [(min(idxs), idxs) for idxs in groups.values() if len(idxs) > 1]
    if not multi:
        return fx_list
    multi.sort(key=lambda x: x[0])
    replacements = {}
    removed = set()
    for _, idxs in multi:
        entries = [fx_list[i] for i in idxs]
        best = max(float(e.get("pts") or 0) for e in entries)
        colors = []
        for e in entries:
            c = e.get("color") or "all"
            if c not in colors:
                colors.append(c)
        colors = [c for c in _CARD_COLORS if c in colors] + [c for c in colors if c not in _CARD_COLORS]
        merged = dict(entries[0])
        merged["pts"] = round(best, 1)
        if len(colors) == 1:
            merged["color"] = colors[0]
            merged.pop("colors", None)
        else:
            merged["color"] = "multi"
            merged["colors"] = colors
            text0 = entries[0].get("text") or ""
            scope = ""
            for sc in ("己方全体", "己方单体", "敌方全体", "敌方单体"):
                if text0.startswith(sc):
                    scope = sc
                    break
            m = re.search(r"（[^（）]*回合）", text0)
            dur = m.group(0) if m else ""
            labels = " / ".join(_CARD_LABELS.get(c, c) for c in colors)
            suffix = "指令卡性能提升" if entries[0].get("k") == "card_up" else "指令卡耐性下降"
            merged["text"] = f"{scope + ' ' if scope else ''}{labels}{suffix} {_n(merged['pts'])}%{dur}"
        replacements[idxs[0]] = merged
        for j in idxs[1:]:
            removed.add(j)
    out = []
    for i, e in enumerate(fx_list):
        if i in replacements:
            out.append(replacements[i])
        elif i not in removed:
            out.append(e)
    return out


def _eval_function(fn: dict, is_np: bool) -> list:
    out = _eval_function_raw(fn, is_np)
    cond = _trait_cond(fn)
    if cond:
        for e in out:
            e["exclude"] = "trait"
            e["cond"] = list(cond)
    return out


def _eval_function_raw(fn: dict, is_np: bool) -> list:
    tt = fn.get("funcTargetType")
    team = fn.get("funcTargetTeam")
    ft = fn.get("funcType")
    ally_target = tt in ALLY_TARGET_TYPES
    enemy_debuff_ctx = (
        team != "player" and tt in _ENEMY_DEBUFF_TARGETS
        and ft in ("addState", "addStateShort")
    )
    if not ally_target and not enemy_debuff_ctx:
        return []
    v = np_value(fn) if is_np else skill_value(fn)
    turn = _turn(fn)
    count = _count(fn)
    scope = "己方全体" if tt in PARTY_TARGET_TYPES else "己方单体"
    enemy_scope = "敌方全体" if tt in ("enemyAll", "ptAll") else "敌方单体"
    dur = f"（{turn}回合）" if isinstance(turn, (int, float)) and turn > 0 else ""
    out = []

    if not ally_target:
        for b in fn.get("buffs") or []:
            bt = b.get("type")
            bname = b.get("name") or ""
            if v is None:
                continue
            pct = v / 10.0
            if bt == "downDefence":
                out.append(_fx("atk", pct, f"{enemy_scope} 防御力下降 {_n(pct)}%{dur}", "def_down", self_only=True))
            elif bt == "downDefencecommandall":
                color = _res_color(bname)
                if color:
                    out.append(_fx(
                        "atk", pct,
                        f"{enemy_scope} {_CARD_LABELS[color]}指令卡耐性下降 {_n(pct)}%{dur}",
                        "res_down", color=color, self_only=True,
                    ))
        return out

    if ft == "gainNp":
        if team == "player" and v:
            pct = v / 100.0
            out.append(_fx("charge", pct, f"{scope} 宝具值增加 {_n(pct)}%", "charge"))
        return out
    if ft == "gainHp":
        if team in ("player", "playerAndEnemy") and v:
            out.append(_fx("tag", 0, f"{scope} 回复生命 {_n(v)}", "hp_heal", tag="回复生命"))
        return out
    if ft == "subState":
        if team in ("player", "playerAndEnemy"):
            out.append(_fx("tag", 0, f"{scope} 弱化状态解除", "cleanse", tag="弱化解除"))
        return out
    if ft == "shortenSkill":
        if team == "player" and v:
            out.append(_fx("tag", 0, f"{scope} 技能冷却缩短 {_n(v)} 回合", "cdr", tag="冷却缩减"))
        return out
    if ft == "extendBuffturn":
        if team in ("player", "playerAndEnemy"):
            out.append(_fx("tag", 0, f"{scope} 强化持续时间延长", "buff_extend", tag="强化延长"))
        return out
    if ft == "gainStar":
        if team == "player" and v:
            out.append(_fx("tag", 0, f"{scope} 获得暴击星 {_n(v)}", "star", tag="出星"))
        return out
    if ft not in ("addState", "addStateShort"):
        return []
    if team == "enemy":
        if not enemy_debuff_ctx:
            return []
        # enemy-team debuff function: handled below by the enemy-only branch
        for b in fn.get("buffs") or []:
            bt = b.get("type")
            bname = b.get("name") or ""
            if v is None:
                continue
            pct = v / 10.0
            if bt == "downDefence":
                out.append(_fx("atk", pct, f"{enemy_scope} 防御力下降 {_n(pct)}%{dur}", "def_down", self_only=True))
            elif bt == "downDefencecommandall":
                color = _res_color(bname)
                if color:
                    out.append(_fx(
                        "atk", pct,
                        f"{enemy_scope} {_CARD_LABELS[color]}指令卡耐性下降 {_n(pct)}%{dur}",
                        "res_down", color=color, self_only=True,
                    ))
        return out

    for b in fn.get("buffs") or []:
        bt = b.get("type")
        bname = b.get("name") or ""
        if bt == "regainNp":
            if v:
                out.append(_fx(
                    "tag", 0, f"{scope} 每回合获得宝具值 {_n(v / 100.0)}%{dur}",
                    "regain_np", tag="回合充能",
                ))
            continue
        if bt in SCORED_BUFFS and v is not None:
            dim, key = SCORED_BUFFS[bt]
            pct = v / 10.0
            extra = {}
            if bt == "upCommandall":
                extra["color"] = _card_color(bname)
            elif bt == "upDamage":
                extra["target"] = _special_target(bname)
            out.append(_fx(dim, pct, _scored_text(bt, bname, scope, pct, dur), key, **extra))
            continue
        if bt in TAG_BUFFS:
            label, key = TAG_BUFFS[bt]
            text = _tag_text(bt, bname, scope, dur, v, count, label)
            out.append(_fx("tag", 0, text, key, tag=label))
            continue
        if enemy_debuff_ctx and v is not None:
            if bt == "downDefence":
                pct = v / 10.0
                out.append(_fx("atk", pct, f"{enemy_scope} 防御力下降 {_n(pct)}%{dur}", "def_down", self_only=True))
            elif bt == "downDefencecommandall":
                color = _res_color(bname)
                if color:
                    pct = v / 10.0
                    out.append(_fx(
                        "atk", pct,
                        f"{enemy_scope} {_CARD_LABELS[color]}指令卡耐性下降 {_n(pct)}%{dur}",
                        "res_down", color=color, self_only=True,
                    ))
    return out


def evaluate_servant(sv: dict) -> dict:
    """Evaluate one servant into scores, tags, effect keys, NP cards and breakdown."""
    score = {d: 0.0 for d in DIMENSIONS}
    sources = []

    for sk in latest_skills(sv):
        fx = []
        for fn in sk.get("functions") or []:
            fx.extend(_eval_function(fn, False))
        if fx:
            sources.append({
                "kind": f"S{sk.get('num')}",
                "name": sk.get("name") or "",
                "cd": _cd(sk),
                "fx": _merge_card_fx(fx),
            })

    for n in latest_nps(sv):
        fx = []
        for fn in n.get("functions") or []:
            fx.extend(_eval_function(fn, True))
        if fx:
            sources.append({
                "kind": "NP",
                "name": n.get("name") or "",
                "card": int(n.get("card") or 0),
                "fx": _merge_card_fx(fx),
            })

    tags = []
    has = []
    for src in sources:
        for e in src["fx"]:
            if e.get("exclude") or e.get("self_only"):
                continue
            if e["cat"] in score:
                score[e["cat"]] += e["pts"]
            tag = e.get("tag")
            if tag and tag not in tags:
                tags.append(tag)
            key = e.get("k")
            if key and key not in has:
                has.append(key)

    cards = sorted({int(n.get("card") or 0) for n in latest_nps(sv)})
    score = {k: round(v, 1) for k, v in score.items()}
    return {"score": score, "tags": tags, "has": has, "cards": cards, "sources": sources}