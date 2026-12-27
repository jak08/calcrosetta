#!/usr/bin/env python3
"""
Fetch and normalize the HP / RPN calculator feature comparison database from
TangentSoft's open-source Calculator Comparator (https://tangentsoft.com/rpn/compare/),
which distills the Museum of HP Calculators feature tables plus corrections and
modern/community HP models.

All outputs stay strictly behind the scenes under `reference/`:
  - Raw cached downloads: reference/cache/  (gitignored)
  - Normalized dataset:   reference/hp_museum_features.json

Usage:
  python3 scripts/fetch_hpmuseum.py           # uses cache if present, else fetches once
  python3 scripts/fetch_hpmuseum.py --refresh # politely re-fetches from upstream
"""

import argparse
import datetime
import json
import os
import re
import subprocess
import sys
import time
import urllib.parse
import urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
REF_DIR = os.path.join(ROOT, "reference")
CACHE_DIR = os.path.join(REF_DIR, "cache")
OUT_JSON = os.path.join(REF_DIR, "hp_museum_features.json")

COMPARE_PAGE_URL = "https://tangentsoft.com/rpn/compare/"
USER_AGENT = "CalcRosetta-ReferenceAudit/1.0 (+https://github.com/jak08/calcrosetta)"

# Explicit canonical slug mapping for CalcRosetta's 7 HP calculators
CALCROSETTA_HP_SLUGS = {
    "HP-15C": "hp15c",
    "HP-42S": "hp42s",
    "HP 35s": "hp35s",
    "HP-12C": "hp12c",
    "HP-16C": "hp16c",
    "HP 50g": "hp50g",
    "HP Prime": "hpprime",
}

NODE_EXTRACTOR = r"""
const fs = require("fs");
const vm = require("vm");

const jsPath = process.argv[1];
const src = fs.readFileSync(jsPath, "utf8");
const idx = src.indexOf("})(this);");
if (idx === -1) {
  throw new Error("Unexpected compare.js format: missing Elm IIFE terminator");
}
const elmCore = src.slice(0, idx);

const initMatch = elmCore.match(
  /=\w+\(\{([A-Za-z_$][\w$]*):([A-Za-z_$][\w$]*),[A-Za-z_$][\w$]*:[A-Za-z_$][\w$]*,[A-Za-z_$][\w$]*:[A-Za-z_$][\w$]*,[A-Za-z_$][\w$]*:[A-Za-z_$][\w$]*\}\);[A-Za-z_$][\w$]*\(\{Main:/
);
if (!initMatch) {
  throw new Error("Could not locate Elm Main.init function in compare.js");
}
const initFnName = initMatch[2];
const hook = `;window.__INIT_RESULT = ${initFnName}(new Proxy({}, { get: function() { return ""; } }));`;

const sandbox = {
  console, Proxy, setTimeout, clearTimeout, setInterval, clearInterval,
  Math, Date, Object, Array, String, Number, Boolean, RegExp, Error,
  JSON, parseInt, parseFloat, isNaN, isFinite
};
sandbox.window = sandbox;
sandbox.self = sandbox;
sandbox.document = {};

vm.runInNewContext(elmCore + hook + "})(this);", sandbox);

const model = sandbox.__INIT_RESULT && sandbox.__INIT_RESULT.a;
if (!model || typeof model !== "object") {
  throw new Error("Elm Main.init did not return expected model record");
}

function elmListToArr(x) {
  const arr = [];
  let cur = x;
  while (cur && cur.$ === 1) {
    arr.push(cur.a);
    cur = cur.b;
  }
  return arr;
}

function rbToObj(x, acc = {}) {
  if (!x || typeof x !== "object" || x.$ !== -1) return acc;
  rbToObj(x.d, acc);
  acc[x.b] = x.c;
  rbToObj(x.e, acc);
  return acc;
}

function decodeMaybe(m) {
  if (!m || typeof m !== "object") return null;
  // Elm Maybe: Just a -> {$: 0, a: value}, Nothing -> {$: 1}
  if (m.$ === 0 && typeof m.a === "string") return m.a;
  return null;
}

function decodeCell(cell) {
  if (!cell || typeof cell !== "object") return null;
  // Catalog.elm: Absent(0) | Yes(1) | Option(2) | Pac(3) | Num Float(4) | Text String(5)
  switch (cell.$) {
    case 0: return null;
    case 1: return true;
    case 2: return "Option";
    case 3: return "Pac";
    case 4: return Number.isInteger(cell.a) ? cell.a : Number(cell.a);
    case 5: return String(cell.a);
    default: return null;
  }
}

let resolvedMap = null;
let categoriesRaw = null;
for (const v of Object.values(model)) {
  if (!v || typeof v !== "object") continue;
  if (v.$ === -1 && typeof v.b === "string") {
    const obj = rbToObj(v);
    if (obj["HP-15C"] && obj["HP Prime"] && obj["HP 50g"]) {
      resolvedMap = obj;
    }
  } else if (v.$ === 1 && v.a && typeof v.a === "object") {
    const arr = elmListToArr(v);
    if (arr.some(c => c && typeof c === "object" && Object.values(c).includes("General") && Object.values(c).some(x => x && x.$ === 1))) {
      categoriesRaw = arr;
    }
  }
}

if (!resolvedMap || !categoriesRaw) {
  throw new Error("Could not extract resolved calculators or categories from Elm model");
}

const categories = categoriesRaw.map(c => {
  const name = Object.values(c).find(x => typeof x === "string") || "";
  const featList = Object.values(c).find(x => x && typeof x === "object" && x.$ === 1);
  const features = elmListToArr(featList).map(f => ({ id: f.a, label: f.b }));
  return { name, features };
});

const models = [];
for (const [displayName, rec] of Object.entries(resolvedMap)) {
  const cellsTree = Object.values(rec).find(v => v && typeof v === "object" && v.$ === -1 && typeof v.b === "string");
  const maybeUrl = Object.values(rec).find(v => v && typeof v === "object" && (v.$ === 0 || v.$ === 1) && (v.$ === 1 || typeof v.a === "string"));
  const rawCells = cellsTree ? rbToObj(cellsTree) : {};
  const features = {};
  for (const [fid, cell] of Object.entries(rawCells)) {
    const decoded = decodeCell(cell);
    if (decoded !== null) {
      features[fid] = decoded;
    }
  }
  models.push({
    display_name: displayName,
    review_url: decodeMaybe(maybeUrl),
    features
  });
}

process.stdout.write(JSON.stringify({ categories, models }));
"""


def polite_download(url: str, dest_path: str, refresh: bool = False) -> tuple[str, bool]:
    """Download URL to dest_path politely, returning (content, fetched_from_network)."""
    os.makedirs(os.path.dirname(dest_path), exist_ok=True)
    if not refresh and os.path.isfile(dest_path) and os.path.getsize(dest_path) > 0:
        with open(dest_path, "r", encoding="utf-8") as f:
            return f.read(), False

    req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
    with urllib.request.urlopen(req, timeout=25) as resp:
        raw = resp.read().decode("utf-8")
    with open(dest_path, "w", encoding="utf-8") as f:
        f.write(raw)
    return raw, True


def slugify_model_name(name: str) -> str:
    """Produce a clean lowercase slug, preserving exact CalcRosetta HP IDs."""
    if name in CALCROSETTA_HP_SLUGS:
        return CALCROSETTA_HP_SLUGS[name]
    s = name.lower().replace("+", "_plus")
    s = re.sub(r"[^a-z0-9]+", "_", s).strip("_")
    return s


def main() -> int:
    parser = argparse.ArgumentParser(description="Fetch HP/RPN calculator feature database into reference/hp_museum_features.json")
    parser.add_argument("--refresh", action="store_true", help="Re-fetch upstream HTML/JS even if cached locally")
    args = parser.parse_args()

    os.makedirs(CACHE_DIR, exist_ok=True)

    html_cache = os.path.join(CACHE_DIR, "tangentsoft_compare.html")
    html, fetched_html = polite_download(COMPARE_PAGE_URL, html_cache, refresh=args.refresh)
    if fetched_html:
        print(f"Fetched {COMPARE_PAGE_URL} -> {os.path.relpath(html_cache, ROOT)}")
        time.sleep(0.75)  # Polite pause between upstream requests
    else:
        print(f"Using cached {os.path.relpath(html_cache, ROOT)}")

    m = re.search(r'<script\s+src="([^"]*compare\.js[^"]*)"', html)
    if not m:
        print("ERROR: Could not locate compare.js <script> tag in compare page HTML.", file=sys.stderr)
        return 1

    js_url = urllib.parse.urljoin(COMPARE_PAGE_URL, m.group(1))
    js_cache = os.path.join(CACHE_DIR, "tangentsoft_compare.js")
    _, fetched_js = polite_download(js_url, js_cache, refresh=args.refresh)
    if fetched_js:
        print(f"Fetched {js_url} -> {os.path.relpath(js_cache, ROOT)}")
    else:
        print(f"Using cached {os.path.relpath(js_cache, ROOT)}")

    proc = subprocess.run(
        ["node", "-e", NODE_EXTRACTOR, js_cache],
        capture_output=True,
        text=True,
        check=False,
    )
    if proc.returncode != 0:
        print(f"ERROR: Node extractor failed:\n{proc.stderr}", file=sys.stderr)
        return 1

    extracted = json.loads(proc.stdout)
    categories = extracted["categories"]
    raw_models = extracted["models"]

    models_by_slug = {}
    for entry in sorted(raw_models, key=lambda x: x["display_name"].lower()):
        display_name = entry["display_name"]
        slug = slugify_model_name(display_name)
        calcrosetta_id = CALCROSETTA_HP_SLUGS.get(display_name)
        features = dict(sorted(entry["features"].items()))
        models_by_slug[slug] = {
            "display_name": display_name,
            "calcrosetta_id": calcrosetta_id,
            "review_url": entry["review_url"],
            "feature_count": len(features),
            "features": features,
        }

    # Verify all 7 CalcRosetta HP calculators are present
    missing_hp = [cid for cid in CALCROSETTA_HP_SLUGS.values() if cid not in models_by_slug]
    if missing_hp:
        print(f"ERROR: Missing expected CalcRosetta HP models: {missing_hp}", file=sys.stderr)
        return 1

    out_doc = {
        "fetched_at": datetime.datetime.now(datetime.timezone.utc).replace(microsecond=0).isoformat(),
        "source_url": COMPARE_PAGE_URL,
        "bundle_url": js_url,
        "upstream_note": (
            "Distilled from Museum of HP Calculators (hpmuseum.org) feature tables plus "
            "TangentSoft Enter RPN Comparator updates/corrections (MIT / CC-BY-SA-4.0)."
        ),
        "category_count": len(categories),
        "feature_count": sum(len(c["features"]) for c in categories),
        "model_count": len(models_by_slug),
        "calcrosetta_hp_models": sorted(CALCROSETTA_HP_SLUGS.values()),
        "feature_catalog": categories,
        "models": models_by_slug,
    }

    with open(OUT_JSON, "w", encoding="utf-8") as f:
        json.dump(out_doc, f, indent=2, ensure_ascii=False)
        f.write("\n")

    print(
        f"Wrote {os.path.relpath(OUT_JSON, ROOT)}: "
        f"{out_doc['model_count']} models, {out_doc['category_count']} categories, "
        f"{out_doc['feature_count']} feature definitions."
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
