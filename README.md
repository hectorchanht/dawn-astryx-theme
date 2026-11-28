# @dawn-studio/astryx-theme

**The Dawn theme for Meta Astryx** — the singleton token source every Dawn
app consumes, on both stacks. It carries Dawn Design v1.7 §5/§8 as
CSS-custom-property overrides over `@astryxdesign/theme-neutral`:

- **§8 One Accent** — the Dawn teal mapped into the Astryx accent token
  family (`--color-accent`, `--color-on-accent`, `--color-text-accent`,
  `--color-icon-accent`, `--color-accent-muted`), contrast-verified
  ≥4.5:1 wherever a token carries text, in both modes (test-enforced).
- **§5 No Pure White** — every light-mode surface upstream ships as
  `#ffffff` becomes cream `#fbf8f1` (surface / card / popover / syntax).
- **§5 Default Dark** — the theme resolves dark/light through CSS
  `light-dark()` driven by `color-scheme`; the consumer contract below
  defaults to dark (see *Consumer contract*).
- **CJK font fallbacks** — body/heading stacks add Noto Sans TC /
  PingFang TC / PingFang HK / Microsoft JhengHei behind Figtree.

Dawn Design v1.7 ranks Astryx as Dawn's primary visual system
(`~/workspace/dawn-anatomy/Dawn-Design.md` §2). This package is step 0 of
the fleet optimization wave: without one shared theme artefact, every app
adoption would invent its own Astryx mapping and recreate the
ten-dialects problem inside the new system.

---

## Home + form decision (2026-11-28 — read before changing)

**A standalone theme package, mirroring the `@astryxdesign/theme-*`
shape** — one package per theme, CSS-first exports, no component code,
no JS entry. The alternative (keeping the theme inside
`@dawn-studio/astryx-svelte` and having React apps import CSS from
there) was rejected:

- A React app importing from the Svelte port inherits its `svelte` peer
  and a Svelte-shaped package boundary — the wrong dependency direction.
  The theme is stack-neutral; its package must be too: **zero peer
  dependencies, zero runtime dependencies, pure CSS.**
- Astryx itself ships themes as standalone packages (`theme-neutral`,
  `theme-butter`, …). Mirroring that shape means the Dawn theme is a
  drop-in peer of the upstream themes, not a new invention.

**Singleton mechanics (ONE FUNCTION ONE PATH):**

- Dawn's values live in exactly one file: `src/dawn-overrides.css`.
  Nothing else in Dawn hand-copies a token value.
- This package is the fleet's **only intake point** for
  `@astryxdesign/theme-neutral`. It is a *devDependency* here (its
  react/core peer chain would otherwise be auto-installed into every
  consumer); `scripts/build.mjs` generates the shipped CSS from the
  installed artifact. Consumers never install the peer chain.
- The override layer re-declares **only** tokens in the upstream
  semantic vocabulary — token-vocabulary parity with theme-neutral is
  test-enforced (nothing missing, renamed, or invented). Sizing,
  spacing, radius and motion constants come from that same upstream
  vocabulary; this package adds none of its own.
- `@dawn-studio/astryx-svelte` consumes this package (devDependency)
  and ships its CSS onward to Svelte apps; it keeps no token copy of
  its own.

## Contents

| Export | What it is |
|---|---|
| `@dawn-studio/astryx-theme/theme.css` | The Dawn theme, complete (mirrors the upstream `./theme.css` convention — a drop-in replacement for `@astryxdesign/theme-neutral/theme.css`) |
| `@dawn-studio/astryx-theme/dawn.css` | Same file as above |
| `@dawn-studio/astryx-theme/neutral.css` | Upstream neutral theme, verbatim (for comparison / fallback) |
| `@dawn-studio/astryx-theme/overrides.css` | Only the Dawn override layer (`src/dawn-overrides.css`) — for consumers who load neutral themselves and want just the Dawn deltas, appended last |

## Consumer contract

Set the theme scope and the mode, defaulting to dark (Dawn Design §5 —
first open is dark; a user's later choice is persisted by the app and
wins from then on):

```html
<html data-theme="dark">
  …
  <div data-astryx-theme="dawn">…app surface…</div>
```

```css
@import '@dawn-studio/astryx-theme/theme.css';
```

- `data-astryx-theme="dawn"` opens the token scope (tokens are defined
  under `@scope`, so nested scopes stay isolated).
- `data-theme="dark" | "light"` on `<html>` (or on the scope element)
  drives `color-scheme`, which resolves every `light-dark()` token.
  Apps may also follow `prefers-color-scheme` after first open — the
  shipped default is dark.
- **React apps** (e.g. HuntSteals): `npm i @dawn-studio/astryx-theme`
  alongside `@astryxdesign/core`, import `theme.css` once at the app
  root, and let components read the semantic tokens. No other Dawn
  token file exists or may be created.
- **Svelte apps**: do not import this package directly — consume
  `@dawn-studio/astryx-svelte`, whose `<Theme>` component wraps this
  exact CSS. One path per stack, one source behind both.

## Verification

`npm test` runs:

- **Parity** — the built Dawn theme declares exactly the upstream
  theme-neutral token set (199 tokens at 0.7.17).
- **Contrast** — WCAG ratios computed from the built CSS:
  on-accent/accent, text-accent on body/card/surface, text-primary on
  body/card — all ≥4.5:1 in both modes.
- **No Pure White** — no light-mode background surface resolves to
  `#ffffff`; the creamed surfaces are exactly `#fbf8f1`.
- **Singleton** — `dist/dawn.css` embeds `src/dawn-overrides.css`
  verbatim; the override layer uses only upstream vocabulary.
- **Render proof** — a real Chromium page consuming `dist/dawn.css`
  with plain CSS asserts computed styles in dark and light (dark card
  `#1b1b1b`, cream card `#fbf8f1`, accent `#00c2b8` / `#0aa79b`,
  on-accent, text-accent).

## Provenance

Theme CSS is derived from `@astryxdesign/theme-neutral@0.7.17`
(Astryx, MIT — see NOTICE). Dawn override values are Dawn Studio's
(Apache-2.0, see LICENSE). Astryx is a trademark of Meta Platforms,
Inc.; this package is independent and not endorsed by Meta.
