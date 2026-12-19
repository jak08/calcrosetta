# Agent Instructions (For Jules, Codex, Replit, Cursor, or Claude Code)

You are contributing to **CalcRosetta**, a data-driven calculator learning engine. Follow these rules strictly so the user only needs to review working, validated changes.

## Hard Rules
1. **Do NOT hardcode calculator logic in `app.js`** unless explicitly asked to add a new engine capability (e.g., a new display type or step type).
2. **Never invent `key_id` values.** Before writing any procedure pack, read `data/hardware/<calc_id>.hardware.json` and use ONLY the exact `id` strings defined in its `keys` array.
3. **Never invent `task_id` values silently.** Reuse existing IDs from `data/tasks.json` whenever the mathematical task already exists. If a manual chapter introduces genuinely new operations, add them to `data/tasks.json` first.
4. **Never chain mutually exclusive modes or separate sub-functions end-to-end in a single `steps` array.** Always model distinct modes, methods, or sub-operations as selectable `branches`—putting shared menu-entry steps in top-level `steps` when applicable, or leaving `steps: []` when each branch starts from the home screen with different keys.
5. **Always run the gatekeeper before finishing:**
   ```bash
   python3 scripts/validate.py
   python3 scripts/build_bundle.py
   ```
   Do not open a Pull Request or report completion until `validate.py` exits with code `0`.

## Repeatable Workflow: Adding a New Calculator (e.g., HP-35s, Casio fx-991EX, TI-84 Plus)
1. Create `data/hardware/<calc_id>.hardware.json` conforming to `schemas/hardware.schema.json`.
   - Use LCM grid columns if row key counts differ (e.g., 6 keys on top and 5 on bottom → `columns: 30`).
   - Define every shift layer in `shift_layers` (e.g., `2nd` + `ALPHA` for TI, `SHIFT` + `ALPHA` for Casio).
2. Create an initial procedure pack `data/procedures/<calc_id>.summation.json` mapping existing tasks from `data/tasks.json`.
3. Register the calculator in `data/catalog.json`.
4. Run `python3 scripts/validate.py` and `python3 scripts/build_bundle.py`.

## Repeatable Workflow: Distilling a Manual Chapter
When given a PDF or text excerpt of a calculator manual chapter:
1. Identify each distinct user task in the chapter.
2. Map each task to an existing `task_id` in `data/tasks.json`, or append new canonical tasks to `data/tasks.json`.
3. Write a new modular pack `data/procedures/<calc_id>.<chapter_slug>.json`.
4. Register the new pack under that calculator's `procedure_files` array in `data/catalog.json`.
5. Include `prerequisites`, `result_state`, `hidden_registers_used`, and concise `explain` text on every step.
6. Run `python3 scripts/validate.py` and `python3 scripts/build_bundle.py`.
