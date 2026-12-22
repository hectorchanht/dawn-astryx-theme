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
