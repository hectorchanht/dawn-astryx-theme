import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { chromium } from 'playwright-core';

// Render proof: the built theme must actually resolve through a real
// browser's cascade — @scope + light-dark() + color-scheme — in a plain
// CSS context (no framework, no build step on the consumer side).
// This is the exact consumption shape a React app uses; the Svelte
// context is proven by @dawn-studio/astryx-svelte's own suite, which
// consumes this package's built CSS.

function findChromium(): string {
  // Playwright's browser cache: PLAYWRIGHT_BROWSERS_PATH, else the per-OS
  // default (~/.cache on Linux, ~/Library/Caches on macOS). Newest build first.
  const bases = [
    process.env.PLAYWRIGHT_BROWSERS_PATH,
    join(homedir(), '.cache/ms-playwright'),
    join(homedir(), 'Library/Caches/ms-playwright'),
  ].filter((b): b is string => !!b && existsSync(b));
  const candidates: string[] = [];
  for (const base of bases) {
    for (const dir of readdirSync(base).sort().reverse()) {
      candidates.push(join(base, dir, 'chrome-headless-shell-linux64/chrome-headless-shell'));
      candidates.push(join(base, dir, 'chrome-linux64/chrome'));
      for (const arch of ['mac-arm64', 'mac-x64', 'mac']) {
        candidates.push(join(base, dir, `chrome-headless-shell-${arch}/chrome-headless-shell`));
      }
    }
  }
  const found = candidates.find((p) => existsSync(p));
  if (!found) throw new Error(`no cached chromium found under ${bases.join(', ') || 'any ms-playwright cache'}`);
  return found;
}

const PAGE = (mode: 'dark' | 'light', cssUrl: string, rootStyle = '') => `<!doctype html>
<html data-theme="${mode}" style="${rootStyle}">
<head><link rel="stylesheet" href="${cssUrl}"></head>
<body>
  <div data-astryx-theme="dawn">
    <div id="card" style="background: var(--color-background-card); color: var(--color-text-primary)">card</div>
    <button id="cta" style="background: var(--color-accent); color: var(--color-on-accent)">go</button>
    <span id="accent-text" style="color: var(--color-text-accent)">accent</span>
    <span id="muted" style="background: var(--color-accent-muted); font-family: var(--font-family-body)">muted</span>
  </div>
</body>
</html>`;

describe('render proof (real Chromium, plain-CSS consumption)', () => {
  let browser: Awaited<ReturnType<typeof chromium.launch>>;

  beforeAll(async () => {
    execFileSync('node', ['scripts/build.mjs'], { stdio: 'pipe' });
    browser = await chromium.launch({ executablePath: findChromium() });
  }, 60_000);

  afterAll(async () => {
    await browser?.close();
  });

  async function computed(mode: 'dark' | 'light', rootStyle = '') {
    const page = await browser.newPage();
    const cssUrl = pathToFileURL(join(process.cwd(), 'dist/dawn.css')).href;
    // A real file:// navigation: setContent (about:blank) cannot load a
    // file:// stylesheet, and a served page is the honest consumer shape.
    const htmlPath = join(mkdtempSync(join(tmpdir(), 'astryx-theme-proof-')), 'page.html');
    writeFileSync(htmlPath, PAGE(mode, cssUrl, rootStyle));
    await page.goto(pathToFileURL(htmlPath).href, { waitUntil: 'load' });
    const styles = await page.evaluate(() => {
      const read = (id: string) => {
        const el = document.getElementById(id)!;
        const cs = getComputedStyle(el);
        return { background: cs.backgroundColor, color: cs.color };
      };
      const muted = getComputedStyle(document.getElementById('muted')!);
      return {
        card: read('card'),
        cta: read('cta'),
        accentText: read('accent-text'),
        muted: { background: muted.backgroundColor, font: muted.fontFamily },
      };
    });
    await page.close();
    return styles;
  }

  it('dark mode (Dawn default): dark card, teal accent, dark-teal on-accent', async () => {
    const s = await computed('dark');
    expect(s.card.background).toBe('rgb(27, 27, 27)');
    expect(s.cta.background).toBe('rgb(0, 194, 184)');
    expect(s.cta.color).toBe('rgb(4, 48, 42)');
    expect(s.accentText.color).toBe('rgb(45, 212, 191)');
  }, 30_000);

  it('light mode: cream card (never pure white), light teal accent', async () => {
    const s = await computed('light');
    expect(s.card.background).toBe('rgb(251, 248, 241)');
    expect(s.cta.background).toBe('rgb(10, 167, 155)');
    expect(s.cta.color).toBe('rgb(4, 48, 42)');
    expect(s.accentText.color).toBe('rgb(0, 117, 108)');
  }, 30_000);

  // Config surface (conv-458): the --dawn-* inputs, set by a consumer on an
  // ANCESTOR of the theme scope, must reach every token that reads them.
  const OVERRIDE = [
    '--dawn-accent-light: #ff0000',
    '--dawn-accent-dark: #00ff00',
    '--dawn-on-accent: #000000',
    '--dawn-text-accent-light: #0000ff',
    '--dawn-text-accent-dark: #ffff00',
    '--dawn-cream: #f0e0d0',
    "--dawn-font-cjk: 'Test CJK'",
  ].join('; ');

  /** rgba/color() alpha of a computed colour string. */
  const alpha = (c: string) => Number(c.match(/\/\s*([\d.]+)\)$|,\s*([\d.]+)\)$/)?.slice(1).find(Boolean) ?? 1);

  it('defaults: muted accent keeps its 0x29 / 0x2e alpha; CJK stack in the body font', async () => {
    const light = await computed('light');
    const dark = await computed('dark');
    expect(alpha(light.muted.background)).toBeCloseTo(0x29 / 255, 3);
    expect(alpha(dark.muted.background)).toBeCloseTo(0x2e / 255, 3);
    expect(light.muted.font).toContain('"Noto Sans TC", "PingFang TC", "PingFang HK", "Microsoft JhengHei"');
  }, 30_000);

  it('light: ancestor overrides move accent, on-accent, text-accent, cream, muted and the CJK font', async () => {
    const s = await computed('light', OVERRIDE);
    expect(s.cta.background).toBe('rgb(255, 0, 0)');
    expect(s.cta.color).toBe('rgb(0, 0, 0)');
    expect(s.accentText.color).toBe('rgb(0, 0, 255)');
    expect(s.card.background).toBe('rgb(240, 224, 208)');
    expect(s.muted.background).toMatch(/^(rgba\(255, 0, 0,|color\(srgb 1 0 0 \/)/);
    // Chromium normalises quoting of the tail; the seam is the CJK slot.
    expect(s.muted.font).toMatch(/^Figtree, "Test CJK", -apple-system,/);
    expect(s.muted.font).not.toContain('Noto Sans TC');
  }, 30_000);

  it('dark: ancestor overrides move the dark accent pair; the dark card stays upstream', async () => {
    const s = await computed('dark', OVERRIDE);
    expect(s.cta.background).toBe('rgb(0, 255, 0)');
    expect(s.accentText.color).toBe('rgb(255, 255, 0)');
    expect(s.card.background).toBe('rgb(27, 27, 27)');
    expect(s.muted.background).toMatch(/^(rgba\(0, 255, 0,|color\(srgb 0 1 0 \/)/);
  }, 30_000);
});
