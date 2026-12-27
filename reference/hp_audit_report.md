# HP Calculator Feature Cross-Check Audit Report

> Generated from `reference/hp_museum_features.json` (fetched `2026-12-27T02:48:47+00:00`) using `reference/feature_task_map.json`.
> Upstream reference: https://tangentsoft.com/rpn/compare/ (Museum of HP Calculators distilled + TangentSoft updates).
> **Read-only audit:** No files under `data/` were modified.

## Executive Summary (7 HP Models in CalcRosetta)

| Calculator | Ref Features | CalcRosetta Procs | Missing (Exact) | Missing (Broad) | Over-Claim (Exact) | Over-Claim (Broad) | Lesson Flags |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| **HP-12C** (`hp12c`) | 66 | 39 | 0 | 0 | 0 | 0 | 3 |
| **HP-15C** (`hp15c`) | 80 | 42 | 0 | 1 | 0 | 0 | 0 |
| **HP-16C** (`hp16c`) | 57 | 24 | 0 | 0 | 1 | 0 | 2 |
| **HP-35s** (`hp35s`) | 100 | 42 | 1 | 4 | 2 | 1 | 3 |
| **HP-42S** (`hp42s`) | 101 | 44 | 0 | 6 | 1 | 0 | 2 |
| **HP 50g** (`hp50g`) | 157 | 73 | 4 | 2 | 0 | 0 | 0 |
| **HP Prime** (`hpprime`) | 133 | 83 | 1 | 0 | 8 | 3 | 11 |
| **HP-32SII** (`hp32sii`) | 91 | 37 | 1 | 3 | 0 | 0 | 0 |

- **Mapped canonical tasks audited:** 81 / 101
- **Exact potential missing features:** 7 (plus 16 broad/partial)
- **Exact potential over-claims / upstream omissions:** 12 (plus 4 broad/partial)
- **Guided lesson capability flags:** 17 task-level + 4 prompt-math heuristic flags across 58 lessons

---

## HP-12C (`hp12c` ← `HP-12C`)

### 1. Potential Missing Features (Reference says YES, CalcRosetta lacks procedure)
- None.

### 2. Potential Over-Claims or Upstream Omissions (CalcRosetta has procedure, Reference says NO/Option)
- None.

### 3. Guided Lessons Cross-Check
- **[Prompt math | full]** `logarithms-ph-decibels` (Logarithms, pH & Decibels) *(has `calculator_notes` tip)*: Common logarithm (log10) (`log-x`=Absent)
- **[Prompt math | partial]** `force-vector-resultant` (2D Force Vector Resultant): Polar <-> rectangular coordinate conversions (`polar-rectangular-conversions`=Absent)
- **[Prompt math | partial]** `capstone-structural-truss-beam` (Capstone: Structural Truss & Beam Analysis): Polar <-> rectangular coordinate conversions (`polar-rectangular-conversions`=Absent)
- **[Exclusion verified]** `display-modes-fix-sci-eng` (Display Modes: FIX, SCI & ENG): excluded & confirmed missing `engineering-number-format` (ENG display notation).

## HP-15C (`hp15c` ← `HP-15C`)

### 1. Potential Missing Features (Reference says YES, CalcRosetta lacks procedure)
**Context-dependent (broad mapping):**
- `solver.expr_eval` (Prompted Expression Evaluation (expr-eval / CALC)) — in `not_supported_tasks`; Ref: `solver-root-finder`=Yes. _Formula/expression evaluation with prompted variables._

### 2. Potential Over-Claims or Upstream Omissions (CalcRosetta has procedure, Reference says NO/Option)
- None.

### 3. Guided Lessons Cross-Check
- No conflicts detected.

## HP-16C (`hp16c` ← `HP-16C`)

### 1. Potential Missing Features (Reference says YES, CalcRosetta lacks procedure)
- None.

### 2. Potential Over-Claims or Upstream Omissions (CalcRosetta has procedure, Reference says NO/Option)
**High-confidence (exact mapping):**
- `basics.storage_recall_arithmetic` (Storage & Recall Register Arithmetic (STO/RCL +, −, ×, ÷)) — Ref missing: `storage-addition-sto`=Absent, `storage-arithmetic-sto`=Absent, `recall-arithmetic`=Absent. _Register storage/recall arithmetic (STO/RCL +, -, x, /)._

### 3. Guided Lessons Cross-Check
- **[Task conflict | full]** `chaining-calculations-memory-sto-rcl` (Chaining Calculations with Memory (STO/RCL)): `basics.storage_recall_arithmetic` (missing `storage-addition-sto`=Absent, `storage-arithmetic-sto`=Absent, `recall-arithmetic`=Absent)
- **[Prompt math | full]** `calculator-programming-loops-conditionals` (Calculator Programming: Loops, Conditionals & Subroutines): General exponentiation (y^x) (`yx`=Absent)
- **[Exclusion verified]** `display-modes-fix-sci-eng` (Display Modes: FIX, SCI & ENG): excluded & confirmed missing `engineering-number-format` (ENG display notation).

## HP-35s (`hp35s` ← `HP 35s`)

### 1. Potential Missing Features (Reference says YES, CalcRosetta lacks procedure)
**High-confidence (exact mapping):**
- `cas.equation_writer` (Build Expressions in the Equation Writer) — in `not_supported_tasks`; Ref: `equation-writer`=Yes. _Interactive equation writer / algebraic equation editor._
**Context-dependent (broad mapping):**
- `base_n.double_math_remainder` (Double-Precision Multiply/Divide & Remainder) — in `not_supported_tasks`; Ref: `integer-remainder`=Yes. _Double-width integer multiply/divide or integer remainder (RMD/MOD)._
- `programming.custom_menus` (Custom & Programmable Soft Menus (CUSTOM / VARMENU / MENU)) — in `not_supported_tasks`; Ref: `softkeys-labeled-by-display-menus`=Yes. _Soft-key display menus / programmable custom menus._
- `solver.double_integration` (Nested / Double Integration & Improper Integrals) — in `not_supported_tasks`; Ref: `numeric-integration`=Yes. _Double/nested numerical integration._
- `solver.nonlinear_systems` (Solving Systems of Nonlinear Equations) — in `not_supported_tasks`; Ref: `solver-root-finder`=Yes. _Nonlinear system solving via nested SOLVE / MSLV / multi-equation solver._

### 2. Potential Over-Claims or Upstream Omissions (CalcRosetta has procedure, Reference says NO/Option)
**High-confidence (exact mapping):**
- `finance.tvm_payment` (Loan Payment / Mortgage PMT) — Ref missing: `payment-pmt`=Absent. _Built-in TVM loan/mortgage payment (PMT)._
- `stats.distributions` (Probability Distributions (Normal, Binomial & Poisson)) — Ref missing: `normal-distribution`=Absent. _Built-in probability distributions (Normal/Binomial/Poisson)._
**Context-dependent (broad mapping):**
- `matrices.solve_linear_system` (Solve Linear System (A·X = B)) — Ref missing: `matrix-operations`=Absent. _Linear system A*X=B (note: HP 35s has a dedicated 2x2/3x3 linear solver without full matrix ops)._

### 3. Guided Lessons Cross-Check
- **[Task conflict | full]** `normal-binomial-distributions` (Normal & Binomial Probability Distributions): `stats.distributions` (missing `normal-distribution`=Absent)
- **[Task conflict | partial]** `fixed-mortgage-analysis` (30-Year Fixed Mortgage Analysis): `finance.tvm_payment` (missing `payment-pmt`=Absent)
- **[Task conflict | partial]** `true-apr-loan-fees-points` (True APR with Upfront Loan Fees & Points): `finance.tvm_payment` (missing `payment-pmt`=Absent)

## HP-42S (`hp42s` ← `HP-42S`)

### 1. Potential Missing Features (Reference says YES, CalcRosetta lacks procedure)
**Context-dependent (broad mapping):**
- `base_n.double_math_remainder` (Double-Precision Multiply/Divide & Remainder) — in `not_supported_tasks`; Ref: `integer-remainder`=Yes. _Double-width integer multiply/divide or integer remainder (RMD/MOD)._
- `graphing.plot_2d` (Plot a 2D Function) — in `not_supported_tasks`; Ref: `plotting-and-graphics-display`=Yes. _2D function plotting on a graphic display (note: HP-42S has pixel graphics without a built-in function plotter)._
- `matrices.eigenvalues` (Eigenvalues & Eigenvectors of a Symmetric Matrix) — in `not_supported_tasks`; Ref: `matrix-operations`=Yes. _Eigenvalues/eigenvectors (native on CAS models, documented advanced routine on HP-15C)._
- `solver.double_integration` (Nested / Double Integration & Improper Integrals) — in `not_supported_tasks`; Ref: `numeric-integration`=Yes. _Double/nested numerical integration._
- `solver.expr_eval` (Prompted Expression Evaluation (expr-eval / CALC)) — in `not_supported_tasks`; Ref: `solver-root-finder`=Yes. _Formula/expression evaluation with prompted variables._
- `solver.nonlinear_systems` (Solving Systems of Nonlinear Equations) — in `not_supported_tasks`; Ref: `solver-root-finder`=Yes. _Nonlinear system solving via nested SOLVE / MSLV / multi-equation solver._

### 2. Potential Over-Claims or Upstream Omissions (CalcRosetta has procedure, Reference says NO/Option)
**High-confidence (exact mapping):**
- `base_n.bit_shift_rotate` (Bit Shifts & Rotates (SL, SR, ASR, RL, RR, Carry)) — Ref missing: `logical-shift`=Absent, `arithmetic-shift-right`=Absent, `rotate`=Absent, `rotate-through-carry`=Absent. _Native bit shifts and rotates._

### 3. Guided Lessons Cross-Check
- **[Task conflict | full]** `embedded-register-bitmasking` (Embedded Register Bitmasking): `base_n.bit_shift_rotate` (missing `logical-shift`=Absent, `arithmetic-shift-right`=Absent, `rotate`=Absent, `rotate-through-carry`=Absent)
- **[Task conflict | full]** `bitfield-packing-unpacking-registers` (Bit-Field Packing & Unpacking (Hardware Registers)): `base_n.bit_shift_rotate` (missing `logical-shift`=Absent, `arithmetic-shift-right`=Absent, `rotate`=Absent, `rotate-through-carry`=Absent)
- **[Exclusion review]** `arithmetic-vs-logical-shifts-overflow` (Arithmetic vs. Logical Shifts & Signed Overflow): in `exclude_calculators`, no heuristic mismatch detected.

## HP 50g (`hp50g` ← `HP 50g`)

### 1. Potential Missing Features (Reference says YES, CalcRosetta lacks procedure)
**High-confidence (exact mapping):**
- `finance.bond_price_yield` (Bond Price & Yield to Maturity) — in `not_supported_tasks`; Ref: `bond-price`=Yes, `bond-yield`=Yes. _Built-in bond price and yield to maturity._
- `finance.cashflow_npv_irr` (Uneven Cash Flows — NPV & IRR) — in `not_supported_tasks`; Ref: `net-present-value-npv`=Yes, `internal-rate-of-return-irr`=Yes. _Built-in uneven cash flows NPV and IRR._
- `finance.depreciation` (Depreciation — SL, SOYD & DB) — in `not_supported_tasks`; Ref: `straight-line-sl`=Yes, `sum-of-the-years-digits-soyd`=Yes, `declining-balance-db`=Yes. _Built-in SL / SOYD / DB depreciation schedules._
- `programming.indirect_addressing` (Indirect Addressing via Index Register (I / (i))) — in `not_supported_tasks`; Ref: `indirect-computed-addressing-and-control`=Yes. _Indirect/computed register or branch addressing._
**Context-dependent (broad mapping):**
- `finance.cashflow_review_edit` (Review & Edit Uneven Cash Flow Entries (CFj / Nj)) — in `not_supported_tasks`; Ref: `net-present-value-npv`=Yes, `internal-rate-of-return-irr`=Yes. _Review and edit stored uneven cash flow entries._
- `finance.mirr_after_tax` (Modified IRR (MIRR) & Partial-Year Depreciation) — in `not_supported_tasks`; Ref: `net-present-value-npv`=Yes. _Modified IRR (native MIRR or cash-flow/NPV workflow)._

### 2. Potential Over-Claims or Upstream Omissions (CalcRosetta has procedure, Reference says NO/Option)
- None.

### 3. Guided Lessons Cross-Check
- No conflicts detected.

## HP Prime (`hpprime` ← `HP Prime`)

### 1. Potential Missing Features (Reference says YES, CalcRosetta lacks procedure)
**High-confidence (exact mapping):**
- `programming.indirect_addressing` (Indirect Addressing via Index Register (I / (i))) — in `not_supported_tasks`; Ref: `indirect-computed-addressing-and-control`=Yes. _Indirect/computed register or branch addressing._

### 2. Potential Over-Claims or Upstream Omissions (CalcRosetta has procedure, Reference says NO/Option)
**High-confidence (exact mapping):**
- `base_n.bit_manipulation` (Set, Clear, Test & Count Bits (SB, CB, B?, #B)) — Ref missing: `bit-set-clear-test`=Absent, `bit-count`=Absent. _Native bit set/clear/test (SB/CB/B?) and popcount (#B)._
- `base_n.bit_masks` (Create Left/Right Bit Masks (MASKL & MASKR)) — Ref missing: `bit-masks`=Absent. _Native left/right bit mask generation (MASKL/MASKR)._
- `base_n.bitwise_logic` (Bitwise Logic (AND, OR, XOR, NOT)) — Ref missing: `bit-operations-and-or-xor`=Absent. _Native bitwise logic (AND, OR, XOR, NOT)._
- `base_n.mode_convert` (Switch & Convert Between HEX, DEC, OCT, BIN) — Ref missing: `base-conversions-2-8-10-16`=Absent. _Native HEX/DEC/OCT/BIN integer base conversions._
- `base_n.word_size_sign` (Set Word Size & Signed Mode (1's, 2's, Unsigned)) — Ref missing: `selectable-word-size-1-64-bits`=Absent, `selectable-complement-mode-1-s-2-s-unsigned`=Absent. _Selectable integer word size (1-64 bits) and signed/unsigned complement mode._
- `finance.bond_price_yield` (Bond Price & Yield to Maturity) — Ref missing: `bond-price`=Absent, `bond-yield`=Absent. _Built-in bond price and yield to maturity._
- `finance.cashflow_npv_irr` (Uneven Cash Flows — NPV & IRR) — Ref missing: `net-present-value-npv`=Absent, `internal-rate-of-return-irr`=Absent. _Built-in uneven cash flows NPV and IRR._
- `finance.depreciation` (Depreciation — SL, SOYD & DB) — Ref missing: `straight-line-sl`=Absent, `sum-of-the-years-digits-soyd`=Absent, `declining-balance-db`=Absent. _Built-in SL / SOYD / DB depreciation schedules._
**Context-dependent (broad mapping):**
- `base_n.double_math_remainder` (Double-Precision Multiply/Divide & Remainder) — Ref missing: `double-width-integer`=Absent, `integer-remainder`=Absent. _Double-width integer multiply/divide or integer remainder (RMD/MOD)._
- `finance.cashflow_review_edit` (Review & Edit Uneven Cash Flow Entries (CFj / Nj)) — Ref missing: `net-present-value-npv`=Absent, `internal-rate-of-return-irr`=Absent. _Review and edit stored uneven cash flow entries._
- `finance.mirr_after_tax` (Modified IRR (MIRR) & Partial-Year Depreciation) — Ref missing: `modified-irr-mirr`=Absent, `net-present-value-npv`=Absent. _Modified IRR (native MIRR or cash-flow/NPV workflow)._

### 3. Guided Lessons Cross-Check
- **[Task conflict | full]** `project-cashflows-npv-irr` (Project Cashflows: NPV, IRR & Cashflow Editing): `finance.cashflow_npv_irr` (missing `net-present-value-npv`=Absent, `internal-rate-of-return-irr`=Absent)
- **[Task conflict | full]** `effective-rates-dates-depreciation` (Effective Rates, Date Math & Depreciation): `finance.depreciation` (missing `straight-line-sl`=Absent, `sum-of-the-years-digits-soyd`=Absent, `declining-balance-db`=Absent)
- **[Task conflict | full]** `bond-valuation-price-accrued-ytm` (Bond Valuation: Clean Price, Accrued Interest & YTM): `finance.bond_price_yield` (missing `bond-price`=Absent, `bond-yield`=Absent)
- **[Task conflict | full]** `depreciation-schedules-sl-soyd-db` (Depreciation Schedules: SL vs. SOYD vs. DB): `finance.depreciation` (missing `straight-line-sl`=Absent, `sum-of-the-years-digits-soyd`=Absent, `declining-balance-db`=Absent)
- **[Task conflict | full]** `embedded-register-bitmasking` (Embedded Register Bitmasking): `base_n.mode_convert` (missing `base-conversions-2-8-10-16`=Absent); `base_n.bitwise_logic` (missing `bit-operations-and-or-xor`=Absent)
- **[Task conflict | full]** `signed-twos-comp-wordsize-remainder` (Signed Two's-Complement, Word Size & Integer Remainder): `base_n.word_size_sign` (missing `selectable-word-size-1-64-bits`=Absent, `selectable-complement-mode-1-s-2-s-unsigned`=Absent); `base_n.mode_convert` (missing `base-conversions-2-8-10-16`=Absent); `base_n.bit_masks` (missing `bit-masks`=Absent); `base_n.bitwise_logic` (missing `bit-operations-and-or-xor`=Absent)
- **[Task conflict | full]** `capstone-lab-data-financial-forecast` (Capstone: Lab Data to Financial Forecast): `finance.cashflow_npv_irr` (missing `net-present-value-npv`=Absent, `internal-rate-of-return-irr`=Absent)
- **[Task conflict | full]** `bitfield-packing-unpacking-registers` (Bit-Field Packing & Unpacking (Hardware Registers)): `base_n.mode_convert` (missing `base-conversions-2-8-10-16`=Absent); `base_n.bitwise_logic` (missing `bit-operations-and-or-xor`=Absent)
- **[Task conflict | full]** `bit-manipulation-masks-popcount` (Bit Manipulation, Masks & Popcount): `base_n.bit_manipulation` (missing `bit-set-clear-test`=Absent, `bit-count`=Absent); `base_n.bit_masks` (missing `bit-masks`=Absent)
- **[Task conflict | partial]** `arithmetic-vs-logical-shifts-overflow` (Arithmetic vs. Logical Shifts & Signed Overflow): `base_n.word_size_sign` (missing `selectable-word-size-1-64-bits`=Absent, `selectable-complement-mode-1-s-2-s-unsigned`=Absent)
- **[Task conflict | full]** `double-word-math-memory-alignment` (Double-Word Arithmetic & Memory Alignment): `base_n.word_size_sign` (missing `selectable-word-size-1-64-bits`=Absent, `selectable-complement-mode-1-s-2-s-unsigned`=Absent)

## HP-32SII (`hp32sii` ← `HP-32SII`)

### 1. Potential Missing Features (Reference says YES, CalcRosetta lacks procedure)
**High-confidence (exact mapping):**
- `cas.equation_writer` (Build Expressions in the Equation Writer) — in `not_supported_tasks`; Ref: `equation-writer`=Yes. _Interactive equation writer / algebraic equation editor._
**Context-dependent (broad mapping):**
- `programming.custom_menus` (Custom & Programmable Soft Menus (CUSTOM / VARMENU / MENU)) — in `not_supported_tasks`; Ref: `softkeys-labeled-by-display-menus`=Yes. _Soft-key display menus / programmable custom menus._
- `solver.double_integration` (Nested / Double Integration & Improper Integrals) — in `not_supported_tasks`; Ref: `numeric-integration`=Yes. _Double/nested numerical integration._
- `solver.nonlinear_systems` (Solving Systems of Nonlinear Equations) — in `not_supported_tasks`; Ref: `solver-root-finder`=Yes. _Nonlinear system solving via nested SOLVE / MSLV / multi-equation solver._

### 2. Potential Over-Claims or Upstream Omissions (CalcRosetta has procedure, Reference says NO/Option)
- None.

### 3. Guided Lessons Cross-Check
- **[Exclusion review]** `embedded-register-bitmasking` (Embedded Register Bitmasking): in `exclude_calculators`, no heuristic mismatch detected.
- **[Exclusion review]** `signed-twos-comp-wordsize-remainder` (Signed Two's-Complement, Word Size & Integer Remainder): in `exclude_calculators`, no heuristic mismatch detected.
- **[Exclusion review]** `bitfield-packing-unpacking-registers` (Bit-Field Packing & Unpacking (Hardware Registers)): in `exclude_calculators`, no heuristic mismatch detected.

