import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, it } from 'vitest';

const SRC = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const css = (path: string) => readFileSync(join(SRC, path), 'utf8');

it('aligns the medium footer button with the existing small icon slot using design tokens', () => {
  const footer = css('app/layouts/page/properties/AddPropertyRow.css');
  const list = css('components/property-list/PropertyList.css');
  expect(footer).toContain('margin-inline-start: calc((var(--icon-wrapper) - var(--height-md)) / 2)');
  expect(footer).not.toMatch(/margin-left\s*:/);
  expect(list).toContain('grid-template-columns: var(--icon-wrapper)');
  expect(list).toContain('grid-area: 1 / 1');
  expect(list).toContain('.property-list__name .property__menu-button:focus-visible');
});
