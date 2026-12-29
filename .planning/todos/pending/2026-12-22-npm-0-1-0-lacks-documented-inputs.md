---
created: 2026-12-21
title: "npm has 0.1.0, but README documents the 0.2.0 inputs"
area: drift-audit
severity: medium
source: .planning/audits/drift-2026-12-22.md (D2)
---

## Problem

The `--dawn-*` inputs exist only in the repo. `dawn-astryx-svelte` pins 0.1.0, and its token tests look for hex literals that 0.2.0 replaced with `var()`.

## Evidence

- README.md:70-100
- npm view @dawn-studio/astryx-theme versions
- dawn-astryx-svelte/test/tokens.test.ts:65-73

## Fix

Decide whether to publish 0.2.0. If so, change the Svelte tests to check computed or resolved values, then raise its pin. Related: coverage gap G10.
