---
created: 2026-12-21
title: "\"No token values are hand-copied\" is not true"
area: drift-audit
severity: low
source: .planning/audits/drift-2026-12-22.md (D8)
---

## Problem

The override layer repeats four upstream dark surface values and the upstream font stack. The drift-guard tests keep them in step.

## Evidence

- scripts/build.mjs:11-13
- NOTICE:33
- src/dawn-overrides.css:58-64

## Fix

Reword both claims to name the copied values and the test that guards them.
