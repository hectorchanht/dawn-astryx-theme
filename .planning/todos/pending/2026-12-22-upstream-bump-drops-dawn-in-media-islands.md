---
created: 2026-12-21
title: "Bumping theme-neutral past 0.7.17 drops Dawn styling in media islands"
area: drift-audit
severity: high
source: .planning/audits/drift-2026-12-22.md (D1)
---

## Problem

theme-neutral 0.7.32 re-declares surface and accent tokens on `[data-astryx-media]` elements. Dawn overrides them only on `:scope`, so an island gets a pure white card and a near-black text-accent. Two `it.fails` tests turn red because on-accent becomes readable; changing them to `it` would hide the rest.

## Evidence

- package.json devDependencies (0.7.17; latest 0.7.32)
- src/dawn-overrides.css:46-66
- audit section "Trial bump"

## Fix

Before raising the pin, add tests for cream surfaces and text-accent inside islands, then extend the override layer to the island selectors. Update NOTICE and README versions in the same change. Related: coverage gaps G1, G11.
