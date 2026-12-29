/* JS 评分/构建与 Python 产物一致性测试：node tests/test_js_parity.js */
"use strict";
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");

const ROOT = path.join(__dirname, "..");
const scoring = require(path.join(ROOT, "src", "scoring.js"));
const builder = require(path.join(ROOT, "src", "site_data.js"));

const combined = JSON.parse(fs.readFileSync(path.join(ROOT, "build", "site_data.json"), "utf8"));
assert.ok(combined.servers && combined.servers.cn && combined.servers.jp, "build/site_data.json 缺少 servers.cn/jp");
const cfg = JSON.parse(fs.readFileSync(path.join(ROOT, "src", "traits_zh.json"), "utf8"));
const rawCn = JSON.parse(fs.readFileSync(path.join(ROOT, "fgo-support-rank", "data", "nice_servant_cn.json"), "utf8"));
const rawJp = JSON.parse(fs.readFileSync(path.join(ROOT, "fgo-support-rank", "data", "nice_servant_jp.json"), "utf8"));

function firstDiff(a, b, at) {
  at = at || "$";
  if (a === b) return null;
  if (typeof a !== typeof b) return `${at}: type ${typeof a} (${JSON.stringify(a)}) !== ${typeof b} (${JSON.stringify(b)})`;
  if (a === null || b === null || typeof a !== "object") {
    return `${at}: ${JSON.stringify(a)} !== ${JSON.stringify(b)}`;
  }
  if (Array.isArray(a) !== Array.isArray(b)) return `${at}: array mismatch`;
  if (Array.isArray(a)) {
    if (a.length !== b.length) return `${at}: length ${a.length} !== ${b.length}`;
    for (let i = 0; i < a.length; i++) {
      const d = firstDiff(a[i], b[i], `${at}[${i}]`);
      if (d) return d;
    }
    return null;
  }
  const ka = Object.keys(a).sort();
  const kb = Object.keys(b).sort();
  if (ka.join(",") !== kb.join(",")) return `${at}: keys [${ka.join(",")}] !== [${kb.join(",")}]`;
  for (const k of ka) {
    const d = firstDiff(a[k], b[k], `${at}.${k}`);
    if (d) return d;
  }
  return null;
}

function checkPayload(label, got, expected) {
  assert.strictEqual(got.meta.date, expected.meta.date, `${label}: date`);
  assert.strictEqual(got.servants.length, expected.servants.length, `${label}: servant count`);
  const diff = firstDiff(got, expected, label);
  assert.strictEqual(diff, null, `JS 与 Python 产物不一致：${diff}`);
}

// 1. CN 全量一致
const cnExpected = combined.servers.cn;
const cnGot = builder.buildPayload(rawCn, cfg, cnExpected.meta.date, "CN", null);
checkPayload("CN", cnGot, cnExpected);

// 2. JP 全量一致（用 CN 的 id→name 覆盖同 id 从者显示名）
const cnNameMap = {};
for (const s of cnExpected.servants) cnNameMap[s.id] = s.name;
const jpExpected = combined.servers.jp;
const jpGot = builder.buildPayload(rawJp, cfg, jpExpected.meta.date, "JP", cnNameMap);
checkPayload("JP", jpGot, jpExpected);

// 3. 抽样核对：奥伯龙 / 卡斯特 / 梅林（CN）与 JP 独有从者
const byNo = Object.fromEntries(cnGot.servants.map((s) => [s.no, s]));
assert.strictEqual(byNo[316].name, "奥伯龙");
assert.deepStrictEqual(byNo[316].score, { atk: 180, charge: 70, crit: 0, def: 0, util: 0 });
assert.strictEqual(byNo[284].score.atk, 150);
assert.strictEqual(byNo[284].score.charge, 50);
assert.ok(byNo[284].has.includes("np_gain"));
assert.strictEqual(byNo[444].score.charge, 40);
assert.strictEqual(byNo[150].score.crit, 200);
assert.strictEqual(byNo[150].score.charge, 30);
assert.ok(jpGot.servants.some((s) => !cnExpected.servants.some((c) => c.no === s.no)), "JP 应包含 CN 尚未实装的从者");
assert.ok(jpGot.servants.filter((s) => cnNameMap[s.id]).every((s) => s.name === cnNameMap[s.id]), "JP 同 id 从者应使用 CN 译名");

console.log(`js parity OK (CN ${cnGot.servants.length}, JP ${jpGot.servants.length})`);
void scoring;