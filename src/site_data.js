/* FGO 站点数据构建（浏览器 + Node 共用）。
 * 对齐 scripts/build_data.py：原始 nice_servant 数组 + traits_zh.json → 精简 payload。
 */
(function (root, factory) {
  "use strict";
  const isNode = typeof module === "object" && module.exports;
  const scoring = isNode ? require("./scoring.js") : root.FgoScoring;
  const api = factory(scoring);
  if (isNode) module.exports = api;
  root.FgoDataBuilder = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function (scoring) {
  "use strict";

  const ALIGN1 = {
    alignmentLawful: "lawful",
    alignmentChaotic: "chaotic",
    alignmentNeutral: "neutral",
  };
  const ALIGN2 = {
    alignmentGood: "good",
    alignmentEvil: "evil",
    alignmentBalanced: "balanced",
  };

  function parseAlignment(traits) {
    let a1 = "other";
    let a2 = "other";
    for (const t of traits || []) {
      if (t in ALIGN1) a1 = ALIGN1[t];
      if (t in ALIGN2) a2 = ALIGN2[t];
    }
    return [a1, a2];
  }

  function asset(sv, group) {
    const asc = (((sv.extraAssets || {})[group] || {}).ascension) || {};
    if (asc["3"]) return asc["3"];
    if (asc["1"]) return asc["1"];
    const vals = Object.values(asc);
    return vals.length ? vals[0] : null;
  }

  function cdOf(sk) {
    const cd = sk.coolDown;
    if (Array.isArray(cd)) return cd.length ? cd[cd.length - 1] : null;
    if (typeof cd === "number") return cd;
    return null;
  }

  function skillsInfo(sv) {
    return scoring.latestSkills(sv).map((sk) => ({
      num: sk.num,
      name: sk.name || "",
      cd: cdOf(sk),
      detail: sk.detail || "",
    }));
  }

  function npsInfo(sv) {
    return scoring.latestNps(sv).map((np) => ({
      card: parseInt(np.card || 0, 10),
      name: np.name || "",
      rank: np.rank || "",
      type: np.type || "",
      detail: np.detail || "",
    }));
  }

  function record(sv, visible, nameMap) {
    const ev = scoring.evaluateServant(sv);
    const traitNames = [];
    const rawNames = [];
    for (const t of sv.traits || []) {
      const name = t.name;
      rawNames.push(name);
      if (name in visible && !traitNames.includes(name)) traitNames.push(name);
    }
    const [align1, align2] = parseAlignment(rawNames);
    const name = nameMap && nameMap[sv.id] !== undefined && nameMap[sv.id] !== null
      ? nameMap[sv.id]
      : sv.name;
    return {
      no: sv.collectionNo,
      id: sv.id,
      name,
      cls: sv.className,
      r: sv.rarity,
      cards: ev.cards,
      attr: sv.attribute,
      gender: sv.gender,
      align1,
      align2,
      traits: traitNames,
      face: asset(sv, "faces"),
      graph: asset(sv, "charaGraph"),
      atk: sv.atkMax,
      hp: sv.hpMax,
      score: ev.score,
      tags: ev.tags,
      has: ev.has,
      sources: ev.sources,
      skills: skillsInfo(sv),
      nps: npsInfo(sv),
    };
  }

  function buildPayload(servants, traitCfg, date, server, nameMap) {
    const serverName = String(server || "CN");
    const serverKey = serverName.toLowerCase();
    const baseVisible = (traitCfg && traitCfg.traits) || {};
    const hidden = new Set((traitCfg && traitCfg.hidden) || []);
    const playable = scoring.selectPlayable(servants || []);

    // 未知特性（不在 traits / hidden 中）兜底为「其他特性」，中文名用 raw key。
    const effective = Object.assign({}, baseVisible);
    const presentRaw = new Set();
    for (const sv of playable) {
      for (const t of sv.traits || []) {
        presentRaw.add(t.name);
        if (!(t.name in effective) && !hidden.has(t.name)) {
          effective[t.name] = { zh: t.name, g: "其他特性" };
        }
      }
    }

    const traits = {};
    for (const raw of Object.keys(effective)) {
      if (!presentRaw.has(raw)) continue;
      const v = effective[raw];
      traits[raw] = [v.zh, v.g];
    }

    const records = playable.map((sv) => record(sv, effective, nameMap));
    records.sort((a, b) => a.no - b.no);

    return {
      meta: {
        date,
        source: `Atlas Academy ${serverName} nice_servant.json`,
        dex: records.length,
        server: serverKey,
      },
      traits,
      servants: records,
    };
  }

  return { parseAlignment, asset, record, buildPayload };
});