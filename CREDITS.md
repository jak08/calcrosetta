# Credits & Attribution

CalcRosetta is built on factual calculator keystroke workflows and original practice lessons informed by official manufacturer documentation and respected calculator-community references.

## Official Manufacturer Documentation

Keystroke sequences, soft-menu paths, display conventions, and hidden register layouts are distilled from the following official user manuals and guidebooks (no copyrighted manual text is reproduced verbatim):

### Hewlett-Packard / HP Inc.
- **HP-12C:** *HP 12c Financial Calculator User's Guide (5th Ed.)* (plus HP-12C Owner's Handbook & Solutions Handbook)
- **HP-15C:** *HP 15c Collector's Edition Owner's Handbook* and *HP 15c Advanced Functions Handbook*
- **HP-16C:** *HP 16c Collector's Edition Computer Scientist Owner's Handbook (Ed. 2)*
- **HP-32SII:** *HP 32SII RPN Scientific Calculator Owner's Manual (Ed. 5, HP Part No. 00032-90068)*
- **HP-35s:** *HP 35s Scientific Calculator User's Guide (1st Ed.)*
- **HP-42S:** *HP-42S RPN Scientific Calculator Owner's Manual (7th Ed.)*
- **HP 50g:** *HP 50g Graphing Calculator User's Guide*
- **HP Prime:** *HP Prime Graphing Calculator User's Guide (3rd Edition)*

### Texas Instruments
- **TI-30X Pro MathPrint:** *TI-30X Pro MathPrint Guidebook (UK/EU)*
- **TI-84 Plus CE:** *TI-84 Plus CE Guidebooks (OS 5.7: Getting Started, Reference, Apps & TI-Basic)*

### Casio
- **Casio fx-991EX:** *Casio fx-570EX / fx-991EX User's Guide (RJA532432-001V01)*
- **Casio fx-9910CW (2nd Ed.):** *Casio fx-9910CW (2nd Edition) User's Guide*
- **Casio fx-CG50:** *Casio fx-CG50 / fx-CG50 AU Hardware User's Guide* and *Software Version 3.70/3.80 User's Guide*
- **Casio fx-CG100:** *Casio fx-CG100 / fx-1AU GRAPH Hardware User's Guide* and *Software Version 2.20 User's Guide*

## Community & Open-Source References

The following community resources are used strictly behind the scenes in `reference/` for QA feature cross-checking and roadmap planning (not bundled into `data/bundle.js` or loaded by the live web app):

- **Enter RPN Calculator Comparator** — Warren Young  
  - Source: [https://tangentsoft.com/rpn/dir/compare](https://tangentsoft.com/rpn/dir/compare)  
  - License: MIT License (comparator application & distilled baseline data; © 2026 Warren Young) and CC-BY-SA-4.0 (curated model updates in `Updates.elm`).  
  - Usage scope: Offline behind-the-scenes feature cross-check (`reference/hp_museum_features.json`) and HP candidate backlog generation (`scripts/audit_hp_features.py`).
- **The Museum of HP Calculators (MoHPC)** — David G. Hicks & community contributors  
  - Source: [https://www.hpmuseum.org](https://www.hpmuseum.org)  
  - Usage scope: Historical and technical reference for classic HP calculator capabilities and lineage (referenced via the public TangentSoft comparator dataset).

## Trademarks & Independence Notice

CalcRosetta is an independent educational companion and is **not** affiliated with, sponsored by, or endorsed by HP Inc., Hewlett-Packard, Moravia Consulting, Texas Instruments Incorporated, Casio Computer Co., Ltd., or any other calculator manufacturer.

All product names, model numbers, key labels, and trademarks mentioned in this repository and web application are the property of their respective owners and are used solely for educational identification.
