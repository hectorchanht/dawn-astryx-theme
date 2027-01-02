---
created: 2026-12-21
title: "findChromium is copied in three suites and re-implements playwright-core"
area: drift-audit
severity: medium
source: .planning/audits/drift-2026-12-22.md (D5)
---

## Problem

Each new browser suite copied `findChromium`. `stripComments`, `luminance` and `contrast` each exist twice.

## Evidence

- test/render.test.ts:16, test/isolation.test.ts:15, test/contract.test.ts:28
- test/theme.test.ts:30,106,113; test/package.test.ts:31; test/contract.test.ts:105,112
- dup-sweep baseline: 2 clones, 43 duplicatedLines

## Fix

Reuse `chromium.launch()` from playwright-core, which finds its own matching browser build, and install that build in CI. Move the other helpers into one shared test file. Related: coverage gap G12.

## Update 2027-01-01

The copies are gone: every suite imports from `test/helpers.ts`. Left to do: replace `findChromium` there with playwright-core's own browser lookup.
