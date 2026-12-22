---
created: 2026-12-21
title: "vitest 2.1.9 brings 3 critical and 3 moderate advisories"
area: drift-audit
severity: medium
source: .planning/audits/drift-2026-12-22.md (D6)
---

## Problem

`npm audit` flags vitest, vite, tinypool, vite-node, esbuild and @vitest/mocker. They are development dependencies only; nothing ships to consumers.

## Evidence

- package.json vitest ^2.1.0
- npm audit; npm outdated (latest 5.1.2)

## Fix

Upgrade vitest to a fixed major version and run the full suite. Check that `it.fails` still behaves the same.
