#!/usr/bin/env python3
"""
Generates data/bundle.js so index.html works when opened directly via file://
(where browsers block fetch() calls to local JSON files).
When hosted on a web server (GitHub Pages, Replit, Vite, http.server),
app.js fetches the live JSON files directly with zero rebuild needed.
"""
import json
import os

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

def load(rel):
    with open(os.path.join(ROOT, rel), "r", encoding="utf-8") as f:
        return json.load(f)

def main():
    catalog = load("data/catalog.json")
    bundle = {
        "catalog": catalog,
        "tasks": load(catalog["tasks_file"]),
        "lessons": load(catalog["lessons_file"]) if catalog.get("lessons_file") else None,
        "hardware": {},
        "procedures": {},
        "coverage": {}
    }
    for c in catalog["calculators"]:
        cid = c["id"]
        bundle["hardware"][cid] = load(c["hardware_file"])
        bundle["procedures"][cid] = [load(pf) for pf in c["procedure_files"]]
        if c.get("coverage_file"):
            bundle["coverage"][cid] = load(c["coverage_file"])

    out_path = os.path.join(ROOT, "data/bundle.js")
    with open(out_path, "w", encoding="utf-8") as f:
        f.write("// Auto-generated offline fallback bundle. Run `python3 scripts/build_bundle.py` after adding packs.\n")
        f.write("window.__CALC_ROSETTA_BUNDLE__ = ")
        json.dump(bundle, f, ensure_ascii=False)
        f.write(";\n")
    print(f"Wrote offline fallback bundle to {out_path}")

if __name__ == "__main__":
    main()
