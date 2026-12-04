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

  it('preserves the existing tertiary foreground in both themes', () => {
    for (const path of [join(src, 'design-system/theme.css'), join(site, 'theme.css')]) {
      const css = readFileSync(path, 'utf8');
      const values = [...css.matchAll(/--foreground-tertiary:\s*([^;]+);/g)]
        .map((match) => match[1]?.trim()).sort();
      expect(values).toEqual(['#737373', '#8c8c8c']);
    }
  });
});
