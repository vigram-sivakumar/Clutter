// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  readTableHeaderRow, readTableHeaderColumn, writeTableHeaderRow,
  writeTableHeaderColumn, installTableHeaderSync, subscribeTableHeaderRow,
  subscribeTableHeaderColumn,
} from '@shared/preferences/tableHeaderPreference';
import { resetAppPreferences } from '../reset-settings/resetAppPreferences';
import { Settings } from '../Settings';

const root = document.documentElement;
const rowKey = 'clutter-table-header-row';
const columnKey = 'clutter-table-header-column';
let stop: () => void;
beforeEach(() => {
  localStorage.clear();
  vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} });
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener: () => {}, removeEventListener: () => {} }));
  stop = installTableHeaderSync();
});
afterEach(() => {
  cleanup();
  stop();
  root.removeAttribute('data-table-header-row');
  root.removeAttribute('data-table-header-column');
  localStorage.clear();
  vi.unstubAllGlobals();
});

describe('table header preferences', () => {
  it('defaults both off and treats malformed stored values as off', () => {
    expect(readTableHeaderRow()).toBe(false);
    expect(readTableHeaderColumn()).toBe(false);
    expect(root.hasAttribute('data-table-header-row')).toBe(false);
    expect(root.hasAttribute('data-table-header-column')).toBe(false);
    localStorage.setItem(rowKey, 'unknown');
    localStorage.setItem(columnKey, 'unknown');
    expect(readTableHeaderRow()).toBe(false);
    expect(readTableHeaderColumn()).toBe(false);
  });

  it('persists independent values and applies them at startup', () => {
    const row = vi.fn();
    const column = vi.fn();
    const unsubRow = subscribeTableHeaderRow(row);
    const unsubColumn = subscribeTableHeaderColumn(column);
    try {
      writeTableHeaderRow(true);
      expect(row).toHaveBeenCalledTimes(1);
      expect(column).not.toHaveBeenCalled();
      expect(localStorage.getItem(rowKey)).toBe('true');
      expect(localStorage.getItem(columnKey)).toBeNull();
      stop();
      root.removeAttribute('data-table-header-row');
      stop = installTableHeaderSync();
      expect(root.hasAttribute('data-table-header-row')).toBe(true);
      expect(root.hasAttribute('data-table-header-column')).toBe(false);
      writeTableHeaderColumn(true);
      expect(root.hasAttribute('data-table-header-column')).toBe(true);
      writeTableHeaderRow(false);
      expect(root.hasAttribute('data-table-header-row')).toBe(false);
      expect(root.hasAttribute('data-table-header-column')).toBe(true);
      expect(localStorage.getItem(rowKey)).toBeNull();
    } finally {
      unsubRow();
      unsubColumn();
    }
  });

  it('exposes both switches only in the Markdown Table group and resets mounted switches immediately', () => {
    render(<Settings />);
    expect(screen.queryByRole('switch', { name: 'Header row' })).toBeNull();
    fireEvent.click(screen.getByText('Markdown', { selector: '.entry *' }));
    const row = screen.getByRole('switch', { name: 'Header row' });
    const column = screen.getByRole('switch', { name: 'Header column' });
    const group = screen.getByText('Table', { selector: '.settings-group__title' }).closest('.settings-group')!;
    expect(group.contains(row)).toBe(true);
    expect(group.contains(column)).toBe(true);
    expect(row).not.toBeChecked();
    expect(column).not.toBeChecked();
    fireEvent.click(row);
    expect(row).toBeChecked();
    expect(column).not.toBeChecked();
    fireEvent.click(column);
    expect(row).toBeChecked();
    expect(column).toBeChecked();
    act(() => resetAppPreferences());
    expect(row).not.toBeChecked();
    expect(column).not.toBeChecked();
    expect(localStorage.getItem(rowKey)).toBeNull();
    expect(localStorage.getItem(columnKey)).toBeNull();
    expect(root.hasAttribute('data-table-header-row')).toBe(false);
    expect(root.hasAttribute('data-table-header-column')).toBe(false);
  });

  it('matches the four visual states for live cells, ghosts and note-card previews', () => {
    const fixture = document.createElement('div');
    fixture.innerHTML = '<div class="cm-editor"><div class="cm-table-wrapper"><table><thead><tr><th>A</th><th>B</th></tr></thead><tbody><tr><td>C</td><td>D</td></tr></tbody></table></div></div><div class="note-page-canvas"><table class="markdown-blocks__table"><thead><tr><th>A</th><th>B</th></tr></thead><tbody><tr><td>C</td><td>D</td></tr></tbody></table></div><div class="cm-table-drag-ghost-cell cm-table-drag-ghost-cell--header cm-table-drag-ghost-cell--first-column">A</div><div class="cm-table-drag-ghost-cell cm-table-drag-ghost-cell--header">B</div><div class="cm-table-drag-ghost-cell cm-table-drag-ghost-cell--first-column">C</div><div class="cm-table-drag-ghost-cell">D</div>';
    document.body.append(fixture);
    const paths = [
      'markdown/editor/codemirror/table/integration/tableWidget.css',
      'markdown/editor/codemirror/table/integration/tableDragGhost.css',
      'collection/components/note/preview/NotePageCanvas.css',
    ];
    try {
      for (const path of paths) {
        const css = readFileSync(join(__dirname, '../../', path), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
        const rules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)];
        const rule = rules.find(([, selectors, declarations]) =>
          selectors !== undefined && declarations !== undefined &&
          selectors.includes('data-table-header-row') &&
          selectors.includes('data-table-header-column') &&
          declarations.includes('background: var(--surface-layer);')
        );
        expect(rule, path).toBeDefined();
        expect(rule![2]).toContain('color: var(--foreground-primary);');
        for (const [row, column, expected] of [[false, false, []], [true, false, ['A', 'B']], [false, true, ['A', 'C']], [true, true, ['A', 'B', 'C']]] as const) {
          writeTableHeaderRow(row);
          writeTableHeaderColumn(column);
          expect(root.hasAttribute('data-table-header-row')).toBe(row);
          expect(root.hasAttribute('data-table-header-column')).toBe(column);
          // These are document-root selectors. Evaluate against the document,
          // then restrict the results to our fixture, not a subtree query
          // whose selector-engine scope may exclude :root.
          const matches = Array.from(document.querySelectorAll(rule![1]!.trim()))
            .filter(el => fixture.contains(el));
          expect(matches.map(el => el.textContent), path).toEqual(expected);
        }
      }
    } finally {
      fixture.remove();
      writeTableHeaderRow(false);
      writeTableHeaderColumn(false);
    }
  });
});
