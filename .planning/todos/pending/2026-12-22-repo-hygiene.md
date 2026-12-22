---
created: 2026-12-21
title: "No agent rules, .claude/ not ignored, main not pushed, minified package.json"
area: drift-audit
severity: low
source: .planning/audits/drift-2026-12-22.md (D12)
---

## Problem

Tools that scan the folder count worktree copies: the duplicate sweep gives 23 clones in the main checkout and 2 in a clean worktree. New worktrees start from origin/main, which was 3 commits behind and lacked three test files. package.json is one line, so its diffs are unreadable.

## Evidence

- .gitignore
- git rev-list --count origin/main..main = 3
- package.json

## Fix

Ignore `.claude/worktrees/`, push main, format package.json, and add a short CLAUDE.md with the test command, the `it.fails` convention and the single-source rule.
