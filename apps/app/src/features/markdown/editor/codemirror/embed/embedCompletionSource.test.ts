// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { CompletionContext, type CompletionResult, type CompletionSource } from '@codemirror/autocomplete';
import { EditorState } from '@codemirror/state';
import { history, undo, redo } from '@codemirror/commands';
import { EditorView } from '@codemirror/view';

import { markdownLanguageExtension } from '../markdownLanguage';
import { embedCompletionSource } from './embedCompletionSource';
import { embedObjectSelectionField } from './embedObjectSelection';
import { wikiLinkCompletionSource } from '../wikilink/wikiLinkCompletionSource';
import type { GetEmbedSuggestions } from './embedSuggestion';
import type { GetHeadingSuggestions } from '../completionPopup/headingCompletion';
import type { GetWikiLinkSuggestions } from '../wikilink/wikiLinkSuggestion';

function mountView(doc: string): EditorView {
  const parent = document.createElement('div');
  document.body.appendChild(parent);
  const state = EditorState.create({ doc, extensions: [markdownLanguageExtension()] });
  return new EditorView({ state, parent });
}

function contextAt(view: EditorView, pos: number): CompletionContext {
  return new CompletionContext(view.state, pos, false);
}

/** embedCompletionSource/wikiLinkCompletionSource are always synchronous. */
function call(source: CompletionSource, context: CompletionContext): CompletionResult | null {
  return source(context) as CompletionResult | null;
}

describe('embedCompletionSource — fresh, not-yet-closed ![[query', () => {
  it('returns null when the cursor is not inside an in-progress ![[...', () => {
    const view = mountView('hello world');
    const getSuggestions = vi.fn();
    const source = embedCompletionSource(() => getSuggestions);

    const result = call(source, contextAt(view, 5));

    expect(result).toBeNull();
    expect(getSuggestions).not.toHaveBeenCalled();
  });

  it('queries suggestions with the text typed after ![[, and returns them as options', () => {
    const view = mountView('x ![[hero');
    const getSuggestions: GetEmbedSuggestions = vi.fn(() => [
      { kind: 'resource' as const, path: 'Projects/hero.png', title: 'hero.png', breadcrumb: 'Projects', resourceKind: 'image' as const },
    ]);
    const source = embedCompletionSource(() => getSuggestions);

    const result = call(source, contextAt(view, 9));

    expect(getSuggestions).toHaveBeenCalledWith('hero');
    expect(result?.from).toBe(2);
    expect(result?.options).toHaveLength(1);
    expect(result?.options[0]?.label).toBe('hero.png');
  });

  it('supports a folder-qualified query (![[Projects/hero)', () => {
    const view = mountView('x ![[Projects/hero');
    const getSuggestions: GetEmbedSuggestions = vi.fn(() => [
      { kind: 'resource' as const, path: 'Projects/hero.png', title: 'hero.png', breadcrumb: 'Projects', resourceKind: 'image' as const },
    ]);
    const source = embedCompletionSource(() => getSuggestions);

    const result = call(source, contextAt(view, 18));

    expect(getSuggestions).toHaveBeenCalledWith('Projects/hero');
    expect(result?.options).toHaveLength(1);
  });

  it('supports a bare folder-prefix query (![[Projects/) showing everything under that folder', () => {
    const view = mountView('x ![[Projects/');
    const getSuggestions: GetEmbedSuggestions = vi.fn(() => [
      { kind: 'resource' as const, path: 'Projects/hero.png', title: 'hero.png', breadcrumb: 'Projects', resourceKind: 'image' as const },
      { kind: 'resource' as const, path: 'Projects/plan.pdf', title: 'plan.pdf', breadcrumb: 'Projects', resourceKind: 'pdf' as const },
    ]);
    const source = embedCompletionSource(() => getSuggestions);

    const result = call(source, contextAt(view, 14));

    expect(getSuggestions).toHaveBeenCalledWith('Projects/');
    expect(result?.options).toHaveLength(2);
  });

  it('returns null when the query contains an alias separator — same rule WikiLink already applies', () => {
    const view = mountView('x ![[hero.png|Caption');
    const getSuggestions = vi.fn();
    const source = embedCompletionSource(() => getSuggestions);

    const result = call(source, contextAt(view, 21));

    expect(result).toBeNull();
    expect(getSuggestions).not.toHaveBeenCalled();
  });

  it('returns null when no suggester is injected', () => {
    const view = mountView('x ![[hero');
    const source = embedCompletionSource(() => undefined);

    expect(call(source, contextAt(view, 9))).toBeNull();
  });

  it("a resource option's apply() replaces the whole ![[query with the canonical Embed text", () => {
    const view = mountView('x ![[hero y');
    const getSuggestions: GetEmbedSuggestions = () => [
      { kind: 'resource', path: 'Projects/hero.png', title: 'hero.png', breadcrumb: 'Projects', resourceKind: 'image' as const },
    ];
    const source = embedCompletionSource(() => getSuggestions);

    const result = call(source, contextAt(view, 9));
    const option = result?.options[0];
    expect(option).toBeDefined();

    if (typeof option?.apply === 'function') {
      option.apply(view, option, result?.from ?? 0, 9);
    }

    expect(view.state.doc.toString()).toBe('x\n![[Projects/hero.png]]\ny');
  });

  it("apply() places the cursor immediately after the closing ']]' it just inserted", () => {
    const view = mountView('![[hero');
    const getSuggestions: GetEmbedSuggestions = () => [
      { kind: 'resource', path: 'hero.png', title: 'hero.png', breadcrumb: null, resourceKind: 'image' as const },
    ];
    const source = embedCompletionSource(() => getSuggestions);

    const result = call(source, contextAt(view, 7));
    const option = result?.options[0];

    if (typeof option?.apply === 'function') {
      option.apply(view, option, result?.from ?? 0, 7);
    }

    expect(view.state.doc.toString()).toBe('![[hero.png]]');
    expect(view.state.selection.main.head).toBe(view.state.doc.length);
  });
});

describe('embedCompletionSource — reactivating inside an already-closed Embed', () => {
  it('offers completions when the cursor sits inside the reference portion, queried by the FULL current reference text', () => {
    // "x ![[hero.png]] y" — reference "hero.png" occupies indices 5..13.
    const view = mountView('x ![[hero.png]] y');
    const getSuggestions: GetEmbedSuggestions = vi.fn(() => [
      { kind: 'resource' as const, path: 'hero.png', title: 'hero.png', breadcrumb: null, resourceKind: 'image' as const },
    ]);
    const source = embedCompletionSource(() => getSuggestions);

    const result = call(source, contextAt(view, 8)); // mid-reference

    expect(getSuggestions).toHaveBeenCalledWith('hero.png');
    expect(result).not.toBeNull();
    expect(result?.from).toBe(5);
    expect(result?.to).toBe(13);
  });

  it('still offers completions for a folder-qualified at-rest embed, querying the full qualified path', () => {
    // "x ![[Projects/hero.png]] y" — reference zone is "Projects/hero.png"
    // (indices 5..22); the visible (post-folder) segment is "hero.png".
    const view = mountView('x ![[Projects/hero.png]] y');
    const getSuggestions: GetEmbedSuggestions = vi.fn(() => [
      { kind: 'resource' as const, path: 'Projects/hero.png', title: 'hero.png', breadcrumb: 'Projects', resourceKind: 'image' as const },
    ]);
    const source = embedCompletionSource(() => getSuggestions);

    const result = call(source, contextAt(view, 7)); // inside "Projects"

    expect(getSuggestions).toHaveBeenCalledWith('Projects/hero.png');
    expect(result?.to).toBe(22); // right before the closing "]]", folder included
  });

  it('returns null when the cursor is inside the alias portion, if the syntax happens to carry one', () => {
    const view = mountView('x ![[hero.png|Caption]] y');
    const getSuggestions = vi.fn();
    const source = embedCompletionSource(() => getSuggestions);

    const result = call(source, contextAt(view, 18)); // well past the "|"

    expect(result).toBeNull();
    expect(getSuggestions).not.toHaveBeenCalled();
  });

  it("apply() places the cursor after the full closed construct — including a pre-existing '|alias' — mirroring WikiLink's identical fix", () => {
    const view = mountView('![[hero.png|Caption]]');
    const getSuggestions: GetEmbedSuggestions = () => [
      { kind: 'resource', path: 'hero.png', title: 'hero.png', breadcrumb: null, resourceKind: 'image' as const },
    ];
    const source = embedCompletionSource(() => getSuggestions);

    const result = call(source, contextAt(view, 8)); // mid-reference, inside "hero.png"
    const option = result?.options[0];
    expect(option).toBeDefined();

    if (typeof option?.apply === 'function') {
      option.apply(view, option, result?.from ?? 0, result?.to ?? 0);
    }

    expect(view.state.doc.toString()).toBe('![[hero.png|Caption]]');
    expect(view.state.selection.main.head).toBe(view.state.doc.length);
    expect(view.state.selection.main.anchor).toBe(view.state.doc.length);
  });

  it('accepting a reactivated reference completion replaces only the reference zone, leaving surrounding brackets untouched', () => {
    const view = mountView('x ![[her]] y');
    const getSuggestions: GetEmbedSuggestions = () => [
      { kind: 'resource', path: 'hero.png', title: 'hero.png', breadcrumb: null, resourceKind: 'image' as const },
    ];
    const source = embedCompletionSource(() => getSuggestions);

    const result = call(source, contextAt(view, 8));
    const option = result?.options[0];
    expect(option).toBeDefined();

    if (typeof option?.apply === 'function') {
      option.apply(view, option, result?.from ?? 0, result?.to ?? 0);
    }

    expect(view.state.doc.toString()).toBe('x\n![[hero.png]]\ny');
  });

  it(
    "regression: accepting a reactivated reference completion on an ALREADY-CLOSED Embed places the cursor " +
      "after the pre-existing ']]', not before it — mirrors wikiLinkCompletionSource.test.ts's identical regression",
    () => {
      const view = mountView('x ![[her]] y');
      const getSuggestions: GetEmbedSuggestions = () => [
        { kind: 'resource', path: 'hero.png', title: 'hero.png', breadcrumb: null, resourceKind: 'image' as const },
      ];
      const source = embedCompletionSource(() => getSuggestions);

      const result = call(source, contextAt(view, 8));
      const option = result?.options[0];
      expect(option).toBeDefined();

      if (typeof option?.apply === 'function') {
        option.apply(view, option, result?.from ?? 0, result?.to ?? 0);
      }

      expect(view.state.doc.toString()).toBe('x\n![[hero.png]]\ny');
      expect(view.state.selection.main.head).toBe('x\n![[hero.png]]'.length);
    }
  );

  it('a fully-emptied reference (![[]]) still lets the source attempt to query', () => {
    const view = mountView('x ![[]] y');
    const getSuggestions: GetEmbedSuggestions = vi.fn(() => []);
    const source = embedCompletionSource(() => getSuggestions);

    const result = call(source, contextAt(view, 5)); // right after "![["

    expect(getSuggestions).toHaveBeenCalledWith('');
    expect(result).toBeNull(); // legitimately null — the injected suggester returned []
  });
});

describe('embedCompletionSource / wikiLinkCompletionSource — no trigger collision', () => {
  it('a bare [[ never activates the Embed completion source', () => {
    const view = mountView('x [[hero');
    const getSuggestions = vi.fn();
    const source = embedCompletionSource(() => getSuggestions);

    const result = call(source, contextAt(view, 8));

    expect(result).toBeNull();
    expect(getSuggestions).not.toHaveBeenCalled();
  });

  it('an in-progress ![[hero never activates the WikiLink completion source', () => {
    const view = mountView('x ![[hero');
    const getSuggestions = vi.fn();
    const source = wikiLinkCompletionSource(() => getSuggestions);

    const result = call(source, contextAt(view, 9));

    expect(result).toBeNull();
    expect(getSuggestions).not.toHaveBeenCalled();
  });

  it('only the Embed source activates for ![[hero, WikiLink stays silent — both sources checked against the exact same document/position', () => {
    const view = mountView('x ![[hero');
    const getEmbedSuggestions: GetEmbedSuggestions = () => [
      { kind: 'resource', path: 'hero.png', title: 'hero.png', breadcrumb: null, resourceKind: 'image' as const },
    ];
    const getWikiLinkSuggestions = vi.fn();

    const embedResult = call(embedCompletionSource(() => getEmbedSuggestions), contextAt(view, 9));
    const wikiLinkResult = call(wikiLinkCompletionSource(() => getWikiLinkSuggestions), contextAt(view, 9));

    expect(embedResult?.options).toHaveLength(1);
    expect(wikiLinkResult).toBeNull();
    expect(getWikiLinkSuggestions).not.toHaveBeenCalled();
  });

  it('only the WikiLink source activates for a bare [[hero, Embed stays silent', () => {
    const view = mountView('x [[hero');
    const getWikiLinkSuggestions: GetWikiLinkSuggestions = () => [
      { kind: 'page', path: 'hero', title: 'hero', breadcrumb: null },
    ];
    const getEmbedSuggestions = vi.fn();

    const wikiLinkResult = call(wikiLinkCompletionSource(() => getWikiLinkSuggestions), contextAt(view, 8));
    const embedResult = call(embedCompletionSource(() => getEmbedSuggestions), contextAt(view, 8));

    expect(wikiLinkResult?.options).toHaveLength(1);
    expect(embedResult).toBeNull();
    expect(getEmbedSuggestions).not.toHaveBeenCalled();
  });
});

describe('embedCompletionSource — heading suggestions (![[Page#, ADR-032)', () => {
  it('switches to heading suggestions once the query contains #, scoped to the page portion', () => {
    const view = mountView('x ![[Note B#');
    const getSuggestions = vi.fn();
    const getHeadingSuggestions: GetHeadingSuggestions = vi.fn(() => [
      { kind: 'heading' as const, heading: 'Setup', level: 2 },
      { kind: 'heading' as const, heading: 'Appendix', level: 1 },
    ]);
    const source = embedCompletionSource(() => getSuggestions, () => getHeadingSuggestions);

    const result = call(source, contextAt(view, 12));

    expect(getSuggestions).not.toHaveBeenCalled();
    expect(getHeadingSuggestions).toHaveBeenCalledWith('Note B', '');
    expect(result?.options).toHaveLength(2);
    expect(result?.options[0]?.label).toBe('Setup');
  });

  it('filters heading suggestions as more of the heading query is typed', () => {
    const view = mountView('x ![[Note B#Roo');
    const getHeadingSuggestions: GetHeadingSuggestions = vi.fn(() => [{ kind: 'heading' as const, heading: 'Root causes', level: 1 }]);
    const source = embedCompletionSource(
      () => vi.fn(),
      () => getHeadingSuggestions
    );

    const result = call(source, contextAt(view, view.state.doc.length));

    expect(getHeadingSuggestions).toHaveBeenCalledWith('Note B', 'Roo');
    expect(result?.options).toHaveLength(1);
  });

  it('preserves a folder-qualified page portion when splitting on #', () => {
    const view = mountView('x ![[Notes/Note B#Set');
    const getHeadingSuggestions: GetHeadingSuggestions = vi.fn(() => []);
    const source = embedCompletionSource(
      () => vi.fn(),
      () => getHeadingSuggestions
    );

    call(source, contextAt(view, view.state.doc.length));

    expect(getHeadingSuggestions).toHaveBeenCalledWith('Notes/Note B', 'Set');
  });

  it('returns null for a # query when no heading suggester is injected', () => {
    const view = mountView('x ![[Note B#');
    const getSuggestions = vi.fn();
    const source = embedCompletionSource(() => getSuggestions);

    const result = call(source, contextAt(view, 12));

    expect(result).toBeNull();
    expect(getSuggestions).not.toHaveBeenCalled();
  });

  it("a heading option's apply() inserts the full page#heading target", () => {
    const view = mountView('x ![[Note B#Set y');
    const getHeadingSuggestions: GetHeadingSuggestions = () => [{ kind: 'heading', heading: 'Setup', level: 2 }];
    const source = embedCompletionSource(
      () => vi.fn(),
      () => getHeadingSuggestions
    );

    const result = call(source, contextAt(view, 15));
    const option = result?.options[0];
    expect(option).toBeDefined();

    if (typeof option?.apply === 'function') {
      option.apply(view, option, result?.from ?? 0, 15);
    }

    expect(view.state.doc.toString()).toBe('x\n![[Note B#Setup]]\ny');
  });

  it('reactivating inside an already-closed ![[Page#Heading]] offers heading suggestions again, scoped to the page portion', () => {
    const view = mountView('x ![[Note B#Setup]] y');
    const getHeadingSuggestions: GetHeadingSuggestions = vi.fn(() => [{ kind: 'heading' as const, heading: 'Setup', level: 2 }]);
    const source = embedCompletionSource(
      () => vi.fn(),
      () => getHeadingSuggestions
    );

    const result = call(source, contextAt(view, 15)); // inside "Setup"

    expect(getHeadingSuggestions).toHaveBeenCalledWith('Note B', 'Setup');
    expect(result?.from).toBe(5);
    expect(result?.to).toBe(17); // right before the closing "]]"
  });

  it('a reactivated heading completion replaces the entire reference zone with the full page#heading text', () => {
    const view = mountView('x ![[Note B#Set]] y');
    const getHeadingSuggestions: GetHeadingSuggestions = () => [{ kind: 'heading', heading: 'Setup', level: 2 }];
    const source = embedCompletionSource(
      () => vi.fn(),
      () => getHeadingSuggestions
    );

    const result = call(source, contextAt(view, 14));
    const option = result?.options[0];
    expect(option).toBeDefined();

    if (typeof option?.apply === 'function') {
      option.apply(view, option, result?.from ?? 0, result?.to ?? 0);
    }

    expect(view.state.doc.toString()).toBe('x\n![[Note B#Setup]]\ny');
  });
});

describe('embedCompletionSource — unified object selection', () => {
  const image = { kind: 'resource' as const, path: 'hero.png', title: 'hero.png', breadcrumb: null, resourceKind: 'image' as const };
  const pdf = { kind: 'resource' as const, path: 'plan.pdf', title: 'plan.pdf', breadcrumb: null, resourceKind: 'pdf' as const };

  const note = { kind: 'page' as const, path: 'Hero', title: 'Hero', breadcrumb: null };

  /** Mounts `doc` with history and applies the first completion at `cursorAt`. */
  function accept(doc: string, cursorAt: number, suggestion: typeof image | typeof pdf | typeof note = image) {
    const parent = document.createElement('div');
    document.body.appendChild(parent);
    const state = EditorState.create({
      doc,
      extensions: [markdownLanguageExtension(), embedObjectSelectionField, history()],
    });
    const view = new EditorView({ state, parent });
    const source = embedCompletionSource(() => () => [suggestion]);
    const result = call(source, contextAt(view, cursorAt));
    const option = result?.options[0];
    expect(option).toBeDefined();
    if (typeof option?.apply === 'function') {
      option.apply(view, option, result?.from ?? 0, result?.to ?? cursorAt);
    }
    return view;
  }

  it('selects the completed image at the end of the document', () => {
    const view = accept('![[her', 6);
    const embed = '![[hero.png]]';

    expect(view.state.doc.toString()).toBe(embed);
    expect(view.state.selection.main.empty).toBe(true);
    expect(view.state.selection.main.head).toBe(embed.length);
    expect(view.state.field(embedObjectSelectionField)).toEqual({ from: 0, to: embed.length });
    expect(view.dom.classList.contains('cm-embed-object-selection-active')).toBe(true);
  });

  it('preserves text before the embed on a separate source line', () => {
    const view = accept('Some text ![[her', 16);

    expect(view.state.doc.toString()).toBe('Some text\n![[hero.png]]');
    expect(view.state.selection.main.head).toBe(view.state.doc.length);
  });

  it('selects a note embed without creating a trailing line at document end', () => {
    const view = accept('![[her', 6, note);
    expect(view.state.doc.toString()).toBe('![[Hero]]');
    expect(view.state.selection.main.head).toBe(9);
    expect(view.state.field(embedObjectSelectionField)).toEqual({ from: 0, to: 9 });
    expect(view.dom.classList.contains('cm-embed-object-selection-active')).toBe(true);
  });

  it('preserves an existing blank line below a note embed without moving into it', () => {
    const view = accept('![[her\n\nnext', 6, note);
    expect(view.state.doc.toString()).toBe('![[Hero]]\n\nnext');
    expect(view.state.selection.main.head).toBe(view.state.doc.line(1).to);
    expect(view.state.field(embedObjectSelectionField)).toEqual({ from: 0, to: 9 });
  });

  it('preserves the next content line without inserting an extra break', () => {
    const view = accept('![[her\nnext', 6, note);
    expect(view.state.doc.toString()).toBe('![[Hero]]\nnext');
    expect(view.state.selection.main.head).toBe(view.state.doc.line(1).to);
    expect(view.state.field(embedObjectSelectionField)).toEqual({ from: 0, to: 9 });
  });

  it('moves following prose onto its own line and selects the completed note', () => {
    const view = accept('x ![[her tail', 8, note);
    expect(view.state.doc.toString()).toBe('x\n![[Hero]]\ntail');
    expect(view.state.selection.main.head).toBe(view.state.doc.line(2).to);
    expect(view.state.field(embedObjectSelectionField)).toEqual({ from: 2, to: 11 });
  });

  it('inserting a note after an inline WikiLink above an existing embed creates no blank line', () => {
    const before = '[[Text]] ![[her';
    const input = before + '\n![[Existing]]';
    const view = accept(input, before.length, note);
    const expected = '[[Text]]\n![[Hero]]\n![[Existing]]';
    expect(view.state.doc.toString()).toBe(expected);
    expect(view.state.field(embedObjectSelectionField)).toEqual({ from: 9, to: 18 });
    expect(view.state.selection.main.head).toBe(18);
    undo(view);
    expect(view.state.doc.toString()).toBe(input);
    expect(view.state.field(embedObjectSelectionField)).toBeNull();
    redo(view);
    expect(view.state.doc.toString()).toBe(expected);
  });

  it('selects a completed image reference while preserving its alias and surrounding text', () => {
    const view = accept('x ![[her|Cap]] y', 8);
    const end = 'x\n![[hero.png|Cap]]'.length;

    expect(view.state.doc.toString()).toBe('x\n![[hero.png|Cap]]\ny');
    expect(view.state.selection.main.head).toBe(end);
    expect(view.state.field(embedObjectSelectionField)).toEqual({ from: 2, to: end });
  });

  it('preserves a blank line after a completed image reference', () => {
    const view = accept('![[her]]\n\nz', 6);

    expect(view.state.doc.toString()).toBe('![[hero.png]]\n\nz');
    expect(view.state.selection.main.head).toBe(view.state.doc.line(1).to);
  });

  it('selects the completed PDF embed', () => {
    const view = accept('Some text ![[pla', 16, pdf);

    expect(view.state.doc.toString()).toBe('Some text\n![[plan.pdf]]');
    expect(view.state.selection.main.head).toBe(view.state.doc.length);
    expect(view.state.field(embedObjectSelectionField)).toEqual({
      from: 'Some text '.length,
      to: view.state.doc.length,
    });
    expect(view.dom.classList.contains('cm-embed-object-selection-active')).toBe(true);
  });

  it('undo and redo restore the exact image completion source in one step', () => {
    const view = accept('x ![[her tail', 8);
    expect(view.state.doc.toString()).toBe('x\n![[hero.png]]\ntail');
    expect(view.state.field(embedObjectSelectionField)).not.toBeNull();

    undo(view);
    expect(view.state.doc.toString()).toBe('x ![[her tail');
    expect(view.state.field(embedObjectSelectionField)).toBeNull();

    redo(view);
    expect(view.state.doc.toString()).toBe('x\n![[hero.png]]\ntail');
  });

  it('a heading embed selects the block without creating a trailing line', () => {
    const parent = document.createElement('div');
    document.body.appendChild(parent);
    const view = new EditorView({
      state: EditorState.create({ doc: 'x ![[Note B#Set', extensions: [markdownLanguageExtension(), embedObjectSelectionField] }),
      parent,
    });
    const source = embedCompletionSource(
      () => vi.fn(),
      () => () => [{ kind: 'heading' as const, heading: 'Setup', level: 2 }]
    );
    const result = call(source, contextAt(view, 15));
    const option = result?.options[0];
    if (typeof option?.apply === 'function') {
      option.apply(view, option, result?.from ?? 0, 15);
    }

    expect(view.state.doc.toString()).toBe('x\n![[Note B#Setup]]');
    expect(view.state.selection.main.head).toBe(view.state.doc.length);
    expect(view.state.field(embedObjectSelectionField)).toEqual({ from: 2, to: view.state.doc.length });
  });

  it.each([
    ['a note', { kind: 'page' as const, path: 'Projects/My Notes', title: 'My Notes', breadcrumb: 'Projects' }, '![[Projects/My Notes]]'],
    [
      'a Daily Note',
      { kind: 'page' as const, path: '2026-08-24', title: '2026-08-24', breadcrumb: null, dailyNote: true },
      '![[2026-08-24]]',
    ],
  ])('%s inserts its canonical path and selects the block', (_label, suggestion, embed) => {
    const parent = document.createElement('div');
    document.body.appendChild(parent);
    const state = EditorState.create({ doc: 'Intro ![[Aug', extensions: [markdownLanguageExtension(), embedObjectSelectionField, history()] });
    const view = new EditorView({ state, parent });
    const source = embedCompletionSource(() => () => [suggestion]);
    const result = call(source, contextAt(view, 12));
    const option = result?.options[0];
    expect(option).toBeDefined();
    if (typeof option?.apply === 'function') {
      option.apply(view, option, result?.from ?? 0, 12);
    }

    expect(view.state.doc.toString()).toBe(`Intro\n${embed}`);
    expect(view.state.selection.main.head).toBe(view.state.doc.length);
    expect(view.state.field(embedObjectSelectionField)).toEqual({ from: 6, to: view.state.doc.length });

    undo(view);
    expect(view.state.doc.toString()).toBe('Intro ![[Aug');
  });

  it('a [[Page]] completion never breaks the line', () => {
    const parent = document.createElement('div');
    document.body.appendChild(parent);
    const view = new EditorView({
      state: EditorState.create({ doc: 'x [[Pa', extensions: [markdownLanguageExtension()] }),
      parent,
    });
    const getSuggestions: GetWikiLinkSuggestions = () => [
      { kind: 'page', id: 'p1', path: 'Page', title: 'Page', breadcrumb: null } as never,
    ];
    const source = wikiLinkCompletionSource(() => getSuggestions);
    const result = call(source, contextAt(view, 6));
    const option = result?.options[0];
    expect(option).toBeDefined();
    if (typeof option?.apply === 'function') {
      option.apply(view, option, result?.from ?? 0, 6);
    }

    expect(view.state.doc.toString()).not.toContain('\n');
    expect(view.state.doc.toString()).toMatch(/^x \[\[Page\]\]/);
  });
});

describe('embedCompletionSource — permanently grouped reference layout', () => {
  const suggestions: GetEmbedSuggestions = () => [
    { kind: 'page', path: 'Projects/Plan', title: 'Plan', breadcrumb: 'Projects' },
    { kind: 'resource', path: 'Assets/image.png', title: 'image', breadcrumb: 'Assets', resourceKind: 'image', previewUrl: 'app:///image.png' },
    { kind: 'resource', path: 'Assets/manual.pdf', title: 'manual', breadcrumb: 'Assets', resourceKind: 'pdf' },
  ];
  const optionsFor = (doc: string, get: GetEmbedSuggestions = suggestions) => {
    const view = mountView(doc);
    const result = call(embedCompletionSource(() => get), contextAt(view, doc.length));
    return (result?.options ?? []) as unknown as { section?: { name: string }; row: { path?: string | null; thumbnail?: unknown } }[];
  };

  it('uses Notes and Assets for both empty and typed queries', () => {
    for (const doc of ['x ![[', 'x ![[pl']) {
      expect(optionsFor(doc).map((option) => option.section?.name)).toEqual(['Notes', 'Assets', 'Assets']);
    }
  });

  it('retains Assets for a single-kind result', () => {
    expect(optionsFor('x ![[im', () => suggestions('im').slice(1)).map((option) => option.section?.name)).toEqual(['Assets', 'Assets']);
  });

  it('shows paths while searching; hides unique paths on empty input and preserves image previews', () => {
    expect(optionsFor('x ![[pl').map((option) => option.row.path)).toEqual(['Projects', 'Assets', 'Assets']);
    expect(optionsFor('x ![[').map((option) => option.row.path)).toEqual([null, null, null]);
    expect(optionsFor('x ![[pl')[1]?.row.thumbnail).toBe('app:///image.png');
    expect(optionsFor('x ![[pl')[2]?.row.thumbnail).toBeUndefined();
  });

  it('shows duplicate-title paths even on empty input', () => {
    const duplicates: GetEmbedSuggestions = () => [
      { kind: 'resource', path: 'First/plan.png', title: 'plan', breadcrumb: 'First', resourceKind: 'image' },
      { kind: 'resource', path: 'Second/Plan.pdf', title: 'Plan', breadcrumb: 'Second', resourceKind: 'pdf' },
    ];
    expect(optionsFor('x ![[', duplicates).map((option) => option.row.path)).toEqual(['First', 'Second']);
  });
});


describe('Embed host exclusion in fresh and closed reference zones', () => {
  it.each(['![[Ali', '![[Alias]]'])('excludes the host before row presentation: %s', doc => {
    const state = EditorState.create({ doc, extensions: [markdownLanguageExtension()] });
    const source = embedCompletionSource(() => () => [
      { kind: 'page', path: 'Folder/Note', title: 'Note', breadcrumb: 'Folder', alias: 'Alias' },
      { kind: 'page', path: 'Other/Note', title: 'Note', breadcrumb: 'Other' },
      { kind: 'resource', path: 'image.png', title: 'image', breadcrumb: null, resourceKind: 'image' },
    ], undefined, path => path !== 'Folder/Note');
    const result = call(source, new CompletionContext(state, doc.endsWith(']]') ? doc.length - 2 : doc.length, false));
    expect(result?.options.map(option => option.label)).toEqual(['Note', 'image']);
  });

  it.each(['![[Alias#Set', '![[Alias#Setup]]'])('does not offer headings in the host: %s', doc => {
    const state = EditorState.create({ doc, extensions: [markdownLanguageExtension()] });
    const headings = vi.fn(() => [{ kind: 'heading' as const, heading: 'Setup', level: 2 }]);
    const source = embedCompletionSource(() => () => [], () => headings, path => path !== 'Alias');
    const result = call(source, new CompletionContext(state, doc.endsWith(']]') ? doc.length - 2 : doc.length, false));
    expect(result).toBeNull();
    expect(headings).not.toHaveBeenCalled();
  });
});


describe('explicit creation of note embeds', () => {
  it.each(['![[New/Child/Plan', '![[New/Child/Plan]]'])('preserves the full path in %s and creates only on acceptance', doc => {
    const view = mountView(doc);
    const create = vi.fn();
    const suggest: GetEmbedSuggestions = query => [{ kind: 'create', path: query, create }];
    const result = call(embedCompletionSource(() => suggest), contextAt(view, doc.endsWith(']]') ? doc.length - 2 : doc.length))!;
    expect(result.options[0]?.label).toBe('Create "New/Child/Plan"');
    expect(create).not.toHaveBeenCalled();
    const option = result.options[0]!;
    if (typeof option.apply === 'function') option.apply(view, option, result.from, result.to ?? view.state.doc.length);
    expect(view.state.doc.toString()).toBe('![[New/Child/Plan]]');
    expect(create).toHaveBeenCalledTimes(1);
    view.destroy();
  });
  it('never creates after a refused document change', () => {
    const doc = '![[New/Plan';
    const view = new EditorView({ state: EditorState.create({ doc, extensions: [markdownLanguageExtension(), EditorState.transactionFilter.of(tr => tr.docChanged ? [] : tr)] }) });
    const create = vi.fn();
    const result = call(embedCompletionSource(() => () => [{ kind: 'create', path: 'New/Plan', create }]), contextAt(view, doc.length))!;
    const option = result.options[0]!;
    if (typeof option.apply === 'function') option.apply(view, option, result.from, result.to ?? doc.length);
    expect(view.state.doc.toString()).toBe(doc);
    expect(create).not.toHaveBeenCalled();
    view.destroy();
  });
});

it('browses an existing Assets folder without completing an embed or creating a file', () => {
  const doc = '![[Assets/Im';
  const view = mountView(doc);
  const found: GetEmbedSuggestions = () => Object.assign(
    [{ kind: 'folder' as const, path: 'Assets/Images/', title: 'Images', breadcrumb: 'Assets' }],
    { notice: 'Notes cannot be created in Assets.' }
  );
  const result = call(embedCompletionSource(() => found), contextAt(view, doc.length))!;
  const option = result.options[0]!;
  expect(option).toMatchObject({ notice: 'Notes cannot be created in Assets.' });
  if (typeof option.apply === 'function') option.apply(view, option, result.from, result.to ?? doc.length);
  expect(view.state.doc.toString()).toBe('![[Assets/Images/');
  view.destroy();
});
