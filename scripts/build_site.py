"""Bundle src template + CSS + JS + build/site_data.json into one offline HTML file.

Usage:
    python scripts/build_site.py
"""
from __future__ import annotations

import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SRC_DIR = ROOT / "src"
DATA_PATH = ROOT / "build" / "site_data.json"
OUT_PATH = ROOT / "FGO辅助从者排行.html"


def _script_safe_json(payload: dict) -> str:
    """Compact JSON that is safe to embed inside a <script> tag."""
    return json.dumps(payload, ensure_ascii=False, separators=(",", ":")).replace("</", "<\\/")


def build_html(template: str, css: str, js: str, payload: dict) -> str:
    """Inline CSS, JS and data JSON into the HTML template."""
    html = template.replace("/*__CSS__*/", css)
    html = html.replace("/*__JS__*/", js)
    html = html.replace("/*__DATA__*/", _script_safe_json(payload))
    return html


def build_from_files() -> str:
    """Read src/* and build/site_data.json, return the complete HTML string."""
    template = (SRC_DIR / "template.html").read_text(encoding="utf-8")
    css = (SRC_DIR / "style.css").read_text(encoding="utf-8")
    js = "\n".join(
        (SRC_DIR / name).read_text(encoding="utf-8")
        for name in ("scoring.js", "site_data.js", "app.js")
    )
    payload = json.loads(DATA_PATH.read_text(encoding="utf-8"))
    return build_html(template, css, js, payload)


def main() -> None:
    html = build_from_files()
    OUT_PATH.write_text(html, encoding="utf-8")
    size_kb = OUT_PATH.stat().st_size / 1024
    print(f"wrote {OUT_PATH} ({size_kb:.0f} KB)")


if __name__ == "__main__":
    main()