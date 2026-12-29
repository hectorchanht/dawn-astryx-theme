---
created: 2026-12-28
title: "The build's scope retarget check can never fire"
area: coverage
severity: low
source: .planning/audits/coverage-2026-12-28.md (G15)
---

## Problem

`scripts/build.mjs` replaces `data-astryx-theme="neutral"` and then checks for that same string. An upstream written unquoted or single-quoted builds with exit 0 and leaves the base tokens scoped to neutral.

## Evidence

- scripts/build.mjs, "Dawn theme" section
- test/package.test.ts, two `it.fails` tests under "build retarget guard"

## Fix

Check for any quoting, e.g. `/data-astryx-theme=["']?neutral/`, and also throw when nothing was replaced. Then change the two `it.fails` to `it`.
