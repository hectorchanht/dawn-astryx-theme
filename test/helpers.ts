import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { homedir, tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { beforeAll, afterAll } from 'vitest';
import { chromium, type Browser, type BrowserContextOptions } from 'playwright-core';

// Shared by every suite. Import from here; do not copy a helper into a suite.

export const upstreamCss = createRequire(import.meta.url).resolve('@astryxdesign/theme-neutral/theme.css');
/** …/node_modules/@astryxdesign/theme-neutral/dist/theme.css -> …/node_modules */
export const nodeModules = join(dirname(upstreamCss), '../../..');

/** CSS with comments removed (comments may quote example declarations). */
export const stripComments = (css: string) => css.replace(/\/\*[\s\S]*?\*\//g, '');

// --- Browser ------------------------------------------------------------------

/** Newest Chromium in Playwright's cache: PLAYWRIGHT_BROWSERS_PATH, else the per-OS default. */
function findChromium(): string {
  const bases = [
    process.env.PLAYWRIGHT_BROWSERS_PATH,
    join(homedir(), '.cache/ms-playwright'),
    join(homedir(), 'Library/Caches/ms-playwright'),
  ].filter((b): b is string => !!b && existsSync(b));
  const builds = [
    'chrome-headless-shell-linux64/chrome-headless-shell',
    'chrome-linux64/chrome',
    'chrome-headless-shell-mac-arm64/chrome-headless-shell',
    'chrome-headless-shell-mac-x64/chrome-headless-shell',
    'chrome-headless-shell-mac/chrome-headless-shell',
  ];
  for (const base of bases) {
    for (const dir of readdirSync(base).sort().reverse()) {
      const found = builds.map((b) => join(base, dir, b)).find((p) => existsSync(p));
      if (found) return found;
    }
  }
  throw new Error(`no cached chromium found under ${bases.join(', ') || 'any ms-playwright cache'}`);
}

export const launchChromium = (): Promise<Browser> => chromium.launch({ executablePath: findChromium() });

// --- Colour -------------------------------------------------------------------

/** #rrggbb[aa], rgb(), rgba() or color(srgb …) -> [r, g, b, a], channels 0-255. */
export function rgba(c: string): [number, number, number, number] {
  const hex = c.match(/^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})?$/i);
  if (hex) return [parseInt(hex[1], 16), parseInt(hex[2], 16), parseInt(hex[3], 16), parseInt(hex[4] ?? 'ff', 16) / 255];
  const srgb = c.match(/^color\(srgb ([\d.]+) ([\d.]+) ([\d.]+)(?: \/ ([\d.]+))?\)$/);
  if (srgb) return [+srgb[1] * 255, +srgb[2] * 255, +srgb[3] * 255, Number(srgb[4] ?? 1)];
  const m = c.match(/^rgba?\((\d+), (\d+), (\d+)(?:, ([\d.]+))?\)$/);
  if (!m) throw new Error(`cannot parse colour: "${c}"`);
  return [+m[1], +m[2], +m[3], Number(m[4] ?? 1)];
}

function luminance(c: string): number {
  const [red, green, blue, alpha] = rgba(c);
  if (alpha !== 1) throw new Error(`not an opaque colour: "${c}"`);
  const [r, g, b] = [red, green, blue]
    .map((v) => v / 255)
    .map((s) => (s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** WCAG contrast ratio of two opaque colours. */
export function contrastOf(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

/** Paint a translucent colour over an opaque one. */
export function over(top: string, bottom: string): string {
  const [r, g, b, a] = rgba(top);
  const base = rgba(bottom);
  return `rgb(${[r, g, b].map((v, i) => Math.round(v * a + base[i] * (1 - a))).join(', ')})`;
}

// --- Render harness -------------------------------------------------------------

export type Style = { color: string; background: string; font: string; size: string; weight: string };

export const contrast = ({ color, background }: Style) => contrastOf(color, background);

/** Element painting `fg` on `bg` tokens. */
export const swatch = (id: string, fg: string, bg: string) =>
  `<i id="${id}" style="color: var(${fg}); background: var(${bg})">x</i>`;

/**
 * Builds the package into its own temp tree (from a foreign cwd), so a suite
 * never races the ones that rewrite the shared dist/, and renders pages there.
 */
export function useBuiltTree(prefix: string) {
  let dir = '';
  let browser: Browser | undefined;
  let pageNo = 0;

  beforeAll(async () => {
    dir = mkdtempSync(join(tmpdir(), prefix));
    cpSync('scripts', join(dir, 'scripts'), { recursive: true });
    cpSync('src', join(dir, 'src'), { recursive: true });
    symlinkSync(nodeModules, join(dir, 'node_modules'), 'dir');
    mkdirSync(join(dir, 'elsewhere'));
    execFileSync('node', [join(dir, 'scripts/build.mjs')], { cwd: join(dir, 'elsewhere'), stdio: 'pipe' });
    browser = await launchChromium();
  }, 60_000);

  afterAll(async () => {
    await browser?.close();
    if (dir) rmSync(dir, { recursive: true, force: true });
  });

  /** Render `body` with the given sheets (tree-relative or absolute); computed style of every element with an id. */
  async function render(
    body: string,
    { sheets = ['dist/dawn.css'], html = 'data-theme="light"', context = {} as BrowserContextOptions } = {},
  ): Promise<Record<string, Style>> {
    const file = join(dir, `page-${pageNo++}.html`);
    const links = sheets
      .map((s) => `<link rel="stylesheet" href="${pathToFileURL(s.startsWith('/') ? s : join(dir, s)).href}">`)
      .join('');
    writeFileSync(file, `<!doctype html><html ${html}><head>${links}</head><body>${body}</body></html>`);
    const ctx = await browser!.newContext(context);
    try {
      const page = await ctx.newPage();
      await page.goto(pathToFileURL(file).href, { waitUntil: 'load' });
      return await page.evaluate(() =>
        Object.fromEntries(
          [...document.querySelectorAll('[id]')].map((el) => {
            const cs = getComputedStyle(el);
            return [
              el.id,
              { color: cs.color, background: cs.backgroundColor, font: cs.fontFamily, size: cs.fontSize, weight: cs.fontWeight },
            ];
          }),
        ),
      );
    } finally {
      await ctx.close();
    }
  }

  return { path: (...p: string[]) => join(dir, ...p), render };
}
