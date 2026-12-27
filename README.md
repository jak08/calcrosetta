# Σ CalcRosetta

**CalcRosetta** is a 100% data-driven **calculator workflow explorer, side-by-side comparison engine, and guided learning platform**.

Instead of emulating calculator ROM firmware, CalcRosetta acts as a **Rosetta Stone for real hardware**: pick any mathematical, scientific, financial, or computer-science task and step through the exact keystrokes, shift layers, soft menus, LCD previews, and hidden registers across **11 iconic calculators**—HP RPN, Casio Natural-VPAM, TI Algebraic/MathPrint, Financial, Programmer, and CAS machines—all distilled from **3,615 pages of official manuals** into **531 verified procedures** and **58 Python-verified guided lessons**.

---

## Key Features

- **Side-by-Side 1 / 2 / 3-Up Workflow Comparison (`Explore Tasks`)**
  - Compare any 1, 2, or 3 calculators simultaneously on **101 canonical mathematical & engineering tasks**.
  - Interactive animated keypads with exact shift-layer callouts (`f`/`g`, `■`, `2nd`/`ALPHA`, `SHIFT`/`ALPHA`), live LCD & annunciator previews, soft-menu bars, selectable mode/method **branches**, Practice Mode, and **Hidden Register Maps**.
  - **Sync Steps** (`⇄` or `Shift + ←/→`) steps all visible calculators in lockstep.
- **58 Python-Verified Guided Lessons (`📚 Lessons`)**
  - Calculator-in-hand realistic engineering, finance, statistics, calculus, and CS scenarios organized across **8 universal tracks** plus **3 specialty packs** (`programmer_pro`, `financial_pro`, `cas_graphing_pro`) and **5 hardware-specific `★ Signature` lessons**.
  - **Per-Calculator Mastery & Archetype-Tailored Paths**: Progress is tracked independently per device (`calcrosetta_lesson_progress_v2`), sidebar tracks automatically reorder to each calculator's archetype (`Financial`, `Programmer`, `CAS`, `Graphing`, `Scientific`), and device-specific tips (`calculator_notes`) appear right inside the lesson stage.
  - Collapsible **"Show me how on my [Calculator]"** step-by-step keystroke drawers and conceptual hints on every step.
- **Printable 1-Page Pocket Cheat Sheets (`🪪 Pocket Cheat Sheet`)**
  - Generate an ink-friendly, multi-column printable quick reference for any of the 11 calculators featuring its shift legend, full Hidden Register Map, and every supported procedure in compact inline keystroke notation, with dedicated `@media print` CSS for 1–2 page PDFs.
- **Progress Backup & Restore (`💾 Export / Import Progress`)**
  - Download timestamped `.json` snapshots of your per-calculator lesson completions (`calcrosetta_lesson_progress_v2`) and preferences (`calcrosetta_prefs_v1`), and merge or replace them on any browser or device.
- **Full Keyboard Navigation & Offline-Ready**
  - Press `?` anytime for the keyboard shortcuts overlay (`L`, `1`/`2`/`3`, `←`/`→`, `Shift+←/→`, `/`, `J`/`K`, `H`, `Esc`).
  - Works seamlessly over HTTP/HTTPS (GitHub Pages / local server), offline by opening `index.html` directly via `data/bundle.js`, or dynamically at runtime via **Load Local JSON Pack**.

---

## Supported Calculators (100.0% Manual Coverage)

| Calculator | Brand | Paradigm | Archetype | Manual Pages | Procedures | Coverage |
| --- | --- | --- | --- | ---: | ---: | ---: |
| **HP-15C** (`hp15c`) | Hewlett-Packard | RPN | Scientific | 308 | 42 | 100.0% |
| **HP-42S** (`hp42s`) | Hewlett-Packard | RPN | Scientific | 362 | 44 | 100.0% |
| **HP-35s** (`hp35s`) | Hewlett-Packard | RPN | Scientific | 382 | 41 | 100.0% |
| **TI-30X Pro MathPrint** (`ti30xpro`) | Texas Instruments | Algebraic | Scientific | 80 | 40 | 100.0% |
| **Casio fx-9910CW (2nd Ed.)** (`fx9910cw`) | Casio | Natural-VPAM | Scientific | 159 | 42 | 100.0% |
| **Casio fx-991EX** (`fx991ex`) | Casio | Natural-VPAM | Scientific | 46 | 41 | 100.0% |
| **HP-12C** (`hp12c`) | Hewlett-Packard | RPN | Financial | 213 | 39 | 100.0% |
| **HP-16C** (`hp16c`) | Hewlett-Packard | RPN | Programmer | 140 | 24 | 100.0% |
| **HP 50g** (`hp50g`) | Hewlett-Packard | RPN | CAS | 887 | 73 | 100.0% |
| **HP Prime** (`hpprime`) | Hewlett-Packard | Algebraic | CAS | 714 | 83 | 100.0% |
| **TI-84 Plus CE** (`ti84plusce`) | Texas Instruments | Natural-VPAM | Graphing | 324 | 62 | 100.0% |
| **Total (11 Calculators)** | — | — | — | **3,615** | **531** | **100.0%** |

---

## Architecture: Zero-Recompile Extensibility

Application code (`index.html`, `styles.css`, `app.js`) contains **zero hardcoded calculator logic**. Adding a new calculator, manual chapter, or guided lesson pack requires editing only declarative JSON files under `data/`:

1. **Canonical Task Registry (`data/tasks.json`)** — Hardware-agnostic catalog of 101 namespaced operations (`<category>.<operation>`), validated against `schemas/tasks.schema.json`.
2. **Hardware Definitions (`data/hardware/<calc_id>.hardware.json`)** — Physical keypad grids (supporting LCM multi-column layouts), display capabilities, shift layers, hidden register maps, `archetype`, and `recommended_tracks`, validated against `schemas/hardware.schema.json`.
3. **Procedure Packs (`data/procedures/<calc_id>.<topic>.json`)** — Modular manual chapters mapping `task_id` entries to validated `key`, `input`, `menu_select`, and `note` steps with selectable `branches`, LCD previews, and manual page citations (`schemas/procedures.schema.json`).
4. **Guided Lesson Packs (`data/lessons/*.lessons.json`) & Coverage Manifests (`data/coverage/*.coverage.json`)** — Modular tracks, specialty packs, `target_calculators` (`★ Signature`), `exclude_calculators`, and `calculator_notes` (`schemas/lessons.schema.json`), registered in `data/catalog.json`.

See [SPEC.md](SPEC.md) and [AGENTS.md](AGENTS.md) for full architecture and authoring conventions.

---

## Quick Start

### Option 1: Live Local Server (Recommended for Development)
```bash
python3 -m http.server 8000
```
Open `http://localhost:8000` in your browser. Edits to any `data/*.json` file appear immediately on refresh without rebuilding.

### Option 2: Zero-Server Offline Mode
Open `index.html` directly in any browser — CalcRosetta automatically falls back to the prebuilt `data/bundle.js` snapshot when `fetch()` is unavailable over `file://`.

### Option 3: Static Hosting (GitHub Pages)
Deploy the repository root directly as a static site — no build pipeline, bundler, or backend required.

---

## Developer Gatekeeper & QA Commands

Run these checks before committing or opening a pull request:

```bash
# Verify JavaScript syntax
node --check app.js

# Validate all JSON schemas, key_ids, shift layers, task links, lessons, and 100% manual coverage
python3 scripts/validate.py

# Run static QA audit (checks for lesson prompt spoilers, hints, tolerances, procedure completeness)
python3 scripts/audit.py

# Rebuild the offline file:// fallback bundle (data/bundle.js)
python3 scripts/build_bundle.py
```
