# CalcRosetta — Architecture Specification

CalcRosetta is a modular, data-driven calculator learning and comparison engine. It is **not** a firmware emulator; it is a Rosetta Stone for comparing how different calculators (HP RPN, Casio Natural-VPAM, TI Algebraic/Graphing, etc.) solve the exact same mathematical and engineering tasks.

## Core Design Principle: Zero-Recompile Extensibility
Application code (`index.html`, `styles.css`, `app.js`) contains **zero calculator-specific logic**. Every calculator layout, shift layer, soft-menu bar, hidden register map, and manual procedure lives in declarative JSON files under `data/`.

## The Three-Layer Data Model

1. **Canonical Task Registry (`data/tasks.json`)**
   - Hardware-agnostic catalog of operations.
   - Each task has a permanent namespaced ID: `<category>.<operation>` (e.g., `vectors.polar_to_rect`, `stats.linear_regression`).
   - Schema: `schemas/tasks.schema.json`.

2. **Hardware Definitions (`data/hardware/<calc_id>.hardware.json`)**
   - Describes a calculator's physical keypad grid, display capabilities (`7-segment`, `dot-matrix`, `graphing`), soft-menu slot count, shift layers (`f`/`g`, `■`, `2nd`/`ALPHA`, `SHIFT`/`ALPHA`), and hidden register maps.
   - Supports non-uniform rows via LCM CSS Grid columns (see `hp42s.hardware.json` using a 30-column grid for 6-key top rows and 5-key bottom rows).
   - Schema: `schemas/hardware.schema.json`.

3. **Procedure Packs (`data/procedures/<calc_id>.<topic>.json`)**
   - Modular manual chapters mapping `task_id` entries to step-by-step sequences of `key`, `input`, `menu_select`, and `note` actions.
   - Every `key_id` MUST exist in the corresponding `<calc_id>.hardware.json`.
   - Schema: `schemas/procedures.schema.json`.

## Running Locally
- **Zero-server offline mode:** Double-click `index.html` (uses `data/bundle.js` fallback).
- **Live dynamic mode (recommended):** Run `python3 -m http.server 8000` in this directory and open `http://localhost:8000`. Any edits to `data/*.json` appear on browser refresh with zero build step.
- **Runtime local pack testing:** Click **"+ Load Local JSON Pack"** in the top bar to test any new hardware or procedure JSON file immediately in the browser.

## Automated Validation Gate
Always run the validator after editing or adding any JSON file:
```bash
python3 scripts/validate.py
python3 scripts/build_bundle.py
```
