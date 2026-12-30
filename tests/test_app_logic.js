/* 纯函数逻辑测试：node tests/test_app_logic.js （由 tests/test_app_logic.py 以子进程调用） */
"use strict";
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");

const app = require(path.join(__dirname, "..", "src", "app.js"));
const DATA = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "build", "site_data.json"), "utf8"));
assert.ok(DATA.servers && DATA.servers.cn && DATA.servers.jp, "build/site_data.json 应包含 cn/jp 两服数据");
const S = DATA.servers.cn.servants;
const JP = DATA.servers.jp;

const names = (rows) => rows.map((s) => s.name);
const hasAll = (rows, key, vals) => rows.every((s) => vals.every((v) => s[key].includes(v)));

// 1. 默认状态：特攻默认不计入，按增伤降序、同分按图鉴号升序
{
  const st = app.makeDefaultState();
  assert.strictEqual(st.includeSpecial, false, "特攻增伤默认不记录");
  const rows = app.filterAndSort(S, st);
  assert.strictEqual(rows.length, S.length);
  assert.strictEqual(rows[0].name, "奥伯龙");
  assert.strictEqual(st.includeNP, false, "默认不计入宝具");
  assert.strictEqual(app.scoreFor(rows[0], "atk", false, st.includeNP), 180);
  for (let i = 1; i < rows.length; i++) {
    const a = rows[i - 1], b = rows[i];
    const av = app.scoreFor(a, "atk", false, st.includeNP), bv = app.scoreFor(b, "atk", false, st.includeNP);
    assert.ok(av > bv || (av === bv && a.no < b.no), "sort order at " + i);
  }
}

// 2. 切换维度：充能榜榜首（只计即时宝具值增加，群体+单体可叠加）
{
  const st = app.makeDefaultState();
  st.dim = "charge";
  const rows = app.filterAndSort(S, st);
  assert.strictEqual(app.scoreFor(rows[0], "charge", false, st.includeNP), 70);
  assert.strictEqual(rows[0].name, "奥伯龙");
  const byNo = Object.fromEntries(S.map((s) => [s.no, s]));
  assert.strictEqual(byNo[284].score.charge, 50, "卡斯特：群体 30 + 单体 20 = 50");
  assert.strictEqual(byNo[444].score.charge, 40, "所长：S2 30 + 宝具基础 10（宝具额外 10 仅限特定特性，不计）");
  assert.ok(byNo[284].has.includes("np_gain"), "宝具值获取仍作为功能标签保留");
  assert.ok(byNo[444].has.includes("np_gain"));
  const crit = app.filterAndSort(S, Object.assign(app.makeDefaultState(), { dim: "crit" }));
  assert.strictEqual(crit[0].name, "梅林");
  assert.strictEqual(app.scoreFor(crit[0], "crit", false, false), 200);
}

// 3. 搜索：姓名与图鉴号
{
  let st = app.makeDefaultState();
  st.q = "#284";
  const rows = app.filterAndSort(S, st);
  assert.strictEqual(rows.length, 1);
  assert.strictEqual(rows[0].name, "阿尔托莉雅·卡斯特");
  st.q = "卡斯特";
  assert.ok(names(app.filterAndSort(S, st)).includes("阿尔托莉雅·卡斯特"));
  st.q = "284";
  assert.deepStrictEqual(names(app.filterAndSort(S, st)), ["阿尔托莉雅·卡斯特"]);
  st.q = "绝对不存在的从者名xyz";
  assert.strictEqual(app.filterAndSort(S, st).length, 0);
}

// 4. 宝具色卡多选 OR
{
  const st = app.makeDefaultState();
  st.cards.add(2);
  const rows = app.filterAndSort(S, st);
  assert.ok(rows.length > 100);
  assert.ok(rows.every((s) => s.cards.includes(2)));
  assert.ok(names(rows).includes("奥伯龙"));
  assert.ok(!names(rows).includes("阿尔托莉雅·卡斯特"), "卡斯特是蓝卡，不应出现在红卡筛选");
  st.cards.add(1);
  const both = app.filterAndSort(S, st);
  assert.ok(both.length > rows.length);
  assert.ok(both.every((s) => s.cards.some((c) => c === 1 || c === 2)));
}

// 5. 星级 + 职阶 + 属性 + 性别 + 阵营 组合
{
  const st = app.makeDefaultState();
  st.rarities.add(5);
  st.classes.add("caster");
  st.attrs.add("star");
  st.genders.add("female");
  const rows = app.filterAndSort(S, st);
  assert.ok(rows.length > 0);
  assert.ok(rows.every((s) => s.r === 5 && s.cls === "caster" && s.attr === "star" && s.gender === "female"));
  const st2 = app.makeDefaultState();
  st2.align1.add("lawful");
  st2.align2.add("good");
  const rows2 = app.filterAndSort(S, st2);
  assert.ok(rows2.length > 0);
  assert.ok(rows2.every((s) => s.align1 === "lawful" && s.align2 === "good"));
}

// 6. 特性 AND / OR
{
  const sample = S.find((s) => s.traits.length >= 2);
  const [t1, t2] = sample.traits;
  const stAnd = app.makeDefaultState();
  stAnd.traits.add(t1);
  stAnd.traits.add(t2);
  const rowsAnd = app.filterAndSort(S, stAnd);
  assert.ok(names(rowsAnd).includes(sample.name));
  assert.ok(hasAll(rowsAnd, "traits", [t1, t2]));

  const stOr = app.makeDefaultState();
  stOr.traits.add(t1);
  stOr.traits.add(t2);
  stOr.traitMode = "or";
  const rowsOr = app.filterAndSort(S, stOr);
  assert.ok(rowsOr.length >= rowsAnd.length);
  assert.ok(rowsOr.every((s) => s.traits.includes(t1) || s.traits.includes(t2)));
}

// 7. 维度下限（默认口径不含特攻；勾选计入特攻后恢复）
{
  const st = app.makeDefaultState();
  st.mins.atk = "150";
  const rows = app.filterAndSort(S, st);
  assert.ok(rows.every((s) => app.scoreFor(s, "atk", false, st.includeNP) >= 150));
  assert.ok(names(rows).includes("奥伯龙"));
  assert.ok(!names(rows).includes("阿尔托莉雅·卡斯特"), "默认不计特攻且不计宝具时卡斯特增伤 70，不满足 ≥150");
  st.includeSpecial = true;
  const rowsOn = app.filterAndSort(S, st);
  assert.ok(rowsOn.every((s) => app.scoreFor(s, "atk", true, st.includeNP) >= 150));
  assert.ok(!names(rowsOn).includes("阿尔托莉雅·卡斯特"), "不计宝具时即使计入特攻，卡斯特也只有 120，不满足 ≥150");
  st.includeNP = true;
  st.includeSpecial = false;
  const rowsNp = app.filterAndSort(S, st);
  assert.ok(!names(rowsNp).includes("阿尔托莉雅·卡斯特"), "计入宝具不计特攻时卡斯特 100，不满足 ≥150");
  st.includeSpecial = true;
  const rowsOnNp = app.filterAndSort(S, st);
  assert.ok(rowsOnNp.every((s) => app.scoreFor(s, "atk", true, st.includeNP) >= 150));
  assert.ok(names(rowsOnNp).includes("阿尔托莉雅·卡斯特"));
  assert.ok(!names(rowsOnNp).includes("梅林"));
  st.mins.charge = "70";
  const rows2 = app.filterAndSort(S, st);
  assert.ok(rows2.every((s) => app.scoreFor(s, "atk", true, st.includeNP) >= 150 && app.scoreFor(s, "charge", false, st.includeNP) >= 70));
  assert.ok(names(rows2).includes("奥伯龙"));
  assert.ok(!names(rows2).includes("阿尔托莉雅·卡斯特"), "卡斯特充能 50，不满足充能≥70");
  st.mins.atk = "";
  st.mins.charge = "";
  st.mins.atk = "abc";
  assert.strictEqual(app.filterAndSort(S, st).length, S.length, "非法下限视为不限");
}

// 8. 效果包含（AND）
{
  const sample = S.find((s) => s.has.length >= 2);
  const [k1, k2] = sample.has;
  const st = app.makeDefaultState();
  st.effects.add(k1);
  st.effects.add(k2);
  const rows = app.filterAndSort(S, st);
  assert.ok(names(rows).includes(sample.name));
  assert.ok(hasAll(rows, "has", [k1, k2]));
  st.cards.add(1);
  const rows2 = app.filterAndSort(S, st);
  assert.ok(rows2.length <= rows.length);
  assert.ok(rows2.every((s) => s.cards.includes(1) && s.has.includes(k1) && s.has.includes(k2)));
}

// 9b. 效果包含选项文案不带「有」前缀
{
  const byKey = Object.fromEntries(app.EFFECT_FILTERS);
  assert.strictEqual(byKey.charge, "充能");
  assert.strictEqual(byKey.regain_np, "回合充能");
  assert.strictEqual(byKey.special_dmg, "特攻威力");
  assert.strictEqual(byKey.invincible, "无敌");
  for (const [k, label] of app.EFFECT_FILTERS) {
    assert.ok(!label.startsWith("有"), `效果选项 ${k} 仍以「有」开头: ${label}`);
  }
}

// 9. 效果键两两组合都有意义（EFFECT_FILTERS 中至少部分存在于数据）
{
  const allHas = new Set();
  S.forEach((s) => s.has.forEach((k) => allHas.add(k)));
  const present = app.EFFECT_FILTERS.filter(([k]) => allHas.has(k));
  assert.ok(present.length >= 20, "可筛选的效果键应有 20+ 个，实际 " + present.length);
  const stGain = app.makeDefaultState();
  stGain.effects.add("np_gain");
  const rowsGain = app.filterAndSort(S, stGain);
  assert.ok(names(rowsGain).includes("阿尔托莉雅·卡斯特"));
  assert.ok(rowsGain.every((s) => s.has.includes("np_gain")));
  const chipsGain = app.buildActiveChips(stGain).map((c) => c.label);
  assert.ok(chipsGain.includes("宝具值获取"), "已选摘要应显示不带「有」的选项名");
  const stRegain = app.makeDefaultState();
  stRegain.effects.add("regain_np");
  const rowsRegain = app.filterAndSort(S, stRegain);
  assert.ok(!names(rowsRegain).includes("梅林"), "不计入宝具时筛回合充能不包含仅靠宝具提供回合充能的梅林");
  assert.ok(rowsRegain.every((s) => app.effectKeysFor(s, false).has("regain_np")));
  stRegain.includeNP = true;
  const rowsRegainNp = app.filterAndSort(S, stRegain);
  assert.ok(names(rowsRegainNp).includes("梅林"), "计入宝具后筛回合充能应找回梅林");
  assert.ok(rowsRegainNp.every((s) => s.has.includes("regain_np")));
}

// 10. 已选条件摘要 + 数字格式化
{
  const st = app.makeDefaultState();
  st.q = "梅林";
  st.cards.add(1);
  st.mins.crit = "100";
  st.traits.add("divine");
  const chips = app.buildActiveChips(st);
  const labels = chips.map((c) => c.label);
  assert.ok(labels.some((l) => l.includes("梅林")));
  assert.ok(labels.includes("蓝卡"));
  assert.ok(labels.some((l) => l.includes("暴击") && l.includes("100")));
  assert.strictEqual(chips.find((c) => c.type === "q").val, "");
  assert.strictEqual(app.fmtNum(180), "180");
  assert.strictEqual(app.fmtNum(2.5), "2.5");
  assert.strictEqual(app.fmtNum(0), "0");
}

// 11. 色卡映射：1=蓝 2=红 3=绿
{
  assert.strictEqual(app.CARD_INFO[1].zh, "蓝卡");
  assert.strictEqual(app.CARD_INFO[2].zh, "红卡");
  assert.strictEqual(app.CARD_INFO[3].zh, "绿卡");
  const st = app.makeDefaultState();
  st.q = "#316";
  const rows = app.filterAndSort(S, st);
  assert.deepStrictEqual(rows[0].cards, [2], "奥伯龙为红卡宝具");
}

// 13. 特攻开关：默认不计入特攻；勾选后计入，排序/下限/摘要同步变化
{
  const byNo = Object.fromEntries(S.map((s) => [s.no, s]));
  const castoria = byNo[284];
  const yaskaya = byNo[314];
  assert.strictEqual(app.makeDefaultState().includeSpecial, false);
  assert.strictEqual(app.scoreFor(castoria, "atk"), 100, "默认不计特攻：卡斯特 150 - 50 = 100");
  assert.strictEqual(app.scoreFor(castoria, "atk", false), 100, "卡斯特 150 - 特攻 50 = 100");
  assert.strictEqual(app.scoreFor(castoria, "atk", true), 150, "勾选计入特攻恢复 150");
  assert.strictEqual(app.scoreFor(yaskaya, "atk", false), 50, "光之高扬斯卡娅 150 - 特攻 100 = 50");
  assert.strictEqual(app.scoreFor(byNo[444], "atk", false), 60, "额外攻击（EX 增伤）不计入标准增伤榜：160 - 100 = 60");
  assert.strictEqual(app.scoreFor(byNo[444], "atk", true), 60, "即使计入特攻，EX 增伤仍不计入标准增伤榜");
  assert.strictEqual(app.scoreForParts(byNo[444], new Set(["atk_up", "card_up", "np_dmg"])), 60, "标准增伤三口径与标准增伤榜一致（魔放不含 EX）");
  assert.strictEqual(app.scoreForParts(byNo[444], new Set(["card_up"])), 30, "全部魔放只含红/蓝/绿，不含额外攻击");
  assert.strictEqual(app.scoreForParts(byNo[444], new Set(["card:buster"])), 30, "所长红卡魔放 30");
  assert.strictEqual(app.scoreForParts(byNo[444], new Set(["card:extra"])), 100, "额外攻击（EX）仅在自选时单独计 100");
  assert.strictEqual(app.partLabel("card:extra"), "额外攻击（EX）");
  assert.strictEqual(app.scoreFor(castoria, "charge", false), 50, "其它维度不受特攻开关影响");

  const stOn = app.makeDefaultState();
  stOn.dim = "atk";
  stOn.includeSpecial = true;
  const rowsOn = app.filterAndSort(S, stOn);
  const stOff = app.makeDefaultState();
  stOff.dim = "atk";
  const rowsOff = app.filterAndSort(S, stOff);
  for (let i = 1; i < rowsOff.length; i++) {
    const a = app.scoreFor(rowsOff[i - 1], "atk", false, stOff.includeNP);
    const b = app.scoreFor(rowsOff[i], "atk", false, stOff.includeNP);
    assert.ok(a > b || (a === b && rowsOff[i - 1].no < rowsOff[i].no), "不计特攻的排序 at " + i);
  }
  for (let i = 1; i < rowsOn.length; i++) {
    const a = app.scoreFor(rowsOn[i - 1], "atk", true, stOn.includeNP);
    const b = app.scoreFor(rowsOn[i], "atk", true, stOn.includeNP);
    assert.ok(a > b || (a === b && rowsOn[i - 1].no < rowsOn[i].no), "计入特攻的排序 at " + i);
  }
  assert.ok(
    rowsOff.findIndex((s) => s.no === 284) > rowsOn.findIndex((s) => s.no === 284),
    "卡斯特不计特攻后排名应下降"
  );

  stOff.mins.atk = "70";
  let rowsMin = app.filterAndSort(S, stOff);
  assert.ok(names(rowsMin).includes("阿尔托莉雅·卡斯特"));
  stOff.mins.atk = "71";
  rowsMin = app.filterAndSort(S, stOff);
  assert.ok(!names(rowsMin).includes("阿尔托莉雅·卡斯特"));
  stOff.mins.atk = "150";
  stOn.mins.atk = "150";
  stOn.includeNP = true;
  stOff.includeNP = true;
  assert.ok(names(app.filterAndSort(S, stOn)).includes("阿尔托莉雅·卡斯特"));
  assert.ok(!names(app.filterAndSort(S, stOff)).includes("阿尔托莉雅·卡斯特"));

  const labelsOn = app.buildActiveChips(stOn).map((c) => c.label);
  assert.ok(labelsOn.includes("增伤计入特攻"));
  assert.ok(!app.buildActiveChips(app.makeDefaultState()).some((c) => c.label === "增伤计入特攻"));
  assert.ok(!app.buildActiveChips(stOff).some((c) => c.label === "增伤计入特攻"));
}

// 14. 技能来源显示名：S1/S2/S3 → 技能1/技能2/技能3
{
  assert.strictEqual(app.skillKindZh("S1"), "技能1");
  assert.strictEqual(app.skillKindZh("S2"), "技能2");
  assert.strictEqual(app.skillKindZh("S3"), "技能3");
  assert.strictEqual(app.skillKindZh("NP"), "NP");
}

// 15. 增伤口径自选：多选分项按所选合计分排名
{
  const byNo = Object.fromEntries(S.map((s) => [s.no, s]));
  const labels = Object.fromEntries(app.SCORE_PARTS.map((p) => [p.k, p.zh]));
  assert.strictEqual(labels.atk_up, "攻击提升");
  assert.strictEqual(labels.card_up, "魔放");
  assert.strictEqual(labels.np_dmg, "宝具威力");
  assert.strictEqual(labels.special_dmg, "特攻威力");
  assert.strictEqual(labels.crit_dmg, "暴击威力");
  assert.strictEqual(labels.crit_rate, "暴击率");
  assert.strictEqual(labels.star_drop, "掉星率");
  assert.strictEqual(app.makeDefaultState().parts.size, 0, "增伤口径默认不选，特攻不参与");

  const st = app.makeDefaultState();
  assert.strictEqual(app.scoreForParts(byNo[150], st.parts), 0);
  assert.strictEqual(app.scoreForParts(byNo[150], new Set(["np_dmg", "crit_dmg"])), 150, "梅林：暴击威力 150");
  assert.strictEqual(app.scoreForParts(byNo[316], new Set(["np_dmg", "crit_dmg"])), 130, "奥伯龙：宝具威力 130");
  assert.strictEqual(app.scoreForParts(byNo[444], new Set(["np_dmg", "crit_dmg"])), 50, "所长：暴击威力 50");
  assert.strictEqual(app.scoreForParts(byNo[284], new Set(["np_dmg", "crit_dmg"])), 0);
  assert.strictEqual(app.scoreForParts(byNo[284], new Set(["special_dmg"])), 50, "单选特攻威力只计特攻");
  assert.strictEqual(app.scoreForParts(byNo[284], new Set(["atk_up", "card_up", "np_dmg", "special_dmg"])), 150, "全选四项增伤 = 原增伤 150");

  st.parts.add("np_dmg");
  st.parts.add("crit_dmg");
  st.dim = "custom";
  const rows = app.filterAndSort(S, st);
  assert.strictEqual(rows.length, S.length);
  assert.strictEqual(rows[0].name, "梅林", "宝具威力 + 暴击威力合计榜首为梅林 150");
  assert.strictEqual(app.scoreForParts(rows[0], st.parts), 150);
  for (let i = 1; i < rows.length; i++) {
    const a = app.scoreForParts(rows[i - 1], st.parts, st.includeNP);
    const b = app.scoreForParts(rows[i], st.parts, st.includeNP);
    assert.ok(a > b || (a === b && rows[i - 1].no < rows[i].no), "自选排序 at " + i);
  }
  const chips = app.buildActiveChips(st).map((c) => c.label);
  assert.ok(chips.includes("自选·宝具威力"));
  assert.ok(chips.includes("自选·暴击威力"));

  // 增伤榜默认 = 攻击提升 + 魔放 + 宝具威力（不含特攻）
  assert.strictEqual(
    app.scoreFor(byNo[284], "atk", false),
    app.scoreForParts(byNo[284], new Set(["atk_up", "card:arts", "np_dmg"])),
    "卡斯特标准增伤 100 = 攻击提升 50 + 蓝卡魔放 50 + 宝具威力 0"
  );
  assert.strictEqual(app.scoreForParts(byNo[284], new Set(["atk_up", "card_up", "np_dmg"])), 100);
  // 魔放按色卡可选
  assert.strictEqual(app.scoreForParts(byNo[284], new Set(["card:arts"])), 50, "卡斯特蓝卡魔放 50");
  assert.strictEqual(app.scoreForParts(byNo[284], new Set(["card:buster"])), 0);
  assert.strictEqual(app.scoreForParts(byNo[284], new Set(["card:quick"])), 0);
  assert.strictEqual(app.scoreForParts(byNo[150], new Set(["card:buster"])), 50, "梅林红卡魔放 50");
  assert.strictEqual(app.scoreForParts(byNo[316], new Set(["card:buster"])), 50, "奥伯龙红卡魔放 50");
  // 特攻按对象可选
  assert.strictEqual(app.scoreForParts(byNo[284], new Set(["special:人类的威胁"])), 50, "卡斯特对人类的威胁特攻 50");
  assert.strictEqual(app.scoreForParts(byNo[284], new Set(["special:龙"])), 0);
  const stColor = app.makeDefaultState();
  stColor.parts.add("card:arts");
  stColor.parts.add("special:人类的威胁");
  stColor.parts.add("card:extra");
  const colorChips = app.buildActiveChips(stColor).map((c) => c.label);
  assert.ok(colorChips.includes("自选·蓝卡魔放"));
  assert.ok(colorChips.includes("自选·特攻·人类的威胁"));
  assert.ok(colorChips.includes("自选·额外攻击（EX）"));
}

// 12. 多服务器数据：日服 477 名、含国服暂无的从者、国服译名覆盖、内嵌特性配置
{
  assert.strictEqual(DATA.servers.cn.meta.server, "cn");
  assert.strictEqual(JP.meta.server, "jp");
  assert.strictEqual(JP.servants.length, 477);
  const jpByNo = Object.fromEntries(JP.servants.map((s) => [s.no, s]));
  assert.ok(jpByNo[461], "日服应包含国服尚未实装的 #461");
  assert.strictEqual(jpByNo[489].no, 489);
  const cnNos = new Set(S.map((s) => s.no));
  // 16. 是否计算宝具辅助能力（所有榜单通用开关）
{
  const byNo = Object.fromEntries(S.map((s) => [s.no, s]));
  const st = app.makeDefaultState();
  assert.strictEqual(st.includeNP, false, "默认不计入宝具");
  assert.strictEqual(app.scoreFor(byNo[284], "atk", false), 100, "不传 includeNP 时沿用旧口径含宝具增伤 30");
  assert.strictEqual(app.scoreFor(byNo[284], "atk", false, true), 100);
  assert.strictEqual(app.scoreFor(byNo[284], "atk", false, false), 70, "卡斯特不计宝具：100 - 30 = 70");
  assert.strictEqual(app.scoreFor(byNo[450], "atk", false, false), 40, "提亚马特不计宝具：S1 多色魔放 20 + S2 攻击 20");
  assert.strictEqual(app.scoreFor(byNo[450], "atk", false, true), 70, "提亚马特计入宝具：技能 40 + 宝具多色魔放 30");
  assert.strictEqual(app.scoreFor(byNo[450], "crit", false, false), 50, "提亚马特不计宝具：暴击 100 -> 50");
  assert.strictEqual(app.scoreFor(byNo[450], "def", false, false), 0, "提亚马特不计宝具：生存 50 -> 0");
  assert.strictEqual(app.scoreFor(byNo[444], "charge", false, false), 30, "所长不计宝具：S2 30");
  assert.strictEqual(app.scoreFor(byNo[444], "charge", false, true), 40, "所长计入宝具：宝具基础 10 计入，特性限定额外 10 不计");
  assert.strictEqual(app.scoreFor(byNo[284], "charge", false, false), 50, "卡斯特充能不受宝具影响");
  assert.strictEqual(app.scoreForParts(byNo[450], new Set(["card:quick"]), true), 50, "自选含宝具：提亚马特绿放 20 + 宝具 30");
  assert.strictEqual(app.scoreForParts(byNo[450], new Set(["card:quick"]), false), 20, "自选不计宝具：提亚马特绿放只算技能 20");
  assert.strictEqual(app.scoreForParts(byNo[450], new Set(["crit_dmg"]), false), 50, "自选不计宝具：提亚马特暴击威力只算技能 50");
  assert.strictEqual(app.scoreForParts(byNo[450], new Set(["atk_up"]), false), 20, "自选不计宝具：提亚马特攻击提升只算技能 20");

  const stNo = app.makeDefaultState();
  const rowsNo = app.filterAndSort(S, stNo);
  assert.ok(rowsNo.every((sv, i) => i === 0 || (
    app.scoreFor(rowsNo[i - 1], "atk", false, false) > app.scoreFor(sv, "atk", false, false)
    || (app.scoreFor(rowsNo[i - 1], "atk", false, false) === app.scoreFor(sv, "atk", false, false) && rowsNo[i - 1].no < sv.no)
  )), "默认不计宝具时按技能增伤排序");
  assert.ok(!app.buildActiveChips(stNo).some((c) => c.type === "includeNP"), "默认不计宝具时不显示摘要标签");
  const stOn = app.makeDefaultState();
  stOn.includeNP = true;
  assert.ok(app.buildActiveChips(stOn).some((c) => c.type === "includeNP" && c.label === "计入宝具"), "切到计入宝具时显示摘要标签");

  const stDef = app.makeDefaultState();
  stDef.dim = "def";
  stDef.mins.def = "1";
  assert.ok(!names(app.filterAndSort(S, stDef)).includes("幼体／提亚马特"), "默认不计宝具时提亚马特生存 0，不满足 ≥1");
  stDef.includeNP = true;
  assert.ok(names(app.filterAndSort(S, stDef)).includes("幼体／提亚马特"), "计入宝具时提亚马特生存 50");

  const stCustom = app.makeDefaultState();
  stCustom.parts.add("card:quick");
  const rowsCustom = app.filterAndSort(S, stCustom);
  assert.strictEqual(app.scoreForParts(byNo[450], stCustom.parts, stCustom.includeNP), 20, "默认不计宝具时提亚马特绿放只算技能 20");
  assert.ok(rowsCustom.every((sv, i) => i === 0 || (
    app.scoreForParts(rowsCustom[i - 1], stCustom.parts, false) > app.scoreForParts(sv, stCustom.parts, false)
    || (app.scoreForParts(rowsCustom[i - 1], stCustom.parts, false) === app.scoreForParts(sv, stCustom.parts, false) && rowsCustom[i - 1].no < sv.no)
  )), "默认不计宝具时自选榜按技能分排序");
  stCustom.includeNP = true;
  assert.strictEqual(app.scoreForParts(byNo[450], stCustom.parts, stCustom.includeNP), 50, "切到计入宝具后提亚马特绿放 20 + 30");
}

// 17. 同源多色魔放只计最高一次 + 特性限定效果不计
{
  const byNo = Object.fromEntries(S.map((s) => [s.no, s]));
  const stheno = byNo[41];
  assert.strictEqual(app.scoreFor(stheno, "atk", false, true), 40, "斯忒诺：S2 三色魔放 20（不叠加）+ S3 基础攻击 20");
  assert.strictEqual(app.scoreFor(stheno, "atk", false, false), 40);
  assert.strictEqual(app.scoreForParts(stheno, new Set(["card_up"]), true), 20, "全部魔放只计一次 20");
  assert.strictEqual(app.scoreForParts(stheno, new Set(["card:quick"]), true), 20);
  assert.strictEqual(app.scoreForParts(stheno, new Set(["card:quick", "card:arts", "card:buster"]), true), 20, "多选色卡也只计一次");
  const s2 = stheno.sources.find((s) => s.kind === "S2");
  assert.strictEqual(s2.fx.length, 1);
  assert.strictEqual(s2.fx[0].color, "multi");
  assert.deepStrictEqual(s2.fx[0].colors, ["quick", "arts", "buster"]);
  assert.strictEqual(s2.fx[0].pts, 20);
  const s3 = stheno.sources.find((s) => s.kind === "S3");
  const excluded = s3.fx.filter((e) => e.exclude === "trait");
  assert.strictEqual(excluded.length, 1);
  assert.deepStrictEqual(excluded[0].cond, ["divine"]);
  const nemo = byNo[296];
  assert.strictEqual(app.scoreForParts(nemo, new Set(["card:arts"]), true), 20, "尼莫 S3 两条蓝放只计一次 20");
  assert.strictEqual(app.scoreFor(byNo[444], "charge", false, true), 40, "所长特性限定额外充能不叠加");
}

// 18. 自选榜计入特性限定效果 + 降防/色卡耐性 + 维度下限联动
{
  const byNo = Object.fromEntries(S.map((s) => [s.no, s]));
  // 斯忒诺自选只勾选攻击提升：S3 基础攻击 20 + 仅[神性] 20 = 40
  assert.strictEqual(app.scoreForParts(byNo[41], new Set(["atk_up"]), true), 40, "自选榜计入仅限[神性]的攻击提升");
  // 织田信胜：标准增伤只计基础 Buster 10（特性 Buster 20 不计），自选红卡魔放计入 10 + 20 = 30
  assert.strictEqual(app.scoreFor(byNo[294], "atk", false, true), 10);
  assert.strictEqual(app.scoreForParts(byNo[294], new Set(["card:buster"]), true), 30, "自选红卡魔放计入信长特性限定 20");
  // 降防 / 色卡耐性下降：仅自选榜、受宝具辅助开关控制
  assert.strictEqual(byNo[5].score.atk, 0, "尼禄 NP 防御力下降不计入标准增伤榜");
  assert.strictEqual(app.scoreForParts(byNo[5], new Set(["def_down"]), true), 20);
  assert.strictEqual(app.scoreForParts(byNo[5], new Set(["def_down"]), false), 0, "不计入宝具时不计算宝具降防");
  assert.strictEqual(app.scoreForParts(byNo[68], new Set(["def_down"]), true), 30, "冲田总司降防 30");
  assert.strictEqual(app.scoreForParts(byNo[68], new Set(["res_down"]), true), 10, "冲田总司耐性 10");
  assert.strictEqual(app.scoreForParts(byNo[68], new Set(["res:quick"]), true), 10);
  assert.strictEqual(app.scoreForParts(byNo[68], new Set(["res:arts"]), true), 0);
  assert.strictEqual(app.scoreForParts(byNo[432], new Set(["res_down"]), true), 10, "理查三色耐性只计最高一次 10");
  assert.strictEqual(app.scoreForParts(byNo[432], new Set(["res:quick", "res:arts", "res:buster"]), true), 10, "多选色卡耐性只计一次");
  assert.strictEqual(app.scoreForParts(byNo[432], new Set(["res:quick"]), true), 10);
  assert.strictEqual(app.scoreForParts(byNo[402], new Set(["def_down", "res:arts"]), true), 70, "大和武尊降防 20 + 蓝卡耐性 50");
  assert.strictEqual(app.partLabel("res:quick"), "绿卡耐性");
  assert.strictEqual(app.partMatches(byNo[432].sources.find((s) => s.kind === "NP").fx[0], "res:arts"), true);
  assert.strictEqual(app.partMatches(byNo[41].sources.find((s) => s.kind === "S3").fx.find((e) => e.exclude === "trait"), "atk_up"), true);

  // 维度下限联动：选增伤口径后，增伤下限按自选合计筛选
  const stDef = app.makeDefaultState();
  stDef.parts.add("def_down");
  stDef.dim = "custom";
  stDef.includeNP = true;
  stDef.mins.atk = "20";
  const rowsDef = app.filterAndSort(S, stDef);
  assert.ok(rowsDef.some((s) => s.no === 5), "尼禄标准增伤 0，但自选降防 20 满足自选合计≥20");
  assert.ok(rowsDef.every((s) => app.scoreForParts(s, stDef.parts, true) >= 20));
  stDef.mins.atk = "21";
  assert.ok(!app.filterAndSort(S, stDef).some((s) => s.no === 5), "自选合计 20 < 21 应被筛掉");
  const stCard = app.makeDefaultState();
  stCard.parts.add("card_up");
  stCard.dim = "custom";
  stCard.includeNP = true;
  stCard.mins.atk = "29";
  assert.ok(!app.filterAndSort(S, stCard).some((s) => s.no === 41), "斯忒诺标准增伤 40，但自选魔放 20 < 29 应被筛掉");
  stCard.mins.atk = "20";
  assert.ok(app.filterAndSort(S, stCard).some((s) => s.no === 41));
}

const jpOnly = JP.servants.filter((s) => !cnNos.has(s.no));
  assert.strictEqual(jpOnly.length, 29);
  assert.strictEqual(jpByNo[284].name, "阿尔托莉雅·卡斯特");
  assert.strictEqual(jpByNo[316].name, "奥伯龙");
  assert.deepStrictEqual(jpByNo[284].score, { atk: 150, charge: 50, crit: 0, def: 0, util: 0 });
  assert.ok(jpByNo[284].face.startsWith("https://static.atlasacademy.io/JP/"));

  const st = app.makeDefaultState();
  st.cards.add(1);
  st.rarities.add(5);
  const rowsJp = app.filterAndSort(JP.servants, st);
  assert.ok(rowsJp.length > 0);
  assert.ok(rowsJp.every((s) => s.cards.includes(1) && s.r === 5));

  assert.ok(DATA.traitCfg && DATA.traitCfg.traits && DATA.traitCfg.hidden.length > 0, "应内嵌更新数据所需的特性配置");
  assert.ok(Object.keys(JP.traits).length >= 40, "日服特性映射应完整");
}

// 13. 我的角色：账号数据解析、匹配与持有筛选
{
  const castoria = S.find((s) => s.no === 284);
  const oberon = S.find((s) => s.no === 316);
  const mash = S.find((s) => s.no === 1);
  const sortedIds = (arr) => arr.slice().sort((a, b) => a - b);

  // Chaldea 用户数据：按 curUserKey 选当前用户，region 识别服务器，servants 键为 svtId
  const chaldea = {
    version: 4,
    curUserKey: 0,
    users: [
      { name: "测试御主", region: "JP", servants: { [castoria.id]: {}, [oberon.id]: {}, 9999999: {} } },
      { name: "小号", region: "CN", servants: { [mash.id]: {} } },
    ],
  };
  let r = app.parseAccountText(JSON.stringify(chaldea));
  assert.strictEqual(r.source, "chaldea");
  assert.strictEqual(r.server, "jp");
  assert.strictEqual(r.sourceLabel, "Chaldea 用户数据");
  assert.ok(r.detail.includes("测试御主"));
  assert.deepStrictEqual(r.ids, sortedIds([castoria.id, oberon.id, 9999999]));
  assert.strictEqual(r.total, 3);

  const chaldeaCn = JSON.parse(JSON.stringify(chaldea));
  chaldeaCn.curUserKey = 1;
  r = app.parseAccountText(JSON.stringify(chaldeaCn));
  assert.strictEqual(r.server, "cn");
  assert.deepStrictEqual(r.ids, [mash.id]);
  assert.ok(r.detail.includes("小号"));

  const chaldeaNoKey = JSON.parse(JSON.stringify(chaldea));
  delete chaldeaNoKey.curUserKey;
  r = app.parseAccountText(JSON.stringify(chaldeaNoKey));
  assert.strictEqual(r.server, "jp", "缺少 curUserKey 时取拥有从者最多的用户");

  const chaldeaTw = { version: 4, curUserKey: 0, users: [{ name: "台服号", region: "TW", servants: { [mash.id]: {} } }] };
  r = app.parseAccountText(JSON.stringify(chaldeaTw));
  assert.strictEqual(r.server, null, "台/美/韩服不映射到国服或日服");

  // 国服抓包 base64（含换行）：userSvt + userSvtStorage 合并去重，friendCode 识别 cn
  const captureCn = {
    response: [{ nid: "login", resCode: "00", success: {} }],
    cache: {
      serverTime: 1766900000,
      replaced: {
        userGame: [{ userId: "10001", friendCode: "100123456789", name: "御主" }],
        userSvt: [
          { id: 1, svtId: castoria.id },
          { id: 2, svtId: oberon.id },
          { id: 3, svtId: castoria.id },
        ],
        userSvtStorage: [{ id: 9, svtId: mash.id }],
      },
      updated: {},
    },
  };
  const b64cn = Buffer.from(JSON.stringify(captureCn), "utf8").toString("base64");
  r = app.parseAccountText(b64cn.replace(/(.{76})/g, "$1\n"));
  assert.strictEqual(r.source, "capture");
  assert.strictEqual(r.sourceLabel, "FGO 登录抓包响应");
  assert.strictEqual(r.server, "cn");
  assert.deepStrictEqual(r.ids, sortedIds([mash.id, castoria.id, oberon.id]));
  assert.strictEqual(r.total, 3);

  // 日服抓包直接 JSON，9 位 friendCode 识别 jp
  const captureJp = {
    response: [{ nid: "login", resCode: "00", success: {} }],
    cache: { replaced: { userGame: [{ friendCode: "123456789" }], userSvt: [{ svtId: castoria.id }] } },
  };
  r = app.parseAccountText(JSON.stringify(captureJp));
  assert.strictEqual(r.source, "capture");
  assert.strictEqual(r.server, "jp");
  assert.deepStrictEqual(r.ids, [castoria.id]);

  // stats 导出风格（cache.replaced 白名单表）：仅 userSvtCollection 时回退，getNum>0 才算拥有
  const captureCol = {
    cache: {
      serverTime: 1,
      replaced: {
        userGame: [{ friendCode: "100123456789" }],
        userSvtCollection: [
          { svtId: castoria.id, getNum: 1 },
          { svtId: oberon.id, getNum: 0 },
        ],
      },
    },
  };
  r = app.parseAccountText(JSON.stringify(captureCol));
  assert.strictEqual(r.server, "cn");
  assert.deepStrictEqual(r.ids, [castoria.id]);

  // 简单 ID 列表
  r = app.parseAccountText(JSON.stringify({ ids: [castoria.id, "oops", -1, castoria.id] }));
  assert.strictEqual(r.source, "list");
  assert.strictEqual(r.server, null);
  assert.deepStrictEqual(r.ids, [castoria.id]);
  r = app.parseAccountText(JSON.stringify([mash.id, oberon.id]));
  assert.strictEqual(r.source, "list");
  assert.deepStrictEqual(r.ids, sortedIds([mash.id, oberon.id]));

  // 无效输入给出明确错误
  assert.throws(() => app.parseAccountText(""), /内容为空/);
  assert.throws(() => app.parseAccountText("这不是JSON"), /无法识别/);
  assert.throws(() => app.parseAccountText("{}"), /未找到拥有的从者/);
  assert.throws(() => app.parseAccountText(JSON.stringify({ users: [{ name: "空号", servants: {} }] })), /未找到拥有的从者/);

  // 匹配当前服务器数据
  const matched = app.matchServantIds([castoria.id, 9999999, oberon.id], S);
  assert.deepStrictEqual(matched.matched, [castoria.id, oberon.id]);
  assert.strictEqual(matched.unmatched, 1);

  // 持有筛选：仅已拥有 / 仅未拥有 / 与其它条件叠加 / 摘要 chip
  const owned = new Set([castoria.id, oberon.id]);
  let st = app.makeDefaultState();
  assert.strictEqual(st.ownedFilter, "all");
  st.ownedFilter = "owned";
  let rows = app.filterAndSort(S, st, owned);
  assert.strictEqual(rows.length, 2);
  assert.ok(names(rows).includes("奥伯龙") && names(rows).includes("阿尔托莉雅·卡斯特"));
  st.ownedFilter = "unowned";
  rows = app.filterAndSort(S, st, owned);
  assert.strictEqual(rows.length, S.length - 2);
  assert.ok(rows.every((s) => s.id !== castoria.id && s.id !== oberon.id));
  st.q = "卡斯特";
  st.ownedFilter = "owned";
  rows = app.filterAndSort(S, st, owned);
  assert.strictEqual(rows.length, 1);
  assert.strictEqual(rows[0].name, "阿尔托莉雅·卡斯特");
  st = app.makeDefaultState();
  st.ownedFilter = "owned";
  const chips = app.buildActiveChips(st);
  const ownChip = chips.find((c) => c.type === "ownedFilter");
  assert.ok(ownChip && ownChip.label.includes("拥有"));
  st.ownedFilter = "unowned";
  assert.ok(app.buildActiveChips(st).some((c) => c.type === "ownedFilter" && c.label.includes("未")));
  st.ownedFilter = "all";
  assert.ok(!app.buildActiveChips(st).some((c) => c.type === "ownedFilter"));
}

// 14. 手动勾选弹窗的搜索 / 状态筛选（filterOwnedPicker）
{
  const castoria = S.find((s) => s.no === 284);
  const oberon = S.find((s) => s.no === 316);
  const owned = new Set([castoria.id, oberon.id]);

  let rows = app.filterOwnedPicker(S, owned, "", "all");
  assert.strictEqual(rows.length, S.length, "全部模式返回所有从者");
  assert.ok(rows.every((s, i) => i === 0 || rows[i - 1].no <= s.no), "结果按图鉴号升序");

  rows = app.filterOwnedPicker(S, owned, "#284", "all");
  assert.deepStrictEqual(names(rows), ["阿尔托莉雅·卡斯特"], "支持 #图鉴号 搜索");
  rows = app.filterOwnedPicker(S, owned, "284", "all");
  assert.deepStrictEqual(names(rows), ["阿尔托莉雅·卡斯特"], "支持纯数字图鉴号搜索");

  rows = app.filterOwnedPicker(S, owned, "术士", "all");
  assert.ok(rows.length > 0 && rows.every((s) => s.cls === "caster"), "支持中文职阶搜索");
  rows = app.filterOwnedPicker(S, owned, "术士 蓝卡", "all");
  assert.ok(rows.length > 0 && rows.every((s) => s.cls === "caster" && s.cards.includes(1)), "多关键词按 AND 匹配并支持宝具色卡");
  assert.ok(names(rows).includes("阿尔托莉雅·卡斯特"));

  rows = app.filterOwnedPicker(S, owned, "", "owned");
  assert.strictEqual(rows.length, 2);
  assert.ok(rows.every((s) => owned.has(s.id)));
  rows = app.filterOwnedPicker(S, owned, "卡斯特", "owned");
  assert.deepStrictEqual(names(rows), ["阿尔托莉雅·卡斯特"]);

  rows = app.filterOwnedPicker(S, owned, "", "unowned");
  assert.strictEqual(rows.length, S.length - 2);
  assert.ok(rows.every((s) => !owned.has(s.id)));
  rows = app.filterOwnedPicker(S, null, "", "owned");
  assert.strictEqual(rows.length, 0, "空持有集合时已勾选列表为空");
  rows = app.filterOwnedPicker(S, null, "", "unowned");
  assert.strictEqual(rows.length, S.length, "空持有集合时未勾选列表为全部");
}

// 43. 昵称搜索、多关键词 AND 与精确图鉴号
{
  const byNo = Object.fromEntries(S.map((s) => [s.no, s]));
  assert.ok(app.NICKNAMES_BY_ID && Array.isArray(app.NICKNAMES_BY_ID[504500]), "NICKNAMES_BY_ID 应以 sv.id 为键");
  assert.ok(app.matchesQuery(byNo[284], "c呆"), "c呆 命中阿尔托莉雅·卡斯特");
  assert.ok(app.matchesQuery(byNo[284], "C呆"), "昵称大小写不敏感");
  assert.ok(app.matchesQuery(byNo[284], "术呆"), "术呆 别名命中");
  assert.ok(app.matchesQuery(byNo[316], "奥宝"), "奥宝 命中奥伯龙");
  assert.ok(app.matchesQuery(byNo[215], "CBA"), "CBA 命中斯卡蒂术阶");
  assert.ok(!app.matchesQuery(byNo[150], "c呆"), "c呆 不误命中梅林");
  const jpCaster = JP.servants.find((s) => s.id === 504500);
  if (jpCaster) assert.ok(app.matchesQuery(jpCaster, "c呆"), "日服从者共用昵称");

  assert.ok(app.matchesQuery(byNo[284], "阿尔托莉雅 卡斯特"), "多关键词全部命中 name");
  assert.ok(!app.matchesQuery(byNo[284], "阿尔托莉雅 潘德拉贡"), "任一关键词不命中则不匹配");
  assert.ok(app.matchesQuery(byNo[2], "阿尔托莉雅 潘德拉贡"), "蓝呆多关键词命中");

  let st = app.makeDefaultState();
  st.q = "28";
  assert.deepStrictEqual(names(app.filterAndSort(S, st)), ["亚历山大"], "纯数字精确匹配图鉴号 28，不带出 #128/#280");
  st.q = "#28";
  assert.deepStrictEqual(names(app.filterAndSort(S, st)), ["亚历山大"], "#28 精确匹配图鉴号");
  st.q = "c呆";
  const nickRows = app.filterAndSort(S, st);
  assert.ok(nickRows.some((s) => s.no === 284 && s.cls === "caster"), "昵称搜索走 filterAndSort 能搜到术阶 C呆");
  assert.ok(nickRows.every((s) => s.name === "阿尔托莉雅·卡斯特"), "c呆 子串同时命中水c呆的狂阶卡斯特，均为卡斯特");
}

// 44. effectKeysFor：效果筛选集合跟随宝具开关，排除 exclude 与 self_only，包含 tag 键
{
  const fake = {
    has: ["invincible", "atk_up", "np_gain"],
    sources: [
      { kind: "S1", name: "s1", fx: [
        { cat: "tag", k: "invincible", pts: 0 },
        { cat: "atk", k: "special_dmg", pts: 30, exclude: "trait" },
        { cat: "atk", k: "def_down", pts: 20, self_only: true },
      ] },
      { kind: "NP", name: "np", card: 2, fx: [
        { cat: "tag", k: "avoid", pts: 0 },
        { cat: "atk", k: "atk_up", pts: 20 },
      ] },
    ],
  };
  const sk = app.effectKeysFor(fake, false);
  const all = app.effectKeysFor(fake, true);
  assert.ok(sk.has("invincible"), "tag 类效果键 invincible 必须包含");
  assert.ok(!sk.has("avoid") && !sk.has("atk_up"), "不计宝具时不含宝具效果");
  assert.ok(!sk.has("special_dmg") && !sk.has("def_down"), "排除 exclude 与 self_only");
  assert.ok(all.has("avoid") && all.has("atk_up") && all.has("invincible"), "计宝具时含宝具效果");

  for (const sv of S.slice(0, 80)) {
    const expectAll = Array.from(new Set(sv.has)).sort();
    const gotAll = Array.from(app.effectKeysFor(sv, true)).sort();
    assert.deepStrictEqual(gotAll, expectAll, "全量效果集合应与 sv.has 一致");
  }
}

// 45. competitionRanks 并列名次 与 primaryScoreOf / visibleRowsFor
{
  assert.deepStrictEqual(app.competitionRanks([180, 150, 150, 70, 0]), [1, 2, 2, 4, 5]);
  assert.deepStrictEqual(app.competitionRanks([]), []);
  assert.deepStrictEqual(app.competitionRanks([50, 50, 50]), [1, 1, 1]);

  const cCaster = S.find((s) => s.no === 284);
  const st = app.makeDefaultState();
  assert.strictEqual(app.primaryScoreOf(cCaster, st), 70, "默认 C呆 主分增伤 70");
  st.parts = new Set(["card:arts"]);
  assert.strictEqual(app.primaryScoreOf(cCaster, st), 50, "自选蓝卡魔放主分为 50");

  const fakeRows = [
    { no: 1, score: { atk: 50 }, sources: [{ kind: "S1", fx: [{ cat: "atk", k: "atk_up", pts: 50 }] }] },
    { no: 2, score: { atk: 0 }, sources: [] },
  ];
  const vz = app.visibleRowsFor(fakeRows, Object.assign(app.makeDefaultState(), { hideZero: true }));
  assert.strictEqual(vz.rows.length, 1);
  assert.strictEqual(vz.total, 2);
  assert.strictEqual(vz.hiddenZero, 1);
  assert.strictEqual(vz.rows[0].no, 1);
  const noHide = app.visibleRowsFor(fakeRows, app.makeDefaultState());
  assert.strictEqual(noHide.rows.length, 2);
  assert.strictEqual(noHide.hiddenZero, 0);
}

// 46. 预设序列化往返、非法输入剔除、内置预设
{
  const view = { servants: S, traits: DATA.servers.cn.traits };
  const realTrait = Object.keys(DATA.servers.cn.traits)[0];
  const st = app.makeDefaultState();
  st.cards = new Set([1, 2]);
  st.classes = new Set(["saber", "archer"]);
  st.traits = new Set([realTrait]);
  st.effects = new Set(["invincible"]);
  st.mins = { atk: "50", charge: "", crit: "30", def: "", util: "" };
  st.parts = new Set(["card:arts", "special:神性"]);
  st.ownedFilter = "owned";
  st.includeNP = true;

  const ser = app.serializeFilterConfig(st);
  JSON.stringify(ser);
  const back = app.deserializeFilterConfig(ser, view);
  assert.deepStrictEqual(back.cards, new Set([1, 2]));
  assert.deepStrictEqual(back.classes, new Set(["saber", "archer"]));
  assert.deepStrictEqual(back.traits, new Set([realTrait]));
  assert.deepStrictEqual(back.effects, new Set(["invincible"]));
  assert.strictEqual(back.mins.atk, "50");
  assert.strictEqual(back.mins.crit, "30");
  assert.deepStrictEqual(back.parts, new Set(["card:arts", "special:神性"]));
  assert.strictEqual(back.dim, "custom", "含自选 parts 时恢复为自选榜");
  assert.strictEqual(back.ownedFilter, "owned");
  assert.strictEqual(back.includeNP, true);

  const bad = app.deserializeFilterConfig({
    classes: ["notAClass"], traits: ["notATrait"], effects: ["notAnEffect"],
    mins: { atk: "abc", charge: "30" }, parts: ["notAPart"],
    cards: [9], rarities: [99], ownedFilter: "weird", includeNP: "yes",
  }, view);
  assert.strictEqual(bad.classes.size, 0);
  assert.strictEqual(bad.traits.size, 0);
  assert.strictEqual(bad.effects.size, 0);
  assert.strictEqual(bad.parts.size, 0);
  assert.strictEqual(bad.mins.atk, "");
  assert.strictEqual(bad.mins.charge, "30");
  assert.strictEqual(bad.cards.size, 0);
  assert.strictEqual(bad.rarities.size, 0);
  assert.strictEqual(bad.ownedFilter, "all");
  assert.strictEqual(bad.includeNP, false);

  const nullBack = app.deserializeFilterConfig(null, view);
  assert.strictEqual(nullBack.dim, "atk");

  assert.strictEqual(app.BUILTIN_PRESETS.length, 2);
  for (const bp of app.BUILTIN_PRESETS) {
    assert.ok(bp.key && bp.name && bp.desc && bp.config);
    const s = app.deserializeFilterConfig(bp.config, view);
    assert.notStrictEqual(s.dim, "custom");
  }
}

// 47. 自选榜增伤下限摘要文案
{
  const st = app.makeDefaultState();
  st.parts = new Set(["card:arts"]);
  st.mins.atk = "50";
  const labels = app.buildActiveChips(st).map((c) => c.label);
  assert.ok(labels.includes("自选合计 ≥ 50"), "自选榜下限摘要显示自选合计");
  assert.ok(!labels.includes("增伤 ≥ 50"), "自选榜不再误写增伤");
  const st0 = app.makeDefaultState();
  st0.mins.atk = "50";
  assert.ok(app.buildActiveChips(st0).map((c) => c.label).includes("增伤 ≥ 50"), "非自选榜仍为增伤");
}

// 48. 「同时拥有 / 拥有其一」前置条件对所有已选「特性 + 效果」标签合并生效
{
  const mkSv = (id, traits, skillKeys, npKeys) => ({
    id, no: id, name: "T" + id, cls: "caster", r: 5, attr: "star", gender: "female",
    align1: "lawful", align2: "good", cards: [1], tags: [],
    score: { atk: 10, charge: 10, crit: 0, def: 0, util: 0 },
    has: skillKeys.concat(npKeys || []),
    traits,
    sources: [
      { kind: "skill", fx: skillKeys.map((k) => ({ k, cat: "buff", pts: 10 })) },
      ...(npKeys && npKeys.length ? [{ kind: "NP", fx: npKeys.map((k) => ({ k, cat: "buff", pts: 10 })) }] : []),
    ],
  });
  // A: 特性 tA + 技能效果 effA；B: 仅特性 tB；C: 仅技能效果 effB；D: 仅宝具效果 effNP；E: 特性 tB + 技能效果 effB（5★改4★用于基础条件隔离验证）
  const a = mkSv(1, ["tA"], ["effA"], []);
  const b = mkSv(2, ["tB"], [], []);
  const c = mkSv(3, [], ["effB"], []);
  const d = mkSv(4, [], [], ["effNP"]);
  const e5 = mkSv(5, ["tB"], ["effB"], []); e5.r = 4; e5.cls = "rider";
  const synth = [a, b, c, d, e5];
  const runIds = (fn) => {
    const st = app.makeDefaultState();
    fn(st);
    return app.filterAndSort(synth, st).map((s) => s.id).sort((x, y) => x - y);
  };

  // AND（同时拥有）：选中的特性与效果必须全部同时具备
  assert.deepStrictEqual(runIds((st) => { st.traits.add("tA"); st.effects.add("effA"); st.traitMode = "and"; }), [1],
    "同时拥有：只有同时具备 tA 和 effA 的 A 命中");
  // OR（拥有其一）：跨特性与效果合并，只要命中任意一个选中的标签即可
  assert.deepStrictEqual(runIds((st) => { st.traits.add("tA"); st.effects.add("effB"); st.traitMode = "or"; }), [1, 3, 5],
    "拥有其一：具备 tA 或 effB 任一标签的 A、C、E 命中（不再只对特性组内 OR）");
  // OR 仅选多个效果标签：拥有其中任一效果即可（旧逻辑效果永远 AND，本断言在旧逻辑下 RED）
  assert.deepStrictEqual(runIds((st) => { st.effects.add("effA"); st.effects.add("effB"); st.traitMode = "or"; }), [1, 3, 5],
    "拥有其一（仅效果标签）：拥有 effA 或 effB 任一效果的从者命中");
  // 对应 AND 多个效果标签仍需全具备
  assert.deepStrictEqual(runIds((st) => { st.effects.add("effA"); st.effects.add("effB"); st.traitMode = "and"; }), [],
    "同时拥有（仅效果标签）：需同时具备 effA 与 effB");

  // 效果标签仍遵循宝具开关口径（不计宝具时 effNP 不算，计宝具后才算）
  assert.deepStrictEqual(runIds((st) => { st.effects.add("effNP"); st.traitMode = "or"; st.includeNP = false; }), [],
    "拥有其一：不计宝具时宝具来源效果标签不命中");
  assert.deepStrictEqual(runIds((st) => { st.effects.add("effNP"); st.traitMode = "or"; st.includeNP = true; }), [4],
    "拥有其一：计入宝具后宝具来源效果标签可命中");

  // 基础条件（星级/职阶/色卡）不受「拥有其一」OR 影响，仍需全部满足
  assert.deepStrictEqual(runIds((st) => { st.traits.add("tA"); st.effects.add("effB"); st.traitMode = "or"; st.rarities.add(5); }), [1, 3],
    "基础条件星级 5★ 在拥有其一模式下仍然生效，排除 4★ 的 E");
  assert.deepStrictEqual(runIds((st) => { st.traits.add("tA"); st.effects.add("effB"); st.traitMode = "or"; st.classes.add("rider"); }), [5],
    "基础条件职阶 caster/rider 与标签 OR 互不穿透");
}

// 49. 增伤口径分组单选（魔放 / 特攻威力 / 降耐性下拉）：同组替换、跨组并存、清空回退维度
{
  const st = app.makeDefaultState();
  st.dim = "charge";
  st.baseDim = "charge";
  assert.strictEqual(typeof app.setGroupPart, "function", "应导出 setGroupPart");
  assert.strictEqual(typeof app.partGroupKey, "function", "应导出 partGroupKey");

  app.setGroupPart(st, "card_up", "card:arts");
  assert.deepStrictEqual(Array.from(st.parts), ["card:arts"]);
  assert.strictEqual(st.dim, "custom", "选择增伤口径后进入自选榜");
  assert.strictEqual(st.baseDim, "charge", "记录进入自选榜前的基准榜单");
  assert.strictEqual(app.partGroupKey(st.parts, "card_up"), "card:arts");

  app.setGroupPart(st, "card_up", "card:buster");
  assert.deepStrictEqual(Array.from(st.parts), ["card:buster"], "魔放下拉同组只保留最新选择的色卡");
  assert.strictEqual(app.partGroupKey(st.parts, "card_up"), "card:buster");
  assert.strictEqual(app.partGroupKey(st.parts, "special_dmg"), "");

  app.setGroupPart(st, "special_dmg", "special:龙");
  app.setGroupPart(st, "special_dmg", "special:神性");
  assert.deepStrictEqual(Array.from(st.parts).sort(), ["card:buster", "special:神性"], "不同分组可并存，同组仅保留一个");
  assert.strictEqual(app.partGroupKey(st.parts, "special_dmg"), "special:神性");

  app.setGroupPart(st, "card_up", "card_up");
  assert.deepStrictEqual(Array.from(st.parts).sort(), ["card_up", "special:神性"], "选择「全部魔放」时替换同组色卡");
  assert.strictEqual(app.partGroupKey(st.parts, "card_up"), "card_up");

  app.setGroupPart(st, "card_up", "");
  assert.deepStrictEqual(Array.from(st.parts), ["special:神性"], "下拉选回占位即清除该分组");
  assert.strictEqual(st.dim, "custom", "仍有其它分组选中时保持自选榜");

  app.setGroupPart(st, "special_dmg", "");
  assert.strictEqual(st.parts.size, 0);
  assert.strictEqual(st.dim, "charge", "全部清空后回到基准榜单");
  assert.strictEqual(app.partGroupKey(st.parts, "card_up"), "");
}

// 50. 已拥有从者羁绊：Chaldea / 抓包解析 + 图鉴号键映射
{
  const castoria = S.find((s) => s.no === 284);
  const oberon = S.find((s) => s.no === 316);
  const mash = S.find((s) => s.no === 1);
  assert.strictEqual(typeof app.resolveAccountImport, "function", "应导出 resolveAccountImport");

  // Chaldea 现行格式：servants 键为图鉴号 no，值含 bond / bondValue
  const chaldea = {
    version: 4, curUserKey: 0,
    users: [{
      name: "羁绊御主", region: "CN",
      servants: {
        [castoria.no]: { bond: 10, bondValue: 123456, cur: { lv: 90, bondLimit: 15 } },
        [oberon.no]: { bond: 6, bondValue: 50000 },
        [mash.no]: { bond: 0, bondValue: 0 },
        9999999: { bond: 5, bondValue: 1000 },
      },
    }],
  };
  let r = app.parseAccountText(JSON.stringify(chaldea));
  assert.strictEqual(r.source, "chaldea");
  assert.ok(r.ids.includes(castoria.no), "Chaldea 现行格式键为图鉴号");
  assert.deepStrictEqual(r.bonds[String(castoria.no)], { lv: 10, pts: 123456, ex: 5 });
  assert.strictEqual(r.bonds[String(mash.no)], undefined, "bond/bondValue 均为 0 不生成羁绊记录");
  assert.strictEqual(r.bondCount, 3);
  let res = app.resolveAccountImport(r, S);
  assert.deepStrictEqual(res.matched.slice().sort((a, b) => a - b), [castoria.id, oberon.id, mash.id].sort((a, b) => a - b));
  assert.strictEqual(res.unmatched, 1);
  assert.deepStrictEqual(res.bonds[String(castoria.id)], { lv: 10, pts: 123456, ex: 5 });
  assert.deepStrictEqual(res.bonds[String(oberon.id)], { lv: 6, pts: 50000, ex: 0 });
  assert.strictEqual(res.bonds[String(mash.id)], undefined);

  // Chaldea 梦火换算：玛修（图鉴号 1）基础上限 5，其余基础上限 10
  const mashBond = {
    version: 4, curUserKey: 0,
    users: [{
      region: "CN",
      servants: {
        [mash.no]: { bond: 10, bondValue: 500000, cur: { bondLimit: 10 } },
        [castoria.no]: { bond: 10, bondValue: 500000, cur: { bondLimit: 10 } },
      },
    }],
  };
  r = app.parseAccountText(JSON.stringify(mashBond));
  assert.strictEqual(r.bonds[String(mash.no)].ex, 5, "玛修 bondLimit=10 相当于已用 5 个梦火（基础上限 5）");
  assert.strictEqual(r.bonds[String(castoria.no)].ex, 0, "卡斯特 bondLimit=10 未使用梦火");

  // Chaldea 旧格式：servants 键为 svtId；dupServantMapping 折算回原图鉴号
  const legacy = {
    version: 4, curUserKey: 0,
    users: [{
      name: "旧档", region: "JP",
      dupServantMapping: { 9000001: oberon.no },
      servants: { [castoria.id]: { bond: 8, bondValue: 80000 }, 9000001: { bond: 3, bondValue: 3000 } },
    }],
  };
  r = app.parseAccountText(JSON.stringify(legacy));
  res = app.resolveAccountImport(r, S);
  assert.deepStrictEqual(res.matched.slice().sort((a, b) => a - b), [castoria.id, oberon.id].sort((a, b) => a - b), "旧 svtId 键可回退匹配，dup 键按 dupServantMapping 折算");
  assert.deepStrictEqual(res.bonds[String(castoria.id)], { lv: 8, pts: 80000, ex: 0 });
  assert.deepStrictEqual(res.bonds[String(oberon.id)], { lv: 3, pts: 3000, ex: 0 });

  // 抓包：userSvt 解析拥有；羁绊来自 userSvtCollection（friendshipRank / friendship / friendshipExceedCount），getNum=0 也读羁绊
  const capture = {
    response: [{ nid: "login", resCode: "00", success: {} }],
    cache: {
      replaced: {
        userGame: [{ friendCode: "100123456789" }],
        userSvt: [{ id: 1, svtId: castoria.id }, { id: 2, svtId: oberon.id }],
        userSvtCollection: [
          { svtId: castoria.id, getNum: 1, friendshipRank: 9, friendship: 200000, friendshipExceedCount: "0" },
          { svtId: oberon.id, getNum: 0, friendshipRank: 5, friendship: 52000, friendshipExceedCount: "2" },
          { svtId: 9999999, friendshipRank: 4, friendship: 100 },
        ],
      },
    },
  };
  r = app.parseAccountText(JSON.stringify(capture));
  assert.strictEqual(r.source, "capture");
  assert.deepStrictEqual(r.ids.slice().sort((a, b) => a - b), [castoria.id, oberon.id].sort((a, b) => a - b));
  assert.deepStrictEqual(r.bonds[String(castoria.id)], { lv: 9, pts: 200000, ex: 0 });
  assert.deepStrictEqual(r.bonds[String(oberon.id)], { lv: 5, pts: 52000, ex: 2 });
  assert.strictEqual(r.bondCount, 3);
  res = app.resolveAccountImport(r, S);
  assert.deepStrictEqual(res.bonds[String(castoria.id)], { lv: 9, pts: 200000, ex: 0 });
  assert.deepStrictEqual(res.bonds[String(oberon.id)], { lv: 5, pts: 52000, ex: 2 });
  assert.strictEqual(res.unmatched, 0);

  // 简单 ID 列表：无羁绊
  r = app.parseAccountText(JSON.stringify({ ids: [castoria.id] }));
  assert.strictEqual(r.bondCount, 0);
  assert.deepStrictEqual(r.bonds, {});
  res = app.resolveAccountImport(r, S);
  assert.deepStrictEqual(res.matched, [castoria.id]);
  assert.deepStrictEqual(res.bonds, {});
}

// 51. 隐藏满羁绊筛选：10绊且未用梦火（ex=0）、15绊隐藏
{
  assert.strictEqual(typeof app.isMaxBondHidden, "function", "应导出 isMaxBondHidden");
  assert.strictEqual(app.isMaxBondHidden({ lv: 10, pts: 100, ex: 0 }), true, "10绊无梦火隐藏");
  assert.strictEqual(app.isMaxBondHidden({ lv: 10, pts: 100 }), true, "缺少 ex 的旧记录按 0 处理");
  assert.strictEqual(app.isMaxBondHidden({ lv: 10, pts: 100, ex: 1 }), false, "10绊已吃梦火不隐藏");
  assert.strictEqual(app.isMaxBondHidden({ lv: 11, pts: 100, ex: 1 }), false, "11绊不隐藏");
  assert.strictEqual(app.isMaxBondHidden({ lv: 14, pts: 100, ex: 4 }), false, "14绊不隐藏");
  assert.strictEqual(app.isMaxBondHidden({ lv: 15, pts: 100, ex: 5 }), true, "15绊隐藏");
  assert.strictEqual(app.isMaxBondHidden({ lv: 15, pts: 100 }), true, "15绊旧记录也隐藏");
  assert.strictEqual(app.isMaxBondHidden({ lv: 9, pts: 100, ex: 0 }), false, "9绊不隐藏");
  assert.strictEqual(app.isMaxBondHidden(null), false);
  assert.strictEqual(app.isMaxBondHidden(undefined), false);

  const mkRow = (id, atk) => ({
    id,
    no: id,
    name: "T" + id,
    score: { atk },
    sources: atk > 0 ? [{ kind: "skill", fx: [{ cat: "atk", k: "atk_up", pts: atk }] }] : [],
  });
  const rows = [
    mkRow(1, 50),
    mkRow(2, 40),
    mkRow(3, 30),
    mkRow(4, 20),
    mkRow(5, 10),
    mkRow(6, 0),
    mkRow(7, 10),
    mkRow(8, 0),
  ];
  const bonds = new Map([
    [1, { lv: 10, pts: 100, ex: 0 }],
    [2, { lv: 15, pts: 100, ex: 5 }],
    [3, { lv: 10, pts: 100, ex: 1 }],
    [4, { lv: 14, pts: 100, ex: 4 }],
    [5, { lv: 9, pts: 100, ex: 0 }],
    [6, { lv: 15, pts: 100, ex: 5 }],
    // 7 无羁绊记录；8 0分且10绊无梦火
    [8, { lv: 10, pts: 100, ex: 0 }],
  ]);
  const st = app.makeDefaultState();
  assert.strictEqual(st.hideMaxBond, false, "默认不开启隐藏满羁绊");
  let res = app.visibleRowsFor(rows, st, bonds);
  assert.strictEqual(res.rows.length, 8);
  assert.strictEqual(res.hiddenMaxBond, 0);

  st.hideMaxBond = true;
  res = app.visibleRowsFor(rows, st, bonds);
  assert.deepStrictEqual(res.rows.map((r) => r.id), [3, 4, 5, 7], "仅保留 10绊有梦火 / 11~14绊 / 9绊 / 无羁绊记录");
  assert.strictEqual(res.total, 8);
  assert.strictEqual(res.hiddenMaxBond, 4, "隐藏 1、2、6、8 共 4 位");
  assert.strictEqual(res.hiddenZero, 0);

  // 与隐藏0分叠加：6 与 8 同时 0 分，先算 0 分隐藏，再算满羁绊隐藏，二者不重复计数
  st.hideZero = true;
  res = app.visibleRowsFor(rows, st, bonds);
  assert.deepStrictEqual(res.rows.map((r) => r.id), [3, 4, 5, 7]);
  assert.strictEqual(res.hiddenZero, 2, "6、8 为 0 分");
  assert.strictEqual(res.hiddenMaxBond, 2, "1、2 为剩余满羁绊（6、8 已被 0 分隐藏）");

  // 仅隐藏 0 分时，满羁绊不隐藏
  st.hideMaxBond = false;
  res = app.visibleRowsFor(rows, st, bonds);
  assert.deepStrictEqual(res.rows.map((r) => r.id), [1, 2, 3, 4, 5, 7]);
  assert.strictEqual(res.hiddenZero, 2);
  assert.strictEqual(res.hiddenMaxBond, 0);

  // 无羁绊数据（bonds 为空 / 未传）时开启开关不隐藏
  st.hideMaxBond = true;
  st.hideZero = false;
  res = app.visibleRowsFor(rows, st, new Map());
  assert.strictEqual(res.rows.length, 8);
  assert.strictEqual(res.hiddenMaxBond, 0);
  res = app.visibleRowsFor(rows, st);
  assert.strictEqual(res.rows.length, 8);
  assert.strictEqual(res.hiddenMaxBond, 0);
}

// 52. 吸顶偏移：表头紧贴维度标签栏下沿（顶栏高度 + 标签栏高度），不再写死像素
{
  assert.strictEqual(typeof app.stickyHeaderTops, "function", "应导出 stickyHeaderTops");
  assert.deepStrictEqual(app.stickyHeaderTops(59, 49), { dimBarTop: 59, headTop: 108 },
    "顶栏 59px + 标签栏 49px → 表头吸顶在 108px");
  assert.deepStrictEqual(app.stickyHeaderTops(80, 60), { dimBarTop: 80, headTop: 140 });
  assert.deepStrictEqual(app.stickyHeaderTops(59, 0), { dimBarTop: 59, headTop: 59 });
  assert.deepStrictEqual(app.stickyHeaderTops(undefined, null), { dimBarTop: 0, headTop: 0 });
  assert.deepStrictEqual(app.stickyHeaderTops(-5, NaN), { dimBarTop: 0, headTop: 0 });
}

// 53. 职阶 / 角色特性计数（分面计数）随当前筛选变化：选「已拥有」后按已拥有统计，且不因自身分面已选而清零
{
  assert.strictEqual(typeof app.facetCounts, "function", "应导出 facetCounts");
  const sum = (obj) => Object.values(obj).reduce((a, b) => a + b, 0);

  // 未筛选：与全服原始统计一致
  const allState = app.makeDefaultState();
  const allCounts = app.facetCounts(S, allState, new Set());
  const rawCls = {};
  const rawTraits = {};
  S.forEach((s) => {
    rawCls[s.cls] = (rawCls[s.cls] || 0) + 1;
    s.traits.forEach((t) => { rawTraits[t] = (rawTraits[t] || 0) + 1; });
  });
  assert.deepStrictEqual(allCounts.classes, rawCls, "未筛选时职阶计数 = 全服统计");
  assert.deepStrictEqual(allCounts.traits, rawTraits, "未筛选时特性计数 = 全服统计");
  assert.strictEqual(sum(allCounts.classes), S.length, "职阶计数合计 = 全服人数");

  // 已拥有：职阶计数合计 = 已拥有人数，逐项 = 已拥有中该职阶人数；特性同理
  const owned = new Set(S.filter((_, i) => i % 3 === 0).map((s) => s.id));
  const ownedServants = S.filter((s) => owned.has(s.id));
  assert.ok(ownedServants.length > 0 && ownedServants.length < S.length);
  const ownedState = Object.assign(app.makeDefaultState(), { ownedFilter: "owned" });
  const ownedCounts = app.facetCounts(S, ownedState, owned);
  assert.strictEqual(sum(ownedCounts.classes), ownedServants.length, "已拥有：职阶计数合计 = 已拥有人数");
  for (const c of Object.keys(allCounts.classes)) {
    const expect = ownedServants.filter((s) => s.cls === c).length;
    assert.strictEqual(ownedCounts.classes[c] || 0, expect, `已拥有：${c} 职阶计数`);
  }
  assert.strictEqual(ownedCounts.traits.divine || 0,
    ownedServants.filter((s) => s.traits.includes("divine")).length, "已拥有：神性计数");
  assert.ok(sum(ownedCounts.traits) < sum(allCounts.traits), "已拥有：特性计数应随持有收窄");

  // 未拥有：合计 = 全服 - 已拥有
  const unownedState = Object.assign(app.makeDefaultState(), { ownedFilter: "unowned" });
  const unownedCounts = app.facetCounts(S, unownedState, owned);
  assert.strictEqual(sum(unownedCounts.classes), S.length - ownedServants.length, "未拥有：职阶计数合计");

  // 选了职阶：职阶自身计数不因已选而清零（其他职阶仍显示人数），特性计数按该职阶收窄
  const clsState = Object.assign(app.makeDefaultState(), { ownedFilter: "owned" });
  clsState.classes.add("saber");
  const clsCounts = app.facetCounts(S, clsState, owned);
  assert.deepStrictEqual(clsCounts.classes, ownedCounts.classes, "已选职阶时职阶计数不变（排除自身分面条件）");
  const ownedSabers = ownedServants.filter((s) => s.cls === "saber");
  assert.strictEqual(clsCounts.traits.divine || 0,
    ownedSabers.filter((s) => s.traits.includes("divine")).length, "特性计数按 已拥有+剑士 收窄");

  // 选了特性（同时拥有）：特性自身计数不因已选而收窄，职阶计数按特性收窄
  const trState = Object.assign(app.makeDefaultState(), { ownedFilter: "owned" });
  trState.traits.add("divine");
  const trCounts = app.facetCounts(S, trState, owned);
  assert.deepStrictEqual(trCounts.traits, ownedCounts.traits, "同时拥有：已选特性时特性计数不因自身选择变化");
  assert.strictEqual(sum(trCounts.classes),
    ownedServants.filter((s) => s.traits.includes("divine")).length, "职阶计数按已选特性收窄");

  // 拥有其一（OR）：特性与效果同属 OR 条件，统计特性时同时排除已选效果；职阶计数仍按已选效果收窄
  const orState = Object.assign(app.makeDefaultState(), { ownedFilter: "owned", traitMode: "or" });
  orState.effects.add("charge");
  const orCounts = app.facetCounts(S, orState, owned);
  assert.deepStrictEqual(orCounts.traits, ownedCounts.traits, "拥有其一：特性计数不受已选效果影响");
  assert.strictEqual(sum(orCounts.classes),
    ownedServants.filter((s) => app.effectKeysFor(s, false).has("charge")).length, "拥有其一：职阶计数仍按已选效果收窄");

  // 搜索词同样驱动两个计数
  const qState = Object.assign(app.makeDefaultState(), { q: "卡斯特" });
  const qRows = app.filterAndSort(S, qState).length;
  const qCounts = app.facetCounts(S, qState, new Set());
  assert.strictEqual(sum(qCounts.classes), qRows, "搜索时职阶计数合计 = 搜索结果数");
}

console.log("app logic tests OK");