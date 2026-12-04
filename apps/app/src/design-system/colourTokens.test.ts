import { readFileSync, readdirSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';

const src = join(__dirname, '..');
const site = join(src, '../../../docs/public-site/assets');
const retired = /--foreground-placeholder\b/;

function* sourceFiles(dir: string): Generator<string> {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) yield* sourceFiles(path);
    else if (/\.(css|ts|tsx)$/.test(entry.name) && !/\.(test|spec)\.[^.]+$/.test(entry.name)) yield path;
  }
}

describe('shared foreground colour contract', () => {
  it('retires the placeholder token in application and public-site sources', () => {
    const remaining = [...sourceFiles(src), ...sourceFiles(site)]
      .filter((path) => retired.test(readFileSync(path, 'utf8')))
      .map((path) => relative(src, path));
    expect(remaining).toEqual([]);
  });

  it('uses the approved solid foreground hierarchy in each theme', () => {
    for (const path of [join(src, 'design-system/theme.css'), join(site, 'theme.css')]) {
      const css = readFileSync(path, 'utf8');
      const themes = [...css.matchAll(/color-scheme:\s*(light|dark);([^}]+)/g)];
      expect(themes.map((match) => match[1]).sort()).toEqual(['dark', 'light']);
      for (const [, theme, body] of themes) {
        const values = Object.fromEntries([...body!.matchAll(/--foreground-(primary|secondary|tertiary):\s*([^;]+);/g)]
          .map(([, role, value]) => [role, value?.trim()]));
        expect(values).toEqual(theme === 'dark'
          ? { primary: '#f4f4f4', secondary: '#b8b8b8', tertiary: '#909090' }
          : { primary: '#292826', secondary: '#585651', tertiary: '#6e6b66' });
      }
    }
  });
});

describe('shared surface colour contract', () => {
  it('retires root and separate layer roles throughout application and public-site sources', () => {
    const retiredSurface = /--surface-(?:root|layer-(?:subtle|strong))\b/;
    const remaining = [
      ...sourceFiles(src),
      ...sourceFiles(site),
      join(src, '../index.html'),
    ].filter((path) => retiredSurface.test(readFileSync(path, 'utf8')))
      .map((path) => relative(src, path));
    expect(remaining).toEqual([]);
  });

  it('keeps exactly five foundational surface roles and preserves their theme values', () => {
    for (const path of [join(src, 'design-system/theme.css'), join(site, 'theme.css')]) {
      const css = readFileSync(path, 'utf8');
      const expected = {
        primary: ['var(--neutral-0)', 'var(--neutral-900)'],
        secondary: ['var(--neutral-50)', 'var(--neutral-800)'],
        tertiary: ['var(--neutral-200)', 'var(--neutral-700)'],
        brand: ['#187cf6', '#2e71e7'],
        layer: ['rgba(255, 255, 255, 0.035)', 'rgba(41, 40, 38, 0.04)'],
      };
      const declarations = [...css.matchAll(/--surface-([\w-]+):\s*([^;]+);/g)];
      expect([...new Set(declarations.map((match) => match[1]))].sort()).toEqual(Object.keys(expected).sort());
      for (const [name, values] of Object.entries(expected)) {
        expect(declarations.filter((match) => match[1] === name)
          .map((match) => match[2]?.trim()).sort()).toEqual(values);
      }
    }
  });

  it('keeps the approved neutral surface primitives in app and public-site CSS', () => {
    const appTokens = readFileSync(join(src, 'design-system/tokens.css'), 'utf8');
    const siteTokens = readFileSync(join(site, 'tokens.css'), 'utf8');
    const expected = {
      '0': '#ffffff',
      '50': '#f9f8f7',
      '200': '#efedea',
      '900': '#1a1a1a',
      '800': '#1f1f1f',
      '700': '#292929',
    };
    for (const css of [appTokens, siteTokens]) {
      for (const [name, value] of Object.entries(expected)) {
        const matches = [...css.matchAll(new RegExp(`--neutral-${name}:\\s*([^;]+);`, 'g'))];
        expect(matches.map((match) => match[1]?.trim())).toEqual([value]);
      }
    }
  });

  it('keeps permanent filled surfaces separate from table hover and focus feedback', () => {
    const read = (path: string) => readFileSync(join(src, path), 'utf8');
    expect(read('components/button/Button.css')).toMatch(/\.button--filled\s*\{[^}]*background:\s*var\(--surface-layer\)/);
    expect(read('components/alert/Alert.css')).toContain('background: var(--surface-layer);');
    expect(read('components/shortcut-key/ShortcutKey.css')).toContain('background: var(--surface-layer);');
    expect(read('features/markdown/editor/codemirror/table/tableWidget.css')).toMatch(
      /\.cm-table-quick-add:hover,\s*\.cm-editor \.cm-table-quick-add:focus-visible\s*\{[^}]*background:\s*var\(--state-hover-strong\)/,
    );
  });
});
