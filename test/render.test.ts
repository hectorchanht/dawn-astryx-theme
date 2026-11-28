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
  const base = join(homedir(), '.cache/ms-playwright');
  const candidates: string[] = [];
  for (const dir of readdirSync(base)) {
    candidates.push(join(base, dir, 'chrome-linux64/chrome'));
    candidates.push(join(base, dir, 'chrome-headless-shell-linux64/chrome-headless-shell'));
  }
  const found = candidates.find((p) => existsSync(p));
  if (!found) throw new Error('no cached chromium found under ~/.cache/ms-playwright');
  return found;
}

const PAGE = (mode: 'dark' | 'light', cssUrl: string) => `<!doctype html>
<html data-theme="${mode}">
<head><link rel="stylesheet" href="${cssUrl}"></head>
<body>
  <div data-astryx-theme="dawn">
    <div id="card" style="background: var(--color-background-card); color: var(--color-text-primary)">card</div>
    <button id="cta" style="background: var(--color-accent); color: var(--color-on-accent)">go</button>
    <span id="accent-text" style="color: var(--color-text-accent)">accent</span>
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

  async function computed(mode: 'dark' | 'light') {
    const page = await browser.newPage();
    const cssUrl = pathToFileURL(join(process.cwd(), 'dist/dawn.css')).href;
    // A real file:// navigation: setContent (about:blank) cannot load a
    // file:// stylesheet, and a served page is the honest consumer shape.
    const htmlPath = join(mkdtempSync(join(tmpdir(), 'astryx-theme-proof-')), 'page.html');
    writeFileSync(htmlPath, PAGE(mode, cssUrl));
    await page.goto(pathToFileURL(htmlPath).href, { waitUntil: 'load' });
    const styles = await page.evaluate(() => {
      const read = (id: string) => {
        const el = document.getElementById(id)!;
        const cs = getComputedStyle(el);
        return { background: cs.backgroundColor, color: cs.color };
      };
      return { card: read('card'), cta: read('cta'), accentText: read('accent-text') };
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
});
