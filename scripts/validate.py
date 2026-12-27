#!/usr/bin/env python3
"""
Automated Gatekeeper for CalcRosetta.
Run this after adding or editing any JSON pack:
    python3 scripts/validate.py

Checks:
1. Valid JSON syntax across catalog, tasks, hardware, and procedure files.
2. Required top-level fields and structural types.
3. Cross-reference integrity:
   - Every procedure task_id exists in data/tasks.json.
   - Every step key_id exists in that calculator's hardware file.
   - Every step shift layer exists in that calculator's shift_layers.
   - Every menu_select step has a valid menu_index within soft_menu_slots.
4. No duplicate key IDs or duplicate task IDs.
"""
import json
import os
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
errors = []

def load_json(rel_path):
    full = os.path.join(ROOT, rel_path)
    if not os.path.exists(full):
        errors.append(f"MISSING FILE: {rel_path}")
        return None
    try:
        with open(full, "r", encoding="utf-8") as f:
            return json.load(f)
    except json.JSONDecodeError as e:
        errors.append(f"INVALID JSON in {rel_path}: {e}")
        return None

def main():
    catalog = load_json("data/catalog.json")
    if not catalog:
        finish()

    tasks_doc = load_json(catalog.get("tasks_file", "data/tasks.json"))
    if not tasks_doc:
        finish()

    cat_ids = {c["id"] for c in tasks_doc.get("categories", [])}
    task_ids = set()
    for t in tasks_doc.get("tasks", []):
        tid = t.get("id")
        if tid in task_ids:
            errors.append(f"DUPLICATE TASK ID in tasks.json: {tid}")
        task_ids.add(tid)
        if t.get("category") not in cat_ids:
            errors.append(f"UNKNOWN CATEGORY '{t.get('category')}' for task '{tid}'")

    valid_tracks = {
        "foundations",
        "algebra",
        "trig_vectors",
        "stats_prob",
        "finance",
        "calculus_graphing",
        "linear_algebra",
        "base_n_capstones",
    }
    valid_archetypes = {"scientific", "graphing", "financial", "programmer", "cas"}
    catalog_calc_ids = {c.get("id") for c in catalog.get("calculators", []) if isinstance(c, dict) and c.get("id")}

    coverage_rows = []

    for calc_entry in catalog.get("calculators", []):
        cid = calc_entry["id"]
        hw = load_json(calc_entry["hardware_file"])
        if not hw:
            continue
        if hw.get("id") != cid:
            errors.append(f"ID MISMATCH in {calc_entry['hardware_file']}: expected '{cid}', got '{hw.get('id')}'")

        arch = hw.get("archetype")
        if arch is not None and arch not in valid_archetypes:
            errors.append(
                f"INVALID archetype '{arch}' in {calc_entry['hardware_file']} "
                f"(expected one of {sorted(valid_archetypes)})"
            )
        rec_tracks = hw.get("recommended_tracks")
        if rec_tracks is not None:
            if not isinstance(rec_tracks, list) or not all(isinstance(rt, str) for rt in rec_tracks):
                errors.append(f"INVALID recommended_tracks in {calc_entry['hardware_file']}: must be an array of track ID strings")
            else:
                seen_rt = set()
                for rt in rec_tracks:
                    if rt not in valid_tracks:
                        errors.append(f"UNKNOWN recommended_tracks entry '{rt}' in {calc_entry['hardware_file']} (valid: {sorted(valid_tracks)})")
                    elif rt in seen_rt:
                        errors.append(f"DUPLICATE recommended_tracks entry '{rt}' in {calc_entry['hardware_file']}")
                    seen_rt.add(rt)

        dims = hw.get("dimensions")
        if dims is not None:
            if not isinstance(dims, dict):
                errors.append(f"INVALID dimensions in {calc_entry['hardware_file']}: must be an object")
            else:
                orient = dims.get("orientation")
                if orient is not None and orient not in ("portrait", "landscape"):
                    errors.append(f"INVALID dimensions.orientation '{orient}' in {cid} (expected 'portrait' or 'landscape')")
                for dim_key in ("width_mm", "height_mm"):
                    val = dims.get(dim_key)
                    if val is not None and (isinstance(val, bool) or not isinstance(val, (int, float)) or val <= 0):
                        errors.append(f"INVALID dimensions.{dim_key} '{val}' in {cid} (must be positive number)")
                mw = dims.get("max_width_px")
                if mw is not None and (isinstance(mw, bool) or not isinstance(mw, int) or mw < 200):
                    errors.append(f"INVALID dimensions.max_width_px '{mw}' in {cid} (must be integer >= 200)")

        key_ids = set()
        for k in hw.get("keys", []):
            kid = k.get("id")
            if kid in key_ids:
                errors.append(f"DUPLICATE KEY ID '{kid}' in {cid}")
            key_ids.add(kid)

        disp = hw.get("display") or {}
        for color_key in ("bg_color", "text_color"):
            cval = disp.get(color_key)
            if cval is not None and (not isinstance(cval, str) or not cval.strip()):
                errors.append(f"INVALID display.{color_key} '{cval}' in {cid}")
        fs = disp.get("font_style")
        if fs is not None and fs not in ("7-segment", "dot-matrix", "graphing"):
            errors.append(f"INVALID display.font_style '{fs}' in {cid}")
        anns = disp.get("annunciators")
        if anns is not None and (not isinstance(anns, list) or not all(isinstance(a, str) and a.strip() for a in anns)):
            errors.append(f"INVALID display.annunciators in {cid}: must be an array of non-empty strings")
        ta = disp.get("text_align")
        if ta is not None and ta not in ("right", "left", "stack"):
            errors.append(f"INVALID display.text_align '{ta}' in {cid} (expected 'right', 'left', or 'stack')")
        is_touch = disp.get("is_touchscreen")
        if is_touch is not None and not isinstance(is_touch, bool):
            errors.append(f"INVALID display.is_touchscreen '{is_touch}' in {cid} (must be boolean)")
        pal = disp.get("palette")
        if pal is not None:
            if not isinstance(pal, dict):
                errors.append(f"INVALID display.palette in {cid}: must be an object")
            else:
                allowed_pal_keys = {"bg", "text", "soft_bg", "soft_text", "soft_active_bg", "header_bg", "header_text"}
                for pk, pv in pal.items():
                    if pk not in allowed_pal_keys:
                        errors.append(f"UNKNOWN display.palette key '{pk}' in {cid}")
                    elif not isinstance(pv, str) or not pv.strip():
                        errors.append(f"INVALID display.palette.{pk} '{pv}' in {cid}")

        shift_layers = set(hw.get("shift_layers", {}).keys())
        soft_slots = disp.get("soft_menu_slots", 0)
        touchscreen_menus = bool(is_touch)

        calc_implemented = set()
        for p_file in calc_entry.get("procedure_files", []):
            pack = load_json(p_file)
            if not pack:
                continue
            if pack.get("calculator_id") != cid:
                errors.append(f"CALCULATOR ID MISMATCH in {p_file}: expected '{cid}', got '{pack.get('calculator_id')}'")

            def validate_steps(step_list, ctx_label):
                for idx, step in enumerate(step_list, start=1):
                    stype = step.get("type")
                    if stype not in ("key", "input", "menu_select", "note"):
                        errors.append(f"INVALID STEP TYPE '{stype}' in {ctx_label} step {idx}")
                    kid = step.get("key_id")
                    if stype == "key":
                        if not kid or kid not in key_ids:
                            errors.append(f"UNKNOWN KEY_ID '{kid}' in {ctx_label} step {idx}")
                    elif stype == "menu_select":
                        if touchscreen_menus:
                            if kid is not None and kid not in key_ids:
                                errors.append(f"UNKNOWN KEY_ID '{kid}' in {ctx_label} step {idx}")
                        else:
                            if not kid or kid not in key_ids:
                                errors.append(f"UNKNOWN KEY_ID '{kid}' in {ctx_label} step {idx}")
                    sh = step.get("shift")
                    if sh and sh not in shift_layers:
                        errors.append(f"UNKNOWN SHIFT '{sh}' in {ctx_label} step {idx} (valid: {sorted(shift_layers)})")
                    if stype == "menu_select":
                        mi = step.get("menu_index")
                        if mi is None or not (0 <= mi < soft_slots):
                            errors.append(f"INVALID menu_index '{mi}' in {ctx_label} step {idx} (slots={soft_slots})")

            seen_tasks = set()
            for proc in pack.get("procedures", []):
                tid = proc.get("task_id")
                if tid not in task_ids:
                    errors.append(f"UNKNOWN TASK ID '{tid}' in {p_file} (not in tasks.json)")
                if tid in seen_tasks:
                    errors.append(f"DUPLICATE PROCEDURE for '{tid}' in {p_file}")
                seen_tasks.add(tid)
                calc_implemented.add(tid)

                prereq_ids = proc.get("prerequisite_task_ids")
                if prereq_ids is not None:
                    if not isinstance(prereq_ids, list):
                        errors.append(f"INVALID prerequisite_task_ids in {p_file} -> {tid}: must be an array")
                    else:
                        for ptid in prereq_ids:
                            if not isinstance(ptid, str) or ptid not in task_ids:
                                errors.append(f"UNKNOWN prerequisite_task_id '{ptid}' in {p_file} -> {tid}")

                proc_steps = proc.get("steps")
                branches = proc.get("branches")
                if proc_steps is None or not isinstance(proc_steps, list):
                    errors.append(f"MISSING OR INVALID steps array in {p_file} -> {tid}")
                    proc_steps = []

                has_branches = isinstance(branches, list) and len(branches) > 0
                if len(proc_steps) == 0 and not has_branches:
                    errors.append(f"EMPTY steps array in {p_file} -> {tid} (must have steps or non-empty branches)")

                validate_steps(proc_steps, f"{p_file} -> {tid}")

                if branches is not None:
                    if not isinstance(branches, list) or len(branches) == 0:
                        errors.append(f"INVALID branches in {p_file} -> {tid}: must be a non-empty array")
                    else:
                        seen_branch_ids = set()
                        for bidx, br in enumerate(branches, start=1):
                            if not isinstance(br, dict):
                                errors.append(f"INVALID branch #{bidx} in {p_file} -> {tid}: must be an object")
                                continue
                            bid = br.get("id")
                            blabel = br.get("label")
                            bsteps = br.get("steps")
                            if not isinstance(bid, str) or not bid.strip():
                                errors.append(f"MISSING branch.id in {p_file} -> {tid} branch #{bidx}")
                            elif bid in seen_branch_ids:
                                errors.append(f"DUPLICATE branch.id '{bid}' in {p_file} -> {tid}")
                            else:
                                seen_branch_ids.add(bid)
                            if not isinstance(blabel, str) or not blabel.strip():
                                errors.append(f"MISSING branch.label in {p_file} -> {tid} branch '{bid}'")
                            if not isinstance(bsteps, list) or len(bsteps) == 0:
                                errors.append(f"INVALID branch.steps in {p_file} -> {tid} branch '{bid}': must be non-empty array")
                            else:
                                validate_steps(bsteps, f"{p_file} -> {tid} [branch:{bid}]")

        cov_file = calc_entry.get("coverage_file")
        if cov_file:
            cov = load_json(cov_file)
            if cov:
                if cov.get("calculator_id") != cid:
                    errors.append(f"COVERAGE ID MISMATCH in {cov_file}: expected '{cid}', got '{cov.get('calculator_id')}'")
                if not isinstance(cov.get("manual_title"), str) or not cov.get("manual_title").strip():
                    errors.append(f"INVALID manual_title in {cov_file}")
                pages = cov.get("total_manual_pages")
                if isinstance(pages, bool) or not isinstance(pages, int) or pages < 1:
                    errors.append(f"INVALID total_manual_pages '{pages}' in {cov_file}")

                not_sup = cov.get("not_supported_tasks")
                not_sup_set = set()
                if not isinstance(not_sup, list):
                    errors.append(f"INVALID not_supported_tasks in {cov_file}: must be an array")
                else:
                    for ntid in not_sup:
                        if ntid not in task_ids:
                            errors.append(f"UNKNOWN not_supported task_id '{ntid}' in {cov_file}")
                        if ntid in not_sup_set:
                            errors.append(f"DUPLICATE not_supported task_id '{ntid}' in {cov_file}")
                        if ntid in calc_implemented:
                            errors.append(f"CONFLICT in {cov_file}: '{ntid}' is listed in not_supported_tasks but IS implemented")
                        not_sup_set.add(ntid)

                chapters = cov.get("chapters")
                t12_done = t12_total = all_done = all_total = 0
                if not isinstance(chapters, list) or len(chapters) == 0:
                    errors.append(f"INVALID chapters in {cov_file}: must be a non-empty array")
                else:
                    for cidx, ch in enumerate(chapters, start=1):
                        if not isinstance(ch, dict):
                            errors.append(f"INVALID chapter #{cidx} in {cov_file}: must be an object")
                            continue
                        if not isinstance(ch.get("chapter"), str) or not ch["chapter"].strip():
                            errors.append(f"MISSING chapter title in {cov_file} chapter #{cidx}")
                        tier = ch.get("tier")
                        if tier not in (1, 2, 3) or isinstance(tier, bool):
                            errors.append(f"INVALID tier '{tier}' in {cov_file} chapter #{cidx} (expected 1, 2, or 3)")
                        ptasks = ch.get("planned_tasks")
                        if not isinstance(ptasks, list) or len(ptasks) == 0:
                            errors.append(f"INVALID planned_tasks in {cov_file} chapter #{cidx}: must be non-empty array")
                            continue
                        for pidx, pt in enumerate(ptasks, start=1):
                            if not isinstance(pt, dict) or not isinstance(pt.get("title"), str) or not pt["title"].strip():
                                errors.append(f"INVALID planned_task #{pidx} in {cov_file} chapter #{cidx}")
                                continue
                            ptid = pt.get("task_id")
                            if ptid is not None:
                                if not isinstance(ptid, str) or ptid not in task_ids:
                                    errors.append(f"UNKNOWN planned task_id '{ptid}' in {cov_file} chapter #{cidx}")
                                if ptid in not_sup_set:
                                    errors.append(f"CONFLICT in {cov_file}: planned task '{ptid}' is also in not_supported_tasks")
                            is_done = bool(ptid and ptid in calc_implemented)
                            all_total += 1
                            if is_done:
                                all_done += 1
                            if tier in (1, 2):
                                t12_total += 1
                                if is_done:
                                    t12_done += 1

                supported_canonical = task_ids - not_sup_set
                parity_done = len(calc_implemented & supported_canonical)
                parity_total = len(supported_canonical)
                coverage_rows.append({
                    "name": hw.get("name", cid),
                    "id": cid,
                    "pages": pages if isinstance(pages, int) else 0,
                    "parity": (parity_done, parity_total),
                    "t12": (t12_done, t12_total),
                    "full": (all_done, all_total),
                })

    lesson_paths = []
    if isinstance(catalog.get("lesson_files"), list):
        lesson_paths.extend(catalog["lesson_files"])
    if catalog.get("lessons_file") and catalog["lessons_file"] not in lesson_paths:
        lesson_paths.append(catalog["lessons_file"])

    valid_tiers = {"Foundations", "Core", "Applied", "Capstone"}
    seen_lesson_ids = set()
    total_lessons_validated = 0

    for lessons_file in lesson_paths:
        lessons_doc = load_json(lessons_file)
        if lessons_doc is None:
            continue
        if not isinstance(lessons_doc.get("version"), str) or not lessons_doc["version"].strip():
            errors.append(f"MISSING OR INVALID version in {lessons_file}")
        pack_track = lessons_doc.get("track")
        if pack_track is not None and pack_track not in valid_tracks:
            errors.append(f"INVALID pack track '{pack_track}' in {lessons_file}")
        lessons_list = lessons_doc.get("lessons")
        if not isinstance(lessons_list, list) or len(lessons_list) == 0:
            errors.append(f"INVALID lessons array in {lessons_file}: must be non-empty array")
            continue
        for lidx, lesson in enumerate(lessons_list, start=1):
            if not isinstance(lesson, dict):
                errors.append(f"INVALID lesson #{lidx} in {lessons_file}: must be an object")
                continue
            lid = lesson.get("id")
            if not isinstance(lid, str) or not lid.strip():
                errors.append(f"MISSING lesson.id at #{lidx} in {lessons_file}")
            elif lid in seen_lesson_ids:
                errors.append(f"DUPLICATE lesson.id '{lid}' across lesson packs ({lessons_file})")
            else:
                seen_lesson_ids.add(lid)
                total_lessons_validated += 1
            for req_str in ("title", "scenario"):
                if not isinstance(lesson.get(req_str), str) or not lesson[req_str].strip():
                    errors.append(f"MISSING lesson.{req_str} in {lessons_file} -> {lid}")
            tr = lesson.get("track")
            if tr not in valid_tracks:
                errors.append(f"INVALID lesson.track '{tr}' in {lessons_file} -> {lid}")
            tier = lesson.get("tier")
            if tier not in valid_tiers:
                errors.append(f"INVALID lesson.tier '{tier}' in {lessons_file} -> {lid}")
            order = lesson.get("order")
            if isinstance(order, bool) or not isinstance(order, int) or order < 1:
                errors.append(f"INVALID lesson.order '{order}' in {lessons_file} -> {lid} (must be integer >= 1)")
            tags = lesson.get("tags")
            if tags is not None and (not isinstance(tags, list) or not all(isinstance(tg, str) and tg.strip() for tg in tags)):
                errors.append(f"INVALID lesson.tags in {lessons_file} -> {lid}: must be array of non-empty strings")
            diff = lesson.get("difficulty")
            if diff is not None and diff not in ("Beginner", "Intermediate", "Advanced"):
                errors.append(f"INVALID lesson.difficulty '{diff}' in {lessons_file} -> {lid}")
            target_calcs = lesson.get("target_calculators")
            if target_calcs is not None:
                if not isinstance(target_calcs, list) or not all(isinstance(tc, str) and tc.strip() for tc in target_calcs):
                    errors.append(f"INVALID lesson.target_calculators in {lessons_file} -> {lid}: must be array of calculator ID strings")
                else:
                    for tc in target_calcs:
                        if tc not in catalog_calc_ids:
                            errors.append(f"UNKNOWN target_calculators entry '{tc}' in {lessons_file} -> {lid} (not in catalog.json)")
            exclude_calcs = lesson.get("exclude_calculators")
            if exclude_calcs is not None:
                if not isinstance(exclude_calcs, list) or not all(isinstance(ec, str) and ec.strip() for ec in exclude_calcs):
                    errors.append(f"INVALID lesson.exclude_calculators in {lessons_file} -> {lid}: must be array of calculator ID strings")
                else:
                    for ec in exclude_calcs:
                        if ec not in catalog_calc_ids:
                            errors.append(f"UNKNOWN exclude_calculators entry '{ec}' in {lessons_file} -> {lid} (not in catalog.json)")
                        if isinstance(target_calcs, list) and ec in target_calcs:
                            errors.append(f"CONFLICTING calculator '{ec}' in both target_calculators and exclude_calculators in {lessons_file} -> {lid}")
            calc_notes = lesson.get("calculator_notes")
            if calc_notes is not None:
                if not isinstance(calc_notes, dict):
                    errors.append(f"INVALID lesson.calculator_notes in {lessons_file} -> {lid}: must be an object mapping calc_id -> tip string")
                else:
                    for ncid, ntext in calc_notes.items():
                        if ncid not in catalog_calc_ids:
                            errors.append(f"UNKNOWN calculator_notes key '{ncid}' in {lessons_file} -> {lid} (not in catalog.json)")
                        if not isinstance(ntext, str) or not ntext.strip():
                            errors.append(f"EMPTY calculator_notes text for '{ncid}' in {lessons_file} -> {lid}")
            lsteps = lesson.get("steps")
            if not isinstance(lsteps, list) or len(lsteps) == 0:
                errors.append(f"INVALID lesson.steps in {lessons_file} -> {lid}: must be non-empty array")
                continue
            for sidx, lstep in enumerate(lsteps, start=1):
                if not isinstance(lstep, dict):
                    errors.append(f"INVALID step #{sidx} in {lessons_file} -> {lid}")
                    continue
                if not isinstance(lstep.get("prompt"), str) or not lstep["prompt"].strip():
                    errors.append(f"MISSING step.prompt in {lessons_file} -> {lid} step #{sidx}")
                st_tasks = lstep.get("task_ids")
                if not isinstance(st_tasks, list) or len(st_tasks) == 0:
                    errors.append(f"INVALID step.task_ids in {lessons_file} -> {lid} step #{sidx}: must be non-empty array")
                else:
                    for stid in st_tasks:
                        if not isinstance(stid, str) or stid not in task_ids:
                            errors.append(f"UNKNOWN task_id '{stid}' in {lessons_file} -> {lid} step #{sidx}")
                exp_ans = lstep.get("expected_answer")
                if exp_ans is None or isinstance(exp_ans, bool) or not isinstance(exp_ans, (int, float, str)):
                    errors.append(f"INVALID step.expected_answer '{exp_ans}' in {lessons_file} -> {lid} step #{sidx}")
                tol = lstep.get("tolerance")
                if tol is not None and (isinstance(tol, bool) or not isinstance(tol, (int, float)) or tol < 0):
                    errors.append(f"INVALID step.tolerance '{tol}' in {lessons_file} -> {lid} step #{sidx}")
                afmt = lstep.get("answer_format")
                if afmt is not None and afmt not in ("number", "hex", "bin", "text"):
                    errors.append(f"INVALID step.answer_format '{afmt}' in {lessons_file} -> {lid} step #{sidx}")

    finish(coverage_rows, total_lessons_validated)

def fmt_pct(done, total):
    pct = (done / total * 100.0) if total else 0.0
    return f"{pct:5.1f}% ({done:2d}/{total:2d})"

def print_coverage_summary(rows):
    if not rows:
        return
    print("\n=== CalcRosetta Manual Coverage Summary ===")
    hdr = f"{'Calculator':<26} {'Pages':>5}  {'Rosetta Parity':>16}  {'Tier 1+2 Manual':>16}  {'Full Manual':>16}"
    print(hdr)
    print("-" * len(hdr))
    for r in rows:
        print(
            f"{r['name']:<26} {r['pages']:>5}  "
            f"{fmt_pct(*r['parity']):>16}  "
            f"{fmt_pct(*r['t12']):>16}  "
            f"{fmt_pct(*r['full']):>16}"
        )

def finish(coverage_rows=None, total_lessons=0):
    if errors:
        print(f"VALIDATION FAILED ({len(errors)} error(s)):")
        for e in errors:
            print(f"  [x] {e}")
        sys.exit(1)
    else:
        lesson_msg = f" ({total_lessons} guided lessons verified)" if total_lessons else ""
        print(f"VALIDATION PASSED: All JSON packs, key_ids, shift layers, task links, and coverage manifests are valid{lesson_msg}.")
        print_coverage_summary(coverage_rows or [])
        sys.exit(0)

if __name__ == "__main__":
    main()
