/* FGO 辅助评分核心（浏览器 + Node 共用）。
 * 逐函数对齐 scripts/scoring.py，由 tests/test_js_parity.js 保证与 Python 结果深度相等。
 */
(function (root, factory) {
  "use strict";
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  root.FgoScoring = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  const DIMENSIONS = ["atk", "charge", "crit", "def", "util"];
  const ALLY_TARGET_TYPES = new Set(["ptOne", "ptAll", "ptOther", "ptFull", "ptOneOther"]);
  const PARTY_TARGET_TYPES = new Set(["ptAll", "ptOther", "ptFull"]);

  const SCORED_BUFFS = {
    upAtk: ["atk", "atk_up"],
    upCommandall: ["atk", "card_up"],
    upNpdamage: ["atk", "np_dmg"],
    buffRate: ["atk", "np_dmg"],
    upDamage: ["atk", "special_dmg"],
    upCriticaldamage: ["crit", "crit_dmg"],
    upCriticalrate: ["crit", "crit_rate"],
    upCriticalpoint: ["crit", "star_drop"],
    upDefence: ["def", "def_up"],
    upTolerance: ["def", "tolerance"],
    downCriticalRateDamageTaken: ["def", "crit_resist"],
    upGainHp: ["def", "heal_gain"],
    upGrantstate: ["util", "grant_up"],
  };

  const TAG_BUFFS = {
    invincible: ["无敌", "invincible"],
    specialInvincible: ["对肃正防御", "special_invincible"],
    avoidance: ["回避", "avoid"],
    guts: ["毅力", "guts"],
    subSelfdamage: ["被伤害减免", "damage_cut"],
    regainHp: ["每回合回复生命", "regain_hp"],
    addMaxhp: ["最大生命值提升", "max_hp"],
    avoidState: ["弱化无效", "debuff_immune"],
    avoidInstantdeath: ["即死无效", "instant_death_immune"],
    upToleranceSubstate: ["强化解除耐性", "buff_removal_resist"],
    upResistInstantdeath: ["即死耐性", "instant_death_resist"],
    upHate: ["目标集中", "target_focus"],
    regainStar: ["每回合暴击星", "regain_star"],
    upStarweight: ["暴击星集中度提升", "star_weight"],
    upChagetd: ["宝具过充能", "overcharge"],
    upDropnp: ["宝具值获取提升", "np_gain"],
    pierceInvincible: ["无敌贯通", "pierce"],
    pierceDefence: ["无视防御", "pierce"],
    breakAvoidance: ["必中", "pierce"],
  };

  const SCORED_LABELS = {
    upAtk: "攻击力提升",
    upNpdamage: "宝具威力提升",
    buffRate: "宝具威力提升",
    upCriticaldamage: "暴击威力提升",
    upCriticalrate: "暴击率提升",
    upCriticalpoint: "暴击星掉落率提升",
    upDefence: "防御力提升",
    upTolerance: "弱化耐性提升",
    downCriticalRateDamageTaken: "被暴击耐性提升",
    upGainHp: "生命回复量提升",
    upGrantstate: "强化付与成功率提升",
  };

  // Python f"{float(x):g}" for the value ranges seen in Atlas data.
  function n(x) {
    const f = Number(x);
    if (!Number.isFinite(f)) return String(f);
    if (f === 0) return "0";
    return String(parseFloat(f.toPrecision(6)));
  }

  // Python round(x, 1) — banker's rounding on exact .x5 ties.
  function round1(x) {
    const scaled = Number(x) * 10;
    const fl = Math.floor(scaled);
    const diff = scaled - fl;
    let r;
    if (Math.abs(diff - 0.5) < 1e-9) {
      r = Math.abs(fl % 2) === 0 ? fl : fl + 1;
    } else {
      r = Math.round(scaled);
    }
    return r / 10;
  }

  function values(fn) {
    const out = [];
    for (const s of fn.svals || []) {
      if (s && typeof s === "object" && "Value" in s) out.push(s.Value);
    }
    return out;
  }

  function skillValue(fn) {
    const vals = values(fn);
    return vals.length ? Math.max(...vals) : null;
  }

  function npValue(fn) {
    const vals = values(fn);
    return vals.length ? Math.min(...vals) : null;
  }

  function turnOf(fn) {
    const svals = fn.svals || [];
    if (svals.length && svals[0] && typeof svals[0] === "object") {
      const t = svals[0].Turn;
      return t === undefined ? null : t;
    }
    return null;
  }

  function countOf(fn) {
    const svals = fn.svals || [];
    if (svals.length && svals[0] && typeof svals[0] === "object") {
      const c = svals[0].Count;
      return c === undefined ? null : c;
    }
    return null;
  }

  function cdOf(sk) {
    const cd = sk.coolDown;
    if (Array.isArray(cd)) {
      return cd.length ? cd[cd.length - 1] : null;
    }
    if (typeof cd === "number") return cd;
    return null;
  }

  function selectPlayable(servants) {
    return servants.filter((s) => (s.collectionNo || 0) > 0 && (s.type === "normal" || s.type === "heroine"));
  }

  function latestSkills(sv) {
    const byNum = {};
    for (const sk of sv.skills || []) {
      const num = sk.num || 0;
      if (num !== 1 && num !== 2 && num !== 3) continue;
      if (!(num in byNum) || (sk.priority || 0) > (byNum[num].priority || 0)) {
        byNum[num] = sk;
      }
    }
    return Object.keys(byNum).map(Number).sort((a, b) => a - b).map((k) => byNum[k]);
  }

  function latestNps(sv) {
    const best = {};
    for (const np of sv.noblePhantasms || []) {
      if (!((np.priority || 0) > 0 && (np.num || 0) < 90)) continue;
      const card = parseInt(np.card || 0, 10);
      const key = `${np.npNum || 1}:${card}`;
      if (!(key in best) || (np.priority || 0) > (best[key].priority || 0)) {
        best[key] = np;
      }
    }
    return Object.values(best).sort((a, b) => parseInt(a.card || 0, 10) - parseInt(b.card || 0, 10));
  }

  function fx(cat, pts, text, key, tag, extra) {
    const out = { cat, pts: round1(pts), text, k: key };
    if (tag !== null && tag !== undefined) out.tag = tag;
    if (extra) {
      for (const [ek, ev] of Object.entries(extra)) {
        if (ev !== null && ev !== undefined) out[ek] = ev;
      }
    }
    return out;
  }

  function cardColor(bname) {
    const s = bname || "";
    if (s.startsWith("力") || s.startsWith("Buster")) return "buster";
    if (s.startsWith("技") || s.startsWith("Arts")) return "arts";
    if (s.startsWith("迅") || s.startsWith("Quick")) return "quick";
    if (s.includes("额外攻击") || s.includes("Extra Attack")) return "extra";
    return "all";
  }

  function specialTarget(bname) {
    let s = String(bname || "").replace(/^威力(?:提升|アップ)[:：]?/, "").trim();
    if (s.length >= 2 && "〔（(".includes(s[0]) && "〕）)".includes(s[s.length - 1])) {
      s = s.slice(1, -1).trim();
    }
    return s || "通用";
  }

  function scoredText(bt, bname, scope, pct, dur) {
    if (bt === "upCommandall") {
      let label;
      if (bname.startsWith("力")) label = "Buster指令卡性能提升";
      else if (bname.startsWith("技")) label = "Arts指令卡性能提升";
      else if (bname.startsWith("迅")) label = "Quick指令卡性能提升";
      else label = bname || "指令卡性能提升";
      return `${scope} ${label} ${n(pct)}%${dur}`;
    }
    if (bt === "upDamage") {
      const label = bname.replace(/威力提升/g, "").replace(/^[〔〕\s]+|[〔〕\s]+$/g, "");
      const suffix = label ? `（${label}）` : "";
      return `${scope} 特攻威力提升 ${n(pct)}%${dur}${suffix}`;
    }
    const label = SCORED_LABELS[bt] || bname || bt;
    return `${scope} ${label} ${n(pct)}%${dur}`;
  }

  function tagText(bt, bname, scope, dur, v, count, label) {
    const hasV = v !== null && v !== undefined;
    switch (bt) {
      case "invincible": return `${scope} 无敌${dur}`;
      case "specialInvincible": {
        const hits = count && count > 0 ? count : 1;
        return `${scope} 对肃正防御（${hits}次）`;
      }
      case "avoidance": return `${scope} 回避${dur}`;
      case "guts": return v ? `${scope} 毅力（回复 ${n(v)}）` : `${scope} 毅力`;
      case "subSelfdamage": return hasV ? `${scope} 被伤害减免 ${n(v)}` : `${scope} 被伤害减免`;
      case "regainHp": return hasV ? `${scope} 每回合回复生命 ${n(v)}${dur}` : `${scope} 每回合回复生命${dur}`;
      case "addMaxhp": return hasV ? `${scope} 最大生命值提升 ${n(v)}` : `${scope} 最大生命值提升`;
      case "avoidState": return `${scope} ${bname || "弱化无效"}`;
      case "avoidInstantdeath": return `${scope} 即死无效`;
      case "upToleranceSubstate": return `${scope} 强化解除耐性提升${dur}`;
      case "upResistInstantdeath": return `${scope} 即死耐性提升${dur}`;
      case "upHate": return `${scope} 目标集中${dur}`;
      case "regainStar": return hasV ? `${scope} 每回合获得暴击星 ${n(v)}${dur}` : `${scope} 每回合获得暴击星${dur}`;
      case "upStarweight": return `${scope} 暴击星集中度提升${dur}`;
      case "upChagetd": return hasV ? `${scope} 宝具过充能阶级提升 +${n(v)}` : `${scope} 宝具过充能阶级提升`;
      case "upDropnp": return hasV ? `${scope} 宝具值获取提升 ${n(v / 10)}%${dur}` : `${scope} 宝具值获取提升${dur}`;
      case "pierceInvincible": return `${scope} 无敌贯通${dur}`;
      case "pierceDefence": return `${scope} 无视防御${dur}`;
      case "breakAvoidance": return `${scope} 必中${dur}`;
      default: return `${scope} ${label}${dur}`;
    }
  }

  const CARD_COLORS = ["quick", "arts", "buster", "all"];
  const CARD_LABELS = { quick: "Quick", arts: "Arts", buster: "Buster", all: "全部指令卡" };

  function traitCond(fn) {
    const out = [];
    for (const x of fn.functvals || []) {
      const name = x && typeof x === "object" ? x.name : null;
      if (name && !out.includes(name)) out.push(name);
    }
    return out;
  }

  function resColor(bname) {
    const s = bname || "";
    if (s.startsWith("力") || s.startsWith("Buster")) return "buster";
    if (s.startsWith("技") || s.startsWith("Arts")) return "arts";
    if (s.startsWith("迅") || s.startsWith("Quick")) return "quick";
    return null;
  }

  const ENEMY_DEBUFF_TARGETS = new Set(["enemy", "enemyAll", "ptOne", "ptOther"]);

  function mergeCardFx(fxList) {
    const groups = new Map();
    for (let i = 0; i < fxList.length; i++) {
      const e = fxList[i];
      const k = e.k;
      if (k !== "card_up" && k !== "res_down") continue;
      if (e.cat !== "atk") continue;
      if (k === "card_up" && (e.color || "all") === "extra") continue;
      const gkey = `${k}|${e.exclude || ""}|${(e.cond || []).join(",")}`;
      if (!groups.has(gkey)) groups.set(gkey, []);
      groups.get(gkey).push(i);
    }
    const multi = Array.from(groups.values()).filter((idxs) => idxs.length > 1).map((idxs) => idxs.slice());
    if (!multi.length) return fxList;
    multi.sort((a, b) => a[0] - b[0]);
    const replacements = new Map();
    const removed = new Set();
    for (const idxs of multi) {
      const entries = idxs.map((i) => fxList[i]);
      const best = Math.max(...entries.map((e) => Number(e.pts || 0)));
      let colors = [];
      for (const e of entries) {
        const c = e.color || "all";
        if (!colors.includes(c)) colors.push(c);
      }
      colors = CARD_COLORS.filter((c) => colors.includes(c)).concat(colors.filter((c) => !CARD_COLORS.includes(c)));
      const merged = Object.assign({}, entries[0]);
      merged.pts = round1(best);
      if (colors.length === 1) {
        merged.color = colors[0];
        delete merged.colors;
      } else {
        merged.color = "multi";
        merged.colors = colors;
        const text0 = entries[0].text || "";
        let scope = "";
        for (const sc of ["己方全体", "己方单体", "敌方全体", "敌方单体"]) {
          if (text0.startsWith(sc)) { scope = sc; break; }
        }
        const m = text0.match(/（[^（）]*回合）/);
        const dur = m ? m[0] : "";
        const labels = colors.map((c) => CARD_LABELS[c] || c).join(" / ");
        const suffix = entries[0].k === "card_up" ? "指令卡性能提升" : "指令卡耐性下降";
        merged.text = `${scope ? scope + " " : ""}${labels}${suffix} ${n(merged.pts)}%${dur}`;
      }
      replacements.set(idxs[0], merged);
      for (let j = 1; j < idxs.length; j++) removed.add(idxs[j]);
    }
    const out = [];
    for (let i = 0; i < fxList.length; i++) {
      if (replacements.has(i)) out.push(replacements.get(i));
      else if (!removed.has(i)) out.push(fxList[i]);
    }
    return out;
  }

  function enemyDebuffFx(fn, v, scope, dur, out) {
    if (v === null || v === undefined) return;
    for (const b of fn.buffs || []) {
      const bt = b.type;
      const bname = b.name || "";
      const pct = v / 10;
      if (bt === "downDefence") {
        out.push(fx("atk", pct, `${scope} 防御力下降 ${n(pct)}%${dur}`, "def_down", null, { self_only: true }));
      } else if (bt === "downDefencecommandall") {
        const color = resColor(bname);
        if (color) {
          out.push(fx("atk", pct, `${scope} ${CARD_LABELS[color]}指令卡耐性下降 ${n(pct)}%${dur}`, "res_down", null, { color, self_only: true }));
        }
      }
    }
  }

  function evalFunction(fn, isNp) {
    const out = evalFunctionRaw(fn, isNp);
    const cond = traitCond(fn);
    if (cond.length) {
      for (const e of out) {
        e.exclude = "trait";
        e.cond = cond.slice();
      }
    }
    return out;
  }

  function evalFunctionRaw(fn, isNp) {
    const tt = fn.funcTargetType;
    const team = fn.funcTargetTeam;
    const ft = fn.funcType;
    const allyTarget = ALLY_TARGET_TYPES.has(tt);
    const enemyDebuffCtx = team !== "player" && ENEMY_DEBUFF_TARGETS.has(tt) && (ft === "addState" || ft === "addStateShort");
    if (!allyTarget && !enemyDebuffCtx) return [];
    const v = isNp ? npValue(fn) : skillValue(fn);
    const turn = turnOf(fn);
    const count = countOf(fn);
    const scope = PARTY_TARGET_TYPES.has(tt) ? "己方全体" : "己方单体";
    const enemyScope = (tt === "enemyAll" || tt === "ptAll") ? "敌方全体" : "敌方单体";
    const dur = typeof turn === "number" && turn > 0 ? `（${turn}回合）` : "";
    const out = [];
    if (!allyTarget) {
      enemyDebuffFx(fn, v, enemyScope, dur, out);
      return out;
    }

    if (ft === "gainNp") {
      if (team === "player" && v) {
        const pct = v / 100;
        out.push(fx("charge", pct, `${scope} 宝具值增加 ${n(pct)}%`, "charge"));
      }
      return out;
    }
    if (ft === "gainHp") {
      if ((team === "player" || team === "playerAndEnemy") && v) {
        out.push(fx("tag", 0, `${scope} 回复生命 ${n(v)}`, "hp_heal", "回复生命"));
      }
      return out;
    }
    if (ft === "subState") {
      if (team === "player" || team === "playerAndEnemy") {
        out.push(fx("tag", 0, `${scope} 弱化状态解除`, "cleanse", "弱化解除"));
      }
      return out;
    }
    if (ft === "shortenSkill") {
      if (team === "player" && v) {
        out.push(fx("tag", 0, `${scope} 技能冷却缩短 ${n(v)} 回合`, "cdr", "冷却缩减"));
      }
      return out;
    }
    if (ft === "extendBuffturn") {
      if (team === "player" || team === "playerAndEnemy") {
        out.push(fx("tag", 0, `${scope} 强化持续时间延长`, "buff_extend", "强化延长"));
      }
      return out;
    }
    if (ft === "gainStar") {
      if (team === "player" && v) {
        out.push(fx("tag", 0, `${scope} 获得暴击星 ${n(v)}`, "star", "出星"));
      }
      return out;
    }
    if (ft !== "addState" && ft !== "addStateShort") return [];
    if (team === "enemy") {
      if (!enemyDebuffCtx) return [];
      enemyDebuffFx(fn, v, enemyScope, dur, out);
      return out;
    }

    for (const b of fn.buffs || []) {
      const bt = b.type;
      const bname = b.name || "";
      if (bt === "regainNp") {
        if (v) {
          out.push(fx("tag", 0, `${scope} 每回合获得宝具值 ${n(v / 100)}%${dur}`, "regain_np", "回合充能"));
        }
        continue;
      }
      if (bt in SCORED_BUFFS && v !== null) {
        const [dim, key] = SCORED_BUFFS[bt];
        const pct = v / 10;
        let extra = null;
        if (bt === "upCommandall") extra = { color: cardColor(bname) };
        else if (bt === "upDamage") extra = { target: specialTarget(bname) };
        out.push(fx(dim, pct, scoredText(bt, bname, scope, pct, dur), key, null, extra));
        continue;
      }
      if (bt in TAG_BUFFS) {
        const [label, key] = TAG_BUFFS[bt];
        out.push(fx("tag", 0, tagText(bt, bname, scope, dur, v, count, label), key, label));
        continue;
      }
      if (enemyDebuffCtx && v !== null) {
        if (bt === "downDefence") {
          const pct = v / 10;
          out.push(fx("atk", pct, `${enemyScope} 防御力下降 ${n(pct)}%${dur}`, "def_down", null, { self_only: true }));
        } else if (bt === "downDefencecommandall") {
          const color = resColor(bname);
          if (color) {
            const pct = v / 10;
            out.push(fx("atk", pct, `${enemyScope} ${CARD_LABELS[color]}指令卡耐性下降 ${n(pct)}%${dur}`, "res_down", null, { color, self_only: true }));
          }
        }
      }
    }
    return out;
  }

  function evaluateServant(sv) {
    const score = {};
    for (const d of DIMENSIONS) score[d] = 0;
    const sources = [];

    for (const sk of latestSkills(sv)) {
      let fxList = [];
      for (const fn of sk.functions || []) fxList.push(...evalFunction(fn, false));
      fxList = mergeCardFx(fxList);
      if (fxList.length) {
        sources.push({ kind: `S${sk.num}`, name: sk.name || "", cd: cdOf(sk), fx: fxList });
      }
    }

    const nps = latestNps(sv);
    for (const np of nps) {
      let fxList = [];
      for (const fn of np.functions || []) fxList.push(...evalFunction(fn, true));
      fxList = mergeCardFx(fxList);
      if (fxList.length) {
        sources.push({ kind: "NP", name: np.name || "", card: parseInt(np.card || 0, 10), fx: fxList });
      }
    }

    const tags = [];
    const has = [];
    for (const src of sources) {
      for (const e of src.fx) {
        if (e.exclude || e.self_only) continue;
        if (e.cat in score) score[e.cat] += e.pts;
        if (e.tag && !tags.includes(e.tag)) tags.push(e.tag);
        if (e.k && !has.includes(e.k)) has.push(e.k);
      }
    }

    const cards = Array.from(new Set(nps.map((np) => parseInt(np.card || 0, 10)))).sort((a, b) => a - b);
    const rounded = {};
    for (const d of DIMENSIONS) rounded[d] = round1(score[d]);
    return { score: rounded, tags, has, cards, sources };
  }

  return {
    DIMENSIONS, ALLY_TARGET_TYPES, PARTY_TARGET_TYPES, SCORED_BUFFS, TAG_BUFFS,
    selectPlayable, latestSkills, latestNps, evaluateServant, n, round1,
  };
});