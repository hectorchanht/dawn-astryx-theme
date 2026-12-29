import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { homedir, tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { chromium, type BrowserContextOptions } from 'playwright-core';

// Coverage burn 2026-12-21 — consumer-contract paths no other suite renders:
//  - the build from a clean tree, run from a foreign cwd
//  - the touch/tablet @media block, which re-declares the font stacks
//  - contrast of the remaining text-on-background pairs, as rendered
//  - [data-astryx-media] islands, which swap --color-accent
//  - the README's alternative entry points (overrides.css, scope data-theme)
//
// `it.fails` marks a KNOWN PRODUCT BUG: the body states the correct
// behaviour. Once the product is fixed the test goes red — change it to `it`.
//
// Builds into its own temp tree, so it never races the suites that rewrite
// the shared dist/ in parallel.
const require = createRequire(import.meta.url);
const upstreamCss = require.resolve('@astryxdesign/theme-neutral/theme.css');

let tree = '';
let browser: Awaited<ReturnType<typeof chromium.launch>>;

function findChromium(): string {
  const bases = [
    process.env.PLAYWRIGHT_BROWSERS_PATH,
    join(homedir(), '.cache/ms-playwright'),
    join(homedir(), 'Library/Caches/ms-playwright'),
  ].filter((b): b is string => !!b && existsSync(b));
  for (const base of bases) {
    for (const dir of readdirSync(base).sort().reverse()) {
      for (const rel of [
        'chrome-headless-shell-linux64/chrome-headless-shell',
        'chrome-linux64/chrome',
        'chrome-headless-shell-mac-arm64/chrome-headless-shell',
        'chrome-headless-shell-mac-x64/chrome-headless-shell',
        'chrome-headless-shell-mac/chrome-headless-shell',
      ]) {
        const p = join(base, dir, rel);
        if (existsSync(p)) return p;
      }
    }
  }
  throw new Error('no cached chromium found');
}

beforeAll(async () => {
  tree = mkdtempSync(join(tmpdir(), 'astryx-contract-'));
  cpSync('scripts', join(tree, 'scripts'), { recursive: true });
  cpSync('src', join(tree, 'src'), { recursive: true });
  // …/node_modules/@astryxdesign/theme-neutral/dist/theme.css -> …/node_modules
  symlinkSync(join(dirname(upstreamCss), '../../..'), join(tree, 'node_modules'), 'dir');
  mkdirSync(join(tree, 'elsewhere'));
  execFileSync('node', [join(tree, 'scripts/build.mjs')], { cwd: join(tree, 'elsewhere'), stdio: 'pipe' });
  browser = await chromium.launch({ executablePath: findChromium() });
}, 60_000);

afterAll(async () => {
  await browser?.close();
  if (tree) rmSync(tree, { recursive: true, force: true });
});

type Style = { color: string; background: string; font: string; size: string };
let pageNo = 0;

/** Render `body` with the given sheets; computed style of every element with an id. */
async function render(
  body: string,
  { sheets = ['dist/dawn.css'], html = 'data-theme="light"', context = {} as BrowserContextOptions } = {},
): Promise<Record<string, Style>> {
  const file = join(tree, `page-${pageNo++}.html`);
  const links = sheets.map((s) => `<link rel="stylesheet" href="${pathToFileURL(join(tree, s)).href}">`).join('');
  writeFileSync(file, `<!doctype html><html ${html}><head>${links}</head><body>${body}</body></html>`);
  const ctx = await browser.newContext(context);
  try {
    const page = await ctx.newPage();
    await page.goto(pathToFileURL(file).href, { waitUntil: 'load' });
    return await page.evaluate(() =>
      Object.fromEntries(
        [...document.querySelectorAll('[id]')].map((el) => {
          const cs = getComputedStyle(el);
          return [el.id, { color: cs.color, background: cs.backgroundColor, font: cs.fontFamily, size: cs.fontSize }];
        }),
      ),
    );
  } finally {
    await ctx.close();
  }
}

/** Element painting `fg` on `bg` tokens. */
const swatch = (id: string, fg: string, bg: string) =>
  `<i id="${id}" style="color: var(${fg}); background: var(${bg})">x</i>`;

function rgb(c: string): number[] {
  const m = c.match(/^rgb\((\d+), (\d+), (\d+)\)$/);
  if (!m) throw new Error(`not an opaque rgb() colour: "${c}"`);
  return m.slice(1).map(Number);
}

function luminance(c: string): number {
  const [r, g, b] = rgb(c)
    .map((v) => v / 255)
    .map((s) => (s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast({ color, background }: Style): number {
  const [hi, lo] = [luminance(color), luminance(background)].sort((a, b) => b - a);
  return (hi + 0.05) / (lo + 0.05);
}

describe('build from a clean tree', () => {
  it('creates dist/ next to the script, not in the cwd', () => {
    expect(readdirSync(join(tree, 'dist')).sort()).toEqual(['dawn.css', 'neutral.css']);
    expect(readdirSync(join(tree, 'elsewhere'))).toEqual([]);
  });

  it('NOTICE and README name the upstream version that is actually built', () => {
    const { version } = JSON.parse(readFileSync(join(dirname(upstreamCss), '../package.json'), 'utf8'));
    const pin = JSON.parse(readFileSync('package.json', 'utf8')).devDependencies['@astryxdesign/theme-neutral'];
    expect(version).toBe(pin);
    expect(readFileSync('NOTICE', 'utf8')).toContain(`(version ${version})`);
    expect(readFileSync('README.md', 'utf8')).toContain(`@astryxdesign/theme-neutral@${version}`);
  });
});

describe('touch / tablet viewport (width < 1024px, coarse pointer)', () => {
  it('keeps the CJK fallbacks although upstream re-declares both font stacks there', async () => {
    const body = `<div data-astryx-theme="dawn">
      <i id="body" style="font-family: var(--font-family-body)">x</i>
      <i id="heading" style="font-family: var(--font-family-heading)">x</i>
      <i id="probe" style="font-size: var(--font-size-base)">x</i>
    </div>`;
    const s = await render(body, { context: { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true } });
    // the touch block raises the base size 14px -> 16px: proves it is active
    expect((await render(body)).probe.size).toBe('14px');
    expect(s.probe.size).toBe('16px');
    for (const id of ['body', 'heading']) {
      expect(s[id].font, id).toMatch(/^Figtree, "Noto Sans TC", "PingFang TC", "PingFang HK", "Microsoft JhengHei"/);
    }
  }, 30_000);
});

describe('rendered contrast >= 4.5:1 for text pairs the token suite skips', () => {
  const BACKGROUNDS = ['body', 'surface', 'card', 'popover', 'muted'];
  const TEXT = ['primary', 'secondary', 'accent', 'info', 'success', 'warning', 'error'];
  const SYNTAX = ['tag', 'attribute', 'property', 'punctuation'];

  for (const mode of ['light', 'dark']) {
    it(`${mode}: every text role on every background, and syntax colours on the code surface`, async () => {
      const pairs = [
        ...TEXT.flatMap((t) => BACKGROUNDS.map((b) => [`--color-text-${t}`, `--color-background-${b}`])),
        ...SYNTAX.map((t) => [`--color-syntax-${t}`, '--color-syntax-background']),
      ];
      const s = await render(
        `<div data-astryx-theme="dawn">${pairs.map(([f, b]) => swatch(`${f}|${b}`, f, b)).join('')}</div>`,
        { html: `data-theme="${mode}"` },
      );
      const low = Object.entries(s).filter(([, v]) => contrast(v) < 4.5).map(([k, v]) => `${k} ${contrast(v).toFixed(2)}`);
      expect(Object.keys(s)).toHaveLength(pairs.length);
      expect(low).toEqual([]);
    }, 30_000);
  }
});

describe('[data-astryx-media] islands (content over an image)', () => {
  const island = (theme: string, media: string) =>
    `<div data-astryx-theme="${theme}"><div data-astryx-media="${media}">
      ${swatch('cta', '--color-on-accent', '--color-accent')}
    </div></div>`;

  for (const page of ['light', 'dark']) {
    it(`dark island on a ${page} page: accent turns white and on-accent stays readable`, async () => {
      const { cta } = await render(island('dawn', 'dark'), { html: `data-theme="${page}"` });
      expect(cta.background).toBe('rgb(255, 255, 255)');
      expect(contrast(cta)).toBeGreaterThanOrEqual(4.5);
    }, 30_000);

    it(`light island on a ${page} page: upstream neutral keeps on-accent readable (baseline)`, async () => {
      const { cta } = await render(island('neutral', 'light'), {
        html: `data-theme="${page}"`,
        sheets: ['dist/neutral.css'],
      });
      expect(cta.background).toBe('rgb(17, 17, 17)');
      expect(contrast(cta)).toBeGreaterThanOrEqual(4.5);
    }, 30_000);

    // BUG: upstream sets --color-accent to near-black here and relies on
    // on-accent being light-dark(#fff, #111). Dawn's on-accent is one dark
    // teal for both modes, so it is dark-on-dark.
    it.fails(`BUG light island on a ${page} page: Dawn on-accent is readable on the near-black accent`, async () => {
      const { cta } = await render(island('dawn', 'light'), { html: `data-theme="${page}"` });
      expect(contrast(cta)).toBeGreaterThanOrEqual(4.5);
    }, 30_000);
  }
});

describe('documented entry points', () => {
  const card = (id: string) => swatch(id, '--color-text-primary', '--color-background-card');

  it('data-theme on <html> flips the theme inside the scope', async () => {
    const body = `<div data-astryx-theme="dawn">${card('card')}</div>`;
    expect((await render(body, { html: 'data-theme="light"' })).card.background).toBe('rgb(251, 248, 241)');
    expect((await render(body, { html: 'data-theme="dark"' })).card.background).toBe('rgb(27, 27, 27)');
  }, 30_000);

  // BUG: README "Consumer contract" says data-theme also works on the scope
  // element; the CSS only has html[data-theme] rules.
  it.fails('BUG data-theme="dark" on the scope element renders dark', async () => {
    const { card: c } = await render(`<div data-astryx-theme="dawn" data-theme="dark">${card('card')}</div>`, { html: '' });
    expect(c.background).toBe('rgb(27, 27, 27)');
  }, 30_000);

  const STANDALONE = ['dist/neutral.css', 'src/dawn-overrides.css'];

  it('neutral.css + overrides.css: a dawn scope gets the Dawn deltas', async () => {
    const s = await render(`<div data-astryx-theme="dawn">${swatch('cta', '--color-on-accent', '--color-accent')}</div>`, {
      sheets: STANDALONE,
    });
    expect(s.cta).toMatchObject({ color: 'rgb(4, 48, 42)', background: 'rgb(10, 167, 155)' });
  }, 30_000);

  // BUG: README "Contents" offers overrides.css for consumers who load neutral
  // themselves. neutral.css is scoped to "neutral" and the overrides to "dawn",
  // so a dawn scope has none of the ~190 tokens Dawn does not override.
  it.fails('BUG neutral.css + overrides.css: a dawn scope also has the upstream base tokens', async () => {
    const s = await render(`<div data-astryx-theme="dawn">${swatch('base', '--color-on-dark', '--color-background-body')}</div>`, {
      sheets: STANDALONE,
    });
    expect(s.base.background).toBe('rgb(241, 241, 241)');
  }, 30_000);
});

// Coverage gap pass 2026-12-22 ------------------------------------------------

/** Any computed colour -> [r, g, b, a], channels 0-255. */
function rgba(c: string): [number, number, number, number] {
  const srgb = c.match(/^color\(srgb ([\d.]+) ([\d.]+) ([\d.]+)(?: \/ ([\d.]+))?\)$/);
  if (srgb) return [+srgb[1] * 255, +srgb[2] * 255, +srgb[3] * 255, Number(srgb[4] ?? 1)];
  const m = c.match(/^rgba?\((\d+), (\d+), (\d+)(?:, ([\d.]+))?\)$/);
  if (!m) throw new Error(`cannot parse colour: "${c}"`);
  return [+m[1], +m[2], +m[3], Number(m[4] ?? 1)];
}

/** Paint a translucent colour over an opaque one. */
function over(top: string, bottom: string): string {
  const [r, g, b, a] = rgba(top);
  const base = rgb(bottom);
  return `rgb(${[r, g, b].map((v, i) => Math.round(v * a + base[i] * (1 - a))).join(', ')})`;
}

const lowPairs = (pairs: [string, Style][], floor: number) =>
  pairs.filter(([, s]) => contrast(s) < floor).map(([k, s]) => `${k} ${contrast(s).toFixed(2)}`);

describe('--dawn-* inputs: where they can be set, and what a bad value does', () => {
  const cta = swatch('cta', '--color-on-accent', '--color-accent');
  const card = swatch('card', '--color-text-primary', '--color-background-card');

  it('an input set ON the scope element reaches its tokens (README Options: "on the theme scope or any ancestor")', async () => {
    const s = await render(
      `<div data-astryx-theme="dawn" style="--dawn-accent-light: #ff0000; --dawn-cream: #f0e0d0">${cta}${card}</div>
       <div data-astryx-theme="dawn">${swatch('sibling', '--color-on-accent', '--color-accent')}</div>`,
    );
    expect(s.cta.background).toBe('rgb(255, 0, 0)');
    expect(s.card.background).toBe('rgb(240, 224, 208)');
    expect(s.sibling.background, 'a sibling scope keeps the default').toBe('rgb(10, 167, 155)');
  }, 30_000);

  it('self-heal: a malformed colour input falls back to the shipped default instead of breaking the token', async () => {
    const s = await render(`<div data-astryx-theme="dawn">${cta}${card}</div>`, {
      html: 'data-theme="light" style="--dawn-accent-light: not-a-colour; --dawn-on-accent: 12px; --dawn-cream: #zzz"',
    });
    expect(s.cta).toMatchObject({ color: 'rgb(4, 48, 42)', background: 'rgb(10, 167, 155)' });
    expect(s.card.background).toBe('rgb(251, 248, 241)');
  }, 30_000);
});

describe('mode selection without data-theme', () => {
  const body = `<div data-astryx-theme="dawn">${swatch('card', '--color-text-primary', '--color-background-card')}</div>`;

  it('the package does not pick dark by itself: no data-theme renders light, even when the OS prefers dark', async () => {
    // Pins why the README contract makes the app write data-theme="dark" on <html>.
    for (const colorScheme of ['light', 'dark'] as const) {
      const { card } = await render(body, { html: '', context: { colorScheme } });
      expect(card.background, `OS ${colorScheme}`).toBe('rgb(251, 248, 241)');
    }
  }, 30_000);

  it('an explicit data-theme beats the OS preference, both ways', async () => {
    const dark = await render(body, { html: 'data-theme="dark"', context: { colorScheme: 'light' } });
    const light = await render(body, { html: 'data-theme="light"', context: { colorScheme: 'dark' } });
    expect(dark.card.background).toBe('rgb(27, 27, 27)');
    expect(light.card.background).toBe('rgb(251, 248, 241)');
  }, 30_000);
});

describe('fonts reach real text, not only the token', () => {
  it('plain text and headings inside the scope compute to the CJK stack; text outside does not', async () => {
    const s = await render(`<p id="outside">x</p>
      <div data-astryx-theme="dawn"><span id="text">x</span><h1 id="h1">x</h1><h6 id="h6">x</h6></div>`);
    for (const id of ['text', 'h1', 'h6']) expect(s[id].font, id).toMatch(/^Figtree, "Noto Sans TC", "PingFang TC"/);
    expect(s.outside.font).not.toContain('Figtree');
  }, 30_000);
});

describe('rendered contrast of the pairs the earlier matrix skips', () => {
  const HUES = ['red', 'orange', 'yellow', 'green', 'teal', 'cyan', 'blue', 'purple', 'pink', 'gray'];
  const STATUS = ['info', 'success', 'warning', 'error'];
  const SYNTAX = ['keyword', 'string', 'comment', 'number', 'function', 'type', 'variable', 'operator', 'constant'];

  for (const mode of ['light', 'dark']) {
    const html = `data-theme="${mode}"`;

    it(`${mode}: status fills and the remaining syntax colours >= 4.5:1`, async () => {
      const pairs = [
        ...STATUS.map((s) => [`--color-on-${s}`, `--color-${s}`]),
        ...SYNTAX.map((t) => [`--color-syntax-${t}`, '--color-syntax-background']),
      ];
      const s = await render(
        `<div data-astryx-theme="dawn">${pairs.map(([f, b]) => swatch(`${f}|${b}`, f, b)).join('')}</div>`,
        { html },
      );
      expect(Object.keys(s)).toHaveLength(pairs.length);
      expect(lowPairs(Object.entries(s), 4.5)).toEqual([]);
    }, 30_000);

    it(`${mode}: badge and destructive-button component rules survive the retarget and stay >= 4.5:1`, async () => {
      const variants = ['neutral', ...HUES];
      const s = await render(
        `<div data-astryx-theme="dawn">${swatch('card', '--color-text-primary', '--color-background-card')}
          ${variants.map((v) => `<b id="${v}" class="astryx-badge" data-variant="${v}">x</b>`).join('')}
          <button id="destructive" class="astryx-button" data-variant="destructive">x</button></div>`,
        { html },
      );
      const painted = [...variants, 'destructive'].map((id): [string, Style] => {
        expect(rgba(s[id].background)[3], `${id} has a fill`).toBeGreaterThan(0);
        return [id, { ...s[id], background: over(s[id].background, s.card.background) }];
      });
      expect(lowPairs(painted, 4.5)).toEqual([]);
    }, 30_000);

    /** Text tokens painted on the translucent accent-muted tint, composited over each surface. */
    const onTint = async (tokens: string[]) => {
      const backs = ['body', 'surface', 'card', 'popover'];
      const s = await render(
        `<div data-astryx-theme="dawn">${backs.map((b) => swatch(b, '--color-text-primary', `--color-background-${b}`)).join('')}
          <div class="astryx-item" data-selected="selected">${tokens
            .map((t) => swatch(`text-${t}`, `--color-text-${t}`, '--color-accent-muted'))
            .join('')}</div></div>`,
        { html },
      );
      return tokens.flatMap((t) =>
        backs.map((b): [string, Style] => [
          `${t} on accent-muted over ${b}`,
          { ...s[`text-${t}`], background: over(s[`text-${t}`].background, s[b].background) },
        ]),
      );
    };

    it(`${mode}: primary and secondary text on the accent-muted tint (selected item) >= 4.5:1`, async () => {
      expect(lowPairs(await onTint(['primary', 'secondary']), 4.5)).toEqual([]);
    }, 30_000);

    // BUG (light only): README §8 promises >= 4.5:1 "wherever a token carries
    // text, in both modes"; text-accent on accent-muted is 4.22 over body and
    // 4.46 over surface/card/popover.
    (mode === 'light' ? it.fails : it)(
      `${mode === 'light' ? 'BUG ' : ''}${mode}: text-accent on the accent-muted tint >= 4.5:1`,
      async () => {
        expect(lowPairs(await onTint(['accent']), 4.5)).toEqual([]);
      },
      30_000,
    );
  }
});

describe('[data-astryx-media-dark-page] islands', () => {
  // Upstream keys these on data-theme on the SCOPE element, so set it there.
  const island = (theme: string) =>
    `<div data-astryx-theme="${theme}" data-theme="dark"><div data-astryx-media-dark-page="light">
      ${swatch('cta', '--color-on-accent', '--color-accent')}
      ${swatch('text', '--color-text-primary', '--color-accent')}
    </div></div>`;
  const html = 'data-theme="dark"';

  it('dawn: the island flips to dark-on-light text on a dark page (rule survives the retarget)', async () => {
    const s = await render(island('dawn'), { html });
    expect(s.text.color).toBe('rgb(17, 17, 17)');
    expect(s.cta.background).toBe('rgb(17, 17, 17)');
  }, 30_000);

  it('upstream neutral keeps on-accent readable there (baseline)', async () => {
    const s = await render(island('neutral'), { html, sheets: ['dist/neutral.css'] });
    expect(contrast(s.cta)).toBeGreaterThanOrEqual(4.5);
  }, 30_000);

  // BUG: same root cause as the light-island bug above (one on-accent for both modes).
  it.fails('BUG Dawn on-accent is readable on the near-black accent', async () => {
    const s = await render(island('dawn'), { html });
    expect(contrast(s.cta)).toBeGreaterThanOrEqual(4.5);
  }, 30_000);
});

// Coverage burn 2026-12-28 ----------------------------------------------------

describe('media islands keep the Dawn surfaces and text-accent', () => {
  // Today upstream swaps only text-primary, icon-primary and accent inside an
  // island. Later releases (seen in 0.7.32) also re-declare surfaces and
  // text-accent there, and the override layer only writes on :scope, so raising
  // the pin would bring back pure white. These tests must stay green on a bump.
  const SURFACES = ['surface', 'card', 'popover'];
  const CREAM = 'rgb(251, 248, 241)';
  const DARK: Record<string, string> = { surface: 'rgb(38, 38, 38)', card: 'rgb(27, 27, 27)', popover: 'rgb(27, 27, 27)' };
  const LINK = { light: 'rgb(0, 117, 108)', dark: 'rgb(45, 212, 191)' };

  const cases: [name: string, attr: string, scopeAttr: string, page: string, mode: 'light' | 'dark'][] = [
    ['light island on a dark page', 'data-astryx-media="light"', '', 'dark', 'light'],
    ['light island on a light page', 'data-astryx-media="light"', '', 'light', 'light'],
    ['dark island on a light page', 'data-astryx-media="dark"', '', 'light', 'dark'],
    ['dark island on a dark page', 'data-astryx-media="dark"', '', 'dark', 'dark'],
    ['dark-page island on a dark scope', 'data-astryx-media-dark-page="light"', 'data-theme="dark"', 'dark', 'light'],
  ];

  it.each(cases)('%s', async (_name, attr, scopeAttr, page, mode) => {
    const s = await render(
      `<div data-astryx-theme="dawn" ${scopeAttr}><div ${attr}>
        ${SURFACES.map((b) => swatch(b, '--color-text-accent', `--color-background-${b}`)).join('')}</div></div>`,
      { html: `data-theme="${page}"` },
    );
    for (const b of SURFACES) {
      expect(s[b], b).toMatchObject({ color: LINK[mode], background: mode === 'light' ? CREAM : DARK[b] });
      expect(contrast(s[b]), `text-accent on ${b}`).toBeGreaterThanOrEqual(4.5);
    }
  }, 30_000);
});

describe('tinted cards: text on the hue backgrounds', () => {
  const HUES = ['blue', 'cyan', 'green', 'orange', 'pink', 'purple', 'red', 'teal', 'yellow'];

  /** [name, painted style] of each text role on each hue, composited over the card surface. */
  async function onHues(mode: string, tokens: string[]): Promise<[string, Style][]> {
    const { card, ...tinted } = await render(
      `<div data-astryx-theme="dawn">${swatch('card', '--color-text-primary', '--color-background-card')}${HUES.map(
        (h) =>
          `<div class="astryx-card" data-variant="${h}">${tokens
            .map((t) => swatch(`${t}|${h}`, `--color-text-${t}`, `--color-background-${h}`))
            .join('')}</div>`,
      ).join('')}</div>`,
      { html: `data-theme="${mode}"` },
    );
    expect(Object.keys(tinted)).toHaveLength(HUES.length * tokens.length);
    return Object.entries(tinted).map(([k, v]) => [k, { ...v, background: over(v.background, card.background) }]);
  }

  for (const mode of ['light', 'dark']) {
    it(`${mode}: primary and secondary text >= 4.5:1 on every hue`, async () => {
      const painted = await onHues(mode, ['primary', 'secondary']);
      expect(new Set(painted.map(([, v]) => v.background)).size, 'each hue paints its own fill').toBe(HUES.length);
      expect(lowPairs(painted, 4.5)).toEqual([]);
    }, 30_000);

    // BUG (light only): same README §8 promise as the accent-muted case above;
    // text-accent is 3.66 (pink) to 4.34 (yellow) on all nine hues.
    (mode === 'light' ? it.fails : it)(
      `${mode === 'light' ? 'BUG ' : ''}${mode}: text-accent >= 4.5:1 on every hue`,
      async () => {
        expect(lowPairs(await onHues(mode, ['accent']), 4.5)).toEqual([]);
      },
      30_000,
    );
  }
});

describe('the English README', () => {
  it('names the upstream version that is actually built', () => {
    const { version } = JSON.parse(readFileSync(join(dirname(upstreamCss), '../package.json'), 'utf8'));
    expect(readFileSync('README.en.md', 'utf8')).toContain(`@astryxdesign/theme-neutral@${version}`);
  });
});
