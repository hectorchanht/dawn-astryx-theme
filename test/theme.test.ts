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

/** CSS with comments removed (comments may quote example declarations). */
function stripComments(css: string): string {
  return css.replace(/\/\*[\s\S]*?\*\//g, '');
}

/** All custom-property names DECLARED in a stylesheet (not var() uses, not @property registrations). */
function declaredTokens(css: string): Set<string> {
  const out = new Set<string>();
  for (const m of stripComments(css).matchAll(/(--[a-z0-9-]+)\s*:/gi)) out.add(m[1]);
  return out;
}

/** Config inputs: `@property --dawn-x { … initial-value: V; }` -> name -> default. */
function inputDefaults(css: string): Map<string, string> {
  const out = new Map<string, string>();
  for (const m of stripComments(css).matchAll(/@property\s+(--dawn-[a-z0-9-]+)\s*\{([^}]*)\}/gi)) {
    const iv = m[2].match(/initial-value\s*:\s*([^;]+);/i);
    out.set(m[1], iv ? iv[1].trim() : '');
  }
  return out;
}

/** `--dawn-*` inputs the override layer reads through var(). */
function inputsRead(css: string): Set<string> {
  return new Set([...stripComments(css).matchAll(/var\(\s*(--dawn-[a-z0-9-]+)/gi)].map((m) => m[1]));
}

/**
 * Token values from the `:scope { … }` definition blocks only, in file
 * order (later blocks win, as in CSS). Conditional nested blocks
 * ([data-astryx-media], media-page overrides) are not the base theme
 * values and are deliberately not read here.
 */
function scopeValues(css: string): Map<string, string> {
  const values = new Map<string, string>();
  css = stripComments(css);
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

/** Final declared value of a token in the :scope definition blocks, with
 *  every `var(--dawn-*)` input replaced by its registered default. */
function finalValue(css: string, token: string): string {
  const inputs = inputDefaults(css);
  return (scopeValues(css).get(token) ?? '').replace(/var\(\s*(--dawn-[a-z0-9-]+)\s*\)/gi, (_, n: string) => {
    const d = inputs.get(n);
    if (d === undefined) throw new Error(`${token}: input ${n} is not registered with @property`);
    return d;
  });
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

describe('config surface (conv-458) — --dawn-* inputs', () => {
  const EXPECTED_INPUTS = [
    '--dawn-accent-light',
    '--dawn-accent-dark',
    '--dawn-on-accent',
    '--dawn-text-accent-light',
    '--dawn-text-accent-dark',
    '--dawn-cream',
    '--dawn-font-cjk',
  ];
  let pkg: Record<string, any> = {};
  beforeAll(() => {
    pkg = JSON.parse(readFileSync('package.json', 'utf8'));
  });

  /** README `## Options` table rows: `--dawn-x` -> documented default. */
  function readmeOptions(file: string): Map<string, string> {
    const sec = readFileSync(file, 'utf8').split(/^## Options\s*$/m)[1]?.split(/^## /m)[0] ?? '';
    const rows = new Map<string, string>();
    for (const line of sec.split('\n')) {
      const m = line.match(/^\|\s*`(--dawn-[a-z0-9-]+)`\s*\|\s*`([^`]+)`\s*\|/);
      if (m) rows.set(m[1], m[2].trim());
    }
    return rows;
  }

  it('registers exactly the documented input set', () => {
    expect([...inputDefaults(overrides).keys()].sort()).toEqual([...EXPECTED_INPUTS].sort());
  });

  it('every input read via var() is registered (an unregistered input would resolve invalid)', () => {
    const reg = inputDefaults(overrides);
    for (const n of inputsRead(overrides)) expect(reg.has(n), `${n} read but not registered`).toBe(true);
  });

  it('every registered input is read by some token (no dead option)', () => {
    const read = inputsRead(overrides);
    for (const n of inputDefaults(overrides).keys()) expect(read.has(n), `${n} registered but never read`).toBe(true);
  });

  // Both languages carry the table; the headings and token cells stay English in each.
  it.each(['README.md', 'README.en.md'])('%s ## Options documents every input with its exact default, and nothing else', (file) => {
    const docs = readmeOptions(file);
    const reg = inputDefaults(overrides);
    expect([...docs.keys()].sort(), `${file} Options rows vs @property inputs`).toEqual([...reg.keys()].sort());
    for (const [n, d] of reg) expect(docs.get(n), `${n} default in ${file}`).toBe(d);
  });

  it('each default literal lives once — in its @property initial-value (no second copy)', () => {
    const code = stripComments(overrides);
    for (const [n, d] of inputDefaults(overrides)) {
      const literal = n === '--dawn-font-cjk' ? '"Noto Sans TC"' : d;
      const count = code.split(literal).length - 1;
      expect(count, `${literal} (${n}) appears ${count}x`).toBe(1);
    }
  });

  it('the built theme carries the registrations (dist/dawn.css)', () => {
    for (const n of EXPECTED_INPUTS) expect(dawn).toContain(`@property ${n} `);
  });

  it('package.json declares the CSS-only config-surface opt-out naming the --dawn-* inputs', () => {
    expect(pkg.dawn?.configSurface).toMatch(/^none — CSS tokens only, configured via --dawn-\* custom properties/);
  });
});
