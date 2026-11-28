import { readFileSync, existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { describe, it, expect, beforeAll } from 'vitest';

// The Dawn theme artefact's contract (Dawn Design v1.7 §5/§8):
//  - token-vocabulary parity with @astryxdesign/theme-neutral (no token
//    missing, renamed, or invented)
//  - the §8 accent system contrast-verified >= 4.5:1 wherever a token
//    carries text, in BOTH modes
//  - No Pure White on any light-mode background surface
//  - Dawn values live in exactly one source file (src/dawn-overrides.css)
//    and the built theme embeds that file verbatim
const require = createRequire(import.meta.url);

let upstream = '';
let neutral = '';
let dawn = '';
let overrides = '';

beforeAll(() => {
  execFileSync('node', ['scripts/build.mjs'], { stdio: 'pipe' });
  upstream = readFileSync(require.resolve('@astryxdesign/theme-neutral/theme.css'), 'utf8');
  neutral = readFileSync('dist/neutral.css', 'utf8');
  dawn = readFileSync('dist/dawn.css', 'utf8');
  overrides = readFileSync('src/dawn-overrides.css', 'utf8');
});

/** All custom-property names DECLARED in a stylesheet (not var() uses). */
function declaredTokens(css: string): Set<string> {
  const out = new Set<string>();
  for (const m of css.matchAll(/(--[a-z0-9-]+)\s*:/gi)) out.add(m[1]);
  return out;
}

/**
 * Token values from the `:scope { … }` definition blocks only, in file
 * order (later blocks win, as in CSS). Conditional nested blocks
 * ([data-astryx-media], media-page overrides) are not the base theme
 * values and are deliberately not read here.
 */
function scopeValues(css: string): Map<string, string> {
  const values = new Map<string, string>();
  for (const block of css.matchAll(/:scope\s*\{/g)) {
    let depth = 1;
    let i = block.index + block[0].length;
    const start = i;
    while (i < css.length && depth > 0) {
      if (css[i] === '{') depth++;
      else if (css[i] === '}') depth--;
      i++;
    }
    const body = css.slice(start, i - 1);
    for (const m of body.matchAll(/(--[a-z0-9-]+)\s*:\s*([^;]+);/gi)) {
      values.set(m[1], m[2].trim());
    }
  }
  return values;
}

/** Final declared value of a token in the :scope definition blocks. */
function finalValue(css: string, token: string): string {
  return scopeValues(css).get(token) ?? '';
}

/** Resolve a token to its [light, dark] hex pair, following var() chains. */
function lightDark(css: string, token: string, seen = new Set<string>()): [string, string] {
  if (seen.has(token)) throw new Error(`${token}: var() cycle`);
  seen.add(token);
  const v = finalValue(css, token);
  const m = v.match(/^light-dark\(\s*(#[0-9a-f]{6,8})\s*,\s*(#[0-9a-f]{6,8})\s*\)$/i);
  if (m) return [m[1], m[2]];
  if (/^#[0-9a-f]{6}$/i.test(v)) return [v, v];
  const ref = v.match(/^var\(\s*(--[a-z0-9-]+)\s*\)$/i);
  if (ref) return lightDark(css, ref[1], seen);
  throw new Error(`${token}: cannot resolve "${v}" to a light/dark hex pair`);
}

function luminance(hex: string): number {
  const c = hex.replace('#', '').slice(0, 6);
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(c.substr(i, 2), 16) / 255)
    .map((s) => (s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4)));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a: string, b: string): number {
  const x = luminance(a);
  const y = luminance(b);
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}

describe('build output', () => {
  it('produces both theme files', () => {
    expect(existsSync('dist/dawn.css')).toBe(true);
    expect(existsSync('dist/neutral.css')).toBe(true);
  });

  it('neutral.css is the upstream file verbatim (modulo provenance header)', () => {
    expect(neutral.endsWith(upstream)).toBe(true);
  });

  it('dawn theme retargets the scope and leaves no neutral scope behind', () => {
    expect(dawn).toContain('[data-astryx-theme="dawn"]');
    expect(dawn).not.toContain('data-astryx-theme="neutral"');
  });
});

describe('token-vocabulary parity with @astryxdesign/theme-neutral', () => {
  it('dawn.css declares exactly the upstream token set — nothing missing, renamed or invented', () => {
    const up = declaredTokens(upstream);
    const dn = declaredTokens(dawn);
    const missing = [...up].filter((t) => !dn.has(t));
    const extra = [...dn].filter((t) => !up.has(t));
    expect(missing, `missing: ${missing.join(', ')}`).toEqual([]);
    expect(extra, `extra: ${extra.join(', ')}`).toEqual([]);
    expect(up.size).toBeGreaterThan(150);
  });

  it('the Dawn override layer re-declares only upstream vocabulary', () => {
    const up = declaredTokens(upstream);
    for (const t of declaredTokens(overrides)) {
      expect(up.has(t), `${t} is not in the Astryx vocabulary`).toBe(true);
    }
  });
});

describe('singleton source', () => {
  it('dist/dawn.css embeds src/dawn-overrides.css verbatim', () => {
    expect(dawn).toContain(overrides);
  });

  it('the accent values are the Dawn teal system', () => {
    expect(finalValue(dawn, '--color-accent')).toBe('light-dark(#0aa79b, #00c2b8)');
    expect(finalValue(dawn, '--color-on-accent')).toBe('#04302a');
    expect(finalValue(dawn, '--color-text-accent')).toBe('light-dark(#00756c, #2dd4bf)');
    expect(finalValue(dawn, '--color-icon-accent')).toBe('light-dark(#00756c, #2dd4bf)');
  });
});

describe('§8 contrast — accent system >= 4.5:1 wherever it carries text, both modes', () => {
  const MODES = ['light', 'dark'] as const;
  const SURFACES = ['--color-background-body', '--color-background-card', '--color-background-surface'];

  it('on-accent on accent fill', () => {
    const accent = lightDark(dawn, '--color-accent');
    const onAccent = lightDark(dawn, '--color-on-accent');
    MODES.forEach((mode, i) => {
      expect(contrast(onAccent[i], accent[i]), `${mode}`).toBeGreaterThanOrEqual(4.5);
    });
  });

  it('text-accent on every surface', () => {
    const textAccent = lightDark(dawn, '--color-text-accent');
    for (const s of SURFACES) {
      const bg = lightDark(dawn, s);
      MODES.forEach((mode, i) => {
        expect(contrast(textAccent[i], bg[i]), `${s} ${mode}`).toBeGreaterThanOrEqual(4.5);
      });
    }
  });

  it('icon-accent on card (non-text, >= 3:1 floor — Dawn values clear 4.5 anyway)', () => {
    const icon = lightDark(dawn, '--color-icon-accent');
    const card = lightDark(dawn, '--color-background-card');
    MODES.forEach((mode, i) => {
      expect(contrast(icon[i], card[i]), `${mode}`).toBeGreaterThanOrEqual(3);
    });
  });

  it('text-primary on body and card (sanity: the theme as a whole stays legible)', () => {
    const text = lightDark(dawn, '--color-text-primary');
    for (const s of ['--color-background-body', '--color-background-card']) {
      const bg = lightDark(dawn, s);
      MODES.forEach((mode, i) => {
        expect(contrast(text[i], bg[i]), `${s} ${mode}`).toBeGreaterThanOrEqual(4.5);
      });
    }
  });
});

describe('§5 No Pure White + fonts', () => {
  const CREAMED = [
    '--color-background-surface',
    '--color-background-card',
    '--color-background-popover',
    '--color-syntax-background',
  ];

  it('no light-mode background surface resolves to pure white', () => {
    for (const token of [...CREAMED, '--color-background-body', '--color-background-muted']) {
      const [light] = lightDark(dawn, token);
      expect(light.toLowerCase(), token).not.toBe('#ffffff');
      expect(light.toLowerCase(), token).not.toBe('#fff');
    }
  });

  it('the creamed surfaces use the Dawn cream #fbf8f1 in light mode', () => {
    for (const token of CREAMED) {
      expect(lightDark(dawn, token)[0], token).toBe('#fbf8f1');
    }
  });

  it('body and heading fonts carry CJK fallbacks', () => {
    for (const token of ['--font-family-body', '--font-family-heading']) {
      const v = finalValue(dawn, token);
      expect(v, token).toContain('"Noto Sans TC"');
      expect(v, token).toContain('"PingFang TC"');
      expect(v, token).toContain('"Microsoft JhengHei"');
    }
  });
});
