---
created: 2026-12-21
title: "README says the shipped default is dark, but the CSS defaults to light"
area: drift-audit
severity: low
source: .planning/audits/drift-2026-12-22.md (D9)
---

## Problem

Without `data-theme` the package renders light, even when the OS prefers dark.

## Evidence

- README.md:122-123
- test/contract.test.ts, "the package does not pick dark by itself"

## Fix

State that the app must write `data-theme="dark"`, or decide to make dark the CSS default.
