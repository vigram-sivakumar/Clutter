// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { completionStatus, currentCompletions, startCompletion } from '@codemirror/autocomplete';
import { undo } from '@codemirror/commands';
import type { EditorView } from '@codemirror/view';

import { buildSwitchableEditorExtensions } from '../buildEditorExtensions';
import { createEditorView } from '../createEditorView';
import { completionPopupDOM } from '../completionPopup/completionTooltipSpace';
import { embedObjectSelectionField } from './embedObjectSelection';

const wiki = '[[Backlog/Bugs#Heading 3]]';
const page = { kind: 'page' as const, path: 'Backlog/Bugs', title: 'Bugs', breadcrumb: 'Backlog' };
const views: EditorView[] = [];

beforeEach(() => {
  vi.stubGlobal('ResizeObserver', class {
    observe(): void {}
    unobserve(): void {}
    disconnect(): void {}
  });
});
afterEach(() => {
  views.splice(0).forEach(view => {
    const parent = view.dom.parentElement;
    view.destroy();
    parent?.remove();
  });
  vi.unstubAllGlobals();
});

describe('embed completion through the production root editor', () => {
  it.each([
    ['page', 'Enter', ''], ['page', 'click', ''],
    ['heading', 'Enter', ''], ['heading', 'click', ''],
    ['page', 'Enter', '- [x] Task\n'], ['page', 'click', '- [ ] Task\n'],
    ['heading', 'Enter', '- [x] Task\n'], ['heading', 'click', '- [ ] Task\n'],
    ['page', 'Enter', '- [ ] Task '], ['heading', 'click', '- [x] Task '],
    ['page', 'Tab', '- [ ] Task '], ['heading', 'Tab', '> Quote '],
    ['page', 'Enter', '> Quote '], ['heading', 'click', '" Quote '],
    ['page', 'Enter', '12. Item '], ['heading', 'Enter', '# Heading '],
  ] as const)('accepts a %s via %s between a WikiLink and prose (prefix %j)', async (kind, key, prefix) => {
    const query = kind === 'heading' ? '![[Backlog/Bugs#Head]]' : '![[Backlog/Bu]]';
    const target = kind === 'heading' ? 'Backlog/Bugs#Heading 3' : 'Backlog/Bugs';
    const label = kind === 'heading' ? 'Heading 3' : 'Bugs';
    const source = prefix + wiki + ' ' + query + ' This is here';
    const embed = '![[' + target + ']]';
    const standardQuote = prefix.startsWith('> ');
    const nativeQuote = prefix.startsWith('" ');
    const grouped = prefix.endsWith(' ') && !standardQuote && !nativeQuote;
    const expected = grouped ? prefix + wiki + ' This is here\n' + embed
      : standardQuote ? prefix + wiki + '\n\n' + embed + '\n\n> This is here'
      : nativeQuote ? prefix + wiki + '\n' + embed + '\n" This is here'
      : prefix + wiki + '\n' + embed + '\nThis is here';
    const parent = document.createElement('div');
    document.body.appendChild(parent);
    const onDocChange = vi.fn();
    const view = createEditorView({
      doc: source, parent, onDocChange,
      extensions: buildSwitchableEditorExtensions({
        hostPageId: 'host',
        resolveWikiLink: () => undefined,
        resolveEmbedImage: () => () => ({ status: 'unresolved', alt: '' }),
        resolveEmbedPdf: () => () => ({ status: 'non-pdf' }),
        resolvePageEmbed: () => path => path === target
          ? { status: 'resolved', pageId: 'bugs', title: 'Bugs', markdown: '### Heading 3\nBody.', icon: 'note', emoji: null }
          : { status: 'unresolved', displayLabel: path },
        onImageClick: () => undefined, onOpenImageMenu: () => undefined,
        onPdfEmbedClick: () => undefined, onOpenPdfMenu: () => undefined,
        resolveImageSrc: () => undefined, resolveTag: () => undefined, resolveDate: () => undefined,
        getEmbedSuggestions: () => () => [page],
        getHeadingSuggestions: () => () => [{ kind: 'heading', heading: 'Heading 3', level: 3 }],
      }, false),
    });
    views.push(view);
    view.dispatch({ selection: { anchor: prefix.length + wiki.length + 1 + query.length - 2 } });
    startCompletion(view);
    await vi.waitFor(() => {
      expect(completionStatus(view.state)).toBe('active');
      expect(currentCompletions(view.state).map(option => option.label)).toEqual([label]);
    }, { timeout: 2000 });
    await new Promise<void>(resolve => setTimeout(resolve, 100));
    if (key === 'click') {
      const row = completionPopupDOM(view)?.querySelector('li');
      expect(row).toBeDefined();
      row!.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }));
    } else {
      view.contentDOM.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
    }
    expect(view.state.doc.toString()).toBe(expected);
    expect(onDocChange).toHaveBeenCalledTimes(1);
    expect(onDocChange).toHaveBeenCalledWith(expected);
    const from = expected.indexOf(embed);
    const to = from + embed.length;
    if (key === 'Tab') {
      expect(view.state.selection.main.head).toBe(to - 2);
      expect(view.state.field(embedObjectSelectionField)).toBeNull();
      expect(view.dom.querySelector('[data-embed-from]')).toBeNull();
    } else {
      expect(view.state.field(embedObjectSelectionField)).toEqual({ from, to });
      await vi.waitFor(() => {
        expect(view.dom.classList.contains('cm-embed-object-selection-active')).toBe(true);
        expect(view.dom.querySelector('[data-embed-from]')?.classList.contains('cm-embed-object-selected')).toBe(true);
      });
    }
    expect(undo(view)).toBe(true);
    expect(view.state.doc.toString()).toBe(source);
  });
});
