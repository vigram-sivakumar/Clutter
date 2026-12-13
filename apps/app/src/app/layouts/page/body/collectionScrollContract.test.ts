import { readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

/**
 * The collection-page scrolling contract, checked against the source: every
 * scrollable collection page scrolls in the shell's `.page__content` (no
 * page-specific scroll container) and every collection body — a `PageBody`
 * with `collection__content` — contributes its intrinsic height. Shared
 * page scroller provides trailing clearance for the last item,
 * without a per-body spacer or an independent vertical scrollport.
 */
const SRC = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..');

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) {
      return sourceFiles(path);
    }
    return /\.tsx$/.test(name) && !/\.test\.tsx$/.test(name) ? [path] : [];
  });
}

/** Code only: comments are free to *name* the spacer. */
const strip = (text: string) => text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\{\/\*[\s\S]*?\*\/\}/g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');
const count = (text: string, needle: string) => text.split(needle).length - 1;

const bodies = sourceFiles(SRC)
  .map((path) => ({ file: relative(SRC, path), code: strip(readFileSync(path, 'utf8')) }))
  .filter(({ code }) => code.includes('className="collection__content"'));

describe('collection-page scrolling contract', () => {
  it('finds every known collection body', () => {
    expect(bodies.map(({ file }) => file).sort()).toEqual([
      'app/layouts/page/body/ArchiveCollectionBody.tsx',
      'app/layouts/page/body/AssetsCollectionBody.tsx',
      'app/layouts/page/body/CollectionBody.tsx',
      'features/tasks/page/TasksCollectionBody.tsx',
    ]);
  });

  it.each(bodies.map(({ file, code }) => [file, code] as const))(
    '%s renders its collection__content body without a local bottom spacer',
    (_file, code) => {
      expect(count(code, 'className="collection__content"')).toBe(1);
      expect(count(code, 'className="collection__bottom-spacer"')).toBe(0);
    }
  );

  it('aligns collection list content and task group headers without shifting the trailing edge', () => {
    const collectionCss = readFileSync(join(SRC, 'app/layouts/page/body/CollectionBody.css'), 'utf8');
    const entryCss = readFileSync(join(SRC, 'features/collection/components/entry/CollectionEntry.css'), 'utf8');
    const sharedEntryCss = readFileSync(join(SRC, 'components/entry/Entry.css'), 'utf8');
    expect(entryCss).toMatch(/\.collection-entry\s*\{[^}]*padding-inline:\s*var\(--space-6\);/);
    expect(sharedEntryCss).toMatch(/\.entry\s*\{[^}]*padding-left:\s*calc\(var\(--space-6\) \+/);
    expect(collectionCss).toContain(".collection__content .collection-list,\n.collection__content[data-task-layout='list'] > .section > .section-header {\n  margin-inline-start: calc(-1 * var(--space-6));\n  width: calc(100% + var(--space-6));\n}");
  });

  it('no page-specific vertical scroll container: .page__content is the only overflow-y: auto page-level container', () => {
    const pageCss = readFileSync(join(SRC, 'app/layouts/page/Page.css'), 'utf8');

    expect(pageCss).toMatch(/\.page__content\s*\{[^}]*overflow-y:\s*auto/);
    expect(pageCss).toMatch(/\.page__content\[data-page-scrollable\]:has\(> \.page__body > \.collection__content\)\s*\{[^}]*--page-scroll-clearance:\s*calc\(15vh\s*\+\s*var\(--space-64\)\)/);
    const collectionCss = readFileSync(join(SRC, 'app/layouts/page/body/CollectionBody.css'), 'utf8');
    const body = collectionCss.match(/\.collection__content\s*\{([^}]*)\}/)?.[1];
    expect(body).toMatch(/height:\s*auto/);
    expect(body).toMatch(/flex:\s*1 0 auto/);
  });
});
