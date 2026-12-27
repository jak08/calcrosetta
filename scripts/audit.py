#!/usr/bin/env python3
"""
CalcRosetta Read-Only Static QA Auditor (scripts/audit.py)
Audits all guided lessons, canonical tasks, hardware specs, and procedures for:
  - Step-to-step (and self) answer spoilers in lesson prompts
  - Missing/empty hints, overly tight float tolerances, duplicate track orders
  - target_calculators compatibility against actual supported procedures
  - Procedure completeness (notes, step explain, lcd_preview presence)
  - Unused canonical task_ids and mismatched prerequisite_task_ids
"""
import json
import os
import re
import sys
from collections import defaultdict

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def load_json(rel_path):
    with open(os.path.join(ROOT, rel_path), "r", encoding="utf-8") as f:
        return json.load(f)


def answer_tokens(expected_answer, answer_format):
    """Build exact string patterns representing expected_answer for spoiler detection."""
    tokens = []
    if answer_format in ("hex", "bin", "text"):
        raw = str(expected_answer).strip()
        if len(raw) >= 2:
            tokens.append(raw)
        return tokens

    # Numeric answer
    try:
        num = float(expected_answer)
    except (TypeError, ValueError):
        return tokens

    # Skip tiny single-digit integers (0..9) as standalone spoiler signals to avoid
    # false positives on unrelated constants (e.g., "Step 2", "Year 2", "3 segments")
    if num.is_integer() and abs(num) < 10:
        return tokens

    # Build canonical representations: exact str, trimmed decimals, comma-formatted
    if num.is_integer():
        iv = int(round(num))
        tokens.append(str(iv))
        if abs(iv) >= 1000:
            tokens.append(f"{iv:,}")
    else:
        s = f"{num:.6f}".rstrip("0").rstrip(".")
        tokens.append(s)
        if abs(num) >= 1000:
            whole, frac = s.split(".")
            tokens.append(f"{int(whole):,}.{frac}")
        # Also check 2-decimal formatted version (e.g. 6.80 vs 6.8)
        s2 = f"{num:.2f}"
        if s2 not in tokens and len(s2) >= 4:
            tokens.append(s2)
            if abs(num) >= 1000:
                w2, f2 = s2.split(".")
                tokens.append(f"{int(w2):,}.{f2}")

    # Include Unicode minus variants for negative numbers
    expanded = []
    for tok in tokens:
        expanded.append(tok)
        if tok.startswith("-"):
            expanded.append("−" + tok[1:])
    return list(dict.fromkeys(expanded))


def token_in_prompt(token, prompt, is_hex=False):
    escaped = re.escape(token)
    if is_hex:
        # Match hex word optionally preceded by 0x / 0
        pattern = rf"(?<![0-9A-Fa-f])(?:0x|0X|0+)?{escaped}(?![0-9A-Fa-f])"
        return re.search(pattern, prompt, flags=re.IGNORECASE) is not None
    pattern = rf"(?<![\d.,]){escaped}(?![\d.])"
    return re.search(pattern, prompt) is not None


def main():
    catalog = load_json("data/catalog.json")
    tasks_doc = load_json(catalog["tasks_file"])
    tasks_list = tasks_doc.get("tasks", [])
    tasks_by_id = {t["id"]: t for t in tasks_list}

    # Load all calculators' procedures
    calc_procs = {}
    all_procedures = []  # (calc_id, pack_file, proc)
    for calc in catalog["calculators"]:
        cid = calc["id"]
        calc_procs[cid] = {}
        for pf in calc["procedure_files"]:
            pdoc = load_json(pf)
            for proc in pdoc.get("procedures", []):
                tid = proc["task_id"]
                calc_procs[cid][tid] = proc
                all_procedures.append((cid, pf, proc))

    # Load all lessons
    lesson_files = list(catalog.get("lesson_files", []))
    if catalog.get("lessons_file") and catalog["lessons_file"] not in lesson_files:
        lesson_files.append(catalog["lessons_file"])

    all_lessons = []  # (lesson_file, lesson)
    for lf in lesson_files:
        ldoc = load_json(lf)
        for lesson in ldoc.get("lessons", []):
            all_lessons.append((lf, lesson))

    # Collect findings
    lesson_spoilers = []
    lesson_missing_hints = []
    lesson_tight_tolerances = []
    lesson_dup_orders = []
    lesson_target_mismatches = []

    orders_by_track = defaultdict(list)
    lesson_used_tasks = set()

    for lf, lesson in all_lessons:
        lid = lesson["id"]
        track = lesson["track"]
        order = lesson["order"]
        orders_by_track[track].append((order, lid, lf))

        steps = lesson.get("steps", [])
        lesson_task_ids = set()
        for s in steps:
            for tid in s.get("task_ids", []):
                lesson_task_ids.add(tid)
                lesson_used_tasks.add(tid)

        # Check target_calculators support
        target_calcs = lesson.get("target_calculators") or []
        for tc in target_calcs:
            if tc not in calc_procs:
                lesson_target_mismatches.append(f"{lf} -> {lid}: unknown target calculator '{tc}'")
                continue
            missing = sorted(tid for tid in lesson_task_ids if tid not in calc_procs[tc])
            if missing:
                lesson_target_mismatches.append(
                    f"{lf} -> {lid}: target_calculator '{tc}' does not support task_ids {missing}"
                )

        # Check per-step hints, tolerances, and spoilers
        for idx, step in enumerate(steps):
            prompt = step.get("prompt", "")
            hint = step.get("hint")
            ans = step.get("expected_answer")
            fmt = step.get("answer_format", "number")
            tol = step.get("tolerance")

            if not isinstance(hint, str) or not hint.strip():
                lesson_missing_hints.append(f"{lf} -> {lid} Step {idx + 1}: missing or empty hint")

            if fmt == "number" and isinstance(ans, float) and not ans.is_integer():
                if tol is not None and tol <= 0:
                    lesson_tight_tolerances.append(
                        f"{lf} -> {lid} Step {idx + 1}: non-integer float answer {ans} has tolerance={tol}"
                    )

            # Check if Step idx's answer leaks into its own prompt or any later step's prompt
            toks = answer_tokens(ans, fmt)
            is_hex = (fmt == "hex")
            for later_idx in range(idx, len(steps)):
                later_prompt = steps[later_idx].get("prompt", "")
                matched = [tok for tok in toks if token_in_prompt(tok, later_prompt, is_hex=is_hex)]
                if matched:
                    kind = "SELF-SPOILER" if later_idx == idx else f"STEP {idx + 1} -> STEP {later_idx + 1} SPOILER"
                    lesson_spoilers.append(
                        f"{lf} -> {lid} [{kind}]: answer {ans!r} matched {matched} in Step {later_idx + 1} prompt"
                    )

    for track, items in orders_by_track.items():
        seen = defaultdict(list)
        for order, lid, lf in items:
            seen[order].append(f"{lid} ({lf})")
        for order, lids in sorted(seen.items()):
            if len(lids) > 1:
                lesson_dup_orders.append(f"Track '{track}' duplicate order={order}: {', '.join(lids)}")

    # Procedure checks
    proc_missing_notes = []
    proc_missing_explain = []
    proc_zero_lcd = []
    proc_bad_prereq_ids = []
    proc_used_tasks = set()

    for cid, pf, proc in all_procedures:
        tid = proc["task_id"]
        proc_used_tasks.add(tid)

        notes = proc.get("notes")
        if not isinstance(notes, str) or not notes.strip():
            proc_missing_notes.append(f"{pf} -> {tid}")

        # Gather all steps (top-level + branches)
        all_steps = []
        for sidx, st in enumerate(proc.get("steps", []), start=1):
            all_steps.append((f"step #{sidx}", st))
        for br in proc.get("branches", []) or []:
            bid = br.get("id", "?")
            for sidx, st in enumerate(br.get("steps", []), start=1):
                all_steps.append((f"branch '{bid}' step #{sidx}", st))

        lcd_count = 0
        for loc, st in all_steps:
            expl = st.get("explain")
            if not isinstance(expl, str) or not expl.strip():
                proc_missing_explain.append(f"{pf} -> {tid} ({loc})")
            lcd = st.get("lcd_preview")
            if isinstance(lcd, str) and lcd.strip():
                lcd_count += 1
        if lcd_count == 0:
            proc_zero_lcd.append(f"{pf} -> {tid}")

        for ptid in proc.get("prerequisite_task_ids", []) or []:
            if ptid not in tasks_by_id:
                proc_bad_prereq_ids.append(f"{pf} -> {tid}: unknown prerequisite_task_id '{ptid}'")
            elif ptid not in calc_procs[cid]:
                proc_bad_prereq_ids.append(
                    f"{pf} -> {tid}: prerequisite_task_id '{ptid}' not implemented by '{cid}'"
                )

    unused_by_procs = sorted(tid for tid in tasks_by_id if tid not in proc_used_tasks)
    unused_by_lessons = sorted(tid for tid in tasks_by_id if tid not in lesson_used_tasks)

    # Print comprehensive QA summary
    print("=== CalcRosetta Static QA Audit Summary ===")
    print(f"Lessons audited:       {len(all_lessons)} (across {len(lesson_files)} packs)")
    print(f"Procedures audited:    {len(all_procedures)} (across {len(catalog['calculators'])} calculators)")
    print(f"Canonical tasks:       {len(tasks_by_id)}")
    print()

    print("--- 1. Lesson Checks ---")
    print(f"  Prompt answer spoilers:         {len(lesson_spoilers)}")
    for msg in lesson_spoilers:
        print(f"    [!] {msg}")
    print(f"  Missing/empty step hints:       {len(lesson_missing_hints)}")
    for msg in lesson_missing_hints:
        print(f"    [!] {msg}")
    print(f"  Overly tight float tolerances:  {len(lesson_tight_tolerances)}")
    for msg in lesson_tight_tolerances:
        print(f"    [!] {msg}")
    print(f"  Duplicate track orders:         {len(lesson_dup_orders)}")
    for msg in lesson_dup_orders:
        print(f"    [!] {msg}")
    print(f"  target_calculators mismatches:  {len(lesson_target_mismatches)}")
    for msg in lesson_target_mismatches:
        print(f"    [!] {msg}")
    print()

    print("--- 2. Procedure & Task Registry Checks ---")
    print(f"  Procedures missing notes:       {len(proc_missing_notes)} / {len(all_procedures)}")
    if proc_missing_notes:
        for msg in proc_missing_notes[:15]:
            print(f"    [-] {msg}")
        if len(proc_missing_notes) > 15:
            print(f"    ... and {len(proc_missing_notes) - 15} more")
    print(f"  Steps missing explain:          {len(proc_missing_explain)}")
    for msg in proc_missing_explain[:20]:
        print(f"    [!] {msg}")
    print(f"  Procedures with 0 lcd_preview:  {len(proc_zero_lcd)} / {len(all_procedures)}")
    for msg in proc_zero_lcd[:15]:
        print(f"    [-] {msg}")
    print(f"  Mismatched prerequisite_task_ids: {len(proc_bad_prereq_ids)}")
    for msg in proc_bad_prereq_ids:
        print(f"    [!] {msg}")
    print(f"  Tasks unused by ANY procedure:  {len(unused_by_procs)}")
    for tid in unused_by_procs:
        print(f"    [!] {tid}")
    print(f"  Tasks not yet in a lesson:      {len(unused_by_lessons)} / {len(tasks_by_id)}")
    if unused_by_lessons:
        print(f"    (info) {', '.join(unused_by_lessons)}")

    critical_count = (
        len(lesson_spoilers)
        + len(lesson_missing_hints)
        + len(lesson_tight_tolerances)
        + len(lesson_dup_orders)
        + len(lesson_target_mismatches)
        + len(proc_missing_explain)
        + len(proc_bad_prereq_ids)
        + len(unused_by_procs)
    )
    print()
    if critical_count > 0:
        print(f"AUDIT FAILED: {critical_count} critical QA defect(s) found.")
        sys.exit(1)
    print("AUDIT PASSED: 0 critical QA defects across all lessons, procedures, and task links.")


if __name__ == "__main__":
    main()
