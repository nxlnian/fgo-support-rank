/* FGO 辅助从者排行 — 前端逻辑（原生 JS，无依赖）
 *
 * 纯函数（matchesFilter / sortServants / filterAndSort 等）同时导出给 Node 单测，
 * 浏览器端在 DOMContentLoaded 后 init()。
 */
"use strict";

const DIM_KEYS = ["atk", "charge", "crit", "def", "util"];
const DIM_INFO = {
  atk: { zh: "增伤", desc: "攻击 / 魔放（红蓝绿） / 宝威" },
  charge: { zh: "充能", desc: "即时宝具值增加" },
  crit: { zh: "暴击", desc: "暴击威力 / 暴击率 / 掉星" },
  def: { zh: "生存", desc: "防御 / 耐性 / 回复量" },
  util: { zh: "功能", desc: "强化成功率" },
};
// Atlas NoblePhantasm.card: 1 = Arts(蓝), 2 = Buster(红), 3 = Quick(绿)
const CARD_INFO = {
  1: { zh: "蓝卡", short: "蓝", en: "Arts", cls: "arts" },
  2: { zh: "红卡", short: "红", en: "Buster", cls: "buster" },
  3: { zh: "绿卡", short: "绿", en: "Quick", cls: "quick" },
};
const CLASS_ORDER = [
  "saber", "archer", "lancer", "rider", "caster", "assassin", "berserker",
  "shielder", "ruler", "avenger", "alterEgo", "foreigner", "pretender",
  "moonCancer", "beast", "beastEresh", "unBeastOlgaMarie",
];
const CLASS_ZH = {
  saber: "剑士", archer: "弓兵", lancer: "枪兵", rider: "骑兵", caster: "术士",
  assassin: "暗匿者", berserker: "狂战士", shielder: "盾兵", ruler: "裁定者",
  avenger: "复仇者", alterEgo: "他人格", foreigner: "降临者", pretender: "伪阶",
  moonCancer: "月之癌", beast: "兽阶", beastEresh: "兽阶（埃列什）", unBeastOlgaMarie: "兽阶（奥尔加玛丽）",
};
const ATTR_ZH = { human: "人", earth: "地", sky: "天", star: "星", beast: "兽" };
const GENDER_ZH = { male: "男", female: "女", unknown: "其他" };
const ALIGN1_ZH = { lawful: "秩序", chaotic: "混沌", neutral: "中立", other: "其他" };
const ALIGN2_ZH = { good: "善", evil: "恶", balanced: "中庸", other: "其他" };
const TRAIT_GROUP_ORDER = ["常见特性", "身份与种族", "组织与出处", "其他特性"];
const EFFECT_FILTERS = [
  ["charge", "充能"], ["regain_np", "回合充能"], ["np_gain", "宝具值获取"],
  ["atk_up", "攻击提升"], ["card_up", "魔放"], ["np_dmg", "宝具威力"], ["special_dmg", "特攻威力"],
  ["crit_dmg", "暴击威力"], ["crit_rate", "暴击率"], ["star_drop", "掉星率"], ["star", "出星"],
  ["def_up", "防御提升"], ["invincible", "无敌"], ["special_invincible", "对肃正防御"],
  ["avoid", "回避"], ["guts", "毅力"], ["cleanse", "弱化解除"], ["cdr", "冷却缩减"],
  ["pierce", "贯通/无视防御"], ["buff_extend", "强化延长"], ["heal_gain", "回复量提升"],
  ["max_hp", "生命上限提升"], ["regain_hp", "回合回血"], ["star_weight", "集星"],
  ["overcharge", "过充能"], ["debuff_immune", "弱化无效"], ["damage_cut", "伤害减免"],
  ["tolerance", "弱化耐性"], ["grant_up", "强化成功率"],
];
// 增伤口径：可多选分项，按所选合计分生成自选榜
const SCORE_PARTS = [
  { k: "atk_up", zh: "攻击提升", dim: "atk" },
  { k: "card_up", zh: "魔放", dim: "atk" },
  { k: "np_dmg", zh: "宝具威力", dim: "atk" },
  { k: "special_dmg", zh: "特攻威力", dim: "atk" },
  { k: "def_down", zh: "降防", dim: "atk" },
  { k: "res_down", zh: "降耐性", dim: "atk" },
  { k: "crit_dmg", zh: "暴击威力", dim: "crit" },
  { k: "crit_rate", zh: "暴击率", dim: "crit" },
  { k: "star_drop", zh: "掉星率", dim: "crit" },
];
const CARD_COLOR_PARTS = [
  { k: "card:buster", zh: "红卡魔放", color: "buster" },
  { k: "card:arts", zh: "蓝卡魔放", color: "arts" },
  { k: "card:quick", zh: "绿卡魔放", color: "quick" },
  { k: "card:extra", zh: "额外攻击（EX）", color: "extra" },
];
const RES_COLOR_PARTS = [
  { k: "res:buster", zh: "红卡耐性", color: "buster" },
  { k: "res:arts", zh: "蓝卡耐性", color: "arts" },
  { k: "res:quick", zh: "绿卡耐性", color: "quick" },
];

// 常见昵称 / 外号映射：键为 Atlas 从者 id（国服与日服共用），均已按真实数据姓名+职阶核对
const NICKNAMES_BY_ID = {
  100100: ["呆毛", "蓝呆"],
  100200: ["黑呆"],
  100600: ["花嫁"],
  104600: ["伊吹"],
  202600: ["弓呆"],
  302000: ["白枪呆"],
  400200: ["大帝"],
  401200: ["拉二"],
  402200: ["骑呆"],
  402300: ["骑金时"],
  403200: ["司马懿"],
  404200: ["哈贝喵"],
  500300: ["玉藻"],
  500800: ["梅老板"],
  501900: ["孔明", "二世"],
  502800: ["伊莉雅"],
  503200: ["水尼禄", "术尼禄"],
  503900: ["cba"],
  504500: ["c呆", "术呆"],
  604200: ["杀狐", "光狐"],
  700600: ["金时"],
  702000: ["黑狗", "狂王"],
  703300: ["狂娜"],
  704000: ["摩根"],
  704700: ["水c呆", "狂c呆"],
  900100: ["白贞"],
  900900: ["尺呆"],
  901000: ["卑弥呼"],
  901400: ["rba"],
  1000700: ["魔总"],
  1001000: ["道满"],
  1100200: ["伯爵"],
  1100300: ["黑贞"],
  2500600: ["梵高"],
  2500900: ["暗狐"],
  2800100: ["奥宝", "蛾子"],
  2800300: ["旧梅"],
};

function makeDefaultState() {
  return {
    dim: "atk",
    baseDim: "atk",
    server: "cn",
    q: "",
    cards: new Set(),
    rarities: new Set(),
    classes: new Set(),
    attrs: new Set(),
    genders: new Set(),
    align1: new Set(),
    align2: new Set(),
    traits: new Set(),
    traitMode: "and",
    mins: { atk: "", charge: "", crit: "", def: "", util: "" },
    effects: new Set(),
    ownedFilter: "all",
    includeSpecial: false,
    includeNP: false,
    parts: new Set(),
    hideZero: false,
    hideMaxBond: false,
  };
}

function normalizeQuery(q) {
  return String(q || "").trim().toLowerCase();
}

const NICKNAME_HAY_CACHE = new WeakMap();
function nicknameHaystack(sv) {
  if (!sv || typeof sv !== "object") return "";
  let h = NICKNAME_HAY_CACHE.get(sv);
  if (!h) {
    const nicks = NICKNAMES_BY_ID[sv.id] || [];
    h = nicks.join(" ").toLowerCase();
    NICKNAME_HAY_CACHE.set(sv, h);
  }
  return h;
}

function matchesQuery(sv, rawQuery) {
  const q = normalizeQuery(rawQuery);
  if (!q) return true;
  const tokens = q.split(/\s+/).filter(Boolean);
  const name = String((sv && sv.name) || "").toLowerCase();
  const no = sv && Number.isFinite(sv.no) ? sv.no : null;
  const nickHay = nicknameHaystack(sv);
  for (const t of tokens) {
    const hashMatch = /^#(\d+)$/.exec(t);
    if (hashMatch) {
      if (no !== Number(hashMatch[1])) return false;
    } else if (/^\d+$/.test(t)) {
      if (no !== Number(t)) return false;
    } else if (!name.includes(t) && !(nickHay && nickHay.includes(t))) {
      return false;
    }
  }
  return true;
}

function ownedPickerSearchText(sv) {
  const cards = (sv.cards || []).map((c) => {
    const info = CARD_INFO[c];
    return info ? `${info.zh} ${info.short} ${info.en}` : "";
  }).join(" ");
  return [
    sv.name || "",
    `#${sv.no}`,
    String(sv.no),
    sv.cls || "",
    CLASS_ZH[sv.cls] || "",
    `${sv.r}★ ${sv.r}星`,
    cards,
  ].join(" ").toLowerCase();
}

// 手动勾选弹窗：按搜索词、勾选状态筛选并按图鉴号升序排列
function filterOwnedPicker(servants, owned, query, filterMode) {
  const mode = filterMode === "owned" || filterMode === "unowned" ? filterMode : "all";
  const tokens = normalizeQuery(query).split(/\s+/).filter(Boolean);
  const set = owned && typeof owned.has === "function" ? owned : null;
  return (servants || []).filter((sv) => {
    const isOwned = !!(set && set.has(sv.id));
    if (mode === "owned" && !isOwned) return false;
    if (mode === "unowned" && isOwned) return false;
    if (!tokens.length) return true;
    const hay = ownedPickerSearchText(sv);
    return tokens.every((t) => hay.includes(t));
  }).sort((a, b) => a.no - b.no);
}

function parseMin(v) {
  if (v === "" || v === null || v === undefined) return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

function round1(x) {
  return Math.round((Number(x) + Number.EPSILON) * 10) / 10;
}

function scoreFor(sv, dim, includeSpecial, includeNP) {
  if (includeNP === false) {
    let sum = 0;
    for (const src of (sv && sv.sources) || []) {
      if (src.kind === "NP") continue;
      for (const e of (src.fx) || []) {
        if (e.exclude || e.self_only) continue;
        if (e.cat !== dim) continue;
        if (dim === "atk") {
          if (e.k === "special_dmg" && includeSpecial !== true) continue;
          if (e.k === "card_up" && e.color === "extra") continue;
        }
        sum += e.pts || 0;
      }
    }
    return Math.max(0, round1(sum));
  }
  const base = (sv && sv.score && sv.score[dim]) || 0;
  if (dim !== "atk") return base;
  let special = 0;
  let extra = 0;
  for (const src of (sv && sv.sources) || []) {
    for (const e of (src && src.fx) || []) {
      if (!e || e.exclude || e.self_only || e.cat !== "atk") continue;
      if (e.k === "special_dmg") special += e.pts || 0;
      else if (e.k === "card_up" && e.color === "extra") extra += e.pts || 0;
    }
  }
  // 额外攻击（EX）增伤永远不计入标准增伤榜；includeSpecial 只恢复特攻威力
  if (includeSpecial === true) return Math.max(0, round1(base - extra));
  return Math.max(0, round1(base - special - extra));
}

function skillKindZh(kind) {
  const m = /^S(\d+)$/.exec(String(kind || ""));
  return m ? `技能${m[1]}` : String(kind || "");
}

function partLabel(key) {
  if (key.startsWith("card:")) {
    const c = CARD_COLOR_PARTS.find((p) => p.k === key);
    return c ? c.zh : key;
  }
  if (key.startsWith("res:")) {
    const c = RES_COLOR_PARTS.find((p) => p.k === key);
    return c ? c.zh : key;
  }
  if (key.startsWith("special:")) return `特攻·${key.slice(8)}`;
  const p = SCORE_PARTS.find((x) => x.k === key);
  return p ? p.zh : key;
}

function partMatches(e, key) {
  if (!e || e.cat === "tag") return false;
  if (e.exclude && e.exclude !== "trait") return false;
  if (key === "card_up") return e.k === "card_up" && (e.color || "all") !== "extra";
  if (key.startsWith("card:")) {
    if (e.k !== "card_up") return false;
    const color = key.slice(5);
    const cs = Array.isArray(e.colors) && e.colors.length ? e.colors : [e.color || "all"];
    if (color === "extra") return cs.includes("extra");
    return cs.includes(color) || cs.includes("all");
  }
  if (key === "res_down") return e.k === "res_down";
  if (key.startsWith("res:")) {
    if (e.k !== "res_down") return false;
    const color = key.slice(4);
    const cs = Array.isArray(e.colors) && e.colors.length ? e.colors : [e.color || "all"];
    return cs.includes(color) || cs.includes("all");
  }
  if (key === "special_dmg") return e.k === "special_dmg";
  if (key.startsWith("special:")) {
    return e.k === "special_dmg" && (e.target || "通用") === key.slice(8);
  }
  return e.k === key;
}

function effectIncludedInCurrentWeights(e, st) {
  if (st && st.includeSpecial === true && e.k === "special_dmg") return true;
  const parts = st && st.parts;
  if (!parts || !parts.size) return false;
  for (const key of parts) if (partMatches(e, key)) return true;
  return false;
}

const PARTS_SCORE_CACHE = new WeakMap();
function partsScoreSig(parts, includeNP) {
  return Array.from(parts).sort().join(",") + "|" + (includeNP === false ? "0" : "1");
}
function scoreForParts(sv, parts, includeNP) {
  if (!parts || !parts.size) return 0;
  const cacheable = !!(sv && typeof sv === "object");
  const sig = cacheable ? partsScoreSig(parts, includeNP) : "";
  if (cacheable) {
    const hit = PARTS_SCORE_CACHE.get(sv);
    if (hit && hit.has(sig)) return hit.get(sig);
  }
  let sum = 0;
  for (const src of (sv && sv.sources) || []) {
    if (includeNP === false && src.kind === "NP") continue;
    for (const e of (src && src.fx) || []) {
      if (!e || (e.exclude && e.exclude !== "trait") || e.cat === "tag") continue;
      for (const pk of parts) {
        if (partMatches(e, pk)) { sum += e.pts || 0; break; }
      }
    }
  }
  const out = Math.max(0, round1(sum));
  if (cacheable) {
    let map = PARTS_SCORE_CACHE.get(sv);
    if (!map) { map = new Map(); PARTS_SCORE_CACHE.set(sv, map); }
    if (map.size >= 48) map.clear();
    map.set(sig, out);
  }
  return out;
}

function partScoreTitle(sv, parts, includeNP) {
  if (!parts || !parts.size) return "";
  const totals = new Map();
  for (const key of parts) totals.set(key, 0);
  for (const src of (sv && sv.sources) || []) {
    if (includeNP === false && src.kind === "NP") continue;
    for (const e of (src && src.fx) || []) {
      if (!e || (e.exclude && e.exclude !== "trait") || e.cat === "tag") continue;
      for (const key of parts) {
        if (partMatches(e, key)) { totals.set(key, totals.get(key) + (e.pts || 0)); break; }
      }
    }
  }
  const items = [];
  for (const [key, v] of totals) {
    if (v > 0) items.push(`${partLabel(key)} ${fmtNum(v)}`);
  }
  if (!items.length) return "所选增伤口径无得分";
  return `${items.join(" + ")} = ${fmtNum(scoreForParts(sv, parts, includeNP))}`;
}

function matchesFilter(sv, state, owned) {
  if (!matchesQuery(sv, state.q)) return false;
  if (state.ownedFilter === "owned" || state.ownedFilter === "unowned") {
    const isOwned = !!(owned && owned.has(sv.id));
    if (state.ownedFilter === "owned" ? !isOwned : isOwned) return false;
  }
  if (state.cards.size && !sv.cards.some((c) => state.cards.has(c))) return false;
  if (state.rarities.size && !state.rarities.has(sv.r)) return false;
  if (state.classes.size && !state.classes.has(sv.cls)) return false;
  if (state.attrs.size && !state.attrs.has(sv.attr)) return false;
  if (state.genders.size && !state.genders.has(sv.gender || "unknown")) return false;
  if (state.align1.size && !state.align1.has(sv.align1 || "other")) return false;
  if (state.align2.size && !state.align2.has(sv.align2 || "other")) return false;
  if (state.mins) {
    const includeSpecial = state.includeSpecial === true;
    const includeNP = state.includeNP === true;
    const custom = !!(state.parts && state.parts.size);
    for (const d of DIM_KEYS) {
      const m = parseMin(state.mins[d]);
      if (m === null) continue;
      const val = (d === "atk" && custom)
        ? scoreForParts(sv, state.parts, includeNP)
        : scoreFor(sv, d, includeSpecial, includeNP);
      if (val < m) return false;
    }
  }
  if (state.traitMode === "or") {
    // 拥有其一：把已选特性与效果标签合并，命中其中任意一个即满足标签条件
    if (state.traits.size || state.effects.size) {
      const effectSet = state.effects.size ? effectKeysFor(sv, state.includeNP === true) : null;
      let hit = false;
      for (const t of state.traits) {
        if (sv.traits.includes(t)) { hit = true; break; }
      }
      if (!hit && effectSet) {
        for (const k of state.effects) {
          if (effectSet.has(k)) { hit = true; break; }
        }
      }
      if (!hit) return false;
    }
  } else {
    // 同时拥有：所有已选特性与效果标签必须全部具备
    for (const t of state.traits) {
      if (!sv.traits.includes(t)) return false;
    }
    if (state.effects.size) {
      const effectSet = effectKeysFor(sv, state.includeNP === true);
      for (const k of state.effects) {
        if (!effectSet.has(k)) return false;
      }
    }
  }
  return true;
}

// 效果包含筛选使用的 e.k 集合：包含 tag 类效果键，排除特性限定 exclude 与仅自选减益 self_only。
// 缓存为 WeakMap，旧 localStorage 缓存或页内更新数据无需额外字段即可兼容。
const EFFECT_SET_SKILLS = new WeakMap();
const EFFECT_SET_ALL = new WeakMap();
function effectKeysFor(sv, includeNP) {
  const cache = includeNP ? EFFECT_SET_ALL : EFFECT_SET_SKILLS;
  if (sv && typeof sv === "object") {
    const hit = cache.get(sv);
    if (hit) return hit;
  }
  const out = new Set();
  for (const src of (sv && sv.sources) || []) {
    if (!includeNP && src.kind === "NP") continue;
    for (const e of (src && src.fx) || []) {
      if (!e || e.exclude || e.self_only || !e.k) continue;
      out.add(e.k);
    }
  }
  if (sv && typeof sv === "object") cache.set(sv, out);
  return out;
}

function competitionRanks(values) {
  const out = [];
  let prev;
  let prevRank = 0;
  for (let i = 0; i < (values || []).length; i++) {
    const v = values[i];
    if (i > 0 && v === prev) out.push(prevRank);
    else { prevRank = i + 1; out.push(prevRank); }
    prev = v;
  }
  return out;
}

function primaryScoreOf(sv, state) {
  const st = state || {};
  if (st.parts && st.parts.size) return scoreForParts(sv, st.parts, st.includeNP);
  return scoreFor(sv, st.dim === "custom" ? "atk" : (st.dim || "atk"), st.includeSpecial, st.includeNP);
}

/** 满羁绊判定：10绊且未使用梦火（ex=0），或已达 15绊 */
function isMaxBondHidden(bond) {
  if (!bond) return false;
  const lv = Number(bond.lv) || 0;
  const exN = Number(bond.ex);
  const ex = Number.isFinite(exN) ? Math.max(0, exN) : 0;
  if (lv >= 15) return true;
  return lv === 10 && ex === 0;
}

function visibleRowsFor(rows, state, bonds) {
  const all = rows || [];
  if (!state || (!state.hideZero && !state.hideMaxBond)) {
    return { rows: all.slice(), total: all.length, hiddenZero: 0, hiddenMaxBond: 0 };
  }
  let hiddenZero = 0;
  let hiddenMaxBond = 0;
  const kept = all.filter((sv) => {
    if (state.hideZero && primaryScoreOf(sv, state) <= 0) {
      hiddenZero += 1;
      return false;
    }
    if (state.hideMaxBond) {
      const b = bonds && typeof bonds.get === "function" ? bonds.get(sv.id) : null;
      if (isMaxBondHidden(b)) {
        hiddenMaxBond += 1;
        return false;
      }
    }
    return true;
  });
  return { rows: kept, total: all.length, hiddenZero, hiddenMaxBond };
}

const VALID_DIMS = new Set(["atk", "charge", "crit", "def", "util"]);
const VALID_PART_KEYS = new Set([
  ...SCORE_PARTS.map((p) => p.k),
  ...CARD_COLOR_PARTS.map((p) => p.k),
  ...RES_COLOR_PARTS.map((p) => p.k),
]);
function isValidPartKey(key) {
  if (typeof key !== "string") return false;
  if (VALID_PART_KEYS.has(key)) return true;
  return /^special:\S.{0,39}$/.test(key);
}

function serializeFilterConfig(state) {
  const st = state || makeDefaultState();
  const sortedNums = (set) => Array.from(set || []).filter((x) => typeof x === "number" && Number.isFinite(x)).sort((a, b) => a - b);
  const sortedStrs = (set) => Array.from(set || []).filter((x) => typeof x === "string" && x).sort();
  const mins = {};
  for (const d of DIM_KEYS) mins[d] = (st.mins && st.mins[d] !== undefined && st.mins[d] !== null) ? String(st.mins[d]) : "";
  return {
    dim: typeof st.dim === "string" ? st.dim : "atk",
    baseDim: typeof st.baseDim === "string" ? st.baseDim : "atk",
    q: typeof st.q === "string" ? st.q : "",
    cards: sortedNums(st.cards),
    rarities: sortedNums(st.rarities),
    classes: sortedStrs(st.classes),
    attrs: sortedStrs(st.attrs),
    genders: sortedStrs(st.genders),
    align1: sortedStrs(st.align1),
    align2: sortedStrs(st.align2),
    traits: sortedStrs(st.traits),
    traitMode: st.traitMode === "or" ? "or" : "and",
    mins,
    effects: sortedStrs(st.effects),
    ownedFilter: ["all", "owned", "unowned"].includes(st.ownedFilter) ? st.ownedFilter : "all",
    includeNP: st.includeNP === true,
    parts: sortedStrs(st.parts),
  };
}

function deserializeFilterConfig(config, view) {
  const st = makeDefaultState();
  if (!config || typeof config !== "object" || Array.isArray(config)) return st;
  const rawTraits = (view && view.traits) || {};
  const validTraits = new Set(Array.isArray(rawTraits) ? rawTraits.map((t) => (t && typeof t === "object" ? t.raw : t)).filter(Boolean) : Object.keys(rawTraits));
  const validEffects = new Set(EFFECT_FILTERS.map((f) => f[0]));
  const strArr = (v) => (Array.isArray(v) ? v.filter((x) => typeof x === "string" && x) : []);
  const numArr = (v, ok) => (Array.isArray(v) ? v.filter((x) => typeof x === "number" && ok(x)) : []);

  st.q = typeof config.q === "string" ? config.q : "";
  st.cards = new Set(numArr(config.cards, (n) => n === 1 || n === 2 || n === 3));
  st.rarities = new Set(numArr(config.rarities, (n) => Number.isInteger(n) && n >= 0 && n <= 5));
  st.classes = new Set(strArr(config.classes).filter((c) => CLASS_ORDER.includes(c)));
  st.attrs = new Set(strArr(config.attrs).filter((a) => Object.prototype.hasOwnProperty.call(ATTR_ZH, a)));
  st.genders = new Set(strArr(config.genders).filter((g) => Object.prototype.hasOwnProperty.call(GENDER_ZH, g)));
  st.align1 = new Set(strArr(config.align1).filter((a) => Object.prototype.hasOwnProperty.call(ALIGN1_ZH, a)));
  st.align2 = new Set(strArr(config.align2).filter((a) => Object.prototype.hasOwnProperty.call(ALIGN2_ZH, a)));
  st.traits = new Set(strArr(config.traits).filter((t) => validTraits.has(t)));
  st.traitMode = config.traitMode === "or" ? "or" : "and";
  for (const d of DIM_KEYS) {
    const raw = config.mins && config.mins[d];
    if (raw === undefined || raw === null || raw === "") { st.mins[d] = ""; continue; }
    const s = String(raw).trim();
    st.mins[d] = s !== "" && Number.isFinite(Number(s)) && Number(s) >= 0 ? s : "";
  }
  st.effects = new Set(strArr(config.effects).filter((e) => validEffects.has(e)));
  st.parts = new Set(strArr(config.parts).filter((p) => isValidPartKey(p)));
  st.ownedFilter = ["all", "owned", "unowned"].includes(config.ownedFilter) ? config.ownedFilter : "all";
  st.includeNP = config.includeNP === true;
  if (st.parts.size) {
    st.baseDim = VALID_DIMS.has(config.baseDim) ? config.baseDim : (VALID_DIMS.has(config.dim) ? config.dim : "atk");
    st.dim = "custom";
  } else {
    st.dim = VALID_DIMS.has(config.dim) ? config.dim : "atk";
    st.baseDim = st.dim;
  }
  return st;
}

const BUILTIN_PRESETS = [
  {
    key: "charge-ref",
    name: "充能参考（≥30）",
    desc: "充能榜 · 充能 ≥ 30，不含宝具",
    config: { dim: "charge", mins: { charge: "30" } },
  },
  {
    key: "survival-ref",
    name: "高难生存参考（≥30）",
    desc: "生存榜 · 生存 ≥ 30，不含宝具",
    config: { dim: "def", mins: { def: "30" } },
  },
];

function sortServants(list, dim, includeSpecial, parts, includeNP) {
  const custom = !!(parts && parts.size);
  // 先算一遍分数再排序（避免比较器里反复调用 scoreForParts / scoreFor）
  const scored = (list || []).map((sv) => ({
    sv,
    score: custom ? scoreForParts(sv, parts, includeNP) : scoreFor(sv, dim, includeSpecial, includeNP),
  }));
  scored.sort((a, b) => (b.score - a.score) || (a.sv.no - b.sv.no));
  return scored.map((item) => item.sv);
}

function filterAndSort(servants, state, owned) {
  return sortServants(
    servants.filter((sv) => matchesFilter(sv, state, owned)),
    state.dim,
    state.includeSpecial,
    state.parts,
    state.includeNP
  );
}

/**
 * 职阶 / 角色特性分面计数：按当前筛选条件（含持有：全部/已拥有/未拥有）统计人数。
 * 统计某一分面时排除该分面自身的已选条件，已选「剑士」不会把其他职阶清零、已选「神性」不会把特性数字锁死；
 * 「拥有其一」(or) 模式下特性与效果同属一个 OR 条件，统计特性时同时排除 effects；「同时拥有」(and) 模式保留已选效果。
 */
function facetCounts(servants, state, owned) {
  const classState = Object.assign({}, state, { classes: new Set() });
  const traitState = Object.assign({}, state, { traits: new Set() });
  if (state.traitMode === "or") traitState.effects = new Set();
  const classes = {};
  const traits = {};
  for (const sv of servants) {
    if (matchesFilter(sv, classState, owned)) classes[sv.cls] = (classes[sv.cls] || 0) + 1;
    if (matchesFilter(sv, traitState, owned)) {
      for (const t of sv.traits) traits[t] = (traits[t] || 0) + 1;
    }
  }
  return { classes, traits };
}

/* ---------- account data parsing (pure) ---------- */

function toIntId(v) {
  if (typeof v === "number") return Number.isInteger(v) && v > 0 ? v : null;
  if (typeof v === "string" && /^\d+$/.test(v.trim())) {
    const n = Number(v.trim());
    return Number.isInteger(n) && n > 0 ? n : null;
  }
  return null;
}

function decodeBase64Text(text) {
  const clean = String(text || "").replace(/\s+/g, "");
  if (!clean) throw new Error("内容为空");
  if (typeof atob === "function") {
    const bin = atob(clean);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new TextDecoder("utf-8").decode(bytes);
  }
  if (typeof Buffer !== "undefined") return Buffer.from(clean, "base64").toString("utf8");
  throw new Error("当前环境不支持 base64 解码");
}

function regionToServer(region) {
  const r = String(region === null || region === undefined ? "" : region).trim().toLowerCase();
  if (r === "cn" || r === "china" || r === "国服" || r === "b服" || r === "简中") return "cn";
  if (r === "jp" || r === "japan" || r === "日服") return "jp";
  return null;
}

function countChaldeaServants(user) {
  if (!user || typeof user !== "object") return 0;
  const s = user.servants;
  if (Array.isArray(s)) return s.length;
  if (s && typeof s === "object") return Object.keys(s).length;
  return 0;
}

function normBond(lvRaw, ptsRaw, exRaw) {
  const lvN = Number(lvRaw);
  const ptsN = Number(ptsRaw);
  const exN = Number(exRaw);
  const lv = Number.isFinite(lvN) ? Math.max(0, Math.floor(lvN)) : 0;
  const pts = Number.isFinite(ptsN) ? Math.max(0, Math.floor(ptsN)) : 0;
  const ex = Number.isFinite(exN) ? Math.max(0, Math.min(5, Math.floor(exN))) : 0;
  if (lv <= 0 && pts <= 0) return null;
  return { lv, pts, ex };
}

function mergeBond(map, key, bond) {
  if (!bond) return;
  const k = String(key);
  const prev = map[k];
  const ex = bond.ex || 0;
  const prevEx = prev ? (prev.ex || 0) : 0;
  if (!prev || bond.lv > prev.lv || (bond.lv === prev.lv && (bond.pts > prev.pts || (bond.pts === prev.pts && ex > prevEx)))) {
    map[k] = { lv: bond.lv, pts: bond.pts, ex };
  }
}

/** Chaldea：cur.bondLimit 为实际羁绊上限（10 + 梦火数；玛修基础上限为 5），换算已用梦火数 */
function chaldeaExFromItem(item, collectionNo) {
  const cur = item && typeof item === "object" ? item.cur : null;
  const raw = cur && typeof cur === "object" ? cur.bondLimit : undefined;
  if (raw === undefined || raw === null || raw === "") return 0;
  const limit = Number(raw);
  if (!Number.isFinite(limit)) return 0;
  const base = Number(collectionNo) === 1 ? 5 : 10;
  return Math.max(0, Math.min(5, Math.floor(limit) - base));
}

function chaldeaServantEntries(user) {
  const s = user && user.servants;
  const dup = (user && user.dupServantMapping && typeof user.dupServantMapping === "object") ? user.dupServantMapping : {};
  const entries = [];
  if (Array.isArray(s)) {
    for (const item of s) {
      if (item === null || item === undefined) continue;
      if (typeof item === "number" || typeof item === "string") {
        const id = toIntId(item);
        if (id !== null) entries.push({ key: id, item: null });
      } else if (typeof item === "object") {
        const id = toIntId(item.svtId !== undefined ? item.svtId : item.id);
        if (id !== null) entries.push({ key: id, item });
      }
    }
  } else if (s && typeof s === "object") {
    for (const k of Object.keys(s)) {
      const rawKey = toIntId(k);
      if (rawKey === null) continue;
      // Chaldea 现行 userdata 的 servants 键为图鉴号 no；重复从者的实例键经 dupServantMapping 折算回原图鉴号
      const mappedRaw = dup[k] !== undefined ? dup[k] : dup[rawKey];
      const mapped = toIntId(mappedRaw);
      entries.push({ key: mapped !== null ? mapped : rawKey, item: s[k] });
    }
  }
  return entries;
}

function idsFromChaldeaUser(user) {
  const out = new Set();
  for (const e of chaldeaServantEntries(user)) out.add(e.key);
  return Array.from(out).sort((a, b) => a - b);
}

function bondsFromChaldeaUser(user) {
  const out = {};
  for (const e of chaldeaServantEntries(user)) {
    const item = e.item;
    if (!item || typeof item !== "object") continue;
    mergeBond(out, e.key, normBond(item.bond, item.bondValue, chaldeaExFromItem(item, e.key)));
  }
  return out;
}

function parseChaldeaData(obj) {
  const users = obj.users.filter((u) => u && typeof u === "object");
  if (!users.length) throw new Error("未找到拥有的从者（Chaldea 用户数据为空）");
  let user = null;
  if (Number.isInteger(obj.curUserKey) && users[obj.curUserKey]) user = users[obj.curUserKey];
  if (!user) {
    let best = -1;
    for (const u of users) {
      const n = countChaldeaServants(u);
      if (n > best) { best = n; user = u; }
    }
  }
  const ids = idsFromChaldeaUser(user);
  if (!ids.length) throw new Error("未找到拥有的从者（Chaldea 用户数据里没有从者记录）");
  const bonds = bondsFromChaldeaUser(user);
  const regionRaw = user.region === undefined || user.region === null ? "" : String(user.region);
  const server = regionToServer(regionRaw);
  const detailParts = [];
  if (user.name) detailParts.push(`御主：${user.name}`);
  if (regionRaw && !server) detailParts.push(`区服：${regionRaw}`);
  return {
    source: "chaldea",
    sourceLabel: "Chaldea 用户数据",
    server,
    ids,
    total: ids.length,
    detail: detailParts.join(" · "),
    bonds,
    bondCount: Object.keys(bonds).length,
  };
}

function collectCaptureTables(obj) {
  const tables = { userSvt: [], userSvtStorage: [], userSvtCollection: [], userGame: [] };
  const containers = [];
  const addCache = (cache) => {
    if (!cache || typeof cache !== "object") return;
    if (cache.replaced && typeof cache.replaced === "object") containers.push(cache.replaced);
    if (cache.updated && typeof cache.updated === "object") containers.push(cache.updated);
  };
  if (obj && typeof obj === "object" && !Array.isArray(obj)) {
    containers.push(obj);
    addCache(obj.cache);
    if (Array.isArray(obj.response)) {
      for (const row of obj.response) {
        if (row && typeof row === "object" && row.success && typeof row.success === "object") {
          containers.push(row.success);
        }
      }
    }
    if (obj.data && typeof obj.data === "object" && !Array.isArray(obj.data)) {
      containers.push(obj.data);
      addCache(obj.data.cache);
    }
  }
  for (const c of containers) {
    for (const k of Object.keys(tables)) {
      if (Array.isArray(c[k])) {
        for (const item of c[k]) tables[k].push(item);
      }
    }
  }
  return tables;
}

function bondsFromCaptureTables(t) {
  const out = {};
  const addRows = (rows) => {
    for (const item of rows || []) {
      if (!item || typeof item !== "object") continue;
      const id = toIntId(item.svtId);
      if (id === null) continue;
      mergeBond(out, id, normBond(item.friendshipRank, item.friendship, item.friendshipExceedCount));
    }
  };
  // 羁绊等级 friendshipRank / 累计羁绊值 friendship 在 userSvtCollection 表中
  addRows(t.userSvtCollection);
  addRows(t.userSvt);
  addRows(t.userSvtStorage);
  return out;
}

function parseCaptureData(obj) {
  const t = collectCaptureTables(obj);
  const ids = new Set();
  for (const item of t.userSvt) {
    if (item && typeof item === "object") {
      const id = toIntId(item.svtId);
      if (id !== null) ids.add(id);
    }
  }
  for (const item of t.userSvtStorage) {
    if (item && typeof item === "object") {
      const id = toIntId(item.svtId);
      if (id !== null) ids.add(id);
    }
  }
  if (!ids.size) {
    for (const item of t.userSvtCollection) {
      if (!item || typeof item !== "object") continue;
      if (item.getNum !== undefined && item.getNum !== null && Number(item.getNum) <= 0) continue;
      const id = toIntId(item.svtId);
      if (id !== null) ids.add(id);
    }
  }
  if (!ids.size) return null;
  const bonds = bondsFromCaptureTables(t);
  const bondCount = Object.keys(bonds).length;
  let server = null;
  const game = t.userGame.find((g) => g && typeof g === "object");
  if (game && String(game.rkchannel) !== "1000" && game.friendCode !== undefined && game.friendCode !== null) {
    const digits = String(game.friendCode).replace(/\D/g, "");
    if (digits.length === 9) server = "jp";
    else if (digits.length >= 10) server = "cn";
  }
  const arr = Array.from(ids).sort((a, b) => a - b);
  return {
    source: "capture",
    sourceLabel: "FGO 登录抓包响应",
    server,
    ids: arr,
    total: arr.length,
    detail: "从登录响应的 userSvt / userSvtStorage 读取 svtId" + (bondCount ? `，userSvtCollection 含 ${bondCount} 名羁绊数据` : ""),
    bonds,
    bondCount,
  };
}

function parseSimpleIdList(obj) {
  let arr = null;
  if (Array.isArray(obj)) arr = obj;
  else if (obj && typeof obj === "object") {
    if (Array.isArray(obj.ids)) arr = obj.ids;
    else if (Array.isArray(obj.servants)) arr = obj.servants;
  }
  if (!arr) return null;
  const out = new Set();
  for (const item of arr) {
    if (typeof item === "number" || typeof item === "string") {
      const id = toIntId(item);
      if (id !== null) out.add(id);
    } else if (item && typeof item === "object") {
      const id = toIntId(item.svtId !== undefined ? item.svtId : item.id);
      if (id !== null) out.add(id);
    }
  }
  if (!out.size) return null;
  const ids = Array.from(out).sort((a, b) => a - b);
  return { source: "list", sourceLabel: "从者 ID 列表", server: null, ids, total: ids.length, detail: "", bonds: {}, bondCount: 0 };
}

function parseAccountText(rawText) {
  if (rawText === null || rawText === undefined) throw new Error("内容为空");
  let text = String(rawText).replace(/^\uFEFF/, "").trim();
  if (!text) throw new Error("内容为空");
  if (text.length > 80 * 1024 * 1024) throw new Error("内容过大（超过 80 MB）");
  let obj = null;
  let parsed = false;
  if (text[0] === "{" || text[0] === "[") {
    try {
      obj = JSON.parse(text);
      parsed = true;
    } catch (e) {
      throw new Error("内容不是合法的 JSON");
    }
  }
  if (!parsed && (text.startsWith("%7B") || text.startsWith("%7b"))) {
    try {
      const decodedUrl = decodeURIComponent(text);
      if (decodedUrl[0] === "{" || decodedUrl[0] === "[") {
        obj = JSON.parse(decodedUrl);
        parsed = true;
      }
    } catch (e) { /* fall through to base64 */ }
  }
  if (!parsed) {
    let decoded = "";
    try {
      decoded = decodeBase64Text(text).replace(/^\uFEFF/, "").trim();
    } catch (e) {
      throw new Error("无法识别的文件格式：需要 JSON 或国服抓包 base64 文本");
    }
    if (decoded[0] !== "{" && decoded[0] !== "[") {
      throw new Error("无法识别的文件格式：需要 JSON 或国服抓包 base64 文本");
    }
    try {
      obj = JSON.parse(decoded);
    } catch (e) {
      throw new Error("抓包文本解码后不是合法 JSON");
    }
  }
  if (obj && typeof obj === "object" && !Array.isArray(obj)) {
    if (Array.isArray(obj.users)) return parseChaldeaData(obj);
    const cap = parseCaptureData(obj);
    if (cap) return cap;
  }
  const list = parseSimpleIdList(obj);
  if (list) return list;
  throw new Error("未能识别数据格式：未找到拥有的从者");
}

function matchServantIds(ids, servants) {
  const valid = new Set((servants || []).map((s) => s.id));
  const matched = [];
  let unmatched = 0;
  for (const raw of ids || []) {
    const id = toIntId(raw);
    if (id !== null && valid.has(id)) {
      if (!matched.includes(id)) matched.push(id);
    } else {
      unmatched++;
    }
  }
  return { matched, unmatched };
}

/** 导入结果解析到当前服务器从者：Chaldea 先按图鉴号 no 匹配、找不到回退 svtId；抓包 / 列表按 svtId；同时映射羁绊 */
function resolveAccountImport(parsed, servants) {
  const list = servants || [];
  const byId = new Map(list.map((s) => [s.id, s]));
  const byNo = new Map(list.map((s) => [s.no, s]));
  const isChaldea = !!(parsed && parsed.source === "chaldea");
  const find = (raw) => {
    const key = toIntId(raw);
    if (key === null) return null;
    if (isChaldea) return byNo.get(key) || byId.get(key) || null;
    return byId.get(key) || null;
  };
  const matched = [];
  const seen = new Set();
  const bonds = {};
  let unmatched = 0;
  for (const raw of (parsed && parsed.ids) || []) {
    const sv = find(raw);
    if (!sv) { unmatched++; continue; }
    if (!seen.has(sv.id)) { seen.add(sv.id); matched.push(sv.id); }
    const rawKey = String(toIntId(raw));
    const rawBond = parsed && parsed.bonds ? parsed.bonds[rawKey] : null;
    if (rawBond) mergeBond(bonds, sv.id, normBond(rawBond.lv, rawBond.pts, rawBond.ex));
  }
  return { matched, unmatched, bonds };
}

function fmtNum(n) {
  const x = Number(n) || 0;
  return Number.isInteger(x) ? String(x) : String(Math.round(x * 10) / 10);
}

function esc(s) {
  return String(s === null || s === undefined ? "" : s).replace(/[&<>"']/g, (ch) => (
    { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch]
  ));
}

function toggleSet(set, value) {
  if (set.has(value)) set.delete(value);
  else set.add(value);
}

function partsKeyInGroup(key, group) {
  if (group === "card_up") return key === "card_up" || key.startsWith("card:");
  if (group === "special_dmg") return key === "special_dmg" || key.startsWith("special:");
  if (group === "res_down") return key === "res_down" || key.startsWith("res:");
  return key === group;
}

/** 分组下拉（魔放 / 特攻威力 / 降耐性）当前对应的键；旧预设同组残留多个键时取第一个 */
function partGroupKey(parts, group) {
  if (!parts || !parts.size) return "";
  for (const k of parts) {
    if (partsKeyInGroup(k, group)) return k;
  }
  return "";
}

function togglePartKey(st, key) {
  if (!st.parts) st.parts = new Set();
  const wasEmpty = st.parts.size === 0;
  if (st.parts.has(key)) {
    st.parts.delete(key);
  } else {
    if (key === "card_up") {
      for (const x of Array.from(st.parts)) if (x.startsWith("card:")) st.parts.delete(x);
    } else if (key.startsWith("card:")) {
      st.parts.delete("card_up");
    }
    if (key === "special_dmg") {
      for (const x of Array.from(st.parts)) if (x.startsWith("special:")) st.parts.delete(x);
    } else if (key.startsWith("special:")) {
      st.parts.delete("special_dmg");
    }
    if (key === "res_down") {
      for (const x of Array.from(st.parts)) if (x.startsWith("res:")) st.parts.delete(x);
    } else if (key.startsWith("res:")) {
      st.parts.delete("res_down");
    }
    st.parts.add(key);
  }
  if (!st.parts.size) {
    if (st.dim === "custom") st.dim = st.baseDim || "atk";
  } else {
    if (wasEmpty && st.dim !== "custom") st.baseDim = st.dim;
    st.dim = "custom";
  }
}

/** 分组下拉（魔放 / 特攻威力 / 降耐性）：组内单选，key 为空表示不勾选该分组 */
function setGroupPart(st, group, key) {
  if (!st.parts) st.parts = new Set();
  const wasEmpty = st.parts.size === 0;
  for (const x of Array.from(st.parts)) {
    if (partsKeyInGroup(x, group)) st.parts.delete(x);
  }
  if (key) st.parts.add(key);
  if (!st.parts.size) {
    if (st.dim === "custom") st.dim = st.baseDim || "atk";
  } else {
    if (wasEmpty && st.dim !== "custom") st.baseDim = st.dim;
    st.dim = "custom";
  }
}

/* ------------------------------------------------------------------ */
/* Browser UI                                                          */
/* ------------------------------------------------------------------ */

const SERVER_ORDER = ["cn", "jp"];
const SERVER_LABEL = { cn: "国服", jp: "日服" };
const STORAGE_PREFIX = "fgo-update:v4:";
const OWNED_PREFIX = "fgo-owned:v1:";
const EXPORT_URLS = {
  cn: "https://api.atlasacademy.io/export/CN/nice_servant.json",
  jp: "https://api.atlasacademy.io/export/JP/nice_servant.json",
};

let state = null;
let VIEW = null;            // 当前服务器 payload：{meta, traits, servants}
let EMBEDDED = null;        // 页面内置的合并数据：{traitCfg, servers}
let SERVER_DATA = null;     // {cn: payload, jp: payload}
let SERVER_META = null;     // {cn: {cachedAt}, jp: {cachedAt}}
let updateAbort = null;
let updateRunning = false;
let EFFECT_LABEL = Object.fromEntries(EFFECT_FILTERS);
let PART_LABEL = Object.fromEntries(SCORE_PARTS.map((p) => [p.k, p.zh]));
let TRAIT_COUNTS = {};
let HAS_SET = new Set();
let SERVER_OWNED = { cn: new Set(), jp: new Set() };
let SERVER_BONDS = { cn: new Map(), jp: new Map() }; // svtId -> { lv, pts }（仅导入数据带羁绊时才有记录）
let OWNED_META = { cn: { updatedAt: null, source: "" }, jp: { updatedAt: null, source: "" } };
let pendingImport = null;
let ownedPickerState = { q: "", filter: "all" };

function qs(sel, root) {
  return (root || document).querySelector(sel);
}

function qsa(sel, root) {
  return Array.from((root || document).querySelectorAll(sel));
}

function avatarHtml(sv) {
  const fb = esc((sv.name || "?").slice(0, 1));
  if (!sv.face) return `<div class="avatar no-img"><span class="avatar-fb">${fb}</span></div>`;
  return `<div class="avatar"><img src="${esc(sv.face)}" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.parentNode.classList.add('no-img')"><span class="avatar-fb">${fb}</span></div>`;
}

function npBadgesHtml(cards) {
  if (!cards || !cards.length) return '<span class="muted">—</span>';
  return cards.map((c) => {
    const info = CARD_INFO[c];
    return info ? `<span class="np-mini ${info.cls}" title="${info.zh} ${info.en}">${info.short}</span>` : "";
  }).join("");
}

function tagsLineHtml(tags) {
  if (!tags || !tags.length) return "";
  const shown = tags.slice(0, 3);
  const rest = tags.slice(3);
  const more = rest.length
    ? `<span class="tag-pill more" title="${esc(rest.join("、"))}">+${rest.length}</span>`
    : "";
  return `<div class="sv-tags">${shown.map((t) => `<span class="tag-pill">${esc(t)}</span>`).join("")}${more}</div>`;
}

function computeFocusMeta(rows) {
  const custom = !!(state.parts && state.parts.size);
  const focusDim = custom ? "" : (state.dim || "atk");
  let maxFocus = 0;
  let customMax = 0;
  for (const sv of (rows || [])) {
    if (focusDim) maxFocus = Math.max(maxFocus, scoreFor(sv, focusDim, state.includeSpecial, state.includeNP));
    else if (custom) customMax = Math.max(customMax, scoreForParts(sv, state.parts, state.includeNP));
  }
  return { focusDim, maxFocus, customMax };
}

function scoreBarHtml(val, max) {
  if (!(val > 0) || !(max > 0)) return "";
  const pct = Math.min(100, Math.max(4, Math.round((val / max) * 100)));
  return `<i class="score-bar" style="width:${pct}%"></i>`;
}

function scoreCellHtml(sv, dim, focusMeta) {
  const val = scoreFor(sv, dim, state.includeSpecial, state.includeNP);
  const focus = focusMeta.focusDim === dim;
  const cls = [
    "score-cell",
    dim,
    focus ? "active focus" : "",
    val > 0 ? "pos" : "zero",
  ].filter(Boolean).join(" ");
  const bar = focus ? scoreBarHtml(val, focusMeta.maxFocus) : "";
  return `<div class="${cls}" data-score-dim="${dim}">${val > 0 ? fmtNum(val) : "–"}${bar}</div>`;
}

function customCellHtml(sv, customMax, custom) {
  if (!custom) return "";
  const cv = scoreForParts(sv, state.parts, state.includeNP);
  const cls = ["score-cell", "custom", "active focus", cv > 0 ? "pos" : "zero"].join(" ");
  return `<div class="${cls}" data-score-part="1" title="${esc(partScoreTitle(sv, state.parts, state.includeNP))}">${cv > 0 ? fmtNum(cv) : "–"}${scoreBarHtml(cv, customMax)}</div>`;
}

function starButtonHtml(sv, isOwned) {
  return `<button type="button" class="own-star-btn${isOwned ? " on" : ""}" data-own-star="${sv.no}" aria-pressed="${isOwned}" title="${isOwned ? "取消我的角色" : "标记为我的角色"}">${isOwned ? "★" : "☆"}</button>`;
}

function bondBadgeHtml(sv, isOwned) {
  if (!isOwned) return "";
  const b = bondOf(state.server, sv.id);
  if (!b) return "";
  return `<span class="bond-pill" title="${esc(bondTitle(b))}">${esc(bondBadgeText(b))}</span>`;
}

function rowHtml(sv, rank, owned, focusMeta) {
  const rankCls = rank <= 3 ? `rank-num rank-${rank}` : "rank-num";
  const clsZh = CLASS_ZH[sv.cls] || sv.cls;
  const custom = !!(state.parts && state.parts.size);
  const cardShort = (sv.cards || []).map((c) => (CARD_INFO[c] ? CARD_INFO[c].short : "")).join("/");
  const subMobile = `${clsZh} · ${sv.r}★${cardShort ? " · " + cardShort : ""}`;
  const scoreCells = DIM_KEYS.map((d) => scoreCellHtml(sv, d, focusMeta)).join("");
  const isOwned = !!(owned && owned.has(sv.id));
  return `<div class="rank-row${isOwned ? " is-owned" : ""}" data-no="${sv.no}" tabindex="0" role="button" aria-label="${esc(sv.name)} 详情">
      <div class="${rankCls}">${rank}</div>
      ${starButtonHtml(sv, isOwned)}
      <div class="sv-cell">
        ${avatarHtml(sv)}
        <div class="sv-main">
          <div class="sv-name-line"><span class="sv-name">${esc(sv.name)}</span><span class="sv-no">#${sv.no}</span>${bondBadgeHtml(sv, isOwned)}</div>
          <div class="sv-sub-mobile">${esc(subMobile)}</div>
          ${tagsLineHtml(sv.tags)}
        </div>
      </div>
      <div class="cls-cell" title="${esc(sv.cls)}">${esc(clsZh)}</div>
      <div class="rar-cell">${sv.r}★</div>
      <div class="np-cell">${npBadgesHtml(sv.cards)}</div>
      <div class="dims-strip">${customCellHtml(sv, focusMeta.customMax, custom)}${scoreCells}</div>
    </div>`;
}

function listHeadHtml() {
  const custom = !!(state.parts && state.parts.size);
  const headDims = DIM_KEYS.map((d) => (
    `<button type="button" class="dim-th ${state.dim === d ? "active" : ""}" data-th-dim="${d}" title="按${DIM_INFO[d].zh}排序">
       <span class="dim-dot ${d}"></span>${DIM_INFO[d].zh}${state.dim === d ? " ↓" : ""}
     </button>`
  )).join("");
  const customHead = custom ? `<div class="part-th" title="按所选增伤口径合计分排序">自选合计</div>` : "";
  return `<div class="rank-row head" data-head="1">
      <div class="rank-th">#</div>
      <div title="星标：标记为我的角色">★</div>
      <div style="text-align:left">从者</div>
      <div>职阶</div>
      <div>星级</div>
      <div>宝具</div>
      <div class="dims-strip">${customHead}${headDims}</div>
    </div>`;
}

function listHtml(rows, owned) {
  const ranks = competitionRanks((rows || []).map((sv) => primaryScoreOf(sv, state)));
  const focusMeta = computeFocusMeta(rows);
  const body = !rows || !rows.length
    ? '<div class="empty">没有符合条件的从者，换个关键词或放宽筛选条件试试。</div>'
    : rows.map((sv, idx) => rowHtml(sv, ranks[idx], owned, focusMeta)).join("");
  return listHeadHtml() + body;
}

function traitZh(raw, traits) {
  const map = traits || (VIEW && VIEW.traits) || null;
  if (map && map[raw]) return map[raw][0];
  return raw;
}

const COND_ZH = {
  divine: "神性", demonic: "魔性", dragon: "龙", fae: "妖精", livingHuman: "活人",
  childServant: "孩童", summerModeServant: "夏日模式", brynhildsBeloved: "布伦希尔德所爱之人",
  nobunaga: "信长", illya: "伊莉雅", associatedToTheArgo: "阿尔戈号", knightsOfTheRound: "圆桌骑士",
  roman: "罗马", valkyrie: "女武神", fairyTaleServant: "童话从者", bunnyServant: "兔系从者",
  existenceOutsideTheDomain: "领域外生命", ryozanpaku: "梁山泊", havingAnimalsCharacteristics: "动物特征",
  wildbeast: "野兽", demonicBeastServant: "魔兽", hasCostume: "持有灵衣", threatToHumanity: "人类之敌",
  superGiant: "超巨大", lamia: "蛇女", hominidaeServant: "人型", classBerserker: "狂战士",
  classForeigner: "降临者", classMoonCancer: "月之癌", genderMale: "男性", genderFemale: "女性",
  genderUnknown: "其他性别", alignmentLawful: "秩序", alignmentChaotic: "混沌", alignmentNeutral: "中立",
  alignmentBalanced: "中庸", alignmentGood: "善", alignmentEvil: "恶", attributeHuman: "人属性",
  attributeStar: "星属性", attributeEarth: "地属性", blessedByKur: "库尔佑护", myFairSoldier: "我的美丽士兵",
  wrathOfTheEnshrinedDeity: "祭神之怒", shuten: "酒吞", yuMeiren: "虞美人", feminineLookingServant: "女性化从者",
  groupServant: "群体从者", quickBuff: "迅提升状态", artsBuff: "技提升状态", busterBuff: "力提升状态",
  buffGuts: "毅力状态", buffInvincible: "无敌状态", protectedByBBDubai: "ＢＢ迪拜保护", unknown: "特定特性",
};

function condZh(code) {
  return COND_ZH[code] || traitZh(code) || code;
}

function buildActiveChips(st) {
  const out = [];
  const q = String(st.q || "").trim();
  if (q) out.push({ label: `搜索“${q}”`, type: "q", val: "" });
  if (st.ownedFilter === "owned") out.push({ label: "仅显示已拥有", type: "ownedFilter", val: "" });
  else if (st.ownedFilter === "unowned") out.push({ label: "仅显示未拥有", type: "ownedFilter", val: "" });
  for (const c of st.cards) out.push({ label: CARD_INFO[c] ? CARD_INFO[c].zh : `色卡${c}`, type: "cards", val: String(c) });
  for (const r of Array.from(st.rarities).sort((a, b) => b - a)) out.push({ label: `${r}★`, type: "rarities", val: String(r) });
  for (const c of st.classes) out.push({ label: CLASS_ZH[c] || c, type: "classes", val: c });
  for (const a of st.attrs) out.push({ label: `${ATTR_ZH[a] || a}属性`, type: "attrs", val: a });
  for (const g of st.genders) out.push({ label: GENDER_ZH[g] || g, type: "genders", val: g });
  for (const a of st.align1) out.push({ label: ALIGN1_ZH[a] || a, type: "align1", val: a });
  for (const a of st.align2) out.push({ label: ALIGN2_ZH[a] || a, type: "align2", val: a });
  for (const t of st.traits) out.push({ label: traitZh(t), type: "traits", val: t });
  for (const e of st.effects) out.push({ label: EFFECT_LABEL[e] || e, type: "effects", val: e });
  for (const key of (st.parts || [])) out.push({ label: `自选·${partLabel(key)}`, type: "parts", val: key });
  if (st.includeSpecial === true) out.push({ label: "增伤计入特攻", type: "includeSpecial", val: "" });
  if (st.includeNP === true) out.push({ label: "计入宝具", type: "includeNP", val: "" });
  for (const d of DIM_KEYS) {
    const m = parseMin(st.mins[d]);
    const isCustomAtk = d === "atk" && !!(st.parts && st.parts.size);
    if (m !== null) out.push({ label: isCustomAtk ? `自选合计 ≥ ${m}` : `${DIM_INFO[d].zh} ≥ ${m}`, type: "mins", val: d });
  }
  return out;
}

function moreFilterCount(st) {
  const s = st || state;
  const minsN = DIM_KEYS.reduce((n, d) => n + (parseMin(s.mins && s.mins[d]) !== null ? 1 : 0), 0);
  return (s.classes ? s.classes.size : 0) + (s.attrs ? s.attrs.size : 0) + (s.genders ? s.genders.size : 0)
    + (s.align1 ? s.align1.size : 0) + (s.align2 ? s.align2.size : 0)
    + (s.traits ? s.traits.size : 0) + (s.effects ? s.effects.size : 0)
    + (s.parts ? s.parts.size : 0) + minsN;
}

function updateMoreFilterBtn() {
  const btn = qs("#btnMoreFilters");
  const more = qs("#filterMore");
  if (!btn || !more) return;
  const isOpen = !more.hidden;
  btn.setAttribute("aria-expanded", isOpen ? "true" : "false");
  const n = moreFilterCount(state);
  btn.textContent = (isOpen ? "收起更多筛选 ▲" : "展开更多筛选 ▼") + (!isOpen && n > 0 ? `（已选 ${n}）` : "");
  btn.classList.toggle("has-selected", !isOpen && n > 0);
}

function setFilterMoreOpen(open) {
  const more = qs("#filterMore");
  if (!more) return;
  more.hidden = !open;
  updateMoreFilterBtn();
}

function updateFoldCounts() {
  const clsCount = state.classes.size;
  const traitCount = state.traits.size;
  const effCount = state.effects.size;
  const set = (id, n, unit) => {
    const el = qs(id);
    if (el) el.textContent = n ? `已选 ${n} 项` : "未选";
  };
  const attrCount = state.attrs.size + state.genders.size + state.align1.size + state.align2.size;
  set("#classCount", clsCount);
  set("#attrCount", attrCount);
  set("#traitCount", traitCount);
  set("#effectCount", effCount);
  updateMoreFilterBtn();
}

/** 刷新职阶 / 角色特性 chip 上的人数（只改数字，不重排 chip 顺序）：跟随当前筛选与持有标记实时变化 */
function updateFacetCounts(owned) {
  if (!VIEW || !state) return;
  const own = owned === undefined ? (SERVER_OWNED ? SERVER_OWNED[state.server] : null) : owned;
  const { classes, traits } = facetCounts(VIEW.servants, state, own);
  qsa("#classChips .chip[data-cls]").forEach((chip) => {
    const el = chip.querySelector("small");
    if (el) el.textContent = String(classes[chip.dataset.cls] || 0);
  });
  qsa("#traitGroups .trait-chip[data-trait]").forEach((chip) => {
    const el = chip.querySelector("small");
    if (el) el.textContent = String(traits[chip.dataset.trait] || 0);
  });
}

function syncUI() {
  const search = qs("#search");
  if (search && search.value !== state.q) search.value = state.q;
  const hz = qs("#hideZeroToggle");
  if (hz) hz.checked = !!state.hideZero;
  const hmb = qs("#hideMaxBondToggle");
  if (hmb) hmb.checked = !!state.hideMaxBond;
  qsa(".chip[data-card]").forEach((el) => el.classList.toggle("active", state.cards.has(Number(el.dataset.card))));
  qsa(".chip[data-rarity]").forEach((el) => el.classList.toggle("active", state.rarities.has(Number(el.dataset.rarity))));
  qsa(".chip[data-attr]").forEach((el) => el.classList.toggle("active", state.attrs.has(el.dataset.attr)));
  qsa(".chip[data-gender]").forEach((el) => el.classList.toggle("active", state.genders.has(el.dataset.gender)));
  qsa(".chip[data-align1]").forEach((el) => el.classList.toggle("active", state.align1.has(el.dataset.align1)));
  qsa(".chip[data-align2]").forEach((el) => el.classList.toggle("active", state.align2.has(el.dataset.align2)));
  qsa(".chip[data-cls]").forEach((el) => el.classList.toggle("active", state.classes.has(el.dataset.cls)));
  qsa(".chip[data-trait]").forEach((el) => el.classList.toggle("active", state.traits.has(el.dataset.trait)));
  qsa(".chip[data-effect]").forEach((el) => el.classList.toggle("active", state.effects.has(el.dataset.effect)));
  qsa(".chip[data-owned-filter]").forEach((el) => el.classList.toggle("active", el.dataset.ownedFilter === state.ownedFilter));
  qsa("#npToggleChips .chip[data-np]").forEach((el) => el.classList.toggle("active", (el.dataset.np === "1") === (state.includeNP === true)));
  qsa(".chip[data-part]").forEach((el) => el.classList.toggle("active", !!(state.parts && state.parts.has(el.dataset.part))));
  qsa("select[data-part-select]").forEach((sel) => {
    const cur = partGroupKey(state.parts, sel.dataset.partSelect);
    const hasOption = !!cur && Array.from(sel.options).some((o) => o.value === cur);
    sel.value = hasOption ? cur : "";
    sel.classList.toggle("active", !!cur);
  });
  const customParts = !!(state.parts && state.parts.size);
  qsa("#minInputs .min-name").forEach((el) => {
    const d = el.dataset.minLabel;
    el.textContent = (d === "atk" && customParts) ? "自选合计" : DIM_INFO[d].zh;
  });
  qsa("#minInputs input").forEach((el) => {
    const d = el.dataset.dim;
    el.title = (d === "atk" && customParts) ? "按当前增伤口径的自选合计筛选" : "";
  });
  qsa("#minInputs input").forEach((el) => { el.value = state.mins[el.dataset.dim] || ""; });
  qsa("#traitMode button").forEach((b) => b.classList.toggle("active", b.dataset.mode === state.traitMode));
  const tmSeg = qs("#traitMode");
  const tagHint = qs("#tagModeHint");
  if (tmSeg) tmSeg.classList.toggle("is-or", state.traitMode === "or");
  if (tagHint) {
    const tagN = state.traits.size + state.effects.size;
    tagHint.textContent = state.traitMode === "or"
      ? (tagN ? `命中已选 ${tagN} 个特性/效果标签中的任意 1 个即可` : "命中已选特性或效果标签中的任意 1 个即可（基础条件仍需全部满足）")
      : (tagN ? `需同时具备全部 ${tagN} 个已选特性/效果标签` : "已选特性与效果标签需全部同时具备（基础条件始终全部满足）");
  }
  updateFoldCounts();
}

const ROW_CACHE = new Map();
let HEAD_NODE = null;
let HEAD_SIG = "";
let EMPTY_NODE = null;

function clearRowCache() {
  ROW_CACHE.clear();
  HEAD_NODE = null;
  HEAD_SIG = "";
  EMPTY_NODE = null;
}

function rowStaticSig(sv) {
  return [sv.id, sv.name, (sv.tags || []).join("|"), state.includeNP === true ? 1 : 0, state.includeSpecial === true ? 1 : 0].join("::");
}

function rowCustomKey() {
  return state.parts && state.parts.size ? Array.from(state.parts).sort().join(",") : "";
}

function rowFocusKey() {
  return state.parts && state.parts.size ? "custom" : (state.dim || "atk");
}

function markRowSigs(el, sv) {
  el._fgoStaticSig = rowStaticSig(sv);
  el._fgoCustKey = rowCustomKey();
  el._fgoFocusKey = rowFocusKey();
  return el;
}

function createRowNode(sv, rank, owned, focusMeta) {
  const box = document.createElement("div");
  box.innerHTML = rowHtml(sv, rank, owned, focusMeta);
  return markRowSigs(box.firstElementChild, sv);
}

function syncRowBondUI(el, sv, isOwned) {
  const line = el.querySelector(".sv-name-line");
  if (!line) return;
  const b = isOwned ? bondOf(state.server, sv.id) : null;
  let pill = line.querySelector(".bond-pill");
  if (!b) {
    if (pill) pill.remove();
    return;
  }
  const text = bondBadgeText(b);
  const title = bondTitle(b);
  if (!pill) {
    pill = document.createElement("span");
    pill.className = "bond-pill";
    line.appendChild(pill);
  }
  if (pill.textContent !== text) pill.textContent = text;
  if (pill.title !== title) pill.title = title;
}

function syncStarBtnEl(btn, isOwned) {
  btn.classList.toggle("on", isOwned);
  btn.setAttribute("aria-pressed", isOwned ? "true" : "false");
  btn.title = isOwned ? "取消我的角色" : "标记为我的角色";
  btn.textContent = isOwned ? "★" : "☆";
}

function scoreCellClass(dim, val, focus) {
  return ["score-cell", dim, focus ? "active focus" : "", val > 0 ? "pos" : "zero"].filter(Boolean).join(" ");
}

function updateRowNodeEl(el, sv, rank, owned, focusMeta) {
  const sSig = rowStaticSig(sv);
  const cKey = rowCustomKey();
  const fKey = rowFocusKey();
  const custom = cKey !== "";
  const dimsEl = el.querySelector(".dims-strip");
  if (el._fgoStaticSig !== sSig) {
    el._fgoStaticSig = sSig;
    const clsZh = CLASS_ZH[sv.cls] || sv.cls;
    const cardShort = (sv.cards || []).map((c) => (CARD_INFO[c] ? CARD_INFO[c].short : "")).join("/");
    const nameEl = el.querySelector(".sv-name");
    if (nameEl) nameEl.textContent = sv.name || "";
    const noEl = el.querySelector(".sv-no");
    if (noEl) noEl.textContent = `#${sv.no}`;
    el.setAttribute("aria-label", `${sv.name} 详情`);
    const subEl = el.querySelector(".sv-sub-mobile");
    if (subEl) subEl.textContent = `${clsZh} · ${sv.r}★${cardShort ? " · " + cardShort : ""}`;
    const clsEl = el.querySelector(".cls-cell");
    if (clsEl) { clsEl.textContent = clsZh; clsEl.title = sv.cls || ""; }
    const rarEl = el.querySelector(".rar-cell");
    if (rarEl) rarEl.textContent = `${sv.r}★`;
    const npEl = el.querySelector(".np-cell");
    if (npEl) npEl.innerHTML = npBadgesHtml(sv.cards);
    const mainEl = el.querySelector(".sv-main");
    if (mainEl) {
      const oldTags = mainEl.querySelector(".sv-tags");
      if (oldTags) oldTags.remove();
      if (sv.tags && sv.tags.length) {
        const tmp = document.createElement("div");
        tmp.innerHTML = tagsLineHtml(sv.tags);
        if (tmp.firstElementChild) mainEl.appendChild(tmp.firstElementChild);
      }
    }
    if (dimsEl) {
      const cells = DIM_KEYS.map((d) => scoreCellHtml(sv, d, focusMeta)).join("");
      dimsEl.innerHTML = customCellHtml(sv, focusMeta.customMax, custom) + cells;
      dimsEl.querySelectorAll(".score-cell").forEach((cell) => { cell._fgoInner = null; });
    }
    el._fgoCustKey = cKey;
    el._fgoFocusKey = fKey;
  } else if (dimsEl) {
    const prevFocus = el._fgoFocusKey || "";
    // 1) 自选合计格：进入 / 退出自选或所选增伤口径变化时更新（仅此 1 格）
    let custCell = dimsEl.querySelector('.score-cell[data-score-part="1"]');
    if (custom) {
      const cv = scoreForParts(sv, state.parts, state.includeNP);
      const nextInner = `${cv > 0 ? fmtNum(cv) : "–"}${scoreBarHtml(cv, focusMeta.customMax)}`;
      if (!custCell) {
        custCell = document.createElement("div");
        custCell.dataset.scorePart = "1";
        dimsEl.insertBefore(custCell, dimsEl.firstChild);
        el._fgoCustKey = "";
      }
      if (el._fgoCustKey !== cKey) {
        custCell.className = scoreCellClass("custom", cv, true);
        custCell.title = partScoreTitle(sv, state.parts, state.includeNP);
        custCell._fgoInner = null;
      }
      if (custCell._fgoInner !== nextInner) { custCell.innerHTML = nextInner; custCell._fgoInner = nextInner; }
    } else if (custCell) {
      custCell.remove();
      custCell = null;
    }
    // 2) 标准维度格：只有焦点切换涉及的最多 2 格需要改类名与比例条
    if (prevFocus !== fKey) {
      const dims = new Set();
      if (prevFocus && prevFocus !== "custom") dims.add(prevFocus);
      if (fKey && fKey !== "custom") dims.add(fKey);
      for (const d of dims) {
        const cell = dimsEl.querySelector(`.score-cell[data-score-dim="${d}"]`);
        if (!cell) continue;
        const val = scoreFor(sv, d, state.includeSpecial, state.includeNP);
        const focus = fKey === d;
        cell.className = scoreCellClass(d, val, focus);
        const nextInner = `${val > 0 ? fmtNum(val) : "–"}${focus ? scoreBarHtml(val, focusMeta.maxFocus) : ""}`;
        cell.innerHTML = nextInner;
        cell._fgoInner = nextInner;
      }
    } else if (fKey && fKey !== "custom") {
      // 3) 过滤结果变化导致榜单最高分变化：只刷新聚焦格比例条
      const cell = dimsEl.querySelector(`.score-cell[data-score-dim="${fKey}"]`);
      if (cell) {
        const val = scoreFor(sv, fKey, state.includeSpecial, state.includeNP);
        const nextInner = `${val > 0 ? fmtNum(val) : "–"}${scoreBarHtml(val, focusMeta.maxFocus)}`;
        if (cell._fgoInner !== nextInner) { cell.innerHTML = nextInner; cell._fgoInner = nextInner; }
      }
    }
    el._fgoCustKey = cKey;
    el._fgoFocusKey = fKey;
  }

  const rankEl = el.firstElementChild;
  if (rankEl) {
    const rcls = rank <= 3 ? `rank-num rank-${rank}` : "rank-num";
    if (rankEl.className !== rcls) rankEl.className = rcls;
    if (rankEl.textContent !== String(rank)) rankEl.textContent = String(rank);
  }
  const isOwned = !!(owned && owned.has(sv.id));
  el.classList.toggle("is-owned", isOwned);
  const starBtn = el.querySelector(".own-star-btn");
  if (starBtn) syncStarBtnEl(starBtn, isOwned);
  syncRowBondUI(el, sv, isOwned);
}

function render() {
  const owned = SERVER_OWNED ? SERVER_OWNED[state.server] : null;
  const bonds = SERVER_BONDS ? SERVER_BONDS[state.server] : null;
  updateFacetCounts(owned);
  const matched = filterAndSort(VIEW.servants, state, owned);
  const { rows: viewRows, hiddenZero, hiddenMaxBond } = visibleRowsFor(matched, state, bonds);
  const countEl = qs("#resultCount");
  if (countEl) countEl.textContent = String(viewRows.length);
  const hzNote = qs("#hiddenZeroNote");
  if (hzNote) {
    const hiddenParts = [];
    if (hiddenZero > 0) hiddenParts.push(`${hiddenZero} 位0分`);
    if (hiddenMaxBond > 0) hiddenParts.push(`${hiddenMaxBond} 位满羁绊`);
    hzNote.textContent = hiddenParts.length ? `（已隐藏 ${hiddenParts.join(" · ")}）` : "";
  }
  const custom = !!(state.parts && state.parts.size);
  qsa(".dim-tab").forEach((b) => {
    if (b.dataset.dim === "custom") {
      b.hidden = !custom;
      b.classList.toggle("active", custom && state.dim === "custom");
      b.title = custom ? "按所选增伤口径合计排序" : "";
    } else {
      b.classList.toggle("active", !custom && b.dataset.dim === state.dim);
    }
  });
  const summary = buildActiveChips(state);
  const summaryEl = qs("#activeSummary");
  if (summaryEl) {
    summaryEl.innerHTML = summary.length
      ? summary.map((c) => (
        `<button type="button" class="sum-chip" data-s-type="${esc(c.type)}" data-s-val="${esc(c.val)}" title="点击移除">${esc(c.label)}<span class="sum-x">×</span></button>`
      )).join("")
      : '<span class="muted">未设置筛选条件 · 点击表头或上方标签可切换榜单维度</span>';
  }
  const rankList = qs("#rankList");
  rankList.classList.toggle("custom-mode", custom);

  const focusMeta = computeFocusMeta(matched);
  const headSig = `${custom ? "custom" : "std"}|${state.dim}`;
  if (!HEAD_NODE || HEAD_SIG !== headSig) {
    const tmp = document.createElement("div");
    tmp.innerHTML = listHeadHtml();
    HEAD_NODE = tmp.firstElementChild;
    HEAD_SIG = headSig;
  }
  const nodes = [HEAD_NODE];
  if (!viewRows.length) {
    if (!EMPTY_NODE) {
      EMPTY_NODE = document.createElement("div");
      EMPTY_NODE.className = "empty";
      EMPTY_NODE.textContent = "没有符合条件的从者，换个关键词或放宽筛选条件试试。";
    }
    nodes.push(EMPTY_NODE);
  } else {
    const ranks = competitionRanks(viewRows.map((sv) => primaryScoreOf(sv, state)));
    for (let i = 0; i < viewRows.length; i++) {
      const sv = viewRows[i];
      let entry = ROW_CACHE.get(sv.no);
      if (!entry) {
        const el = createRowNode(sv, ranks[i], owned, focusMeta);
        entry = { el, svId: sv.id };
        ROW_CACHE.set(sv.no, entry);
      } else if (entry.svId !== sv.id) {
        entry.el = createRowNode(sv, ranks[i], owned, focusMeta);
        entry.svId = sv.id;
      } else {
        updateRowNodeEl(entry.el, sv, ranks[i], owned, focusMeta);
      }
      nodes.push(entry.el);
    }
  }
  // 顺序未变时跳过 replaceChildren，避免无谓的整表节点搬移
  let sameOrder = rankList.children.length === nodes.length;
  if (sameOrder) {
    for (let i = 0; i < nodes.length; i++) {
      if (rankList.children[i] !== nodes[i]) { sameOrder = false; break; }
    }
  }
  if (!sameOrder) rankList.replaceChildren(...nodes);
}

function fxInSelectedParts(e) {
  if (!state.parts || !state.parts.size) return false;
  for (const key of state.parts) if (partMatches(e, key)) return true;
  return false;
}

function fxItemHtml(e, isNp) {
  const conds = (e.cond || []).map(condZh).filter(Boolean);
  const condPrefix = e.exclude === "trait"
    ? (conds.length ? `仅限[${conds.join(" / ")}]：` : "仅限特定特性：")
    : "";
  if (e.cat === "tag") {
    if (e.exclude) {
      return `<li class="fx-item excluded"><span class="fx-pts tag">未计入</span><span class="fx-text">${esc(condPrefix + e.text)}</span></li>`;
    }
    return `<li class="fx-item"><span class="fx-pts tag">功能</span><span class="fx-text">${esc(e.text)}</span></li>`;
  }
  if (isNp && state.includeNP !== true) {
    return `<li class="fx-item excluded"><span class="fx-pts tag">未计入</span><span class="fx-text">${esc(condPrefix + e.text)}</span></li>`;
  }
  const inParts = fxInSelectedParts(e);
  if (e.exclude) {
    if (e.exclude === "trait" && inParts) {
      const d0 = DIM_INFO[e.cat];
      return `<li class="fx-item counted-part"><span class="fx-pts ${esc(e.cat)}">+${fmtNum(e.pts)} ${d0 ? d0.zh : "增伤"}</span><span class="fx-text">${esc(condPrefix + e.text)}</span></li>`;
    }
    return `<li class="fx-item excluded"><span class="fx-pts tag">未计入</span><span class="fx-text">${esc(condPrefix + e.text)}</span></li>`;
  }
  if (e.self_only && !inParts) {
    return `<li class="fx-item excluded"><span class="fx-pts tag">仅自选</span><span class="fx-text">${esc(e.text)}</span></li>`;
  }
  const d = DIM_INFO[e.cat];
  const isSpecial = e.cat === "atk" && e.k === "special_dmg";
  const isExtra = e.cat === "atk" && e.k === "card_up" && e.color === "extra";
  if ((isSpecial || isExtra) && !effectIncludedInCurrentWeights(e, state)) {
    return `<li class="fx-item excluded"><span class="fx-pts tag">未计入</span><span class="fx-text">${esc(e.text)}</span></li>`;
  }
  return `<li class="fx-item"><span class="fx-pts ${esc(e.cat)}">+${fmtNum(e.pts)} ${d ? d.zh : esc(e.cat)}</span><span class="fx-text">${esc(e.text)}</span></li>`;
}

function findSourceFx(sv, kind, name, card) {
  const src = (sv.sources || []).find((s) => (
    s.kind === kind && s.name === name && (kind !== "NP" || (s.card || 0) === (card || 0))
  ));
  return src ? src.fx : [];
}

function detailCardHtml(kindHtml, name, meta, detail, fx, isNp) {
  const cd = meta ? `<span class="src-cd">${esc(meta)}</span>` : "";
  const detailHtml = detail ? `<p class="src-detail">${esc(detail)}</p>` : "";
  const fxHtml = fx && fx.length
    ? `<ul class="fx-list">${fx.map((e) => fxItemHtml(e, !!isNp)).join("")}</ul>`
    : '<div class="fx-empty">无对己方生效的辅助效果</div>';
  return `<div class="src-card"><div class="src-head">${kindHtml}<span class="src-name">${esc(name)}</span>${cd}</div>${detailHtml}${fxHtml}</div>`;
}

function detailHtml(sv) {
  const graph = sv.graph
    ? `<div class="detail-graph"><img src="${esc(sv.graph)}" alt="" onerror="this.parentNode.classList.add('no-img')"><span class="graph-fb">${esc((sv.name || "?").slice(0, 1))}</span></div>`
    : `<div class="detail-graph no-img"><span class="graph-fb">${esc((sv.name || "?").slice(0, 1))}</span></div>`;
  const badges = [
    ...sv.cards.map((c) => {
      const ci = CARD_INFO[c];
      return ci ? `<span class="np-badge ${ci.cls}">${ci.zh} ${ci.en}</span>` : "";
    }),
    `<span class="meta-badge">${esc(ATTR_ZH[sv.attr] || sv.attr || "?")}属性</span>`,
    `<span class="meta-badge">${esc(GENDER_ZH[sv.gender] || "其他")}</span>`,
    `<span class="meta-badge">${esc((ALIGN1_ZH[sv.align1] || "其他") + "·" + (ALIGN2_ZH[sv.align2] || "其他"))}</span>`,
  ].join("");
  const custom = !!(state.parts && state.parts.size);
  const customDesc = custom
    ? Array.from(state.parts).map(partLabel).join(" / ")
    : "";
  const dimCards = DIM_KEYS.map((k) => {
    const val = scoreFor(sv, k, state.includeSpecial, state.includeNP);
    const baseDesc = (k === "atk" && state.includeSpecial !== true)
      ? "攻击 / 魔放（红蓝绿） / 宝具威力（不含特攻 / EX / 特性限定；自选榜可计入）"
      : DIM_INFO[k].desc;
    const desc = state.includeNP !== true ? `${baseDesc} · 不含宝具` : baseDesc;
    return `<div class="dim-card ${k}">
       <span class="dim-label"><span class="dim-dot ${k}"></span>${DIM_INFO[k].zh}</span>
       <span class="dim-val">${fmtNum(val)}</span>
       <span class="dim-desc">${esc(desc)}</span>
     </div>`;
  }).join("");
  const customNote = custom
    ? `<div class="custom-note">当前自选排序（${esc(customDesc)}${state.includeNP !== true ? "，不计宝具" : ""}）：<b>${fmtNum(scoreForParts(sv, state.parts, state.includeNP))}</b></div>`
    : "";
  const traitChips = sv.traits.length
    ? sv.traits.map((t) => {
      const zh = traitZh(t);
      return `<button type="button" class="chip trait-chip small" data-drawer-trait="${esc(t)}" title="点击筛选拥有「${esc(zh)}」特性的从者">${esc(zh)}</button>`;
    }).join("")
    : '<span class="muted">无</span>';

  const skills = (sv.skills && sv.skills.length)
    ? sv.skills
    : (sv.sources || []).filter((s) => /^S\d+$/.test(s.kind)).map((s) => ({
      num: Number(s.kind.slice(1)), name: s.name || "", cd: s.cd, detail: "",
    }));
  const skillCards = skills.map((sk) => {
    const kind = `S${sk.num}`;
    const meta = sk.cd !== null && sk.cd !== undefined ? `CD ${sk.cd}` : "";
    const kindHtml = `<span class="src-kind">${esc(skillKindZh(kind))}</span>`;
    return detailCardHtml(kindHtml, sk.name || "", meta, sk.detail || "", findSourceFx(sv, kind, sk.name || ""), false);
  }).join("") || '<div class="empty-src">暂无技能数据。</div>';

  const nps = (sv.nps && sv.nps.length)
    ? sv.nps
    : (sv.sources || []).filter((s) => s.kind === "NP").map((s) => ({
      card: s.card, name: s.name || "", rank: "", type: "", detail: "",
    }));
  const npCards = nps.map((np) => {
    const ci = CARD_INFO[np.card];
    const kindHtml = `<span class="src-kind np ${ci ? ci.cls : ""}">宝具${ci ? " · " + ci.zh : ""}</span>`;
    const meta = [np.rank, np.type].filter(Boolean).join(" · ");
    return detailCardHtml(kindHtml, np.name || "", meta, np.detail || "", findSourceFx(sv, "NP", np.name || "", np.card), true);
  }).join("") || '<div class="empty-src">暂无宝具数据。</div>';

  const isOwned = !!(SERVER_OWNED[state.server] && SERVER_OWNED[state.server].has(sv.id));
  const bond = isOwned ? bondOf(state.server, sv.id) : null;
  const bondLine = bond ? `<p class="detail-bond" id="drawerBondLine">${esc(bondTitle(bond))}</p>` : "";
  return `
    <div class="detail-hero">
      ${graph}
      <div class="detail-head">
        <h2>${esc(sv.name)}</h2>
        <p class="detail-sub">#${sv.no} · ${esc(CLASS_ZH[sv.cls] || sv.cls)} · ${sv.r}★</p>
        <div class="detail-badges">${badges}</div>
        <p class="detail-stats">ATK ${esc(sv.atk)} / HP ${esc(sv.hp)}</p>
        ${bondLine}
        <button type="button" class="own-toggle${isOwned ? " owned" : ""}" id="drawerOwnedBtn" data-own-toggle="${sv.no}" aria-pressed="${isOwned}">${isOwned ? "✓ 已拥有（点击取消）" : "+ 标记为我的角色"}</button>
      </div>
    </div>
    <div class="dim-cards">${dimCards}</div>
    ${customNote}
    <section class="detail-sec">
      <h3>角色特性 <small>点击标签可筛选</small></h3>
      <div class="chips">${traitChips}</div>
    </section>
    <section class="detail-sec">
      <h3>技能 <small>技能1 / 技能2 / 技能3 · 最新强化版 Lv10</small></h3>
      ${skillCards}
    </section>
    <section class="detail-sec">
      <h3>宝具 <small>NP1 数值 · 色卡与完整效果</small></h3>
      ${npCards}
    </section>`;
}

function syncBodyLock() {
  const drawerOpen = !!(qs("#drawer") && qs("#drawer").classList.contains("open"));
  const modalOpen = ["#rulesModal", "#updateModal", "#accountModal", "#ownedPickerModal"].some((sel) => {
    const el = qs(sel);
    return !!el && !el.hidden;
  });
  document.body.classList.toggle("no-scroll", drawerOpen || modalOpen);
}

function openDrawer(no) {
  const sv = VIEW.servants.find((s) => s.no === no);
  if (!sv) return;
  const body = qs("#drawerBody");
  body.innerHTML = detailHtml(sv);
  body.scrollTop = 0;
  qs("#drawer").classList.add("open");
  qs("#drawer").setAttribute("aria-hidden", "false");
  qs("#drawerMask").hidden = false;
  syncBodyLock();
}

function closeDrawer() {
  qs("#drawer").classList.remove("open");
  qs("#drawer").setAttribute("aria-hidden", "true");
  qs("#drawerMask").hidden = true;
  syncBodyLock();
}

function closeRules() {
  qs("#rulesModal").hidden = true;
  syncBodyLock();
}

function buildFilterControls() {
  clearRowCache();
  TRAIT_COUNTS = {};
  // 宝具色卡：红 / 蓝 / 绿
  qs("#cardChips").innerHTML = [2, 1, 3].map((c) => {
    const ci = CARD_INFO[c];
    return `<button type="button" class="chip card-chip ${ci.cls}" data-card="${c}">${ci.zh} <small>${ci.en}</small></button>`;
  }).join("");

  // 星级
  const rarities = Array.from(new Set(VIEW.servants.map((s) => s.r))).sort((a, b) => b - a);
  qs("#rarityChips").innerHTML = rarities.map((r) => (
    `<button type="button" class="chip rarity-chip" data-rarity="${r}">${r}★</button>`
  )).join("");

  // 属性 / 性别 / 阵营
  const attrOrder = ["human", "earth", "sky", "star", "beast"];
  qs("#attrChips").innerHTML = attrOrder.filter((a) => VIEW.servants.some((s) => s.attr === a)).map((a) => (
    `<button type="button" class="chip" data-attr="${a}">${ATTR_ZH[a]}</button>`
  )).join("");
  qs("#genderChips").innerHTML = ["male", "female", "unknown"].map((g) => (
    `<button type="button" class="chip" data-gender="${g}">${GENDER_ZH[g]}</button>`
  )).join("");
  qs("#align1Chips").innerHTML = ["lawful", "chaotic", "neutral", "other"].map((a) => (
    `<button type="button" class="chip" data-align1="${a}">${ALIGN1_ZH[a]}</button>`
  )).join("");
  qs("#align2Chips").innerHTML = ["good", "evil", "balanced", "other"].map((a) => (
    `<button type="button" class="chip" data-align2="${a}">${ALIGN2_ZH[a]}</button>`
  )).join("");

  // 职阶
  const classCounts = {};
  VIEW.servants.forEach((s) => { classCounts[s.cls] = (classCounts[s.cls] || 0) + 1; });
  const classKeys = CLASS_ORDER.filter((c) => classCounts[c]).concat(
    Object.keys(classCounts).filter((c) => !CLASS_ORDER.includes(c))
  );
  qs("#classChips").innerHTML = classKeys.map((c) => (
    `<button type="button" class="chip" data-cls="${esc(c)}">${esc(CLASS_ZH[c] || c)}<small>${classCounts[c]}</small></button>`
  )).join("");

  // 角色特性（分组）
  const byGroup = {};
  VIEW.servants.forEach((s) => s.traits.forEach((t) => { TRAIT_COUNTS[t] = (TRAIT_COUNTS[t] || 0) + 1; }));
  Object.keys(VIEW.traits).forEach((raw) => {
    const [zh, group] = VIEW.traits[raw];
    if (!byGroup[group]) byGroup[group] = [];
    byGroup[group].push({ raw, zh, count: TRAIT_COUNTS[raw] || 0 });
  });
  const groups = TRAIT_GROUP_ORDER.filter((g) => byGroup[g]).concat(
    Object.keys(byGroup).filter((g) => !TRAIT_GROUP_ORDER.includes(g))
  );
  qs("#traitGroups").innerHTML = groups.map((g) => {
    const items = byGroup[g].sort((a, b) => b.count - a.count || a.zh.localeCompare(b.zh, "zh"));
    return `<div class="trait-group" data-group="${esc(g)}">
      <h4>${esc(g)}</h4>
      <div class="chips">${items.map((it) => (
        `<button type="button" class="chip trait-chip small" data-trait="${esc(it.raw)}" data-zh="${esc(it.zh)}">${esc(it.zh)}<small>${it.count}</small></button>`
      )).join("")}</div>
    </div>`;
  }).join("");

  // 效果包含（只展示数据中实际存在的效果键）
  HAS_SET = new Set();
  VIEW.servants.forEach((s) => s.has.forEach((k) => HAS_SET.add(k)));
  EFFECT_LABEL = {};
  EFFECT_FILTERS.forEach(([k, label]) => { EFFECT_LABEL[k] = label; });
  qs("#effectChips").innerHTML = EFFECT_FILTERS.filter(([k]) => HAS_SET.has(k)).map(([k, label]) => (
    `<button type="button" class="chip small" data-effect="${esc(k)}">${esc(label)}</button>`
  )).join("");

  // 维度下限
  qs("#minInputs").innerHTML = DIM_KEYS.map((d) => (
    `<label class="min-item"><span class="dim-dot ${d}"></span><span class="min-name" data-min-label="${d}">${DIM_INFO[d].zh}</span> ≥
       <input type="number" min="0" step="10" inputmode="numeric" data-dim="${d}" placeholder="不限" aria-label="${DIM_INFO[d].zh}下限">
     </label>`
  )).join("");

  // 维度榜单标签
  qs("#dimTabs").innerHTML = DIM_KEYS.map((d) => (
    `<button type="button" class="dim-tab" data-dim="${d}"><span class="dim-dot ${d}"></span>${DIM_INFO[d].zh}榜</button>`
  )).join("") + `<button type="button" class="dim-tab custom" data-dim="custom" id="dimCustomTab" hidden><span class="dim-dot custom"></span>自选榜</button>`;

  // 增伤口径：只展示当前数据里实际有分数的分项（暴击率目前双服数据均无分数，自动隐藏）
  const partHasData = (p) => VIEW.servants.some((sv) => (sv.sources || []).some((src) => (
    (src.fx || []).some((e) => e.cat !== "tag" && e.k === p.k && (e.pts || 0) > 0)
  )));
  // 魔放色卡子选项：色卡匹配规则与 partMatches 保持一致（all / 多色合并均对对应色卡生效）
  const colorsOfFx = (e) => (Array.isArray(e.colors) && e.colors.length ? e.colors : [e.color || "all"]);
  const colorHasData = (c) => VIEW.servants.some((sv) => (sv.sources || []).some((src) => (
    (src.fx || []).some((e) => {
      if (e.cat === "tag" || e.k !== "card_up" || (e.pts || 0) <= 0) return false;
      const cs = colorsOfFx(e);
      if (c.color === "extra") return cs.includes("extra");
      return cs.includes(c.color) || cs.includes("all");
    })
  )));
  const cardOptions = ['<option value="">魔放</option>'];
  if (partHasData({ k: "card_up" })) {
    cardOptions.push('<option value="card_up">全部魔放</option>');
  }
  for (const c of CARD_COLOR_PARTS) {
    if (colorHasData(c)) {
      cardOptions.push(`<option value="${esc(c.k)}">${esc(c.zh)}</option>`);
    }
  }

  // 特攻对象：按当前服数据中的特攻对象动态生成，按出现次数排序
  const targetCounts = {};
  VIEW.servants.forEach((sv) => (sv.sources || []).forEach((src) => (src.fx || []).forEach((e) => {
    if (e.cat !== "tag" && e.k === "special_dmg" && (e.pts || 0) > 0) {
      const t = e.target || "通用";
      targetCounts[t] = (targetCounts[t] || 0) + 1;
    }
  })));
  const targets = Object.keys(targetCounts).sort((a, b) => (
    targetCounts[b] - targetCounts[a] || a.localeCompare(b, "zh")
  ));
  const spOptions = ['<option value="">特攻威力</option>'];
  if (partHasData({ k: "special_dmg" })) {
    spOptions.push('<option value="special_dmg">全部特攻</option>');
  }
  for (const t of targets) {
    spOptions.push(`<option value="special:${esc(t)}">${esc(t)}（${targetCounts[t]}）</option>`);
  }

  // 魔放 / 特攻威力 / 降耐性均使用原生下拉（组内单选，不同分组可同时选中）
  const partChipHtml = SCORE_PARTS.filter(partHasData).filter((p) => p.k !== "res_down").map((p) => {
    if (p.k === "card_up") {
      return '<select id="cardUpSelect" class="chip-select part-select" data-part-select="card_up" aria-label="魔放口径" title="选择魔放口径（仅自选榜计分）"></select>';
    }
    if (p.k === "special_dmg") {
      return '<select id="specialDmgSelect" class="chip-select part-select" data-part-select="special_dmg" aria-label="特攻威力口径（特攻对象）" title="选择特攻威力口径（仅自选榜计分）"></select>';
    }
    return `<button type="button" class="chip small part-chip" data-part="${esc(p.k)}" title="按「${esc(p.zh)}」计入自选合计">${esc(p.zh)}</button>`;
  }).join("");
  qs("#partChips").innerHTML = partChipHtml +
    '<select id="resDownSelect" class="chip-select part-select" data-part-select="res_down" aria-label="降耐性（色卡耐性下降）" title="选择色卡耐性下降口径（仅自选榜计分）"></select>';

  const resColorHasData = (c) => VIEW.servants.some((sv) => (sv.sources || []).some((src) => (
    (src.fx || []).some((e) => {
      if (e.cat === "tag" || e.k !== "res_down" || (e.pts || 0) <= 0) return false;
      const cs = colorsOfFx(e);
      return cs.includes(c.color) || cs.includes("all");
    })
  )));
  const resOptions = ['<option value="">降耐性</option>'];
  if (partHasData({ k: "res_down" })) {
    resOptions.push('<option value="res_down">全部耐性</option>');
  }
  for (const c of RES_COLOR_PARTS) {
    if (resColorHasData(c)) {
      resOptions.push(`<option value="${esc(c.k)}">${esc(c.zh)}</option>`);
    }
  }
  const fillPartSelect = (selId, options) => {
    const sel = qs(selId);
    if (!sel) return;
    sel.innerHTML = options.join("");
    sel.disabled = options.length === 1;
  };
  fillPartSelect("#cardUpSelect", cardOptions);
  fillPartSelect("#specialDmgSelect", spOptions);
  fillPartSelect("#resDownSelect", resOptions);
}

/* ---------- server switch / cache / in-page update ---------- */

function formatDate(d) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function fmtTime(iso) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso || "";
  const p2 = (v) => String(v).padStart(2, "0");
  return `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())} ${p2(d.getHours())}:${p2(d.getMinutes())}`;
}

function storageGet(key) {
  try {
    if (typeof localStorage === "undefined") return null;
    return localStorage.getItem(key);
  } catch (e) { return null; }
}

function storageSet(key, val) {
  try {
    if (typeof localStorage === "undefined") return false;
    localStorage.setItem(key, val);
    return true;
  } catch (e) { return false; }
}

function storageRemove(key) {
  try {
    if (typeof localStorage !== "undefined") localStorage.removeItem(key);
  } catch (e) { /* ignore */ }
}

/* ---------- owned servants storage / UI helpers ---------- */

function ownedStorageKey(server) { return OWNED_PREFIX + server; }

function readOwned(server) {
  const raw = storageGet(ownedStorageKey(server));
  if (!raw) return null;
  try {
    const rec = JSON.parse(raw);
    if (!rec || typeof rec !== "object") return null;
    const ids = Array.isArray(rec.ids)
      ? rec.ids.map(toIntId).filter((x) => x !== null)
      : [];
    const idSet = new Set(ids);
    const bonds = new Map();
    if (rec.bonds && typeof rec.bonds === "object") {
      for (const k of Object.keys(rec.bonds)) {
        const id = toIntId(k);
        if (id === null || !idSet.has(id)) continue;
        const rawBond = rec.bonds[k];
        const nb = Array.isArray(rawBond)
          ? normBond(rawBond[0], rawBond[1], rawBond[2])
          : (rawBond && typeof rawBond === "object"
            ? normBond(rawBond.lv, rawBond.pts, rawBond.ex !== undefined ? rawBond.ex : rawBond.exceed)
            : null);
        if (nb) bonds.set(id, nb);
      }
    }
    return {
      ids: Array.from(idSet),
      updatedAt: typeof rec.updatedAt === "string" ? rec.updatedAt : null,
      source: typeof rec.source === "string" ? rec.source : "",
      bonds,
    };
  } catch (e) { return null; }
}

function writeOwned(server) {
  const set = SERVER_OWNED[server] || new Set();
  const meta = OWNED_META[server] || {};
  const bondMap = SERVER_BONDS[server] || new Map();
  const bonds = {};
  for (const id of Array.from(set).sort((a, b) => a - b)) {
    const b = bondMap.get(id);
    if (b) bonds[String(id)] = { lv: b.lv, pts: b.pts, ex: b.ex || 0 };
  }
  const rec = {
    ids: Array.from(set).sort((a, b) => a - b),
    updatedAt: meta.updatedAt || null,
    source: meta.source || "",
    bonds,
  };
  return storageSet(ownedStorageKey(server), JSON.stringify(rec));
}

function removeOwned(server) {
  storageRemove(ownedStorageKey(server));
}

function loadOwnedState() {
  SERVER_OWNED = { cn: new Set(), jp: new Set() };
  SERVER_BONDS = { cn: new Map(), jp: new Map() };
  OWNED_META = { cn: { updatedAt: null, source: "" }, jp: { updatedAt: null, source: "" } };
  for (const key of SERVER_ORDER) {
    const rec = readOwned(key);
    if (!rec) continue;
    SERVER_OWNED[key] = new Set(rec.ids);
    SERVER_BONDS[key] = new Map(rec.bonds);
    OWNED_META[key] = { updatedAt: rec.updatedAt, source: rec.source };
  }
}

function bondOf(server, id) {
  const m = SERVER_BONDS[server];
  return (m && m.get(id)) || null;
}

function fmtThousands(n) {
  const x = Math.max(0, Math.floor(Number(n) || 0));
  return String(x).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
}

function bondTitle(b) {
  if (!b) return "";
  const parts = [];
  if (b.lv) parts.push(`羁绊等级 ${b.lv}`);
  if (b.pts) parts.push(`羁绊值 ${fmtThousands(b.pts)}`);
  return parts.join(" · ");
}

function bondBadgeText(b) {
  if (!b) return "";
  if (b.lv) return `羁绊${b.lv}`;
  return `羁绊值${fmtThousands(b.pts)}`;
}

/** 统一增减拥有状态：取消拥有时同步移除该从者的羁绊记录 */
function setOwnedId(server, id, want) {
  const set = SERVER_OWNED[server];
  const bonds = SERVER_BONDS[server];
  if (want) {
    if (set) set.add(id);
  } else {
    if (set) set.delete(id);
    if (bonds) bonds.delete(id);
  }
}

function ownedMatchedCount(server) {
  const data = SERVER_DATA && SERVER_DATA[server];
  const set = SERVER_OWNED[server];
  if (!data || !set) return 0;
  let n = 0;
  for (const sv of data.servants) {
    if (set.has(sv.id)) n += 1;
  }
  return n;
}

function updateOwnedCountsUI() {
  if (!VIEW) return;
  const server = state.server;
  const total = VIEW.servants.length;
  const yes = ownedMatchedCount(server);
  const no = total - yes;
  const setText = (sel, value) => {
    const el = qs(sel);
    if (el) el.textContent = String(value);
  };
  setText("#ownedAllCount", total);
  setText("#ownedYesCount", yes);
  setText("#ownedNoCount", no);
  const badge = qs("#ownedBadge");
  if (badge) {
    badge.textContent = String(yes);
    badge.classList.toggle("has-owned", yes > 0);
  }
  const hint = qs("#ownedHint");
  if (hint) {
    hint.hidden = false;
    hint.textContent = yes > 0 ? `已标记 ${yes} / ${total} 位` : "点行内星标可快速标记";
  }
}

function syncDrawerOwnedUI(no, isOwned) {
  const btn = qs("#drawerOwnedBtn");
  if (!btn || Number(btn.dataset.ownToggle) !== no) return;
  btn.classList.toggle("owned", isOwned);
  btn.setAttribute("aria-pressed", String(isOwned));
  btn.textContent = isOwned ? "✓ 已拥有（点击取消）" : "+ 标记为我的角色";
  const line = qs("#drawerBondLine");
  if (line) {
    const sv = VIEW && VIEW.servants.find((s) => s.no === no);
    const b = isOwned && sv ? bondOf(state.server, sv.id) : null;
    if (b) {
      line.textContent = bondTitle(b);
      line.hidden = false;
    } else {
      line.hidden = true;
    }
  }
}

function markOwnedChanged() {
  OWNED_META[state.server] = { updatedAt: new Date().toISOString(), source: "手动勾选" };
  writeOwned(state.server);
  render();
  updateOwnedCountsUI();
  if (!qs("#accountModal").hidden) renderAccountInfo();
}

function toggleOwnedByNo(no) {
  const sv = VIEW.servants.find((s) => s.no === no);
  if (!sv) return;
  const set = SERVER_OWNED[state.server];
  const nowOwned = !set.has(sv.id);
  setOwnedId(state.server, sv.id, nowOwned);
  markOwnedChanged();
  syncDrawerOwnedUI(no, nowOwned);
  if (!qs("#ownedPickerModal").hidden) renderOwnedPicker();
}

/* ---------- manual owned picker modal ---------- */

function ownedPickItemHtml(sv, owned) {
  const isOwned = !!(owned && owned.has(sv.id));
  const cards = (sv.cards || []).map((c) => (CARD_INFO[c] ? CARD_INFO[c].short : "")).filter(Boolean).join("/");
  const b = isOwned ? bondOf(state.server, sv.id) : null;
  const bondTxt = b ? ` · ${bondBadgeText(b)}` : "";
  const meta = `#${sv.no} · ${CLASS_ZH[sv.cls] || sv.cls} · ${sv.r}★${cards ? " · " + cards : ""}${bondTxt}`;
  const tip = b ? `${meta}（${bondTitle(b)}）` : meta;
  return `<li><label class="owned-pick-item${isOwned ? " checked" : ""}" title="${esc(tip)}">
    <input type="checkbox" data-owned-pick="${sv.no}" ${isOwned ? "checked" : ""}>
    <span class="owned-pick-text"><span class="owned-pick-name">${esc(sv.name)}</span><span class="owned-pick-meta">${esc(meta)}</span></span>
  </label></li>`;
}

function updateOwnedPickerMeta(rows) {
  const modal = qs("#ownedPickerModal");
  if (!modal || modal.hidden || !VIEW) return;
  const server = state.server;
  const owned = SERVER_OWNED[server] || new Set();
  const total = VIEW.servants.length;
  const yes = ownedMatchedCount(server);
  const visibleRows = rows || filterOwnedPicker(VIEW.servants, owned, ownedPickerState.q, ownedPickerState.filter);
  const info = qs("#ownedPickerInfo");
  if (info) {
    const bm = SERVER_BONDS[server];
    let bondYes = 0;
    if (bm) for (const sv of VIEW.servants) if (owned.has(sv.id) && bm.has(sv.id)) bondYes += 1;
    info.innerHTML = `当前服务器：<b>${esc(SERVER_LABEL[server] || server)}</b> · 已勾选 <b>${yes}</b> / ${total} 名从者${bondYes ? ` · 含羁绊记录 <b>${bondYes}</b> 名` : ""}`;
  }
  qsa("#ownedPickerFilter .chip").forEach((el) => {
    el.classList.toggle("active", el.dataset.pickFilter === ownedPickerState.filter);
  });
  const hint = qs("#ownedPickerVisibleHint");
  if (hint) {
    const ownedInRows = visibleRows.reduce((n, sv) => n + (owned.has(sv.id) ? 1 : 0), 0);
    hint.textContent = `当前列表 ${visibleRows.length} 名（已勾选 ${ownedInRows} 名）`;
  }
  const pickBtn = qs("#btnOwnedPickVisible");
  const unpickBtn = qs("#btnOwnedUnpickVisible");
  if (pickBtn) pickBtn.disabled = !visibleRows.some((sv) => !owned.has(sv.id));
  if (unpickBtn) unpickBtn.disabled = !visibleRows.some((sv) => owned.has(sv.id));
}

function renderOwnedPicker(opts) {
  const modal = qs("#ownedPickerModal");
  if (!modal || modal.hidden || !VIEW) return;
  const owned = SERVER_OWNED[state.server] || new Set();
  const rows = filterOwnedPicker(VIEW.servants, owned, ownedPickerState.q, ownedPickerState.filter);
  const list = qs("#ownedPickerList");
  if (list) {
    const prevTop = list.scrollTop;
    list.innerHTML = rows.length
      ? rows.map((sv) => ownedPickItemHtml(sv, owned)).join("")
      : '<li class="owned-picker-empty">没有符合条件的从者，换个关键词或切换勾选状态试试。</li>';
    list.scrollTop = (opts && opts.resetScroll) ? 0 : prevTop;
  }
  updateOwnedPickerMeta(rows);
}

function openOwnedPicker() {
  if (!VIEW) return;
  ownedPickerState = { q: "", filter: "all" };
  const search = qs("#ownedPickerSearch");
  if (search) search.value = "";
  const modal = qs("#ownedPickerModal");
  if (!modal) return;
  modal.hidden = false;
  syncBodyLock();
  renderOwnedPicker({ resetScroll: true });
  if (search) {
    try { search.focus(); } catch (e) { /* ignore */ }
  }
}

function closeOwnedPicker() {
  const modal = qs("#ownedPickerModal");
  if (modal) modal.hidden = true;
  renderAccountInfo();
  syncBodyLock();
}

function handleOwnedPickToggle(input) {
  if (!VIEW) return;
  const sv = VIEW.servants.find((s) => s.no === Number(input.dataset.ownedPick));
  if (!sv) return;
  const want = !!input.checked;
  setOwnedId(state.server, sv.id, want);
  markOwnedChanged();
  const stillVisible = ownedPickerState.filter === "all"
    || (ownedPickerState.filter === "owned" && want)
    || (ownedPickerState.filter === "unowned" && !want);
  if (!stillVisible) {
    renderOwnedPicker();
    return;
  }
  const label = input.closest(".owned-pick-item");
  if (label) label.classList.toggle("checked", want);
  const owned = SERVER_OWNED[state.server] || new Set();
  updateOwnedPickerMeta(filterOwnedPicker(VIEW.servants, owned, ownedPickerState.q, ownedPickerState.filter));
}

function setOwnedForPickerRows(wantOwned) {
  if (!VIEW) return;
  const owned = SERVER_OWNED[state.server];
  const rows = filterOwnedPicker(VIEW.servants, owned, ownedPickerState.q, ownedPickerState.filter);
  let changed = 0;
  for (const sv of rows) {
    const isOwned = owned.has(sv.id);
    if (wantOwned && !isOwned) { setOwnedId(state.server, sv.id, true); changed += 1; }
    else if (!wantOwned && isOwned) { setOwnedId(state.server, sv.id, false); changed += 1; }
  }
  if (!changed) return;
  markOwnedChanged();
  renderOwnedPicker();
}

function cacheKey(server) { return STORAGE_PREFIX + server; }

function isValidPayload(payload, server) {
  return !!(
    payload && typeof payload === "object" &&
    payload.meta && typeof payload.meta === "object" &&
    Array.isArray(payload.servants) && payload.servants.length > 0 &&
    payload.traits && typeof payload.traits === "object" &&
    (payload.meta.server === undefined || payload.meta.server === server)
  );
}

function readCache(server) {
  const raw = storageGet(cacheKey(server));
  if (!raw) return null;
  try {
    const rec = JSON.parse(raw);
    if (!rec || !isValidPayload(rec.payload, server)) return null;
    return rec;
  } catch (e) { return null; }
}

function writeCache(server, payload) {
  const rec = { savedAt: new Date().toISOString(), payload };
  return storageSet(cacheKey(server), JSON.stringify(rec)) ? rec : null;
}

function updateMetaUI() {
  const meta = VIEW.meta;
  const label = SERVER_LABEL[state.server] || state.server;
  const cachedAt = SERVER_META[state.server] ? SERVER_META[state.server].cachedAt : null;
  const cacheNote = cachedAt ? ` · 浏览器缓存 ${fmtTime(cachedAt)}` : "";
  const fullText = `${label} · ${meta.dex} 名从者 · 数据日期 ${meta.date} · ${meta.source}${cacheNote}`;
  const metaEl = qs("#metaLine");
  if (metaEl) {
    metaEl.textContent = fullText;
    // 副标题超长（如带浏览器缓存时间）会被省略号截断：完整文本同步到 title，鼠标悬停即可看全
    metaEl.title = fullText;
  }
  qs("#footServer").textContent = label;
  qs("#footCount").textContent = meta.dex;
  qs("#footDate").textContent = meta.date;
  document.title = `FGO 辅助从者排行 · ${label}数据`;
}

function resetTraitSearchBox() {
  const ts = qs("#traitSearch");
  if (ts) ts.value = "";
  qsa("#traitGroups .trait-chip, #traitGroups .trait-group").forEach((el) => el.classList.remove("hide"));
}

function applyServerData() {
  const prevDim = state.dim;
  const keepDim = prevDim === "custom" ? (state.baseDim || "atk") : prevDim;
  const keep = {
    q: state.q,
    ownedFilter: state.ownedFilter,
    includeNP: state.includeNP,
    hideZero: !!state.hideZero,
    hideMaxBond: !!state.hideMaxBond,
  };
  const server = state.server;
  VIEW = SERVER_DATA[server];
  resetTraitSearchBox();
  clearRowCache();
  state = makeDefaultState();
  state.dim = keepDim;
  state.baseDim = keepDim;
  state.server = server;
  state.q = keep.q;
  state.ownedFilter = keep.ownedFilter;
  state.includeNP = keep.includeNP;
  state.hideZero = keep.hideZero;
  state.hideMaxBond = keep.hideMaxBond;
  buildFilterControls();
  qsa("#serverSwitch button").forEach((b) => b.classList.toggle("active", b.dataset.server === server));
  syncUI();
  render();
  updateOwnedCountsUI();
  updateMetaUI();
}

const UI_PREF_KEY = "fgo-ui:v1";
const PRESET_STORE_KEY = "fgo-filter-presets:v1";

function readUiPrefs() {
  try {
    const raw = storageGet(UI_PREF_KEY);
    if (!raw) return null;
    const obj = JSON.parse(raw);
    return obj && typeof obj === "object" ? obj : null;
  } catch (e) { return null; }
}

function writeUiPrefs(extra) {
  const panel = qs("#filterPanel");
  const prev = readUiPrefs() || {};
  const next = {
    hideZero: !!(state && state.hideZero),
    hideMaxBond: !!(state && state.hideMaxBond),
  };
  if (prev && typeof prev.filterCollapsed === "boolean") {
    next.filterCollapsed = prev.filterCollapsed;
  } else if (extra && typeof extra.filterCollapsed === "boolean") {
    next.filterCollapsed = extra.filterCollapsed;
  } else if (panel && panel.classList.contains("collapsed")) {
    next.filterCollapsed = true;
  }
  if (extra && typeof extra === "object") Object.assign(next, extra);
  storageSet(UI_PREF_KEY, JSON.stringify(next));
}

function setFilterCollapsed(collapsed) {
  const panel = qs("#filterPanel");
  const btn = qs("#btnToggleFilters");
  if (!panel) return;
  panel.classList.toggle("collapsed", !!collapsed);
  if (btn) {
    btn.setAttribute("aria-expanded", collapsed ? "false" : "true");
    btn.textContent = collapsed ? "展开查询条件 ▼" : "收起查询条件 ▲";
  }
}

function readUserPresets() {
  try {
    const raw = storageGet(PRESET_STORE_KEY);
    if (!raw) return [];
    const arr = JSON.parse(raw);
    if (!Array.isArray(arr)) return [];
    return arr.filter((x) => x && typeof x === "object" && typeof x.name === "string" && x.name && x.config && typeof x.config === "object")
      .map((x) => ({ id: String(x.id || x.name), name: x.name, config: x.config }));
  } catch (e) { return []; }
}

function writeUserPresets(list) {
  storageSet(PRESET_STORE_KEY, JSON.stringify(list));
}

function describePresetConfig(cfg) {
  try {
    const st = deserializeFilterConfig(cfg, VIEW);
    const dimLabel = st.dim === "custom" ? "自选榜" : `${DIM_INFO[st.dim].zh}榜`;
    const chips = buildActiveChips(st).map((c) => c.label).filter((l) => l !== "计入宝具");
    const head = chips.slice(0, 3).join(" · ");
    return `${dimLabel}${head ? " · " + head : ""}`;
  } catch (e) {
    return "自定义筛选";
  }
}

function setPresetStatus(text, isErr) {
  const el = qs("#presetStatus");
  if (!el) return;
  el.textContent = text || "";
  el.classList.toggle("err", !!isErr);
}

function renderPresetList() {
  const wrap = qs("#presetList");
  if (!wrap) return;
  const builtinHtml = `<h4>内置参考</h4>` + BUILTIN_PRESETS.map((p) => (
    `<div class="preset-item">
       <div class="preset-item-name" data-preset-builtin="${esc(p.key)}">${esc(p.name)}<span class="preset-item-sub">${esc(p.desc)}</span></div>
       <div class="preset-item-ops"><button type="button" class="link-btn" data-preset-builtin="${esc(p.key)}">应用</button></div>
     </div>`
  )).join("");
  const users = readUserPresets();
  const userHtml = `<h4>我的预设</h4>` + (users.length
    ? users.map((u) => (
      `<div class="preset-item">
         <div class="preset-item-name" data-preset-apply="${esc(u.id)}" title="点击应用该预设">${esc(u.name)}<span class="preset-item-sub">${esc(describePresetConfig(u.config))}</span></div>
         <div class="preset-item-ops">
           <button type="button" class="link-btn" data-preset-apply="${esc(u.id)}">应用</button>
           <button type="button" class="link-btn preset-del" data-preset-del="${esc(u.id)}" style="color:#d92d20">删除</button>
         </div>
       </div>`
    )).join("")
    : '<div class="preset-empty muted" style="padding:4px 8px 6px;font-size:11.5px">还没有自定义预设，调好筛选后在下方命名保存。</div>');
  wrap.innerHTML = builtinHtml + userHtml;
}

function openPresetPanel() {
  const panel = qs("#presetPanel");
  if (!panel) return;
  panel.hidden = false;
  const btn = qs("#presetBtn");
  if (btn) btn.setAttribute("aria-expanded", "true");
  setPresetStatus("", false);
  renderPresetList();
}

function closePresetPanel() {
  const panel = qs("#presetPanel");
  if (!panel || panel.hidden) return;
  panel.hidden = true;
  const btn = qs("#presetBtn");
  if (btn) btn.setAttribute("aria-expanded", "false");
}

function applyFilterConfig(cfg) {
  const server = state.server;
  const hideZero = !!state.hideZero;
  const hideMaxBond = !!state.hideMaxBond;
  const next = deserializeFilterConfig(cfg, VIEW);
  next.server = server;
  next.hideZero = hideZero;
  next.hideMaxBond = hideMaxBond;
  state = next;
  setFilterCollapsed(false);
  if (moreFilterCount(next) > 0) setFilterMoreOpen(true);
  resetTraitSearchBox();
  syncUI();
  render();
  updateOwnedCountsUI();
  closePresetPanel();
}

function saveCurrentPreset() {
  const input = qs("#presetNameInput");
  const name = input ? input.value.trim() : "";
  if (!name) {
    setPresetStatus("请输入预设名称后再保存", true);
    if (input) input.focus();
    return;
  }
  const users = readUserPresets();
  const cfg = serializeFilterConfig(state);
  const existing = users.find((u) => u.name === name);
  let msg;
  if (existing) {
    existing.config = cfg;
    msg = `已更新同名预设「${name}」`;
  } else {
    users.push({ id: `p${Date.now().toString(36)}${Math.floor(Math.random() * 1000)}`, name, config: cfg });
    msg = `已保存预设「${name}」`;
  }
  writeUserPresets(users);
  if (input) input.value = "";
  renderPresetList();
  setPresetStatus(msg, false);
}

function switchServer(key) {
  if (!SERVER_DATA || !SERVER_DATA[key] || key === state.server) return;
  state.server = key;
  storageSet(STORAGE_PREFIX + "server", key);
  applyServerData();
}

function renderUpdateInfo() {
  const server = state.server;
  const label = SERVER_LABEL[server] || server;
  const builtin = EMBEDDED.servers[server];
  const current = SERVER_DATA[server];
  const cachedAt = SERVER_META[server] ? SERVER_META[server].cachedAt : null;
  const rows = [
    ["当前服务器", label],
    ["内置数据", builtin ? `${builtin.meta.date} · ${builtin.meta.dex} 名从者` : "—"],
    ["当前生效数据", current ? `${current.meta.date} · ${current.meta.dex} 名从者` : "—"],
    ["浏览器缓存", cachedAt ? `${fmtTime(cachedAt)}${current ? ` · ${current.meta.dex} 名` : ""}` : "无"],
  ];
  qs("#updateInfo").innerHTML = rows.map(([k, v]) => (
    `<div class="kv"><span class="k">${esc(k)}</span><span class="v">${esc(v)}</span></div>`
  )).join("");
}

function setUpdateStatus(text, kind) {
  const el = qs("#updateStatus");
  el.textContent = text || "";
  el.className = "update-status" + (kind ? " " + kind : "");
}

function setUpdateProgress(pct, text) {
  const bar = qs("#updateBar");
  if (pct === null || pct === undefined) {
    bar.classList.add("indeterminate");
    bar.style.width = "";
  } else {
    bar.classList.remove("indeterminate");
    bar.style.width = `${Math.max(0, Math.min(100, pct))}%`;
  }
  qs("#updateStage").textContent = text || "";
}

function showUpdateProgress(show) {
  qs("#updateProgress").hidden = !show;
}

function hasCache(server) {
  return !!(SERVER_META && SERVER_META[server] && SERVER_META[server].cachedAt);
}

function refreshUpdateButtons() {
  const startBtn = qs("#btnStartUpdate");
  const cancelBtn = qs("#btnCancelUpdate");
  const restoreBtn = qs("#btnRestoreBuiltin");
  const closeBtn = qs("#updateClose");
  const running = updateRunning;
  startBtn.hidden = running;
  startBtn.disabled = running;
  startBtn.textContent = hasCache(state.server) ? "重新更新" : "开始更新";
  cancelBtn.hidden = !running;
  restoreBtn.hidden = running || !hasCache(state.server);
  if (closeBtn) closeBtn.disabled = running;
}

function openUpdateModal() {
  if (updateRunning) return;
  renderUpdateInfo();
  setUpdateStatus("", "");
  showUpdateProgress(false);
  setUpdateProgress(0, "");
  refreshUpdateButtons();
  qs("#updateModal").hidden = false;
  syncBodyLock();
}

function closeUpdateModal() {
  if (updateRunning) return;
  qs("#updateModal").hidden = true;
  syncBodyLock();
}

function restoreBuiltin() {
  if (updateRunning) return;
  const server = state.server;
  storageRemove(cacheKey(server));
  SERVER_DATA[server] = EMBEDDED.servers[server];
  SERVER_META[server] = { cachedAt: null };
  applyServerData();
  renderUpdateInfo();
  setUpdateStatus("已恢复为页面内置数据。", "ok");
  showUpdateProgress(false);
  setUpdateProgress(0, "");
  refreshUpdateButtons();
}

/* ---------- account import modal ---------- */

function setAccountStatus(text, kind) {
  const el = qs("#accountStatus");
  if (!el) return;
  el.textContent = text || "";
  el.className = "update-status" + (kind ? " " + kind : "");
}

function renderAccountInfo() {
  const el = qs("#accountInfo");
  if (!el) return;
  const server = state.server;
  const label = SERVER_LABEL[server] || server;
  const total = VIEW ? VIEW.servants.length : 0;
  const yes = ownedMatchedCount(server);
  const meta = OWNED_META[server] || {};
  const when = meta.updatedAt ? fmtTime(meta.updatedAt) : "未记录";
  const src = meta.source ? ` · ${meta.source}` : "";
  const rows = [
    ["当前服务器", label],
    ["已拥有", `${yes} / ${total} 名从者`],
  ];
  let bondYes = 0;
  const bmap = SERVER_BONDS[server];
  if (bmap && VIEW) {
    for (const sv of VIEW.servants) {
      if (SERVER_OWNED[server] && SERVER_OWNED[server].has(sv.id) && bmap.has(sv.id)) bondYes += 1;
    }
  }
  if (bondYes > 0) rows.push(["羁绊数据", `${bondYes} / ${yes} 名从者有羁绊记录`]);
  else if (yes > 0) rows.push(["羁绊数据", "暂无（手动勾选 / ID 列表不含羁绊；导入 Chaldea 用户数据或登录抓包可显示）"]);
  rows.push(["最近更新", `${when}${src}`]);
  el.innerHTML = rows.map(([k, v]) => (
    `<div class="kv"><span class="k">${esc(k)}</span><span class="v">${esc(v)}</span></div>`
  )).join("");
}

function clearAccountPreview() {
  pendingImport = null;
  const pv = qs("#accountPreview");
  if (pv) {
    pv.hidden = true;
    pv.innerHTML = "";
  }
}

function openAccountModal() {
  clearAccountPreview();
  setAccountStatus("", "");
  const ta = qs("#accountText");
  if (ta) ta.value = "";
  const file = qs("#accountFile");
  if (file) file.value = "";
  const drop = qs("#accountDrop");
  if (drop) drop.classList.remove("drag");
  const modal = qs("#accountModal .modal");
  if (modal) modal.scrollTop = 0;
  renderAccountInfo();
  qs("#accountModal").hidden = false;
  syncBodyLock();
}

function closeAccountModal() {
  qs("#accountModal").hidden = true;
  const drop = qs("#accountDrop");
  if (drop) drop.classList.remove("drag");
  syncBodyLock();
}

function planAccountImport(parsed) {
  const target = parsed.server && SERVER_DATA[parsed.server] ? parsed.server : state.server;
  const res = resolveAccountImport(parsed, SERVER_DATA[target].servants);
  const bonds = res.bonds || {};
  return { parsed, target, matched: res.matched, unmatched: res.unmatched, bonds, bondCount: Object.keys(bonds).length };
}

function renderAccountPreview(plan, originLabel) {
  const pv = qs("#accountPreview");
  if (!pv) return;
  const targetLabel = SERVER_LABEL[plan.target] || plan.target;
  const serverNote = plan.parsed.server
    ? (SERVER_LABEL[plan.parsed.server] || plan.parsed.server)
    : `未识别（按当前服务器${targetLabel}匹配）`;
  const rows = [
    ["识别来源", plan.parsed.sourceLabel + (originLabel ? `（${originLabel}）` : "")],
    ["识别服务器", serverNote],
    ["识别到从者", `${plan.parsed.total} 名`],
    [`${targetLabel}可匹配`, `${plan.matched.length} 名${plan.unmatched ? `（${plan.unmatched} 名不在当前数据中，将忽略）` : ""}`],
  ];
  if (plan.bondCount) rows.push(["含羁绊数据", `${plan.bondCount} 名（导入后显示羁绊等级 / 羁绊值）`]);
  if (plan.parsed.detail) rows.push(["备注", plan.parsed.detail]);
  const otherServer = !!(plan.parsed.server && plan.parsed.server !== state.server);
  const title = !plan.matched.length
    ? "没有匹配到当前数据中的从者"
    : (otherServer ? `识别为${targetLabel}玩家账号，应用后会切换到${targetLabel}` : "解析成功，请确认导入方式");
  pv.innerHTML = `
    <div class="account-preview-title${otherServer || !plan.matched.length ? " warn" : ""}">${esc(title)}</div>
    <div class="update-info">${rows.map(([k, v]) => (
      `<div class="kv"><span class="k">${esc(k)}</span><span class="v">${esc(v)}</span></div>`
    )).join("")}</div>
    <div class="account-preview-actions">
      <button type="button" class="primary-btn" data-apply-mode="overwrite"${plan.matched.length ? "" : " disabled"}>覆盖为我的角色</button>
      <button type="button" class="secondary-btn" data-apply-mode="merge"${plan.matched.length ? "" : " disabled"}>合并到现有勾选</button>
    </div>`;
  pv.hidden = false;
}

async function handleAccountText(text, originLabel) {
  clearAccountPreview();
  if (!String(text || "").trim()) {
    setAccountStatus("没有可解析的内容：请选择文件，或把账号数据粘贴到文本框后重试。", "err");
    return;
  }
  setAccountStatus("正在解析…", "");
  await nextPaint();
  let parsed;
  try {
    parsed = parseAccountText(text);
  } catch (err) {
    setAccountStatus(`解析失败：${err && err.message ? err.message : String(err)}`, "err");
    return;
  }
  const plan = planAccountImport(parsed);
  pendingImport = plan;
  renderAccountPreview(plan, originLabel || "");
  const bondNote = plan.bondCount ? `，其中 ${plan.bondCount} 名含羁绊数据` : "";
  if (!plan.matched.length) {
    setAccountStatus(
      `识别到 ${parsed.total} 名从者，但没有匹配到${SERVER_LABEL[plan.target] || plan.target}当前数据中的从者（可能是其他服务器或新从者）。请检查文件或切换服务器后重试。`,
      "err"
    );
  } else if (plan.unmatched) {
    setAccountStatus(`识别成功：${plan.matched.length} 名可导入，${plan.unmatched} 名未在当前数据中找到（将忽略）${bondNote}。`, "ok");
  } else {
    setAccountStatus(`识别成功：共 ${plan.matched.length} 名从者，全部可匹配${bondNote}。`, "ok");
  }
}

function applyPendingAccount(mode) {
  if (!pendingImport || !pendingImport.matched.length) return;
  const plan = pendingImport;
  const server = plan.target;
  const label = SERVER_LABEL[server] || server;
  const nextSet = mode === "merge" ? new Set(SERVER_OWNED[server]) : new Set();
  const nextBonds = mode === "merge" ? new Map(SERVER_BONDS[server] || []) : new Map();
  for (const id of plan.matched) nextSet.add(id);
  for (const [idStr, rawBond] of Object.entries(plan.bonds || {})) {
    const id = toIntId(idStr);
    const nb = id !== null ? normBond(rawBond && rawBond.lv, rawBond && rawBond.pts, rawBond && rawBond.ex) : null;
    if (id !== null && nb && nextSet.has(id)) nextBonds.set(id, nb);
  }
  for (const id of Array.from(nextBonds.keys())) {
    if (!nextSet.has(id)) nextBonds.delete(id);
  }
  SERVER_OWNED[server] = nextSet;
  SERVER_BONDS[server] = nextBonds;
  OWNED_META[server] = {
    updatedAt: new Date().toISOString(),
    source: `${plan.parsed.sourceLabel}导入（${mode === "merge" ? "合并" : "覆盖"}）`,
  };
  writeOwned(server);
  const switched = server !== state.server;
  if (switched) switchServer(server);
  else {
    render();
    updateOwnedCountsUI();
  }
  clearAccountPreview();
  renderAccountInfo();
  if (!qs("#ownedPickerModal").hidden) renderOwnedPicker();
  setAccountStatus(
    `已${mode === "merge" ? "合并" : "覆盖"}导入 ${plan.matched.length} 名从者到${label}${plan.bondCount ? `（含 ${plan.bondCount} 名羁绊数据）` : ""}${plan.unmatched ? `（忽略 ${plan.unmatched} 名未匹配 ID）` : ""}${switched ? `，已切换到${label}` : ""}。`,
    "ok"
  );
}

function clearOwned() {
  const server = state.server;
  const label = SERVER_LABEL[server] || server;
  SERVER_OWNED[server] = new Set();
  SERVER_BONDS[server] = new Map();
  OWNED_META[server] = { updatedAt: null, source: "" };
  removeOwned(server);
  clearAccountPreview();
  render();
  updateOwnedCountsUI();
  renderAccountInfo();
  if (!qs("#ownedPickerModal").hidden) renderOwnedPicker();
  setAccountStatus(`已清空${label}的勾选。`, "ok");
}

async function handleAccountFile(file) {
  if (!file) return;
  clearAccountPreview();
  if (file.size > 80 * 1024 * 1024) {
    setAccountStatus("文件过大（超过 80 MB），请确认选择的是账号数据文件。", "err");
    return;
  }
  setAccountStatus(`正在读取文件 ${file.name}…`, "");
  let text;
  try {
    if (typeof file.text === "function") {
      text = await file.text();
    } else {
      text = await new Promise((resolve, reject) => {
        const fr = new FileReader();
        fr.onload = () => resolve(String(fr.result || ""));
        fr.onerror = () => reject(new Error("读取文件失败"));
        fr.readAsText(file);
      });
    }
  } catch (err) {
    setAccountStatus(`读取文件失败：${err && err.message ? err.message : String(err)}`, "err");
    return;
  }
  await handleAccountText(text, `文件：${file.name}`);
}

async function downloadText(url, signal, onProgress) {
  const resp = await fetch(url, { signal, cache: "no-store" });
  if (!resp.ok) throw new Error(`服务器返回 HTTP ${resp.status}`);
  const total = Number(resp.headers.get("content-length")) || 0;
  if (!resp.body || !resp.body.getReader) {
    const text = await resp.text();
    if (onProgress) onProgress(text.length, total || 0);
    return text;
  }
  const reader = resp.body.getReader();
  const chunks = [];
  let loaded = 0;
  let lastReport = -1;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    if (!value) continue;
    chunks.push(value);
    loaded += value.length;
    if (onProgress && (lastReport < 0 || loaded - lastReport >= 262144)) {
      lastReport = loaded;
      onProgress(loaded, total);
    }
  }
  if (onProgress) onProgress(loaded, total);
  const merged = new Uint8Array(loaded);
  let off = 0;
  for (const c of chunks) { merged.set(c, off); off += c.length; }
  return new TextDecoder("utf-8").decode(merged);
}

function nextPaint() {
  return new Promise((resolve) => setTimeout(resolve, 30));
}

async function startUpdate() {
  if (updateRunning) return;
  const server = state.server;
  const label = SERVER_LABEL[server] || server;
  const url = EXPORT_URLS[server];
  if (!url) { setUpdateStatus("不支持的服务器。", "err"); return; }
  updateRunning = true;
  updateAbort = new AbortController();
  refreshUpdateButtons();
  setUpdateStatus("", "");
  showUpdateProgress(true);
  setUpdateProgress(0, `正在连接 Atlas Academy（${label}）…`);
  try {
    if (typeof FgoDataBuilder === "undefined") throw new Error("页面缺少数据构建模块");
    const rawText = await downloadText(url, updateAbort.signal, (loaded, total) => {
      const mb = (loaded / 1048576).toFixed(1);
      if (total > 0 && loaded <= total) {
        const pct = Math.min(99, Math.round((loaded / total) * 100));
        setUpdateProgress(pct, `正在下载${label}数据… ${mb} / ${(total / 1048576).toFixed(1)} MB（${pct}%）`);
      } else {
        setUpdateProgress(null, `正在下载${label}数据… 已下载 ${mb} MB`);
      }
    });
    setUpdateProgress(100, "下载完成，正在解析并重新计算评分…");
    qs("#btnCancelUpdate").hidden = true;
    await nextPaint();
    let raw;
    try { raw = JSON.parse(rawText); } catch (e) { throw new Error("下载到的数据不是合法 JSON"); }
    if (!Array.isArray(raw)) throw new Error("下载到的数据格式异常");
    let nameMap = null;
    if (server === "jp") {
      const cnData = SERVER_DATA.cn || (EMBEDDED.servers && EMBEDDED.servers.cn);
      if (cnData && cnData.servants) {
        nameMap = {};
        for (const s of cnData.servants) nameMap[s.id] = s.name;
      }
    }
    const payload = FgoDataBuilder.buildPayload(raw, EMBEDDED.traitCfg, formatDate(new Date()), server.toUpperCase(), nameMap);
    if (!isValidPayload(payload, server)) throw new Error("计算结果校验失败");
    await nextPaint();
    const rec = writeCache(server, payload);
    SERVER_DATA[server] = payload;
    SERVER_META[server] = { cachedAt: rec ? rec.savedAt : null };
    VIEW = payload;
    applyServerData();
    setUpdateProgress(100, "更新完成");
    setUpdateStatus(
      rec
        ? `已更新${label}数据：${payload.meta.dex} 名从者（${payload.meta.date}），已保存到浏览器缓存。`
        : `已更新${label}数据：${payload.meta.dex} 名从者。浏览器缓存不可用（刷新后会恢复内置数据）。`,
      "ok"
    );
    renderUpdateInfo();
  } catch (err) {
    const aborted = err && err.name === "AbortError";
    const rawMsg = err && err.message ? String(err.message) : String(err);
    const msg = /Failed to fetch|NetworkError|Load failed/i.test(rawMsg)
      ? "网络连接失败，请检查网络后重试"
      : rawMsg;
    setUpdateProgress(0, aborted ? "已取消" : "更新失败");
    setUpdateStatus(
      aborted ? "已取消更新，当前数据保持不变。" : `更新失败：${msg}。当前数据保持不变。`,
      aborted ? "" : "err"
    );
  } finally {
    updateRunning = false;
    updateAbort = null;
    refreshUpdateButtons();
  }
}

function bindEvents() {
  const toggleFilters = qs("#btnToggleFilters");
  if (toggleFilters) {
    toggleFilters.addEventListener("click", () => {
      const panel = qs("#filterPanel");
      const nextCollapsed = !panel.classList.contains("collapsed");
      setFilterCollapsed(nextCollapsed);
      writeUiPrefs({ filterCollapsed: nextCollapsed });
    });
  }

  const btnMoreFilters = qs("#btnMoreFilters");
  if (btnMoreFilters) {
    btnMoreFilters.addEventListener("click", () => {
      const more = qs("#filterMore");
      setFilterMoreOpen(!!(more && more.hidden));
    });
  }

  const hideZeroToggle = qs("#hideZeroToggle");
  if (hideZeroToggle) {
    hideZeroToggle.addEventListener("change", (e) => {
      state.hideZero = !!e.target.checked;
      writeUiPrefs({ hideZero: state.hideZero });
      render();
    });
  }

  const hideMaxBondToggle = qs("#hideMaxBondToggle");
  if (hideMaxBondToggle) {
    hideMaxBondToggle.addEventListener("change", (e) => {
      state.hideMaxBond = !!e.target.checked;
      writeUiPrefs({ hideMaxBond: state.hideMaxBond });
      render();
    });
  }

  qs("#presetBtn").addEventListener("click", (e) => {
    e.stopPropagation();
    if (qs("#presetPanel").hidden) openPresetPanel();
    else closePresetPanel();
  });
  qs("#presetPanel").addEventListener("click", (e) => {
    const delBtn = e.target.closest("[data-preset-del]");
    if (delBtn) {
      const id = delBtn.dataset.presetDel;
      const users = readUserPresets();
      const target = users.find((u) => u.id === id);
      writeUserPresets(users.filter((u) => u.id !== id));
      renderPresetList();
      setPresetStatus(target ? `已删除预设「${target.name}」` : "已删除预设", false);
      return;
    }
    const applyUser = e.target.closest("[data-preset-apply]");
    if (applyUser) {
      const u = readUserPresets().find((x) => x.id === applyUser.dataset.presetApply);
      if (u) applyFilterConfig(u.config);
      return;
    }
    const applyBuiltin = e.target.closest("[data-preset-builtin]");
    if (applyBuiltin) {
      const bp = BUILTIN_PRESETS.find((x) => x.key === applyBuiltin.dataset.presetBuiltin);
      if (bp) applyFilterConfig(bp.config);
    }
  });
  qs("#btnSavePreset").addEventListener("click", saveCurrentPreset);
  qs("#presetNameInput").addEventListener("keydown", (e) => {
    if (e.key === "Enter") { e.preventDefault(); saveCurrentPreset(); }
  });
  document.addEventListener("click", (e) => {
    const panel = qs("#presetPanel");
    if (panel && !panel.hidden && !e.target.closest(".preset-wrap")) closePresetPanel();
  });

  qs("#dimTabs").addEventListener("click", (e) => {
    const btn = e.target.closest(".dim-tab");
    if (!btn || btn.dataset.dim === "custom") return;
    if (state.parts && state.parts.size) state.parts.clear();
    state.dim = btn.dataset.dim;
    state.baseDim = state.dim;
    syncUI();
    render();
  });

  qs("#search").addEventListener("input", (e) => {
    state.q = e.target.value;
    render();
  });

  // 魔放 / 特攻威力 / 降耐性：分组单选下拉
  qs("#partChips").addEventListener("change", (e) => {
    const sel = e.target.closest("select[data-part-select]");
    if (!sel) return;
    setGroupPart(state, sel.dataset.partSelect, sel.value);
    syncUI();
    render();
  });

  const filterRoot = qs(".filters");
  filterRoot.addEventListener("click", (e) => {
    const btn = e.target.closest(".chip");
    if (!btn) return;
    const ds = btn.dataset;
    if (ds.ownedFilter !== undefined) state.ownedFilter = ds.ownedFilter;
    else if (ds.np !== undefined) state.includeNP = ds.np === "1";
    else if (ds.card !== undefined) toggleSet(state.cards, Number(ds.card));
    else if (ds.rarity !== undefined) toggleSet(state.rarities, Number(ds.rarity));
    else if (ds.attr !== undefined) toggleSet(state.attrs, ds.attr);
    else if (ds.gender !== undefined) toggleSet(state.genders, ds.gender);
    else if (ds.align1 !== undefined) toggleSet(state.align1, ds.align1);
    else if (ds.align2 !== undefined) toggleSet(state.align2, ds.align2);
    else if (ds.cls !== undefined) toggleSet(state.classes, ds.cls);
    else if (ds.trait !== undefined) toggleSet(state.traits, ds.trait);
    else if (ds.effect !== undefined) toggleSet(state.effects, ds.effect);
    else if (ds.part !== undefined) togglePartKey(state, ds.part);
    else return;
    syncUI();
    render();
  });

  qs("#traitMode").addEventListener("click", (e) => {
    const btn = e.target.closest("button[data-mode]");
    if (!btn) return;
    state.traitMode = btn.dataset.mode;
    syncUI();
    render();
  });

  qs("#traitSearch").addEventListener("input", (e) => {
    const q = normalizeQuery(e.target.value);
    qsa("#traitGroups .trait-chip").forEach((chip) => {
      const hay = `${chip.dataset.zh || ""} ${chip.dataset.trait || ""}`.toLowerCase();
      chip.classList.toggle("hide", !!q && !hay.includes(q));
    });
    qsa("#traitGroups .trait-group").forEach((group) => {
      const anyVisible = qsa(".trait-chip", group).some((c) => !c.classList.contains("hide"));
      group.classList.toggle("hide", !anyVisible);
    });
  });

  qs("#minInputs").addEventListener("input", (e) => {
    const input = e.target.closest("input[data-dim]");
    if (!input) return;
    state.mins[input.dataset.dim] = input.value;
    render();
  });

  qs("#btnClear").addEventListener("click", () => {
    const dim = state.dim === "custom" ? (state.baseDim || "atk") : state.dim;
    const server = state.server;
    const hideZero = !!state.hideZero;
    const hideMaxBond = !!state.hideMaxBond;
    state = makeDefaultState();
    state.dim = dim;
    state.baseDim = dim;
    state.server = server;
    state.hideZero = hideZero;
    state.hideMaxBond = hideMaxBond;
    resetTraitSearchBox();
    syncUI();
    render();
  });

  qs("#activeSummary").addEventListener("click", (e) => {
    const chip = e.target.closest(".sum-chip");
    if (!chip) return;
    const { sType, sVal } = chip.dataset;
    if (sType === "q") state.q = "";
    else if (sType === "ownedFilter") state.ownedFilter = "all";
    else if (sType === "includeSpecial") state.includeSpecial = false;
    else if (sType === "includeNP") state.includeNP = false;
    else if (sType === "parts") togglePartKey(state, sVal);
    else if (sType === "mins") state.mins[sVal] = "";
    else if (state[sType] && state[sType].delete) state[sType].delete(sType === "cards" || sType === "rarities" ? Number(sVal) : sVal);
    syncUI();
    render();
  });

  qs("#rankList").addEventListener("click", (e) => {
    const starBtn = e.target.closest(".own-star-btn");
    if (starBtn) {
      e.preventDefault();
      e.stopPropagation();
      toggleOwnedByNo(Number(starBtn.dataset.ownStar));
      return;
    }
    const th = e.target.closest(".dim-th");
    if (th) {
      if (state.parts && state.parts.size) state.parts.clear();
      state.dim = th.dataset.thDim;
      state.baseDim = state.dim;
      syncUI();
      render();
      return;
    }
    const row = e.target.closest(".rank-row[data-no]");
    if (row) openDrawer(Number(row.dataset.no));
  });

  qs("#rankList").addEventListener("keydown", (e) => {
    if (e.key !== "Enter" && e.key !== " ") return;
    if (e.target.closest(".own-star-btn")) return;
    const row = e.target.closest(".rank-row[data-no]");
    if (!row) return;
    e.preventDefault();
    openDrawer(Number(row.dataset.no));
  });

  qs("#drawerClose").addEventListener("click", closeDrawer);
  qs("#drawerMask").addEventListener("click", closeDrawer);

  qs("#drawerBody").addEventListener("click", (e) => {
    const ownBtn = e.target.closest("[data-own-toggle]");
    if (ownBtn) {
      toggleOwnedByNo(Number(ownBtn.dataset.ownToggle));
      return;
    }
    const tb = e.target.closest("[data-drawer-trait]");
    if (!tb) return;
    state.traits.add(tb.dataset.drawerTrait);
    setFilterCollapsed(false);
    setFilterMoreOpen(true);
    syncUI();
    render();
    closeDrawer();
    if (typeof window !== "undefined" && window.scrollTo) window.scrollTo(0, 0);
  });

  qs("#btnRules").addEventListener("click", () => { qs("#rulesModal").hidden = false; syncBodyLock(); });
  qs("#rulesClose").addEventListener("click", closeRules);
  qs("#rulesModal").addEventListener("click", (e) => {
    if (e.target === qs("#rulesModal")) closeRules();
  });

  qs("#serverSwitch").addEventListener("click", (e) => {
    const btn = e.target.closest("button[data-server]");
    if (btn) switchServer(btn.dataset.server);
  });
  qs("#btnUpdate").addEventListener("click", openUpdateModal);
  qs("#updateClose").addEventListener("click", closeUpdateModal);
  qs("#updateModal").addEventListener("click", (e) => {
    if (e.target === qs("#updateModal")) closeUpdateModal();
  });
  qs("#btnStartUpdate").addEventListener("click", () => { startUpdate(); });
  qs("#btnCancelUpdate").addEventListener("click", () => {
    if (updateAbort) updateAbort.abort();
  });
  qs("#btnRestoreBuiltin").addEventListener("click", restoreBuiltin);

  qs("#btnAccount").addEventListener("click", openAccountModal);
  qs("#accountClose").addEventListener("click", closeAccountModal);
  qs("#accountModal").addEventListener("click", (e) => {
    if (e.target === qs("#accountModal")) closeAccountModal();
  });
  qs("#btnManualOwned").addEventListener("click", openOwnedPicker);
  qs("#ownedPickerClose").addEventListener("click", closeOwnedPicker);
  qs("#ownedPickerDone").addEventListener("click", closeOwnedPicker);
  qs("#ownedPickerModal").addEventListener("click", (e) => {
    if (e.target === qs("#ownedPickerModal")) closeOwnedPicker();
  });
  qs("#ownedPickerSearch").addEventListener("input", (e) => {
    ownedPickerState.q = e.target.value;
    renderOwnedPicker({ resetScroll: true });
  });
  qs("#ownedPickerFilter").addEventListener("click", (e) => {
    const btn = e.target.closest("button[data-pick-filter]");
    if (!btn) return;
    ownedPickerState.filter = btn.dataset.pickFilter;
    renderOwnedPicker({ resetScroll: true });
  });
  qs("#ownedPickerList").addEventListener("change", (e) => {
    const cb = e.target.closest("input[data-owned-pick]");
    if (cb) handleOwnedPickToggle(cb);
  });
  qs("#btnOwnedPickVisible").addEventListener("click", () => setOwnedForPickerRows(true));
  qs("#btnOwnedUnpickVisible").addEventListener("click", () => setOwnedForPickerRows(false));
  qs("#btnPickAccountFile").addEventListener("click", () => qs("#accountFile").click());
  qs("#accountFile").addEventListener("change", (e) => {
    const file = e.target.files && e.target.files[0];
    if (file) handleAccountFile(file);
    e.target.value = "";
  });
  qs("#btnParseAccount").addEventListener("click", () => {
    handleAccountText(qs("#accountText").value, "粘贴文本");
  });
  qs("#btnClearAccountText").addEventListener("click", () => {
    qs("#accountText").value = "";
    clearAccountPreview();
    setAccountStatus("", "");
  });
  qs("#accountPreview").addEventListener("click", (e) => {
    const btn = e.target.closest("[data-apply-mode]");
    if (btn) applyPendingAccount(btn.dataset.applyMode);
  });
  qs("#btnClearOwned").addEventListener("click", clearOwned);
  const drop = qs("#accountDrop");
  ["dragenter", "dragover"].forEach((ev) => {
    drop.addEventListener(ev, (e) => {
      e.preventDefault();
      if (e.dataTransfer) e.dataTransfer.dropEffect = "copy";
      drop.classList.add("drag");
    });
  });
  drop.addEventListener("dragleave", (e) => {
    if (e.target === drop || !drop.contains(e.relatedTarget)) drop.classList.remove("drag");
  });
  drop.addEventListener("drop", (e) => {
    e.preventDefault();
    drop.classList.remove("drag");
    const file = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
    if (file) handleAccountFile(file);
  });

  document.addEventListener("keydown", (e) => {
    if (e.key !== "Escape") return;
    if (!qs("#presetPanel").hidden) closePresetPanel();
    else if (!qs("#ownedPickerModal").hidden) closeOwnedPicker();
    else if (!qs("#updateModal").hidden) closeUpdateModal();
    else if (!qs("#accountModal").hidden) closeAccountModal();
    else if (!qs("#rulesModal").hidden) closeRules();
    else if (qs("#drawer").classList.contains("open")) closeDrawer();
  });
}

/* 吸顶偏移：表头紧贴维度标签栏下沿。默认值与 style.css 的 :root 变量一致，
 * 运行期用真实渲染高度同步，避免字体 / 缩放变化时顶栏与表头之间露缝。 */
function stickyHeaderTops(topbarHeight, dimBarHeight) {
  const topbar = Math.max(0, Number(topbarHeight) || 0);
  const dimBar = Math.max(0, Number(dimBarHeight) || 0);
  return { dimBarTop: topbar, headTop: topbar + dimBar };
}

function syncStickyHeaderOffsets() {
  if (typeof document === "undefined") return;
  const root = document.documentElement;
  const topbar = qs(".topbar");
  const dimBar = qs(".dim-bar");
  if (!root || !topbar || !dimBar) return;
  const tops = stickyHeaderTops(
    topbar.getBoundingClientRect().height,
    dimBar.getBoundingClientRect().height,
  );
  root.style.setProperty("--topbar-h", tops.dimBarTop + "px");
  root.style.setProperty("--sticky-head-top", tops.headTop + "px");
}

function init() {
  EMBEDDED = DATA;
  SERVER_DATA = {};
  SERVER_META = {};
  for (const key of SERVER_ORDER) {
    const builtin = EMBEDDED.servers ? EMBEDDED.servers[key] : null;
    if (!builtin) continue;
    SERVER_DATA[key] = builtin;
    SERVER_META[key] = { cachedAt: null };
    const rec = readCache(key);
    if (rec) {
      SERVER_DATA[key] = rec.payload;
      SERVER_META[key] = { cachedAt: rec.savedAt };
    }
  }
  if (!SERVER_DATA.cn && !SERVER_DATA.jp) {
    qs("#metaLine").textContent = "数据载入失败：缺少服务器数据";
    return;
  }
  const saved = storageGet(STORAGE_PREFIX + "server");
  const startServer = SERVER_DATA[saved] ? saved : (SERVER_DATA.cn ? "cn" : SERVER_ORDER.find((k) => SERVER_DATA[k]));
  loadOwnedState();
  state = makeDefaultState();
  state.server = startServer;
  VIEW = SERVER_DATA[startServer];
  buildFilterControls();
  bindEvents();
  const uiPrefs = readUiPrefs();
  if (uiPrefs && typeof uiPrefs.hideZero === "boolean") state.hideZero = uiPrefs.hideZero;
  if (uiPrefs && typeof uiPrefs.hideMaxBond === "boolean") state.hideMaxBond = uiPrefs.hideMaxBond;
  const mobileDefault = typeof window.matchMedia === "function" && window.matchMedia("(max-width: 1023px)").matches;
  const collapsedInit = uiPrefs && typeof uiPrefs.filterCollapsed === "boolean" ? uiPrefs.filterCollapsed : mobileDefault;
  setFilterCollapsed(collapsedInit);
  qsa("#serverSwitch button").forEach((b) => b.classList.toggle("active", b.dataset.server === startServer));
  syncUI();
  render();
  updateOwnedCountsUI();
  updateMetaUI();
  syncStickyHeaderOffsets();
  if (typeof window !== "undefined" && window.addEventListener) {
    window.addEventListener("resize", syncStickyHeaderOffsets);
  }
  if (typeof ResizeObserver === "function") {
    const stickyObserver = new ResizeObserver(syncStickyHeaderOffsets);
    const topbarEl = qs(".topbar");
    const dimBarEl = qs(".dim-bar");
    if (topbarEl) stickyObserver.observe(topbarEl);
    if (dimBarEl) stickyObserver.observe(dimBarEl);
  }
}

if (typeof module !== "undefined" && module.exports) {
  module.exports = {
    DIM_KEYS, CARD_INFO, CLASS_ZH, ATTR_ZH, GENDER_ZH, ALIGN1_ZH, ALIGN2_ZH,
    EFFECT_FILTERS, SCORE_PARTS, CARD_COLOR_PARTS, RES_COLOR_PARTS, makeDefaultState, matchesQuery, matchesFilter, sortServants,
    filterAndSort, filterOwnedPicker, buildActiveChips, fmtNum, decodeBase64Text,
    facetCounts,
    parseAccountText, matchServantIds, resolveAccountImport, scoreFor, skillKindZh, scoreForParts,
    partMatches, partLabel, effectIncludedInCurrentWeights,
    partGroupKey, setGroupPart,
    NICKNAMES_BY_ID, effectKeysFor, competitionRanks, primaryScoreOf, visibleRowsFor, isMaxBondHidden,
    serializeFilterConfig, deserializeFilterConfig, BUILTIN_PRESETS,
    stickyHeaderTops,
  };
}

if (typeof document !== "undefined") {
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
}