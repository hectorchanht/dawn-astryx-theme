---
created: 2026-12-21
title: "14 coverage gaps were never queued, and nothing runs the suite between publishes"
area: drift-audit
severity: medium
source: .planning/audits/drift-2026-12-22.md (D4)
---

## Problem

The coverage audit lists G1-G14 as the next work list, but no todos were filed. The only automatic gate is `prepublishOnly`.

## Evidence

- .planning/audits/coverage-2026-12-22.md, "Open gaps"
- no .github/ folder

## Fix

Start with G9: a CI workflow running `npm ci`, a Chromium install and `npm test`. G1-G4 are covered by the D3 todo, G10 by D2, G11 by D1 and G12 by D5. Still to queue: G5-G8, G13, G14.
