import { cpSync, mkdirSync, readFileSync, readdirSync, symlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createElement as h, type ReactElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { build } from 'vite';
import { describe, it, expect } from 'vitest';
import { Button } from '@astryxdesign/core/Button';
import { Card } from '@astryxdesign/core/Card';
import { CheckboxInput } from '@astryxdesign/core/CheckboxInput';
import { Link } from '@astryxdesign/core/Link';
import { ProgressBar } from '@astryxdesign/core/ProgressBar';
import { Switch } from '@astryxdesign/core/Switch';
import { Heading, Text } from '@astryxdesign/core/Text';
import { contrast, contrastOf, nodeModules, stripComments, useBuiltTree } from './helpers';

// Coverage burn 2027-01-01 — the README's "React apps" contract, with the real
// @astryxdesign/core components and stylesheets. Every other suite renders
// hand-written markup against the theme file alone.
//
// core, react and vite are not listed in package.json: theme-neutral's peers
// bring core and react, vitest brings vite.
const { path, render } = useBuiltTree('astryx-consumer-');

const RESET = join(nodeModules, '@astryxdesign/core/src/reset.css');
const CORE = join(nodeModules, '@astryxdesign/core/dist/astryx.css');
/** The documented import order: reset, components, theme. */
const STACK = [RESET, CORE, 'dist/dawn.css'];

const noop = () => {};
/** id (also the component's own class, minus "astryx-") -> element. */
const COMPONENTS: Record<string, ReactElement> = {
  button: h(Button, { variant: 'primary', label: 'Go' }),
  card: h(Card, null, 'x'),
  link: h(Link, { href: '#', label: 'x', children: 'x' }),
  heading: h(Heading, { level: 1, children: 'x' }),
  text: h(Text, { children: 'x' }),
  switch: h(Switch, { label: 'x', value: true, onChange: noop }),
  'checkbox-indicator': h(CheckboxInput, { label: 'x', value: true, onChange: noop }),
  'progress-bar-fill': h(ProgressBar, { label: 'x', value: 50 }),
};

/** theme.css restyles this one by class, against core's own rule, so it depends on the layer order. */
const DESTRUCTIVE = `<div data-astryx-theme="dawn">${renderToStaticMarkup(
  h(Button, { variant: 'destructive', label: 'x' }),
).replace('<button ', '<button id="destructive" ')}</div>`;

/** Server-rendered components inside a dawn scope, each one's astryx-* element given an id. */
const PAGE = `<div data-astryx-theme="dawn">${Object.entries(COMPONENTS)
  .map(([id, el]) => {
    const html = renderToStaticMarkup(el).replace(/ id="[^"]*"/g, '');
    const tagged = html.replace(new RegExp(`class="astryx-${id} `), `id="${id}" $&`);
    if (tagged === html) throw new Error(`no astryx-${id} element in the rendered component`);
    return tagged;
  })
  .join('')}</div>`;

const MODES = {
  light: { accent: 'rgb(10, 167, 155)', link: 'rgb(0, 117, 108)', card: 'rgb(251, 248, 241)' },
  dark: { accent: 'rgb(0, 194, 184)', link: 'rgb(45, 212, 191)', card: 'rgb(27, 27, 27)' },
};
const FILLS = ['switch', 'checkbox-indicator', 'progress-bar-fill'];

describe('real Astryx components on the documented stack (reset.css, astryx.css, theme.css)', () => {
  for (const [mode, want] of Object.entries(MODES)) {
    const html = `data-theme="${mode}"`;

    it(`${mode}: components paint the Dawn accent, link, card and CJK fonts, not core's own blue`, async () => {
      const s = await render(PAGE, { sheets: STACK, html });
      for (const id of ['button', ...FILLS]) expect(s[id].background, id).toBe(want.accent);
      expect(s.button.color).toBe('rgb(4, 48, 42)');
      expect(contrast(s.button)).toBeGreaterThanOrEqual(4.5);
      expect(s.link.color).toBe(want.link);
      expect(s.card.background).toBe(want.card);
      for (const id of ['button', 'heading', 'text']) expect(s[id].font, id).toMatch(/^Figtree, "Noto Sans TC"/);
    }, 30_000);

    it(`${mode}: the theme wins whatever the import order`, async () => {
      const page = PAGE + DESTRUCTIVE;
      const documented = await render(page, { sheets: STACK, html });
      const coreOnly = await render(page, { sheets: [RESET, CORE], html });
      expect(documented.destructive.background, 'restyled').not.toBe(coreOnly.destructive.background);
      expect(await render(page, { sheets: [...STACK].reverse(), html })).toEqual(documented);
    }, 30_000);

    // GAP G6 (light only, decision pending): the accent fill on the card is
    // 2.82:1. WCAG 1.4.11 asks 3:1 where the fill alone shows the state.
    (mode === 'light' ? it.fails : it)(
      `${mode === 'light' ? 'GAP ' : ''}${mode}: switch, checkbox and progress fills are >= 3:1 against the card`,
      async () => {
        const s = await render(PAGE, { sheets: STACK, html });
        const low = FILLS.filter((id) => contrastOf(s[id].background, s.card.background) < 3);
        expect(low).toEqual([]);
      },
      30_000,
    );
  }

  it('no data-theme: core reset.css makes the theme follow the OS (theme.css alone stays light)', async () => {
    // Pins why <html data-theme="dark"> is required for Dawn's dark default.
    for (const colorScheme of ['light', 'dark'] as const) {
      const s = await render(PAGE, { sheets: STACK, html: '', context: { colorScheme } });
      expect(s.card.background, `OS ${colorScheme}`).toBe(MODES[colorScheme].card);
    }
  }, 30_000);
});

describe('tokens the theme reads but does not declare', () => {
  const declared = (css: string) => new Set([...css.matchAll(/(--[\w-]+)\s*:/g)].map((m) => m[1]));

  it('all come from core astryx.css, or carry a fallback', () => {
    const theme = stripComments(readFileSync(path('dist/dawn.css'), 'utf8'));
    const own = declared(theme);
    const core = declared(stripComments(readFileSync(CORE, 'utf8')));
    // `var(--x)` with no fallback; --dawn-* inputs get theirs from @property.
    const needed = new Set([...theme.matchAll(/var\(\s*(--[\w-]+)\s*\)/g)].map((m) => m[1]));
    const external = [...needed].filter((t) => !own.has(t) && !t.startsWith('--dawn-'));
    expect(external).toContain('--font-weight-semibold');
    expect(external.filter((t) => !core.has(t))).toEqual([]);
  });

  it('so headings are semibold with core loaded, and lose their weight without it', async () => {
    const body = '<div data-astryx-theme="dawn"><h1 id="h1">x</h1></div>';
    expect((await render(body, { sheets: STACK })).h1.weight).toBe('600');
    expect((await render(body)).h1.weight).toBe('400');
  }, 30_000);
});

describe('a Vite production build of the documented imports', () => {
  it('bundled and minified CSS renders the same as the source files, in both modes', async () => {
    const app = path('app');
    mkdirSync(join(app, 'node_modules/@dawn-studio'), { recursive: true });
    cpSync('package.json', path('package.json'));
    symlinkSync(path(), join(app, 'node_modules/@dawn-studio/astryx-theme'), 'dir');
    symlinkSync(join(nodeModules, '@astryxdesign'), join(app, 'node_modules/@astryxdesign'), 'dir');
    const input = join(app, 'globals.css');
    writeFileSync(
      input,
      ['@astryxdesign/core/reset.css', '@astryxdesign/core/astryx.css', '@dawn-studio/astryx-theme/theme.css']
        .map((s) => `@import '${s}';\n`)
        .join(''),
    );
    await build({ root: app, configFile: false, logLevel: 'error', build: { rollupOptions: { input } } });

    const assets = readdirSync(join(app, 'dist/assets'));
    expect(assets).toHaveLength(1);
    const bundle = join(app, 'dist/assets', assets[0]);
    expect(readFileSync(bundle, 'utf8'), 'comments stripped: it was minified').not.toContain('THE canonical Dawn override layer');

    // An input override exercises the @property registrations after minifying.
    for (const html of ['data-theme="light"', 'data-theme="dark"', 'data-theme="light" style="--dawn-cream: #f0e0d0"']) {
      expect(await render(PAGE, { sheets: [bundle], html }), html).toEqual(await render(PAGE, { sheets: STACK, html }));
    }
  }, 60_000);
});
