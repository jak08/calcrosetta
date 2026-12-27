# CalcRosetta

CalcRosetta is a side-by-side calculator workflow reference and hands-on lesson site.

It is not a firmware emulator. Instead, you pick a math, engineering, finance, or programming task and step through the actual keystrokes, shift layers, soft menus, LCD readouts, and hidden registers across 14 calculators—HP RPN, Casio Natural-VPAM, and TI algebraic and graphing models—while working on your own physical calculator or emulator.

## Quick Start

- **Try it live:** [https://jak08.github.io/calcrosetta/](https://jak08.github.io/calcrosetta/)
- **Run locally:**
  ```bash
  python3 -m http.server 8000
  ```
  Then open `http://localhost:8000`. Changes to files in `data/` show up on refresh.
- **Run offline:** Open `index.html` directly in a browser (falls back to `data/bundle.js` when `fetch()` is blocked over `file://`).

## What's Included

- **Side-by-side comparison (1–3 calculators):** Compare workflows on 101 tasks across arithmetic, trigonometry, statistics, matrices, calculus, finance, base-N math, and programming, with interactive keypads, shift callouts, mode branches, hidden register maps, and synchronized stepping.
- **Hands-on guided lessons:** 58 step-by-step practice lessons across 8 tracks (plus calculator-specific signature lessons) with numeric/hex answer checking, conceptual hints, collapsible keystroke drawers, and per-calculator progress tracking.
- **Progress hub & feature matrix:** Track achievements and per-calculator lesson mastery, resume your next unfinished lesson in one click, and browse an interactive Tasks & Lessons matrix across all 14 models.
- **Print, cheat sheets & local backup:** Open **Print & Cheat Sheets** from the `⋯` menu to print the active view or a compact 1-page pocket cheat sheet, and use **Settings & Data** to adjust defaults, load custom JSON packs, or export/import local progress as `.json`.

## Supported Calculators

| Calculator | Brand | Input Style | Focus |
| --- | --- | --- | --- |
| **HP-15C** | Hewlett-Packard | RPN | Scientific |
| **HP-32SII** | Hewlett-Packard | RPN | Scientific |
| **HP-42S** | Hewlett-Packard | RPN | Scientific |
| **HP-35s** | Hewlett-Packard | RPN | Scientific |
| **TI-30X Pro MathPrint** | Texas Instruments | Algebraic | Scientific |
| **Casio fx-9910CW (2nd Ed.)** | Casio | Natural-VPAM | Scientific |
| **Casio fx-991EX** | Casio | Natural-VPAM | Scientific |
| **HP-12C** | Hewlett-Packard | RPN | Financial |
| **HP-16C** | Hewlett-Packard | RPN | Programmer |
| **HP 50g** | Hewlett-Packard | RPN | CAS |
| **HP Prime** | Hewlett-Packard | Algebraic | CAS |
| **TI-84 Plus CE** | Texas Instruments | Natural-VPAM | Graphing |
| **Casio fx-CG50** | Casio | Natural-VPAM | Graphing |
| **Casio fx-CG100** | Casio | Natural-VPAM | Graphing |

## Project Structure & Scripts

The web app (`index.html`, `styles.css`, `app.js`) reads all calculator layouts, keystrokes, and lessons from declarative JSON files under `data/`:

- `data/tasks.json` — Shared list of tasks grouped by category.
- `data/hardware/` — Keypad grids, shift layers, display specs, and register maps per calculator.
- `data/procedures/` — Step-by-step keystroke procedures and mode branches per calculator.
- `data/lessons/` — Guided lesson packs and calculator-specific signature lessons.
- `data/catalog.json` — Registry linking all data packs together.

Helper scripts in `scripts/`:

```bash
# Check JSON schemas, key_ids, shift layers, and task/lesson references
python3 scripts/validate.py

# Static QA check for lesson spoilers, hints, tolerances, and procedure metadata
python3 scripts/audit.py

# Rebuild data/bundle.js for offline file:// usage
python3 scripts/build_bundle.py
```

See [SPEC.md](SPEC.md) for the data format overview.

## Credits & Attribution

CalcRosetta is an independent educational companion and is not affiliated with or endorsed by HP, Texas Instruments, or Casio. See [CREDITS.md](CREDITS.md) for official manual citations, community references, license notices, and trademark details.

