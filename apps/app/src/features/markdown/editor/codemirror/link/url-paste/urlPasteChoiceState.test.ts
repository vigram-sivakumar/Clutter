// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { EditorState, Transaction } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import { history, undo, undoDepth } from '@codemirror/commands';

import { markdownLanguageExtension } from '../../markdownLanguage';
import { clearUrlPasteEntry, findUrlPasteEntryById, getUrlPasteEntries, urlPasteChoiceField } from './urlPasteChoiceState';
import { UrlPasteAnchorWidget } from './UrlPasteAnchorWidget';
import { planUrlPasteImage } from './urlPasteImage';

function mountView(doc = ''): EditorView {
  const parent = document.createElement('div');
  document.body.appendChild(parent);
  const state = EditorState.create({
    doc,
    extensions: [markdownLanguageExtension(), history(), urlPasteChoiceField],
  });
  return new EditorView({ state, parent });
}

function paste(view: EditorView, text: string, at = view.state.doc.length) {
  view.dispatch({
    changes: { from: at, insert: text },
    userEvent: 'input.paste',
    selection: { anchor: at + text.length },
  });
}

function type(view: EditorView, text: string, at = view.state.doc.length) {
  view.dispatch({
    changes: { from: at, insert: text },
    selection: { anchor: at + text.length },
  });
}

/** Mirrors MarkdownEditor.tsx's handleChooseMarkdownLink — a single, ordinary, undo-eligible transaction. */
function chooseMarkdownLink(view: EditorView, id: number) {
  const entry = findUrlPasteEntryById(view.state, id);
  if (!entry) {
    return;
  }
  view.dispatch({
    changes: { from: entry.from, to: entry.to, insert: `[](${entry.url})` },
    selection: { anchor: entry.from + 1 },
    effects: clearUrlPasteEntry.of(entry.id),
  });
}

/** Mirrors MarkdownEditor.tsx's handleChooseUrl — appends one space, caret after it. */
function chooseUrl(view: EditorView, id: number) {
  const entry = findUrlPasteEntryById(view.state, id);
  if (!entry) {
    return;
  }
  view.dispatch({
    changes: { from: entry.to, insert: ' ' },
    selection: { anchor: entry.to + 1 },
    effects: clearUrlPasteEntry.of(entry.id),
  });
}

describe('urlPasteChoiceField', () => {
  it('closes an occurrence menu when its anchor is destroyed', async () => {
    const view = mountView();
    const anchors: Array<HTMLElement | null> = [];
    const widget = new UrlPasteAnchorWidget(12, view, () => ({ anchor }) => anchors.push(anchor));
    const anchor = widget.toDOM();
    document.body.appendChild(anchor);
    await Promise.resolve();
    expect(anchors).toEqual([anchor]);
    widget.destroy();
    expect(anchors).toEqual([anchor, null]);
    anchor.remove();
    view.destroy();
  });
  it('pasting a plain HTTPS URL creates a pending entry', () => {
    const view = mountView();
    paste(view, 'https://example.com/article');

    const entries = getUrlPasteEntries(view.state);
    expect(entries).toHaveLength(1);
    expect(entries[0]!.url).toBe('https://example.com/article');
  });

  it('pasting a plain HTTP URL creates no entry (HTTPS only)', () => {
    const view = mountView();
    paste(view, 'http://example.com/article');

    expect(getUrlPasteEntries(view.state)).toHaveLength(0);
  });

  it('pasting a full Markdown link creates no entry', () => {
    const view = mountView();
    paste(view, '[Example](https://example.com/article)');

    expect(getUrlPasteEntries(view.state)).toHaveLength(0);
  });

  it('pasting an empty-label Markdown link creates no entry', () => {
    const view = mountView();
    paste(view, '[](https://example.com/article)');

    expect(getUrlPasteEntries(view.state)).toHaveLength(0);
  });

  it('pasting an autolink creates no entry', () => {
    const view = mountView();
    paste(view, '<https://example.com/article>');

    expect(getUrlPasteEntries(view.state)).toHaveLength(0);
  });

  it('manually typing the same URL character-by-character creates no entry', () => {
    const view = mountView();
    for (const ch of 'https://example.com') {
      type(view, ch);
    }

    expect(getUrlPasteEntries(view.state)).toHaveLength(0);
  });

  it('a paste containing a URL plus surrounding text creates no entry', () => {
    const view = mountView();
    paste(view, 'check this out: https://example.com/article');

    expect(getUrlPasteEntries(view.state)).toHaveLength(0);
  });

  it('choosing "Markdown link" converts the URL and places the selection inside the brackets', () => {
    const view = mountView();
    paste(view, 'https://example.com/article');
    const id = getUrlPasteEntries(view.state)[0]!.id;

    chooseMarkdownLink(view, id);

    expect(view.state.doc.toString()).toBe('[](https://example.com/article)');
    expect(view.state.selection.main.head).toBe(1);
    expect(getUrlPasteEntries(view.state)).toHaveLength(0);
  });

  it('the Markdown-link conversion is a normal, undoable transaction', () => {
    const view = mountView();
    // Widely-spaced `Transaction.time` on the paste (mirroring the
    // established technique elsewhere in this codebase for forcing
    // separate history groups in a fast synchronous test) — real usage
    // has the paste and the menu choice separated by at least a mouse
    // click, well outside CM6's default 500ms `newGroupDelay` window.
    view.dispatch({
      changes: { from: 0, insert: 'https://example.com/article' },
      userEvent: 'input.paste',
      selection: { anchor: 'https://example.com/article'.length },
      annotations: Transaction.time.of(1),
    });
    const id = getUrlPasteEntries(view.state)[0]!.id;

    chooseMarkdownLink(view, id);
    expect(undoDepth(view.state)).toBe(2); // the paste, then the conversion — separate steps

    undo(view);
    expect(view.state.doc.toString()).toBe('https://example.com/article');
  });

  it('choosing "URL" appends exactly one space after the URL and places the cursor after it', () => {
    const view = mountView();
    paste(view, 'https://example.com/article');
    const id = getUrlPasteEntries(view.state)[0]!.id;

    chooseUrl(view, id);

    expect(view.state.doc.toString()).toBe('https://example.com/article ');
    expect(view.state.selection.main.head).toBe('https://example.com/article '.length);
    expect(getUrlPasteEntries(view.state)).toHaveLength(0);
  });

  it('the "URL" choice is a normal, undoable transaction that restores the original pasted URL', () => {
    const view = mountView();
    view.dispatch({
      changes: { from: 0, insert: 'https://example.com/article' },
      userEvent: 'input.paste',
      selection: { anchor: 'https://example.com/article'.length },
      annotations: Transaction.time.of(1),
    });
    const id = getUrlPasteEntries(view.state)[0]!.id;

    chooseUrl(view, id);
    expect(undoDepth(view.state)).toBe(2); // the paste, then the "URL" choice — separate steps

    undo(view);
    expect(view.state.doc.toString()).toBe('https://example.com/article');
  });

  it('dismissal (Escape/click-outside) leaves the raw URL unchanged — distinct from explicitly choosing "URL"', () => {
    const view = mountView();
    paste(view, 'https://example.com/article');
    const id = getUrlPasteEntries(view.state)[0]!.id;

    // Escape/click-outside routes to the identical clearUrlPasteEntry call.
    view.dispatch({ effects: clearUrlPasteEntry.of(id) });

    expect(view.state.doc.toString()).toBe('https://example.com/article');
  });

  it('editing the pasted URL text drops the entry (menu no longer applies)', () => {
    const view = mountView();
    paste(view, 'https://example.com/article');
    const { from } = getUrlPasteEntries(view.state)[0]!;

    view.dispatch({ changes: { from, to: from + 1, insert: 'x' } });

    expect(getUrlPasteEntries(view.state)).toHaveLength(0);
  });

  it('duplicate URL pastes get independent entries with distinct ids', () => {
    const view = mountView();
    paste(view, 'https://example.com');
    type(view, '\n\n');
    paste(view, 'https://example.com');

    const entries = getUrlPasteEntries(view.state);
    expect(entries).toHaveLength(2);
    expect(entries[0]!.id).not.toBe(entries[1]!.id);
  });

  it('choosing Markdown link for one duplicate occurrence does not affect the other', () => {
    const view = mountView();
    paste(view, 'https://example.com');
    type(view, '\n\n');
    paste(view, 'https://example.com');
    const [first, second] = getUrlPasteEntries(view.state) as [
      ReturnType<typeof getUrlPasteEntries>[number],
      ReturnType<typeof getUrlPasteEntries>[number],
    ];

    chooseMarkdownLink(view, first.id);

    const doc = view.state.doc.toString();
    expect(doc.startsWith('[](https://example.com)')).toBe(true);
    expect(doc.endsWith('https://example.com')).toBe(true);
    expect(getUrlPasteEntries(view.state)).toHaveLength(1);
    expect(getUrlPasteEntries(view.state)[0]!.id).toBe(second.id);
  });

  it('pasting a bare HTTPS URL still creates a pending entry (existing scheme behavior preserved)', () => {
    const view = mountView();
    paste(view, 'https://example.com');

    const entries = getUrlPasteEntries(view.state);
    expect(entries).toHaveLength(1);
    expect(entries[0]!.url).toBe('https://example.com');
  });

  it('pasting a bare HTTP URL still creates no entry (existing scheme behavior preserved)', () => {
    const view = mountView();
    paste(view, 'http://example.com');

    expect(getUrlPasteEntries(view.state)).toHaveLength(0);
  });

  it('pasting a domain-labeled Markdown link (label doubles as the destination domain) creates a pending entry', () => {
    const view = mountView();
    paste(view, '[www.example.com](https://www.example.com)');

    const entries = getUrlPasteEntries(view.state);
    expect(entries).toHaveLength(1);
    expect(entries[0]!.url).toBe('[www.example.com](https://www.example.com)');
  });

  it('pasting a bare scheme-less domain creates a pending entry', () => {
    const view = mountView();
    paste(view, 'example.com');

    const entries = getUrlPasteEntries(view.state);
    expect(entries).toHaveLength(1);
    expect(entries[0]!.url).toBe('example.com');
  });

  it('pasting a bare scheme-less domain with a path creates a pending entry', () => {
    const view = mountView();
    paste(view, 'example.com/path');

    const entries = getUrlPasteEntries(view.state);
    expect(entries).toHaveLength(1);
    expect(entries[0]!.url).toBe('example.com/path');
  });

  it('pasting a domain-labeled Markdown link with a path creates a pending entry', () => {
    const view = mountView();
    paste(view, '[www.example.com/path](https://www.example.com/path)');

    const entries = getUrlPasteEntries(view.state);
    expect(entries).toHaveLength(1);
    expect(entries[0]!.url).toBe('[www.example.com/path](https://www.example.com/path)');
  });

  it('pasting example.org creates a pending entry', () => {
    const view = mountView();
    paste(view, 'example.org');

    const entries = getUrlPasteEntries(view.state);
    expect(entries).toHaveLength(1);
    expect(entries[0]!.url).toBe('example.org');
  });

  it('pasting a multi-label TLD domain (example.co.uk) creates a pending entry', () => {
    const view = mountView();
    paste(view, 'example.co.uk');

    const entries = getUrlPasteEntries(view.state);
    expect(entries).toHaveLength(1);
    expect(entries[0]!.url).toBe('example.co.uk');
  });

  it('pasting google.com creates a pending entry', () => {
    const view = mountView();
    paste(view, 'google.com');

    const entries = getUrlPasteEntries(view.state);
    expect(entries).toHaveLength(1);
    expect(entries[0]!.url).toBe('google.com');
  });

  it('pasting google.co.in creates a pending entry', () => {
    const view = mountView();
    paste(view, 'google.co.in');

    const entries = getUrlPasteEntries(view.state);
    expect(entries).toHaveLength(1);
    expect(entries[0]!.url).toBe('google.co.in');
  });

  it('pasting [www.google.co.in](https://www.google.co.in) creates a pending entry', () => {
    const view = mountView();
    paste(view, '[www.google.co.in](https://www.google.co.in)');

    const entries = getUrlPasteEntries(view.state);
    expect(entries).toHaveLength(1);
    expect(entries[0]!.url).toBe('[www.google.co.in](https://www.google.co.in)');
  });

  it('pasting a scheme-less domain with a query string creates a pending entry', () => {
    const view = mountView();
    paste(view, 'example.co.uk/path?q=test');

    const entries = getUrlPasteEntries(view.state);
    expect(entries).toHaveLength(1);
    expect(entries[0]!.url).toBe('example.co.uk/path?q=test');
  });

  it('pasting an absolute /docs Markdown path creates no entry', () => {
    const view = mountView();
    paste(view, '/docs');

    expect(getUrlPasteEntries(view.state)).toHaveLength(0);
  });

  it('pasting a bare ?query destination creates no entry', () => {
    const view = mountView();
    paste(view, '?query');

    expect(getUrlPasteEntries(view.state)).toHaveLength(0);
  });

  it('pasting a relative file path with no domain-like host creates no entry', () => {
    const view = mountView();
    paste(view, 'some/file.txt');

    expect(getUrlPasteEntries(view.state)).toHaveLength(0);
  });

  it('pasting a relative ./docs destination creates no entry', () => {
    const view = mountView();
    paste(view, './docs');

    expect(getUrlPasteEntries(view.state)).toHaveLength(0);
  });

  it('pasting a relative ../docs destination creates no entry', () => {
    const view = mountView();
    paste(view, '../docs');

    expect(getUrlPasteEntries(view.state)).toHaveLength(0);
  });

  it('pasting a #section fragment creates no entry', () => {
    const view = mountView();
    paste(view, '#section');

    expect(getUrlPasteEntries(view.state)).toHaveLength(0);
  });

  it('unrelated edits before the URL preserve the entry and shift its position', () => {
    const view = mountView();
    paste(view, 'https://example.com/article');
    const before = getUrlPasteEntries(view.state)[0]!;

    view.dispatch({ changes: { from: 0, insert: 'prefix ' } });

    const after = getUrlPasteEntries(view.state)[0]!;
    expect(after.id).toBe(before.id);
    expect(after.from).toBe(before.from + 'prefix '.length);
    expect(view.state.sliceDoc(after.from, after.to)).toBe('https://example.com/article');
  });
});


describe('Embed image paste choice', () => {
  it.each([
    'https://example.com/photo.png',
    'https://example.com/PHOTO.JPEG?width=800#preview',
    'https://example.com/photo.webp?crop=1',
    'https://example.com/photo.gif',
    'https://example.com/photo.svg',
    'https://example.com/photo.avif',
  ])('converts %s immediately and isolates undo from paste', (url) => {
    const view = mountView();
    try {
      paste(view, url);
      const entry = getUrlPasteEntries(view.state)[0]!;
      const plan = planUrlPasteImage(view.state, entry.id);
      expect(plan).not.toBeNull();
      view.dispatch(plan!);
      expect(view.state.doc.toString()).toBe('![](' + url + ')\n');
      expect(view.state.selection.main.head).toBe(view.state.doc.length);
      expect(getUrlPasteEntries(view.state)).toHaveLength(0);
      expect(undo(view)).toBe(true);
      expect(view.state.doc.toString()).toBe(url);
      expect(getUrlPasteEntries(view.state)).toHaveLength(0);
    } finally { view.destroy(); }
  });

  it.each([
    'https://example.com/article',
    'https://example.com/download?name=photo.png',
    'https://example.com/photo.png.html',
    'https://example.com/photo',
  ])('keeps ordinary paste choices for %s', (url) => {
    const view = mountView();
    try {
      paste(view, url);
      const entry = getUrlPasteEntries(view.state)[0]!;
      expect(planUrlPasteImage(view.state, entry.id)).toBeNull();
    } finally { view.destroy(); }
  });

  it('adds HTTPS to an eligible scheme-less image destination', () => {
    const view = mountView();
    try {
      paste(view, 'example.com/photo.png');
      const entry = getUrlPasteEntries(view.state)[0]!;
      view.dispatch(planUrlPasteImage(view.state, entry.id)!);
      expect(view.state.doc.toString()).toBe('![](https://example.com/photo.png)\n');
    } finally { view.destroy(); }
  });

  it('preserves text on both sides and moves the caret off the image', () => {
    const view = mountView('Before  after');
    try {
      paste(view, 'https://example.com/photo.png', 7);
      const entry = getUrlPasteEntries(view.state)[0]!;
      view.dispatch(planUrlPasteImage(view.state, entry.id)!);
      expect(view.state.doc.toString()).toBe('Before \n\n![](https://example.com/photo.png)\n\n after');
      expect(view.state.doc.lineAt(view.state.selection.main.head).text).toBe('');
    } finally { view.destroy(); }
  });

  it('does not split list items, headings or quotations', () => {
    for (const prefix of ['- ', '> ', '# ']) {
      const view = mountView(prefix);
      try {
        paste(view, 'https://example.com/photo.png');
        const entry = getUrlPasteEntries(view.state)[0];
        if (entry) expect(planUrlPasteImage(view.state, entry.id)).toBeNull();
      } finally { view.destroy(); }
    }
  });

  it('does not offer block conversion within inline formatting', () => {
    const view = mountView('**x **');
    try {
      paste(view, 'https://example.com/photo.png', 4);
      const entry = getUrlPasteEntries(view.state)[0];
      if (entry) expect(planUrlPasteImage(view.state, entry.id)).toBeNull();
    } finally { view.destroy(); }
  });

  it('converts a URL-labelled Markdown link using its destination', () => {
    const view = mountView();
    try {
      paste(view, '[www.example.com/photo.png](https://cdn.example.com/photo.png?size=2)');
      const entry = getUrlPasteEntries(view.state)[0]!;
      expect(entry).toBeDefined();
      const plan = planUrlPasteImage(view.state, entry.id);
      expect(plan).not.toBeNull();
      view.dispatch(plan!);
      expect(view.state.doc.toString()).toBe('![](https://cdn.example.com/photo.png?size=2)\n');
    } finally { view.destroy(); }
  });

  it('does not act on a retired occurrence', () => {
    const view = mountView();
    try {
      paste(view, 'https://example.com/photo.png');
      const entry = getUrlPasteEntries(view.state)[0]!;
      view.dispatch({ effects: clearUrlPasteEntry.of(entry.id) });
      expect(planUrlPasteImage(view.state, entry.id)).toBeNull();
    } finally { view.destroy(); }
  });
});
