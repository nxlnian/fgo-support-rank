"""Build the compact site payload from the Atlas Academy CN nice_servant export.

Usage:  python scripts/build_data.py
Output: build/site_data.json
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))

import scoring  # noqa: E402

DATA_PATHS = {
    "CN": ROOT / "fgo-support-rank" / "data" / "nice_servant_cn.json",
    "JP": ROOT / "fgo-support-rank" / "data" / "nice_servant_jp.json",
}
DATA_PATH = DATA_PATHS["CN"]
TRAITS_PATH = ROOT / "src" / "traits_zh.json"
OUT_PATH = ROOT / "build" / "site_data.json"
BUILD_DATE = "2026-12-28"
SERVERS = ("CN", "JP")

ALIGN1 = {
    "alignmentLawful": "lawful",
    "alignmentChaotic": "chaotic",
    "alignmentNeutral": "neutral",
}
ALIGN2 = {
    "alignmentGood": "good",
    "alignmentEvil": "evil",
    "alignmentBalanced": "balanced",
}


def parse_alignment(traits) -> tuple:
    a1, a2 = "other", "other"
    for t in traits:
        if t in ALIGN1:
            a1 = ALIGN1[t]
        if t in ALIGN2:
            a2 = ALIGN2[t]
    return a1, a2


def _asset(sv: dict, group: str):
    asc = (((sv.get("extraAssets") or {}).get(group) or {}).get("ascension") or {})
    return asc.get("3") or asc.get("1") or next(iter(asc.values()), None)


def _cd(sk: dict):
    cd = sk.get("coolDown") or []
    if isinstance(cd, list) and cd:
        return cd[-1]
    if isinstance(cd, int):
        return cd
    return None


def _skills_info(sv: dict) -> list:
    return [
        {
            "num": sk.get("num"),
            "name": sk.get("name") or "",
            "cd": _cd(sk),
            "detail": sk.get("detail") or "",
        }
        for sk in scoring.latest_skills(sv)
    ]


def _nps_info(sv: dict) -> list:
    return [
        {
            "card": int(np.get("card") or 0),
            "name": np.get("name") or "",
            "rank": np.get("rank") or "",
            "type": np.get("type") or "",
            "detail": np.get("detail") or "",
        }
        for np in scoring.latest_nps(sv)
    ]


def _record(sv: dict, visible: dict, name_map: dict | None = None) -> dict:
    ev = scoring.evaluate_servant(sv)
    trait_names = []
    for t in sv.get("traits") or []:
        name = t.get("name")
        if name in visible and name not in trait_names:
            trait_names.append(name)
    align1, align2 = parse_alignment([t.get("name") for t in (sv.get("traits") or [])])
    display_name = sv.get("name")
    if name_map is not None and sv.get("id") in name_map and name_map[sv.get("id")] is not None:
        display_name = name_map[sv.get("id")]
    return {
        "no": sv.get("collectionNo"),
        "id": sv.get("id"),
        "name": display_name,
        "cls": sv.get("className"),
        "r": sv.get("rarity"),
        "cards": ev["cards"],
        "attr": sv.get("attribute"),
        "gender": sv.get("gender"),
        "align1": align1,
        "align2": align2,
        "traits": trait_names,
        "face": _asset(sv, "faces"),
        "graph": _asset(sv, "charaGraph"),
        "atk": sv.get("atkMax"),
        "hp": sv.get("hpMax"),
        "score": ev["score"],
        "tags": ev["tags"],
        "has": ev["has"],
        "sources": ev["sources"],
        "skills": _skills_info(sv),
        "nps": _nps_info(sv),
    }


def build_payload(servants: list, trait_cfg: dict, date: str = BUILD_DATE,
                  server: str = "CN", name_map: dict | None = None) -> dict:
    base_visible = trait_cfg["traits"]
    hidden = set(trait_cfg.get("hidden") or [])
    playable = scoring.select_playable(servants)

    # Unknown traits (not in traits/hidden) fall back to "其他特性" with raw key as label.
    present = set()
    for sv in playable:
        for t in sv.get("traits") or []:
            name = t.get("name")
            if name:
                present.add(name)
    visible = dict(base_visible)
    for raw in sorted(present - set(visible) - hidden):
        visible[raw] = {"zh": raw, "g": "其他特性"}

    records = [_record(sv, visible, name_map) for sv in playable]
    records.sort(key=lambda r: r["no"])
    server_name = str(server).upper()
    return {
        "meta": {
            "date": date,
            "source": f"Atlas Academy {server_name} nice_servant.json",
            "dex": len(records),
            "server": server_name.lower(),
        },
        "traits": {raw: [v["zh"], v["g"]] for raw, v in visible.items() if raw in present},
        "servants": records,
    }


def build_all(cfg: dict, date: str = BUILD_DATE, data_paths: dict | None = None) -> dict:
    """Build payloads for every available server and return the combined site payload."""
    paths = data_paths or DATA_PATHS
    servers = {}
    cn_payload = None
    for server in SERVERS:
        path = paths.get(server)
        if not path or not path.exists():
            continue
        data = json.loads(path.read_text(encoding="utf-8"))
        name_map = None
        if server == "JP" and cn_payload is not None:
            name_map = {r["id"]: r["name"] for r in cn_payload["servants"]}
        payload = build_payload(data, cfg, date, server=server, name_map=name_map)
        servers[server.lower()] = payload
        if server == "CN":
            cn_payload = payload
    return {
        "traitCfg": {
            "traits": cfg["traits"],
            "hidden": cfg.get("hidden", []),
        },
        "servers": servers,
    }


def main() -> None:
    cfg = json.loads(TRAITS_PATH.read_text(encoding="utf-8"))
    combined = build_all(cfg, BUILD_DATE)
    OUT_PATH.parent.mkdir(parents=True, exist_ok=True)
    OUT_PATH.write_text(json.dumps(combined, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    size_kb = OUT_PATH.stat().st_size / 1024
    counts = ", ".join(f"{k.upper()}: {v['meta']['dex']}" for k, v in combined["servers"].items())
    print(f"wrote {OUT_PATH} ({size_kb:.0f} KB), servers -> {counts}")


if __name__ == "__main__":
    main()