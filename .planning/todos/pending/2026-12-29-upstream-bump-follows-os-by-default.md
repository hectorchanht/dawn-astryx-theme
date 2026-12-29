---
created: 2026-12-29
title: "Bumping theme-neutral to 0.7.34 or later makes the default mode follow the OS"
area: drift-audit
severity: medium
source: .planning/audits/drift-2026-12-29.md (D13)
---

## Problem

Upstream added `:root { color-scheme: light dark; }`. With no `data-theme`, Dawn then renders dark or light depending on the OS, and the host page outside the theme scope changes mode too. Dawn's rule is dark by default; a system option is never the factory default. Today (0.7.17) the package renders light in that case.

## Evidence

- package.json devDependencies (0.7.17; latest 0.7.36)
- theme-neutral 0.7.36 dist/theme.css:83; absent in 0.7.33
- test/contract.test.ts, "the package does not pick dark by itself", goes red on the bump

## Fix

Before raising the pin, decide what a missing `data-theme` means. Following Dawn's rule, it is dark: set that in the build or the override layer, with explicit `data-theme="light"` still winning. Then update the test to the decision, not to whatever upstream renders. Do it with the media-island todo (D1) and settle the default-dark README todo (D9) in the same change.
