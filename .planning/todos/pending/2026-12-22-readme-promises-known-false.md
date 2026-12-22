---
created: 2026-12-21
title: "Three README promises are contradicted by recorded bugs"
area: drift-audit
severity: medium
source: .planning/audits/drift-2026-12-22.md (D3)
---

## Problem

README promises 4.5:1 contrast wherever a token carries text, `data-theme` on the scope element, and `overrides.css` on top of `neutral.css`. Each has an `it.fails` test showing that it does not hold.

## Evidence

- README.md:9-10, :68, :120
- test/contract.test.ts, tests named "BUG"
- coverage gaps G1-G4

## Fix

For each one, fix the CSS or correct the README. Change the matching `it.fails` to `it` when the CSS is fixed.
