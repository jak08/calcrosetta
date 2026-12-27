---
name: add-calculator
description: >-
  Use this skill when adding a new calculator model to CalcRosetta in Batch A
  (hardware layout, core procedure packs, catalog/coverage/credits registration)
  and Batch B (remaining procedure packs, full coverage manifest, README update,
  validation, and browser preview verification).
---

# Add a New Calculator to CalcRosetta (Batch A & Batch B)

Follow this two-batch runbook whenever onboarding a new calculator model (`<calc_id>`). Never hardcode calculator-specific logic in `app.js`, and never copy-paste copyrighted manual prose verbatim—distill factual keystrokes, workflows, and original educational explanations.

## Hard Invariants (Apply to Both Batches)
- **Exact `key_id`s only:** Read `data/hardware/<calc_id>.hardware.json` before authoring procedures and use ONLY `id` strings defined in its `keys` array.
- **Canonical `task_id`s only:** Reuse existing IDs from `data/tasks.json`. Add new canonical tasks to `data/tasks.json` first only if a manual introduces a genuinely new mathematical operation.
- **Strict branching:** Never chain mutually exclusive modes or sub-operations end-to-end in a single `steps` array—model distinct methods as selectable `branches` (shared menu-entry steps at top-level `steps`, or `steps: []` when branches diverge from the home screen).
- **Input & menu step labels:** Every `"type": "input"` step MUST specify `"label"` (NEVER `"placeholder"`), and every `"type": "menu_select"` step MUST specify `"menu_label"`, `"key_id"`, `"menu_row"`, and `"menu_index"` — otherwise `app.js` renders `[undefined]` or `MENU: undefined`.
- **Authentic `lcd_preview` & structured `result_state` on every procedure:** Include realistic, concise `lcd_preview` strings matching the device's actual screen format (7-segment, 1/2-line dot-matrix, or multi-line graphing LCD), a structured key-value object for `result_state` (e.g., `{"X-Register": "..."}`, NEVER a plain string), `explain` on every step, `prerequisites`, `notes`, and manual chapter/page citations.
- **Attribution & ethics:** Credit every official manual or community reference in `CREDITS.md` per `AGENTS.md`. Keep behind-the-scenes reference data out of `data/bundle.js` and the live web app.

---

## Batch A — Hardware + Core Procedure Packs

1. **Inspect Official Hardware & Manual**
   - Verify the exact physical faceplate and official user's guide before writing JSON—never guess key positions or shift legends.
   - Note display dimensions, soft-menu bar presence (`has_soft_menus`, `soft_menu_slots`), shift/alpha colors, and input paradigm (`RPN`, `RPL`, `Algebraic`, `Natural-VPAM`, `Graphing`).

2. **Create Hardware Definition (`data/hardware/<calc_id>.hardware.json`)**
   - Conform to `schemas/hardware.schema.json`.
   - Set `id`, `name`, `brand`, `paradigm`, `archetype` (`"scientific" | "graphing" | "financial" | "programmer" | "cas"`), and `recommended_tracks`.
   - Use an **LCM column grid** when rows have different key counts (e.g., 6-key upper rows + 5-key numeric rows -> `columns: 30`, with `col_span: 5` and `col_span: 6`).
   - Define every shift layer in `shift_layers` with authentic colors and positions (`above`, `below`, `right`).
   - Include a `register_map` documenting memory variables, lists, matrices, vectors, and hidden/stat registers.

3. **Author Core Procedure Packs**
   - Create modular Batch A packs under `data/procedures/<calc_id>.*.json` conforming to `schemas/procedures.schema.json`:
     - `<calc_id>.basics.json` — `basics.*` (history/stack, display formats, angle modes, variables/memory, reset)
     - `<calc_id>.algebra.json` — `algebra.*`, `solver.*`, and `matrices.solve_linear_system`
     - `<calc_id>.trig.json` — `trig.*`, `finance.percent_change`, `graphing.units_convert` (and `trig.physical_constants` if supported natively)
     - `<calc_id>.complex_vectors.json` — `complex.*`, `vectors.*`, `engineering.dot_product`
   - Include `menu_row` and `menu_index` on `menu_select` steps for soft-menu calculators.

4. **Register & Document Batch A**
   - Register `<calc_id>` and its Batch A `procedure_files` in `data/catalog.json`.
   - Create initial `data/coverage/<calc_id>.coverage.json` conforming to `schemas/coverage.schema.json`, mapping Batch A manual chapters and clearly verified `not_supported_tasks` (leaving Batch B categories unmapped until Batch B).
   - Add the official manufacturer manual citation to `CREDITS.md`.

5. **Run Gatekeeper & Batch A Browser Check**
   - Run the verification commands below and inspect `<calc_id>` side-by-side against a peer model in 2-up compare mode (`0` console errors, `0` HTTP 404s, `0` keys out-of-chassis/overlapping/clipped, `0` `[undefined]` input pills).

---

## Batch B — Remaining Packs, Full Coverage & Final Polish

1. **Author Remaining Procedure Packs**
   - Cover all remaining supported categories in `data/tasks.json` via modular packs tailored to the hardware:
     - `<calc_id>.stats_lists.json` — `summation.*`, `stats.*`, `engineering.rms`, `engineering.weighted_mean`
     - `<calc_id>.matrices.json` — remaining `matrices.*` tasks
     - `<calc_id>.graphing.json` — `graphing.plot_2d`, `graphing.polar_parametric_conic`, `graphing.plot_3d` (as supported)
     - `<calc_id>.finance.json` — supported `finance.*` tasks
     - `<calc_id>.base_n_prog.json` — supported `base_n.*` and `programming.*` tasks (plus `cas.*` pack for CAS models)

2. **Complete Registration, Coverage & `README.md`**
   - Append all Batch B packs to `<calc_id>`'s `procedure_files` in `data/catalog.json`.
   - Finalize `data/coverage/<calc_id>.coverage.json` so **every canonical `task_id` in `data/tasks.json`** is either mapped to a manual chapter or explicitly listed in `not_supported_tasks` with an accurate hardware rationale.
   - Add the new calculator to the **Supported Calculators** table in `README.md` (plain-English human voice: Calculator, Brand, Input Style, Focus—no percentages or manual page counts).

3. **Validate, Audit, Rebuild & Verify**
   - Run all gatekeeper scripts and confirm exit code `0`:
     ```bash
     python3 scripts/validate.py
     python3 scripts/audit.py
     python3 scripts/build_bundle.py
     ```
   - Confirm `0` critical QA defects, `0` procedures missing `lcd_preview`, and `0` `"type": "input"` steps missing `"label"`.
   - Start a temporary local server (`python3 -m http.server 8787 --bind 127.0.0.1`) and verify in the browser preview with **0 console errors and 0 HTTP 404s**:
     - Inspect keypad layout (exact key count, `0` keys outside `.chassis`, `0` pairwise overlaps, `0` clipped labels, `0` `[undefined]` step pills).
     - Spot-check representative Batch B tasks (e.g., 3D/2D graphing, Statistics/Distributions, Finance, Matrices) to verify `lcd_preview` readouts and key/soft-menu highlights.
     - Open **Progress** (`🏆 Progress`) and confirm the new calculator's Mastery Card (archetype badge, procedure count, supported lesson count) and **Manual Companion** (`📖 Manual Companion`) chapters and auto-linked lessons render cleanly without `"100%"` or page-count clutter.
   - Stop the temporary preview server and remove any temporary files in `/tmp/` before reporting completion.
