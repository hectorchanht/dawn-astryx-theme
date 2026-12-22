---
created: 2026-12-21
title: "The render suite leaves 5 temp folders behind per run"
area: drift-audit
severity: low
source: .planning/audits/drift-2026-12-22.md (D7)
---

## Problem

`computed()` creates a folder for every page and never removes it. 240 had piled up on this machine.

## Evidence

- test/render.test.ts:69

## Fix

Use one folder per suite and delete it in `afterAll`, as test/contract.test.ts does.
