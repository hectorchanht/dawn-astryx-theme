---
created: 2026-12-29
title: "README fixes must cover both languages; older todos point at the wrong lines"
area: drift-audit
severity: low
source: .planning/audits/drift-2026-12-29.md (D15)
---

## Problem

Commit 8963591 made README.md Chinese and moved the English text to README.en.md. Every stale claim now exists twice. The `README.md:<line>` references in the 2026-12-22 todos refer to the old English file.

## Evidence

- README.md:11-12, :21, :59, :107, :109, :116-135
- README.en.md:10-12, :22, :70, :122, :125, :134-155
- the audit's table "Where the README claims are now" maps each claim to its todo

## Fix

When working on the D3, D9, D10 or D11 todo, use that table and change both files in the same commit.
