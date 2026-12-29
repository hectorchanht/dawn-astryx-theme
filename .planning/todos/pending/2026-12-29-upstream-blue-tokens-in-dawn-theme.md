---
created: 2026-12-29
title: "Three upstream blue tokens remain in the Dawn theme (G16)"
area: drift-audit
severity: low
source: .planning/audits/drift-2026-12-29.md (D14)
---

## Problem

`--shadow-inset-hover`, `--shadow-inset-selected` and `--astryx-theme-neutral-color-status-fill-accent` are still upstream blue (`#0074e2`), while README §8 says "One Accent". No component in @astryxdesign/core 0.7.17 reads them, so only app code that uses them shows blue.

## Evidence

- dist/dawn.css:296, :297, :310 (generated; run `npm run build`)
- .planning/audits/coverage-2026-12-28.md (G16)

## Fix

Decide whether they belong to the accent system. If so, derive them from the `--dawn-accent-*` inputs in src/dawn-overrides.css and add a test that no accent-role token stays blue. `--color-info` is a status colour and is not part of this. Check again after a bump whether components have started to read them.
