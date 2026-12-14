import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { chromium } from 'playwright-core';

// Coverage burn 2026-12-14 — scope isolation in a real browser.
// A page may load BOTH dist/neutral.css and dist/dawn.css (an app mid-
// migration, an embedded widget). The `@scope (…) to ([data-astryx-theme])`
// donut must keep each theme inside its own subtree, both nestings, and
// load order must not matter.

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

const css = (f: string) => pathToFileURL(join(process.cwd(), 'dist', f)).href;

const PAGE = (sheets: string[]) => `<!doctype html>
<html data-theme="light">
<head>${sheets.map((s) => `<link rel="stylesheet" href="${css(s)}">`).join('')}</head>
<body>
  <div data-astryx-theme="neutral"><i id="neutral-alone" style="color: var(--color-accent); background: var(--color-background-card)">n</i></div>
  <div data-astryx-theme="dawn">
    <i id="dawn-outer" style="color: var(--color-accent); background: var(--color-background-card)">d</i>
    <div data-astryx-theme="neutral">
      <i id="neutral-in-dawn" style="color: var(--color-accent); background: var(--color-background-card)">n</i>
    </div>
  </div>
  <div data-astryx-theme="neutral">
    <div data-astryx-theme="dawn">
      <i id="dawn-in-neutral" style="color: var(--color-accent); background: var(--color-background-card)">d</i>
    </div>
  </div>
</body>
</html>`;

describe('scope isolation (real Chromium, dawn + neutral on one page)', () => {
  let browser: Awaited<ReturnType<typeof chromium.launch>>;
  const dirs: string[] = [];

  beforeAll(async () => {
    execFileSync('node', ['scripts/build.mjs'], { stdio: 'pipe' });
    browser = await chromium.launch({ executablePath: findChromium() });
  }, 60_000);

  afterAll(async () => {
    await browser?.close();
    for (const d of dirs) rmSync(d, { recursive: true, force: true });
  });

  async function styles(sheets: string[]) {
    const dir = mkdtempSync(join(tmpdir(), 'astryx-isolation-'));
    dirs.push(dir);
    const htmlPath = join(dir, 'page.html');
    writeFileSync(htmlPath, PAGE(sheets));
    const page = await browser.newPage();
    await page.goto(pathToFileURL(htmlPath).href, { waitUntil: 'load' });
    const out = await page.evaluate(() =>
      Object.fromEntries(
        ['neutral-alone', 'dawn-outer', 'neutral-in-dawn', 'dawn-in-neutral'].map((id) => {
          const cs = getComputedStyle(document.getElementById(id)!);
          return [id, { accent: cs.color, card: cs.backgroundColor }];
        }),
      ),
    );
    await page.close();
    return out as Record<string, { accent: string; card: string }>;
  }

  const DAWN = { accent: 'rgb(10, 167, 155)', card: 'rgb(251, 248, 241)' };

  for (const order of [['neutral.css', 'dawn.css'], ['dawn.css', 'neutral.css']]) {
    it(`load order ${order.join(' then ')}: each subtree renders its own theme`, async () => {
      const s = await styles(order);
      expect(s['dawn-outer']).toEqual(DAWN);
      expect(s['dawn-in-neutral'], 'dawn nested inside neutral').toEqual(DAWN);
      // neutral keeps upstream values (not teal, not cream) even nested inside dawn
      expect(s['neutral-alone'].accent).not.toBe(DAWN.accent);
      expect(s['neutral-alone'].card).not.toBe(DAWN.card);
      expect(s['neutral-in-dawn'], 'neutral nested inside dawn').toEqual(s['neutral-alone']);
    }, 30_000);
  }

  it('dawn.css alone: a neutral island INHERITS dawn values (no neutral rules to reset them) — load neutral.css for real islands', async () => {
    // Pins known CSS behaviour: the donut stops dawn RULES matching inside
    // [data-astryx-theme="neutral"], but custom properties still inherit.
    const s = await styles(['dawn.css']);
    expect(s['dawn-outer']).toEqual(DAWN);
    expect(s['neutral-in-dawn']).toEqual(DAWN);
  }, 30_000);
});
