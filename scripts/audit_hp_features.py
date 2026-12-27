#!/usr/bin/env python3
"""
Behind-the-scenes HP Calculator Feature Cross-Check Auditor & Backlog Generator.

Compares CalcRosetta's 7 HP calculators (coverage, procedures, and 58 guided lessons)
against `reference/hp_museum_features.json` using the explicit mapping in
`reference/feature_task_map.json`.

Strictly read-only with respect to `data/` — never modifies any CalcRosetta app or
data files. Writes:
  - reference/hp_audit_report.md
  - reference/hp_backlog.md

Usage:
  python3 scripts/audit_hp_features.py
"""

import json
import os
import re
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
REF_DIR = os.path.join(ROOT, "reference")
FEATURES_PATH = os.path.join(REF_DIR, "hp_museum_features.json")
MAP_PATH = os.path.join(REF_DIR, "feature_task_map.json")
REPORT_PATH = os.path.join(REF_DIR, "hp_audit_report.md")
BACKLOG_PATH = os.path.join(REF_DIR, "hp_backlog.md")

NON_NATIVE_STRINGS = {"option", "pac", "-", "no", "none", "0", ""}


def load_json(path: str):
    with open(path, "r", encoding="utf-8") as f:
        return json.load(f)


def is_native_feature(val) -> bool:
    """Return True if a feature cell represents built-in native capability."""
    if val is None or val is False:
        return False
    if val is True:
        return True
    if isinstance(val, (int, float)):
        return val > 0
    if isinstance(val, str):
        return val.strip().lower() not in NON_NATIVE_STRINGS
    return False


def format_feat_val(val) -> str:
    if val is None:
        return "Absent"
    if val is True:
        return "Yes"
    if val is False:
        return "No"
    return str(val)


def evaluate_rule(features: dict, rule: dict) -> tuple[bool, list[str], list[str]]:
    """
    Evaluate a feature_task_map rule against a calculator's feature dict.
    Returns (supported, matched_details, missing_details).
    """
    all_of = rule.get("all_of", [])
    any_of = rule.get("any_of", [])

    matched = []
    missing = []

    all_ok = True
    for fid in all_of:
        val = features.get(fid)
        if is_native_feature(val):
            matched.append(f"`{fid}`={format_feat_val(val)}")
        else:
            all_ok = False
            missing.append(f"`{fid}`={format_feat_val(val)}")

    any_ok = True
    if any_of:
        any_matched = []
        any_missing = []
        for fid in any_of:
            val = features.get(fid)
            if is_native_feature(val):
                any_matched.append(f"`{fid}`={format_feat_val(val)}")
            else:
                any_missing.append(f"`{fid}`={format_feat_val(val)}")
        if any_matched:
            matched.extend(any_matched[:4] + (["..."] if len(any_matched) > 4 else []))
        else:
            any_ok = False
            missing.extend(any_missing[:4] + (["..."] if len(any_missing) > 4 else []))

    return (all_ok and any_ok), matched, missing


def lesson_compatibility(lesson: dict, calc_id: str, proc_set: set[str]) -> str:
    """Mirror app.js getLessonCompatibility + target_calculators / exclude_calculators."""
    targets = lesson.get("target_calculators") or []
    if targets and calc_id not in targets:
        return "untargeted"
    excludes = lesson.get("exclude_calculators") or []
    if calc_id in excludes:
        return "excluded"

    req_tasks = []
    for st in lesson.get("steps", []):
        for tid in st.get("task_ids", []):
            if tid not in req_tasks:
                req_tasks.append(tid)
    if not req_tasks:
        return "full"
    supported_count = sum(1 for tid in req_tasks if tid in proc_set)
    if supported_count == 0:
        return "none"
    if supported_count == len(req_tasks):
        return "full"
    return "partial"


def infer_archetype(features: dict) -> str:
    dom = str(features.get("domain", "")).lower()
    if is_native_feature(features.get("cas")) or is_native_feature(features.get("symbolic-operations")):
        return "cas"
    if "programming" in dom or (
        is_native_feature(features.get("selectable-word-size-1-64-bits"))
        and not is_native_feature(features.get("trigonometric-functions-sin-cos-etc"))
    ):
        return "programmer"
    if "financial" in dom and "scientific" not in dom:
        return "financial"
    if "graphing" in dom:
        return "graphing"
    return "scientific"


def classify_backlog_group(name: str, features: dict) -> str:
    n = name.upper()
    dom = str(features.get("domain", "")).lower()
    logic = str(features.get("logic-system", "")).lower()

    # Modern & Community RPN Hardware / Firmware
    if any(n.startswith(p) for p in ("C47", "R47", "DB48X", "DM", "PX-", "WP ", "WP43")):
        return "Modern & Community RPN"

    # Desktop, Vintage & Watch
    if any(n.startswith(p) for p in ("HP-9100", "HP-98", "HP-91", "HP-92", "HP-95", "HP-97", "HP-46", "HP-81", "HP-01", "HP-10 ")):
        return "Desktop, Vintage & Specialty"
    if n in ("HP-10", "HP-01", "HP-46", "HP-81", "HP-91", "HP-92", "HP-97", "HP-97S", "HP-95C"):
        return "Desktop, Vintage & Specialty"

    # RPL & HP Graphing
    if any(n.startswith(p) for p in ("HP-28", "HP-48", "HP 48", "HP 49", "HP 38G", "HP 39", "HP 40", "HP PRIME")) or "rpl" in logic:
        return "RPL & HP Graphing"

    # Pioneer Series (classic late-80s/90s HP clamshell/Pioneer chassis)
    if any(n.startswith(p) for p in ("HP-32S", "HP-20S", "HP-21S", "HP-22S", "HP-27S", "HP-17B", "HP 17B", "HP-19B", "HP 19B", "HP-18C", "HP-14B", "HP-10B", "HP 10B")):
        return "Pioneer & Clamshell Series"

    # Financial Classics & Modern Financial
    if "financial" in dom or any(n.startswith(p) for p in ("HP-12C", "HP 12C", "HP 20B", "HP 30B", "HP-37E", "HP-38", "HP-70", "HP-80", "HP-22")):
        return "Financial (Classic & Modern)"

    # Modern HP Scientific / School (2000s+)
    if any(n.startswith(p) for p in ("HP 33S", "HP 30S", "HP 10S", "HP 300S", "HP SMARTCALC", "HP 9G", "HP 9S", "HP 6S")):
        return "Modern HP Scientific & School"

    # Classic Scientific, Spice, Woodstock, Voyager, Expandable (HP-41)
    return "Classic Scientific, Voyager & Expandable"


def summarize_standout_features(features: dict) -> str:
    tags = []
    logic = features.get("logic-system")
    if logic:
        tags.append(str(logic))
    if is_native_feature(features.get("cas")):
        tags.append("CAS")
    elif is_native_feature(features.get("symbolic-operations")):
        tags.append("Symbolic")
    if is_native_feature(features.get("plotting-and-graphics-display")):
        tags.append("Graphics")
    if is_native_feature(features.get("matrix-operations")):
        tags.append("Matrices")
    if is_native_feature(features.get("complex-numbers")):
        tags.append("Complex")
    if is_native_feature(features.get("solver-root-finder")):
        tags.append("SOLVE")
    if is_native_feature(features.get("numeric-integration")):
        tags.append("∫dx")
    if is_native_feature(features.get("payment-pmt")):
        tags.append("TVM")
    if is_native_feature(features.get("net-present-value-npv")):
        tags.append("NPV/IRR")
    if is_native_feature(features.get("bond-price")):
        tags.append("Bonds")
    if is_native_feature(features.get("base-conversions-2-8-10-16")):
        tags.append("Base-N")
    if is_native_feature(features.get("selectable-word-size-1-64-bits")):
        tags.append("1-64b Word")
    if is_native_feature(features.get("physics-constants")):
        tags.append(f"Const({features['physics-constants']})")
    if is_native_feature(features.get("other-units")) or is_native_feature(features.get("centimeters-inches")):
        tags.append("Units")
    if is_native_feature(features.get("fractions")):
        tags.append("Fractions")
    if is_native_feature(features.get("programming-language-s")):
        tags.append(f"Prog({features['programming-language-s']})")
    if is_native_feature(features.get("rom-modules")):
        tags.append("ROM Modules")
    if features.get("additional-features"):
        extra = str(features["additional-features"])
        if len(extra) <= 36:
            tags.append(extra)
    return ", ".join(tags[:8]) if tags else "Basic arithmetic"


def generate_backlog(ref_doc: dict) -> str:
    models = ref_doc["models"]
    remaining = [
        (slug, m) for slug, m in models.items() if not m.get("calcrosetta_id")
    ]

    # Curated standout highlights computed dynamically from the fetched feature database
    curated_order = [
        ("hp_48gx", "Iconic RPL graphing benchmark; 128 KB RAM, Equation Library, Unit system, SOLVE, Matrices, 2D/3D plots — bridges HP-42S and HP 50g."),
        ("hp_41cx", "Most influential expandable RPN scientific; alphanumeric display, Time/Extended Functions built-in, massive ROM module ecosystem."),
        ("hp_32sii", "Beloved Pioneer RPN scientific; fractions, algebraic equations, SOLVE/∫dx, base conversions, complex ops — direct predecessor to HP 35s."),
        ("dm42n", "Flagship modern SwissMicros hardware running Free42 (HP-42S superset) with USB-C, high-contrast LCD, and full RPN workflow."),
        ("hp_15c_ce", "Official 2023 Collector's Edition of HP-15C (~100x faster ARM Nut emulation + extended memory); shares HP-15C layout with CE quirks."),
        ("hp_16c_ce", "Official Collector's Edition of HP-16C programmer calculator; modern availability for Track 8 Base-N learners."),
        ("hp_17bii", "Classic Pioneer financial/business solver with HP Solve formula engine, TVM, cash flows, and calendar math (RPN + ALG)."),
        ("hp_30b", "Modern high-speed HP financial calculator with RPN + ALG, TVM, depreciation, bonds, Black-Scholes, MIRR, and scientific trig/stats."),
        ("wp_34s", "Legendary community RPN scientific firmware (134 features): full distributions, complex, matrices, base-N, constants, and 34-digit internals."),
        ("r47", "Modern open-source community flagship (166 features, WP43/C47 lineage): universal RPN with deep math, stats, base-N, and financial ops."),
        ("hp_prime_g2", "Rev D hardware upgrade of HP Prime adding native Python alongside HP PPL, 256 MB RAM, and 512 MB flash."),
        ("hp_11c", "Classic Voyager RPN scientific sibling to HP-15C without matrices/complex/SOLVE — great minimalist scientific baseline."),
    ]

    lines = [
        "# CalcRosetta Internal HP / RPN Candidate Backlog",
        "",
        f"> Generated automatically from `{os.path.relpath(FEATURES_PATH, ROOT)}` "
        f"({ref_doc['model_count']} total models; 7 already in `data/catalog.json`, **{len(remaining)} remaining**).",
        "> Source: TangentSoft Enter RPN Comparator (`https://tangentsoft.com/rpn/compare/`), distilled from Museum of HP Calculators + modern updates.",
        "",
        "## Top Recommended Next Candidates",
        "",
        "| Model | Year | Archetype Fit | Features | Logic | Why It Fits CalcRosetta |",
        "| --- | --- | --- | ---: | --- | --- |",
    ]

    for slug, rationale in curated_order:
        m = models.get(slug)
        if not m:
            continue
        f = m["features"]
        arch = infer_archetype(f)
        year = str(f.get("introduction-date", "—"))[:7]
        logic = str(f.get("logic-system", "—"))
        lines.append(
            f"| **{m['display_name']}** | {year} | `{arch}` | {m['feature_count']} | {logic} | {rationale} |"
        )

    lines.append("")
    lines.append("## Complete Remaining Model Catalog by Family")
    lines.append("")

    group_order = [
        "Classic Scientific, Voyager & Expandable",
        "Pioneer & Clamshell Series",
        "RPL & HP Graphing",
        "Financial (Classic & Modern)",
        "Modern HP Scientific & School",
        "Modern & Community RPN",
        "Desktop, Vintage & Specialty",
    ]
    grouped: dict[str, list[tuple[str, dict]]] = {g: [] for g in group_order}
    for slug, m in remaining:
        grp = classify_backlog_group(m["display_name"], m["features"])
        grouped.setdefault(grp, []).append((slug, m))

    for grp in group_order:
        items = sorted(grouped.get(grp, []), key=lambda x: (-x[1]["feature_count"], x[1]["display_name"].lower()))
        if not items:
            continue
        lines.append(f"### {grp} ({len(items)})")
        lines.append("")
        lines.append("| Model | Year | Archetype | Feats | Standout Capabilities |")
        lines.append("| --- | --- | --- | ---: | --- |")
        for _, m in items:
            f = m["features"]
            year = str(f.get("introduction-date", "—"))[:7]
            arch = infer_archetype(f)
            standout = summarize_standout_features(f)
            lines.append(
                f"| {m['display_name']} | {year} | `{arch}` | {m['feature_count']} | {standout} |"
            )
        lines.append("")

    return "\n".join(lines) + "\n"


def main() -> int:
    if not os.path.isfile(FEATURES_PATH):
        print(f"ERROR: Missing {FEATURES_PATH}. Run `python3 scripts/fetch_hpmuseum.py` first.", file=sys.stderr)
        return 1
    if not os.path.isfile(MAP_PATH):
        print(f"ERROR: Missing {MAP_PATH}.", file=sys.stderr)
        return 1

    ref_doc = load_json(FEATURES_PATH)
    map_doc = load_json(MAP_PATH)
    catalog = load_json(os.path.join(ROOT, "data/catalog.json"))
    tasks_doc = load_json(os.path.join(ROOT, "data/tasks.json"))

    task_by_id = {t["id"]: t for t in tasks_doc["tasks"]}
    task_feature_map = map_doc["task_feature_map"]
    heuristics = map_doc.get("lesson_capability_heuristics", [])

    # Validate map task_ids against canonical data/tasks.json
    unknown_map_tasks = [tid for tid in task_feature_map if tid not in task_by_id]
    if unknown_map_tasks:
        print(f"WARNING: Unknown task_ids in feature_task_map.json: {unknown_map_tasks}", file=sys.stderr)

    # Load all lessons
    all_lessons = []
    for lp in catalog.get("lesson_files", []):
        doc = load_json(os.path.join(ROOT, lp))
        for lesson in doc.get("lessons", []):
            lesson_copy = dict(lesson)
            lesson_copy["_file"] = lp
            all_lessons.append(lesson_copy)

    # Load HP calculator coverage & procedures
    hp_ids = ref_doc["calcrosetta_hp_models"]
    calc_entries = {c["id"]: c for c in catalog["calculators"]}

    hp_procs: dict[str, set[str]] = {}
    hp_not_sup: dict[str, set[str]] = {}
    hp_hw_name: dict[str, str] = {}

    for cid in hp_ids:
        entry = calc_entries[cid]
        hw = load_json(os.path.join(ROOT, entry["hardware_file"]))
        hp_hw_name[cid] = hw["name"]
        cov = load_json(os.path.join(ROOT, entry["coverage_file"]))
        hp_not_sup[cid] = set(cov.get("not_supported_tasks", []))
        pset = set()
        for pf in entry["procedure_files"]:
            pdoc = load_json(os.path.join(ROOT, pf))
            for proc in pdoc.get("procedures", []):
                pset.add(proc["task_id"])
        hp_procs[cid] = pset

    # Audit each HP calculator
    per_calc_results = {}
    totals = {
        "missing_exact": 0,
        "missing_broad": 0,
        "overclaim_exact": 0,
        "overclaim_broad": 0,
        "lesson_task_conflicts": 0,
        "lesson_prompt_conflicts": 0,
        "exclusion_checks": 0,
    }

    for cid in hp_ids:
        ref_model = ref_doc["models"][cid]
        feats = ref_model["features"]
        procs = hp_procs[cid]
        not_sup = hp_not_sup[cid]

        missing_exact = []
        missing_broad = []
        overclaim_exact = []
        overclaim_broad = []

        # Track per-task reference status for lesson cross-checking
        ref_task_status = {}

        for tid, rule in sorted(task_feature_map.items()):
            ref_ok, matched, missing = evaluate_rule(feats, rule)
            ref_task_status[tid] = (ref_ok, matched, missing, rule)
            in_calc = tid in procs
            in_ns = tid in not_sup
            strict = rule.get("strictness", "exact")

            if ref_ok and not in_calc:
                item = {
                    "task_id": tid,
                    "title": task_by_id[tid]["title"],
                    "status": "in `not_supported_tasks`" if in_ns else "missing from procedures",
                    "matched": ", ".join(matched),
                    "note": rule.get("note", ""),
                }
                if strict == "exact":
                    missing_exact.append(item)
                    totals["missing_exact"] += 1
                else:
                    missing_broad.append(item)
                    totals["missing_broad"] += 1
            elif (not ref_ok) and in_calc:
                item = {
                    "task_id": tid,
                    "title": task_by_id[tid]["title"],
                    "missing": ", ".join(missing),
                    "note": rule.get("note", ""),
                }
                if strict == "exact":
                    overclaim_exact.append(item)
                    totals["overclaim_exact"] += 1
                else:
                    overclaim_broad.append(item)
                    totals["overclaim_broad"] += 1

        # Lesson cross-check
        lesson_task_conflicts = []
        lesson_prompt_conflicts = []
        exclusion_checks = []

        for lesson in all_lessons:
            compat = lesson_compatibility(lesson, cid, procs)
            lid = lesson["id"]
            ltitle = lesson["title"]

            if compat == "excluded":
                # Verify exclusion against reference features
                step_text = " ".join(
                    (st.get("prompt", "") + " " + st.get("formula", ""))
                    for st in lesson.get("steps", [])
                )
                lacked = []
                for h in heuristics:
                    rx_flags = 0 if h.get("case_sensitive") else re.IGNORECASE
                    if re.search(h["prompt_regex"], step_text, flags=rx_flags):
                        if not is_native_feature(feats.get(h["feature_id"])):
                            lacked.append(f"`{h['feature_id']}` ({h['label']})")
                exclusion_checks.append({
                    "lesson_id": lid,
                    "title": ltitle,
                    "confirmed_missing": lacked,
                })
                totals["exclusion_checks"] += 1
                continue

            if compat not in ("full", "partial"):
                continue

            # 1) Check mapped task_ids of this lesson
            lesson_tids = []
            for st in lesson.get("steps", []):
                for tid in st.get("task_ids", []):
                    if tid not in lesson_tids:
                        lesson_tids.append(tid)

            bad_tids = []
            for tid in lesson_tids:
                if tid in procs and tid in ref_task_status:
                    ref_ok, _, missing, rule = ref_task_status[tid]
                    if not ref_ok and rule.get("strictness") == "exact":
                        bad_tids.append(f"`{tid}` (missing {', '.join(missing)})")
            if bad_tids:
                lesson_task_conflicts.append({
                    "lesson_id": lid,
                    "title": ltitle,
                    "compat": compat,
                    "details": "; ".join(bad_tids),
                })
                totals["lesson_task_conflicts"] += 1

            # 2) Check prompt math-capability heuristics on step prompts & formulas
            step_prompts = " ".join(
                (st.get("prompt", "") + " " + st.get("formula", ""))
                for st in lesson.get("steps", [])
            )
            prompt_lacks = []
            for h in heuristics:
                rx_flags = 0 if h.get("case_sensitive") else re.IGNORECASE
                if re.search(h["prompt_regex"], step_prompts, flags=rx_flags):
                    if not is_native_feature(feats.get(h["feature_id"])):
                        prompt_lacks.append(f"{h['label']} (`{h['feature_id']}`=Absent)")
            if prompt_lacks:
                lesson_prompt_conflicts.append({
                    "lesson_id": lid,
                    "title": ltitle,
                    "compat": compat,
                    "has_calc_note": bool((lesson.get("calculator_notes") or {}).get(cid)),
                    "details": "; ".join(prompt_lacks),
                })
                totals["lesson_prompt_conflicts"] += 1

        per_calc_results[cid] = {
            "name": hp_hw_name[cid],
            "ref_name": ref_model["display_name"],
            "ref_feature_count": ref_model["feature_count"],
            "proc_count": len(procs),
            "not_sup_count": len(not_sup),
            "missing_exact": missing_exact,
            "missing_broad": missing_broad,
            "overclaim_exact": overclaim_exact,
            "overclaim_broad": overclaim_broad,
            "lesson_task_conflicts": lesson_task_conflicts,
            "lesson_prompt_conflicts": lesson_prompt_conflicts,
            "exclusion_checks": exclusion_checks,
        }

    # Build Markdown Audit Report
    report_lines = [
        "# HP Calculator Feature Cross-Check Audit Report",
        "",
        f"> Generated from `{os.path.relpath(FEATURES_PATH, ROOT)}` (fetched `{ref_doc['fetched_at']}`) "
        f"using `{os.path.relpath(MAP_PATH, ROOT)}`.",
        f"> Upstream reference: {ref_doc['source_url']} (Museum of HP Calculators distilled + TangentSoft updates).",
        "> **Read-only audit:** No files under `data/` were modified.",
        "",
        "## Executive Summary (7 HP Models in CalcRosetta)",
        "",
        "| Calculator | Ref Features | CalcRosetta Procs | Missing (Exact) | Missing (Broad) | Over-Claim (Exact) | Over-Claim (Broad) | Lesson Flags |",
        "| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |",
    ]

    for cid in hp_ids:
        r = per_calc_results[cid]
        lflags = len(r["lesson_task_conflicts"]) + len(r["lesson_prompt_conflicts"])
        report_lines.append(
            f"| **{r['name']}** (`{cid}`) | {r['ref_feature_count']} | {r['proc_count']} | "
            f"{len(r['missing_exact'])} | {len(r['missing_broad'])} | "
            f"{len(r['overclaim_exact'])} | {len(r['overclaim_broad'])} | {lflags} |"
        )

    report_lines.extend([
        "",
        f"- **Mapped canonical tasks audited:** {len(task_feature_map)} / {len(task_by_id)}",
        f"- **Exact potential missing features:** {totals['missing_exact']} (plus {totals['missing_broad']} broad/partial)",
        f"- **Exact potential over-claims / upstream omissions:** {totals['overclaim_exact']} (plus {totals['overclaim_broad']} broad/partial)",
        f"- **Guided lesson capability flags:** {totals['lesson_task_conflicts']} task-level + {totals['lesson_prompt_conflicts']} prompt-math heuristic flags across {len(all_lessons)} lessons",
        "",
        "---",
        "",
    ])

    for cid in hp_ids:
        r = per_calc_results[cid]
        report_lines.append(f"## {r['name']} (`{cid}` ← `{r['ref_name']}`)")
        report_lines.append("")

        # Potential Missing Features
        report_lines.append("### 1. Potential Missing Features (Reference says YES, CalcRosetta lacks procedure)")
        if not r["missing_exact"] and not r["missing_broad"]:
            report_lines.append("- None.")
        else:
            if r["missing_exact"]:
                report_lines.append("**High-confidence (exact mapping):**")
                for it in r["missing_exact"]:
                    report_lines.append(f"- `{it['task_id']}` ({it['title']}) — {it['status']}; Ref: {it['matched']}. _{it['note']}_")
            if r["missing_broad"]:
                report_lines.append("**Context-dependent (broad mapping):**")
                for it in r["missing_broad"]:
                    report_lines.append(f"- `{it['task_id']}` ({it['title']}) — {it['status']}; Ref: {it['matched']}. _{it['note']}_")
        report_lines.append("")

        # Potential Over-Claims
        report_lines.append("### 2. Potential Over-Claims or Upstream Omissions (CalcRosetta has procedure, Reference says NO/Option)")
        if not r["overclaim_exact"] and not r["overclaim_broad"]:
            report_lines.append("- None.")
        else:
            if r["overclaim_exact"]:
                report_lines.append("**High-confidence (exact mapping):**")
                for it in r["overclaim_exact"]:
                    report_lines.append(f"- `{it['task_id']}` ({it['title']}) — Ref missing: {it['missing']}. _{it['note']}_")
            if r["overclaim_broad"]:
                report_lines.append("**Context-dependent (broad mapping):**")
                for it in r["overclaim_broad"]:
                    report_lines.append(f"- `{it['task_id']}` ({it['title']}) — Ref missing: {it['missing']}. _{it['note']}_")
        report_lines.append("")

        # Guided Lessons Cross-Check
        report_lines.append("### 3. Guided Lessons Cross-Check")
        if not r["lesson_task_conflicts"] and not r["lesson_prompt_conflicts"] and not r["exclusion_checks"]:
            report_lines.append("- No conflicts detected.")
        else:
            for it in r["lesson_task_conflicts"]:
                report_lines.append(
                    f"- **[Task conflict | {it['compat']}]** `{it['lesson_id']}` ({it['title']}): {it['details']}"
                )
            for it in r["lesson_prompt_conflicts"]:
                note_tag = " *(has `calculator_notes` tip)*" if it["has_calc_note"] else ""
                report_lines.append(
                    f"- **[Prompt math | {it['compat']}]** `{it['lesson_id']}` ({it['title']}){note_tag}: {it['details']}"
                )
            for ex in r["exclusion_checks"]:
                if ex["confirmed_missing"]:
                    report_lines.append(
                        f"- **[Exclusion verified]** `{ex['lesson_id']}` ({ex['title']}): excluded & confirmed missing {', '.join(ex['confirmed_missing'])}."
                    )
                else:
                    report_lines.append(
                        f"- **[Exclusion review]** `{ex['lesson_id']}` ({ex['title']}): in `exclude_calculators`, no heuristic mismatch detected."
                    )
        report_lines.append("")

    report_md = "\n".join(report_lines) + "\n"
    with open(REPORT_PATH, "w", encoding="utf-8") as f:
        f.write(report_md)

    backlog_md = generate_backlog(ref_doc)
    with open(BACKLOG_PATH, "w", encoding="utf-8") as f:
        f.write(backlog_md)

    # Print clean summary + full report to stdout
    print(report_md)
    print(f"Saved audit report to {os.path.relpath(REPORT_PATH, ROOT)}")
    print(f"Saved candidate backlog to {os.path.relpath(BACKLOG_PATH, ROOT)}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
