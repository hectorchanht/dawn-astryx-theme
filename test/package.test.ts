import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { execFileSync, spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, it, expect, beforeAll } from 'vitest';
import { nodeModules, stripComments } from './helpers';

// Coverage burn 2026-12-14 — paths the existing suite did not pin:
//  - the published package surface (exports map -> files actually shipped)
//  - the exact shape and determinism of the build output (cascade order)
//  - drift between the hand-written dark / font halves of the override
//    layer and the upstream values they are meant to preserve
//  - the override layer never touching the neutral scope
const require = createRequire(import.meta.url);

let upstream = '';
let dawn = '';
let neutral = '';
let overrides = '';
let pkg: Record<string, any> = {};

beforeAll(() => {
  execFileSync('node', ['scripts/build.mjs'], { stdio: 'pipe' });
  upstream = readFileSync(require.resolve('@astryxdesign/theme-neutral/theme.css'), 'utf8');
  dawn = readFileSync('dist/dawn.css', 'utf8');
  neutral = readFileSync('dist/neutral.css', 'utf8');
  overrides = readFileSync('src/dawn-overrides.css', 'utf8');
  pkg = JSON.parse(readFileSync('package.json', 'utf8'));
});

/** First declared value of `token` in the first `:scope { … }` block of css. */
function firstScopeValue(css: string, token: string): string {
  const body = stripComments(css).match(/:scope\s*\{([^}]*)\}/)?.[1] ?? '';
  const m = body.match(new RegExp(`${token}\\s*:\\s*([^;]+);`));
  if (!m) throw new Error(`${token} not found in first :scope block`);
  return m[1].trim();
}

describe('published package surface', () => {
  const norm = (p: string) => p.replace(/^\.\//, '');

  it('every exports target exists on disk after build', () => {
    for (const [key, target] of Object.entries<string>(pkg.exports)) {
      expect(existsSync(target), `${key} -> ${target}`).toBe(true);
    }
  });

  it('every exports target is shipped by the `files` allow-list', () => {
    const files: string[] = pkg.files.map(norm);
    for (const [key, target] of Object.entries<string>(pkg.exports)) {
      if (key === './package.json') continue; // npm always ships package.json
      expect(files, `${key} -> ${target} not in files`).toContain(norm(target));
    }
  });

  it('npm pack ships every exports target plus README, NOTICE and LICENSE', () => {
    const out = execFileSync('npm', ['pack', '--dry-run', '--json', '--ignore-scripts'], { encoding: 'utf8' });
    const shipped = new Set<string>(JSON.parse(out)[0].files.map((f: { path: string }) => f.path));
    for (const target of Object.values<string>(pkg.exports)) {
      expect(shipped.has(norm(target)), `${target} missing from tarball`).toBe(true);
    }
    for (const f of ['README.md', 'NOTICE', 'LICENSE', 'package.json']) {
      expect(shipped.has(f), `${f} missing from tarball`).toBe(true);
    }
  }, 60_000);

  it('package self-reference resolves each CSS export to the built file', () => {
    expect(require.resolve(`${pkg.name}/dawn.css`)).toMatch(/dist[\\/]dawn\.css$/);
    expect(require.resolve(`${pkg.name}/theme.css`)).toMatch(/dist[\\/]dawn\.css$/);
    expect(require.resolve(`${pkg.name}/neutral.css`)).toMatch(/dist[\\/]neutral\.css$/);
    expect(require.resolve(`${pkg.name}/overrides.css`)).toMatch(/src[\\/]dawn-overrides\.css$/);
  });

  it('upstream theme stays a devDependency, never a runtime dependency (no react/core peers leak to consumers)', () => {
    expect(pkg.dependencies?.['@astryxdesign/theme-neutral']).toBeUndefined();
    expect(pkg.peerDependencies?.['@astryxdesign/theme-neutral']).toBeUndefined();
    expect(pkg.devDependencies['@astryxdesign/theme-neutral']).toMatch(/^\d+\.\d+\.\d+$/);
  });
});

describe('build output shape', () => {
  it('dawn.css = header + retargeted upstream + "\\n" + overrides, overrides LAST (same layer + scope: later wins the cascade)', () => {
    const header = neutral.slice(0, neutral.length - upstream.length);
    const retargeted = upstream.replaceAll('data-astryx-theme="neutral"', 'data-astryx-theme="dawn"');
    expect(dawn).toBe(header + retargeted + '\n' + overrides);
  });

  it('retarget is one-for-one: every upstream neutral scope became a dawn scope', () => {
    const count = (s: string, needle: string) => s.split(needle).length - 1;
    const up = count(upstream, 'data-astryx-theme="neutral"');
    expect(up).toBeGreaterThan(0);
    expect(count(dawn, 'data-astryx-theme="dawn"')).toBe(up + count(overrides, 'data-astryx-theme="dawn"'));
  });

  it('build is deterministic: a second run writes byte-identical files', () => {
    const before = [readFileSync('dist/dawn.css'), readFileSync('dist/neutral.css')];
    execFileSync('node', ['scripts/build.mjs'], { stdio: 'pipe' });
    expect(readFileSync('dist/dawn.css').equals(before[0])).toBe(true);
    expect(readFileSync('dist/neutral.css').equals(before[1])).toBe(true);
  });
});

describe('override layer hygiene', () => {
  it('scopes only to the dawn theme: no neutral selector, no :root/html token writes', () => {
    const code = stripComments(overrides);
    expect(code).not.toContain('neutral');
    expect(code).not.toMatch(/(^|\})\s*(:root|html)\b[^{]*\{/m);
    expect(code).toMatch(/@scope \(\[data-astryx-theme="dawn"\]\) to \(\[data-astryx-theme\]\)/);
  });

  it('lives in the upstream astryx-theme layer (unlayered would beat consumer layers; another layer could lose to upstream)', () => {
    expect(stripComments(overrides)).toMatch(/@layer astryx-theme\s*\{\s*@scope/);
    expect(upstream).toMatch(/@layer [^;]*astryx-theme[^;]*;/);
  });
});

describe('drift guard — hand-written halves must match upstream', () => {
  // The override layer re-states upstream's DARK surface values and the
  // upstream font stack. If upstream changes them, Dawn would silently
  // keep the stale copy.
  const CREAMED = [
    '--color-background-surface',
    '--color-background-card',
    '--color-background-popover',
    '--color-syntax-background',
  ];

  it('dark half of every creamed surface equals the upstream dark value', () => {
    for (const t of CREAMED) {
      const upDark = firstScopeValue(upstream, t).match(/light-dark\([^,]+,\s*([^)]+)\)/)?.[1].trim();
      const dnDark = firstScopeValue(overrides, t).match(/light-dark\(var\(--dawn-cream\),\s*([^)]+)\)/)?.[1].trim();
      expect(upDark, `${t} upstream`).toBeTruthy();
      expect(dnDark, `${t} dawn`).toBe(upDark);
    }
  });

  it('font stacks equal upstream with only the CJK input inserted after Figtree', () => {
    for (const t of ['--font-family-body', '--font-family-heading']) {
      const dn = firstScopeValue(overrides, t).replace(/,\s*var\(--dawn-font-cjk\)/, '');
      expect(dn, t).toBe(firstScopeValue(upstream, t));
    }
  });

  it('every token the layer overrides is declared in upstream\'s first :scope block (overrides replace, not invent)', () => {
    const body = stripComments(overrides).match(/:scope\s*\{([^}]*)\}/)![1];
    for (const m of body.matchAll(/(--[a-z0-9-]+)\s*:/g)) {
      expect(() => firstScopeValue(upstream, m[1]), m[1]).not.toThrow();
    }
  });
});

// Coverage gap pass 2026-12-22 — failure paths and the artefact consumers get.
// Each test works in its own temp folder; the shared dist/ is only read.
function inTemp(fn: (dir: string) => void) {
  const dir = mkdtempSync(join(tmpdir(), 'astryx-package-'));
  try {
    fn(dir);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

describe('build failure path', () => {
  it('exits non-zero and writes no dist/ when upstream theme-neutral is not installed', () => {
    inTemp((dir) => {
      cpSync('scripts', join(dir, 'scripts'), { recursive: true });
      cpSync('src', join(dir, 'src'), { recursive: true });
      const r = spawnSync('node', [join(dir, 'scripts/build.mjs')], { cwd: dir, encoding: 'utf8' });
      expect(r.status).not.toBe(0);
      expect(r.stderr).toContain('@astryxdesign/theme-neutral');
      expect(existsSync(join(dir, 'dist'))).toBe(false);
    });
  });
});

describe('the packed tarball, as a consumer unpacks it', () => {
  it('resolves every documented CSS export to the built bytes, with no dependency to install', () => {
    inTemp((dir) => {
      const out = execFileSync('npm', ['pack', '--json', '--ignore-scripts', '--pack-destination', dir], { encoding: 'utf8' });
      const home = join(dir, 'node_modules', ...pkg.name.split('/'));
      mkdirSync(home, { recursive: true });
      execFileSync('tar', ['-xzf', join(dir, JSON.parse(out)[0].filename), '-C', home, '--strip-components=1']);
      writeFileSync(join(dir, 'app.mjs'), '');
      const consumer = createRequire(join(dir, 'app.mjs'));
      const css = (name: string) => readFileSync(consumer.resolve(`${pkg.name}/${name}.css`), 'utf8');
      expect(css('theme')).toBe(dawn);
      expect(css('dawn')).toBe(dawn);
      expect(css('neutral')).toBe(neutral);
      expect(css('overrides')).toBe(overrides);
      const shipped = JSON.parse(readFileSync(join(home, 'package.json'), 'utf8'));
      expect(Object.keys({ ...shipped.dependencies, ...shipped.peerDependencies, ...shipped.optionalDependencies })).toEqual([]);
    });
  }, 60_000);
});

describe('publish gate', () => {
  it('prepublishOnly builds, then tests, then runs the config-surface guard, stopping at the first failure', () => {
    expect(pkg.scripts.prepublishOnly.split(/\s*&&\s*/)).toEqual(['npm run build', 'npm test', 'npm run check:config-surface']);
    expect(pkg.scripts.build).toBe('node scripts/build.mjs');
    expect(pkg.scripts.test).toBe('vitest run');
    expect(pkg.scripts['check:config-surface']).toMatch(/dawn-test-kit#[0-9a-f]{7,40} dawn-config-surface \.$/);
  });
});

// Coverage burn 2026-12-28 ----------------------------------------------------

describe('README language switch', () => {
  it('npm ships every relative link target of both READMEs', () => {
    const out = execFileSync('npm', ['pack', '--dry-run', '--json', '--ignore-scripts'], { encoding: 'utf8' });
    const shipped = JSON.parse(out)[0].files.map((f: { path: string }) => f.path);
    for (const file of ['README.md', 'README.en.md']) {
      const links = [...readFileSync(file, 'utf8').matchAll(/\]\((?!https?:|#)([^)#]+)/g)].map((m) => m[1]);
      expect(links.length, `${file} has relative links`).toBeGreaterThan(0);
      for (const l of links) expect(shipped, `${file} -> ${l}`).toContain(l);
    }
  }, 60_000);
});

describe('build retarget guard, against a fake upstream', () => {
  /** Run the real build script on an upstream whose scope selector is written as `selector`. */
  function buildWith(selector: string, check: (r: { status: number | null; dawn: string }) => void) {
    inTemp((dir) => {
      cpSync('scripts', join(dir, 'scripts'), { recursive: true });
      cpSync('src', join(dir, 'src'), { recursive: true });
      const up = join(dir, 'node_modules/@astryxdesign/theme-neutral');
      mkdirSync(up, { recursive: true });
      writeFileSync(join(up, 'package.json'), '{"name":"@astryxdesign/theme-neutral","exports":{"./theme.css":"./theme.css"}}');
      writeFileSync(join(up, 'theme.css'), `@scope (${selector}) { :scope { --color-x: red; } }\n`);
      const { status } = spawnSync('node', [join(dir, 'scripts/build.mjs')], { cwd: dir });
      const css = join(dir, 'dist/dawn.css');
      check({ status, dawn: existsSync(css) ? readFileSync(css, 'utf8') : '' });
    });
  }

  it('control: the double-quoted selector is retargeted', () => {
    buildWith('[data-astryx-theme="neutral"]', ({ status, dawn }) => {
      expect(status).toBe(0);
      expect(dawn).toContain('@scope ([data-astryx-theme="dawn"]) { :scope { --color-x: red; } }');
    });
  });

  // BUG: the "scope retarget incomplete" check looks for the same string that
  // replaceAll just removed, so it can never fire. An upstream written with
  // other quotes (e.g. minified) builds with exit 0 and a dawn.css whose base
  // tokens are still scoped to neutral.
  it.fails.each([['unquoted', '[data-astryx-theme=neutral]'], ['single-quoted', "[data-astryx-theme='neutral']"]])(
    'BUG %s selector: the build retargets it or exits non-zero',
    (_name, selector) => {
      buildWith(selector, ({ status, dawn }) => {
        expect(status !== 0 || !/data-astryx-theme=['"]?neutral/.test(dawn)).toBe(true);
      });
    },
  );
});

// Coverage burn 2027-01-01 ----------------------------------------------------

describe('packing a clean checkout', () => {
  // BUG (G5): dist/ is git-ignored and no prepare/prepack script builds it, so
  // `npm pack` on a fresh clone succeeds and ships exports that point at
  // nothing. `npm publish` is safe (prepublishOnly builds).
  it.fails('BUG every exports target is in the tarball', () => {
    inTemp((dir) => {
      const tracked = execFileSync('git', ['ls-files', '-z'], { encoding: 'utf8' }).split('\0').filter(Boolean);
      for (const f of tracked.filter((f) => !f.startsWith('.planning/'))) cpSync(f, join(dir, f), { recursive: true });
      // what a build script would need
      symlinkSync(nodeModules, join(dir, 'node_modules'), 'dir');
      const out = execFileSync('npm', ['pack', '--dry-run', '--json'], { cwd: dir, encoding: 'utf8' });
      const shipped = JSON.parse(out.slice(out.indexOf('[')))[0].files.map((f: { path: string }) => `./${f.path}`);
      expect(Object.values<string>(pkg.exports).filter((t) => !shipped.includes(t))).toEqual([]);
    });
  }, 60_000);
});
