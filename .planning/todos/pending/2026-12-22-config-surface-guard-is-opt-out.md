---
created: 2026-12-21
title: "check:config-surface checks nothing further for this package"
area: drift-audit
severity: low
source: .planning/audits/drift-2026-12-22.md (D11)
---

## Problem

README presents it as the fleet guard. It prints `OPT-OUT` and exits 0 because package.json opts out.

## Evidence

- README.md:151-153
- package.json dawn.configSurface

## Fix

Say in README that the guard only confirms the opt-out, and that test/theme.test.ts protects the inputs.
