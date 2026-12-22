---
created: 2026-12-21
title: "Stale README verification list, path and test comment"
area: drift-audit
severity: low
source: .planning/audits/drift-2026-12-22.md (D10)
---

## Problem

The Verification list omits the package, isolation and contract suites. The Dawn-Design path does not exist on this machine. The token count of 199 is not enforced. A test comment credits the Svelte suite with a browser proof it does not have.

## Evidence

- README.md:20, :134-153
- test/theme.test.ts:143
- test/render.test.ts:12-14

## Fix

Update the list, point to the canon by name, assert the exact count or drop it from README, and correct the comment.
