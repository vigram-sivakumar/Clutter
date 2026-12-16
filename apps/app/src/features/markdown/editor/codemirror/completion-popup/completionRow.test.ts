// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { EditorState } from '@codemirror/state';
import { EditorView } from '@codemirror/view';

import { buildCompletionRow, buildCompletionSectionHeader, renderCompletionRow } from './completionRow';

function mountView(): EditorView {
  const parent = document.createElement('div');
  document.body.appendChild(parent);
  return new EditorView({ state: EditorState.create(), parent });
}

const ICON = '<svg viewBox="0 0 16 16"></svg>';

describe('buildCompletionRow', () => {
  it('marks a compact row, which the popup theme sizes the small width by', () => {
    const view = mountView();

    expect(buildCompletionRow({ title: 'tag', compact: true }, view).classList.contains('completion-row--compact')).toBe(true);
    expect(buildCompletionRow({ title: 'Plan' }, view).classList.contains('completion-row--compact')).toBe(false);
  });

  it('marks a muted row (the Show more / Show less toggle), which gets the tertiary foreground', () => {
    const view = mountView();

    expect(buildCompletionRow({ title: 'Show 3 more', muted: true }, view).classList.contains('completion-row--muted')).toBe(true);
    expect(buildCompletionRow({ title: 'Plan' }, view).classList.contains('completion-row--muted')).toBe(false);
  });

  it('lays out an icon, the title, and the path (joined with " / ") on its own line below it', () => {
    const row = buildCompletionRow({ iconSvg: ICON, title: 'Plan', path: 'Projects/Work' }, mountView());

    expect(row.className).toBe('completion-row');
    expect(row.querySelector('.completion-row__icon svg')).not.toBeNull();
    expect(row.querySelector('.completion-row__title')?.textContent).toBe('Plan');
    expect(row.querySelector('.completion-row__path')?.textContent).toBe('Projects / Work');
  });

  it('shows the trailing text and no path — the two are alternatives, as in PickerList', () => {
    const row = buildCompletionRow({ title: 'Overview', path: 'A/B', trailing: 'H2' }, mountView());

    expect(row.querySelector('.completion-row__trailing')?.textContent).toBe('H2');
    expect(row.querySelector('.completion-row__path')).toBeNull();
  });

  it('shows a title suffix (a matched alias) after the title', () => {
    const row = buildCompletionRow({ title: 'Billing', titleSuffix: 'Invoices' }, mountView());

    expect(row.querySelector('.completion-row__suffix')?.textContent).toBe('Invoices');
  });

  it('shows a note\'s emoji in place of its icon', () => {
    const row = buildCompletionRow({ iconSvg: ICON, emoji: '🚀', title: 'Alpha' }, mountView());

    expect(row.querySelector('.completion-row__emoji')?.textContent).toBe('🚀');
    expect(row.querySelector('svg')).toBeNull();
  });

  it('prefers the existing emoji while an identity image loads or fails', () => {
    const row = buildCompletionRow({ iconSvg: ICON, emoji: '🚀', thumbnail: 'app://logo.png', identityThumbnail: true, title: 'Plan' }, mountView());
    expect(row.querySelector('.completion-row__emoji')?.textContent).toBe('🚀');
    expect(row.querySelector('svg')).toBeNull();
    row.querySelector('img')!.dispatchEvent(new Event('error'));
    expect(row.querySelector('.completion-row__emoji')?.textContent).toBe('🚀');
    expect(row.querySelector('img')).toBeNull();
  });

  it('uses the same row and icon slot for an image, with no asset-specific row sizing', () => {
    const view = mountView();
    const ordinary = buildCompletionRow({ iconSvg: ICON, title: 'note' }, view);
    const image = buildCompletionRow({ iconSvg: ICON, thumbnail: 'app://hero.png', title: 'hero' }, view);
    expect(image.className).toBe(ordinary.className);
    expect(image.firstElementChild?.className).toBe(ordinary.firstElementChild?.className);
    expect(image.querySelector('.completion-row__icon img')?.getAttribute('src')).toBe('app://hero.png');
    expect(image.querySelector('svg')).toBeNull();
  });

  it('falls back to the normal icon in the same slot when an image cannot load', () => {
    const row = buildCompletionRow({ iconSvg: ICON, thumbnail: 'app://missing.png', title: 'missing' }, mountView());
    row.querySelector('img')!.dispatchEvent(new Event('error'));
    expect(row.querySelector('.completion-row__icon img')).toBeNull();
    expect(row.querySelector('.completion-row__icon svg')).not.toBeNull();
  });
});

describe('renderCompletionRow', () => {
  it('draws a completion that carries a row', () => {
    const view = mountView();
    const node = renderCompletionRow({ label: 'x', row: { title: 'Plan' } } as never, view.state, view);

    expect(node?.querySelector('.completion-row__title')?.textContent).toBe('Plan');
  });

  it('leaves a completion with no row to CM6', () => {
    const view = mountView();

    expect(renderCompletionRow({ label: 'plain' }, view.state, view)).toBeNull();
  });
});

describe('buildCompletionSectionHeader', () => {
  it('is a divider above the section\'s title', () => {
    const header = buildCompletionSectionHeader('Daily notes');

    expect(header.querySelector('[role="separator"]')).not.toBeNull();
    expect(header.querySelector('.completion-section__title')?.textContent).toBe('Daily notes');
  });
});
