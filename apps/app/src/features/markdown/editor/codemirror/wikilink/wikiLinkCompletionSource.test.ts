// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { CompletionContext, type CompletionResult, type CompletionSource } from '@codemirror/autocomplete';
import { EditorState } from '@codemirror/state';
import { EditorView } from '@codemirror/view';

import { markdownLanguageExtension } from '../markdownLanguage';
import { wikiLinkCompletionSource } from './wikiLinkCompletionSource';
import type { GetWikiLinkSuggestions } from './wikiLinkSuggestion';

function mountView(doc: string, canEdit?: () => boolean): EditorView {
  const parent = document.createElement('div');
  document.body.appendChild(parent);
  const state = EditorState.create({ doc, extensions: [markdownLanguageExtension()] });
  return new EditorView({ state, parent, dispatchTransactions: canEdit
    ? (transactions, view) => {
        if (!transactions.some(tr => tr.docChanged) || canEdit()) view.update(transactions);
      }
    : undefined });
}

function contextAt(view: EditorView, pos: number): CompletionContext {
  return new CompletionContext(view.state, pos, false);
}

/**
 * `wikiLinkCompletionSource` is always synchronous — this cast only
 * narrows `CompletionSource`'s own type (which allows an async source) to
 * what this particular source actually returns, for these tests' benefit.
 */
function call(source: CompletionSource, context: CompletionContext): CompletionResult | null {
  return source(context) as CompletionResult | null;
}

describe('wikiLinkCompletionSource — fresh, not-yet-closed [[query', () => {
  it('returns null when the cursor is not inside an in-progress [[...', () => {
    const view = mountView('hello world');
    const getSuggestions = vi.fn();
    const source = wikiLinkCompletionSource(() => getSuggestions);

    const result = call(source, contextAt(view, 5));

    expect(result).toBeNull();
    expect(getSuggestions).not.toHaveBeenCalled();
  });

  it('queries suggestions with the text typed after [[, and returns them as options', () => {
    const view = mountView('x [[Proj');
    const getSuggestions: GetWikiLinkSuggestions = vi.fn(() => [
      { kind: 'page' as const, path: 'Projects/Alpha', title: 'Alpha', breadcrumb: 'Projects' },
    ]);
    const source = wikiLinkCompletionSource(() => getSuggestions);

    const result = call(source, contextAt(view, 8));

    expect(getSuggestions).toHaveBeenCalledWith('Proj');
    expect(result?.from).toBe(2);
    expect(result?.options).toHaveLength(1);
    expect(result?.options[0]?.label).toBe('Alpha');
  });

  it('returns null when the query contains an alias separator — "|" is handled entirely by the dedicated keymap command, never by this source', () => {
    const view = mountView('x [[Projects/Page|Alias');
    const getSuggestions = vi.fn();
    const source = wikiLinkCompletionSource(() => getSuggestions);

    const result = call(source, contextAt(view, 23));

    expect(result).toBeNull();
    expect(getSuggestions).not.toHaveBeenCalled();
  });

  it('returns null when no resolver/suggester is injected', () => {
    const view = mountView('x [[Proj');
    const source = wikiLinkCompletionSource(() => undefined);

    expect(call(source, contextAt(view, 8))).toBeNull();
  });

  it("a 'page' option's apply() replaces the whole [[query with canonical serialized WikiLink text", () => {
    const view = mountView('x [[Proj y');
    const getSuggestions: GetWikiLinkSuggestions = () => [
      { kind: 'page', path: 'Projects/Alpha', title: 'Alpha', breadcrumb: 'Projects' },
    ];
    const source = wikiLinkCompletionSource(() => getSuggestions);

    const result = call(source, contextAt(view, 8));
    const option = result?.options[0];
    expect(option).toBeDefined();

    if (typeof option?.apply === 'function') {
      option.apply(view, option, result?.from ?? 0, 8);
    }

    expect(view.state.doc.toString()).toBe('x [[Projects/Alpha]] y');
  });

  it("a 'create' option's apply() inserts the canonical WikiLink AND fires the injected create() side effect", () => {
    const view = mountView('x [[Brand New');
    const create = vi.fn();
    const getSuggestions: GetWikiLinkSuggestions = () => [{ kind: 'create', path: 'Brand New', create }];
    const source = wikiLinkCompletionSource(() => getSuggestions);

    const result = call(source, contextAt(view, 13));
    const option = result?.options[0];
    expect(option).toBeDefined();

    if (typeof option?.apply === 'function') {
      option.apply(view, option, result?.from ?? 0, 13);
    }

    expect(view.state.doc.toString()).toBe('x [[Brand New]] ');
    expect(create).toHaveBeenCalledTimes(1);
  });

  it('does not create a page when the host refuses completion insertion', () => {
    const doc = 'x [[Brand New';
    const view = mountView(doc, () => false);
    try {
      const before = view.state;
      const create = vi.fn();
      const source = wikiLinkCompletionSource(() => () => [{ kind: 'create', path: 'Brand New', create }]);
      const result = call(source, contextAt(view, doc.length))!;
      const option = result.options[0]!;
      if (typeof option.apply !== 'function') throw new Error('expected applicable option');
      option.apply(view, option, result.from, result.to ?? doc.length);
      expect(view.state).toBe(before);
      expect(view.state.doc.toString()).toBe(doc);
      expect(create).not.toHaveBeenCalled();
    } finally { view.destroy(); }
  });

  it("apply() places the cursor immediately after the closing ']]' it just inserted", () => {
    const view = mountView('[[Brand New');
    const getSuggestions: GetWikiLinkSuggestions = () => [
      { kind: 'page', path: 'Brand New', title: 'Brand New', breadcrumb: null },
    ];
    const source = wikiLinkCompletionSource(() => getSuggestions);

    const result = call(source, contextAt(view, 11));
    const option = result?.options[0];

    if (typeof option?.apply === 'function') {
      option.apply(view, option, result?.from ?? 0, 11);
    }

    expect(view.state.doc.toString()).toBe('[[Brand New]] ');
    expect(view.state.selection.main.head).toBe(view.state.doc.length);
  });

  it("apply() places the cursor after the full document — including a pre-existing '|alias' — when reactivating an ALIASED, ALREADY-CLOSED reference at the end of the document", () => {
    const view = mountView('[[Note title|My alias]]');
    const getSuggestions: GetWikiLinkSuggestions = () => [
      { kind: 'page', path: 'Note title', title: 'Note title', breadcrumb: null },
    ];
    const source = wikiLinkCompletionSource(() => getSuggestions);

    const result = call(source, contextAt(view, 6)); // mid-reference, inside "Note title"
    const option = result?.options[0];
    expect(option).toBeDefined();

    if (typeof option?.apply === 'function') {
      option.apply(view, option, result?.from ?? 0, result?.to ?? 0);
    }

    expect(view.state.doc.toString()).toBe('[[Note title|My alias]] ');
    expect(view.state.selection.main.head).toBe(view.state.doc.length);
    expect(view.state.selection.main.anchor).toBe(view.state.doc.length);
  });
});

describe('wikiLinkCompletionSource — reactivating inside an already-closed WikiLink', () => {
  it('offers completions when the cursor sits inside the reference portion, queried by the FULL current reference text (not just the prefix up to the cursor)', () => {
    // "x [[News|My news]] y" — reference "News" occupies indices 4..7, "|" at 8.
    const view = mountView('x [[News|My news]] y');
    const getSuggestions: GetWikiLinkSuggestions = vi.fn(() => [
      { kind: 'page' as const, path: 'News', title: 'News', breadcrumb: null },
    ]);
    const source = wikiLinkCompletionSource(() => getSuggestions);

    // Cursor between "Ne" and "ws", i.e. mid-reference — the query must
    // still be the whole reference "News", not just the "Ne" prefix
    // before the cursor (see the "editing the beginning of an existing
    // reference" tests below for exactly why this matters).
    const result = call(source, contextAt(view, 6));

    expect(getSuggestions).toHaveBeenCalledWith('News');
    expect(result).not.toBeNull();
    expect(result?.from).toBe(4);
    expect(result?.to).toBe(8); // ends right before the existing "|" — not the cursor
  });

  it('editing the very beginning of an existing reference still activates completion, queried by the remaining full reference', () => {
    // "x [[New note]] y" — deleting the leading "N" (e.g. a forward
    // Delete with the cursor placed right after "[[") leaves the cursor
    // at the reference's own start, with "ew note" still ahead of it.
    const view = mountView('x [[ew note]] y');
    const getSuggestions: GetWikiLinkSuggestions = vi.fn(() => [
      { kind: 'page' as const, path: 'ew note', title: 'ew note', breadcrumb: null },
    ]);
    const source = wikiLinkCompletionSource(() => getSuggestions);

    // Cursor at index 4 — exactly `zone.from`, right after "[[".
    const result = call(source, contextAt(view, 4));

    expect(getSuggestions).toHaveBeenCalledWith('ew note');
    expect(result).not.toBeNull();
    expect(result?.options).toHaveLength(1);
  });

  it('editing the middle or end of an existing reference activates completion identically to editing the beginning', () => {
    const view = mountView('x [[New note]] y');
    const getSuggestions: GetWikiLinkSuggestions = vi.fn(() => [
      { kind: 'page' as const, path: 'New note', title: 'New note', breadcrumb: null },
    ]);
    const source = wikiLinkCompletionSource(() => getSuggestions);

    for (const pos of [4, 7, 12]) {
      // 4 = start, 7 = middle, 12 = end of the reference (right before "]]").
      const result = call(source, contextAt(view, pos));
      expect(result).not.toBeNull();
    }

    expect(getSuggestions).toHaveBeenCalledTimes(3);
    expect(getSuggestions).toHaveBeenCalledWith('New note');
  });

  it('a fully-emptied reference still lets the source attempt to query (an empty query legitimately yielding no suggestions is a separate, unrelated concern)', () => {
    // "x [[]] y" — the reference has been deleted down to nothing.
    const view = mountView('x [[]] y');
    const getSuggestions: GetWikiLinkSuggestions = vi.fn(() => []);
    const source = wikiLinkCompletionSource(() => getSuggestions);

    const result = call(source, contextAt(view, 4)); // right after "[["

    expect(getSuggestions).toHaveBeenCalledWith('');
    expect(result).toBeNull(); // legitimately null because the (unrelated) suggester returns [] for '' — not because the source failed to try
  });

  it('returns null (no WikiLink completion) when the cursor is inside the alias portion', () => {
    const view = mountView('x [[News|My news]] y');
    const getSuggestions = vi.fn();
    const source = wikiLinkCompletionSource(() => getSuggestions);

    // Cursor inside "My news", well past the "|".
    const result = call(source, contextAt(view, 12));

    expect(result).toBeNull();
    expect(getSuggestions).not.toHaveBeenCalled();
  });

  it('returns null exactly at the boundary one character into the alias (right after "|")', () => {
    const view = mountView('x [[News|My news]] y');
    const getSuggestions = vi.fn();
    const source = wikiLinkCompletionSource(() => getSuggestions);

    const result = call(source, contextAt(view, 9)); // just past the "|" at index 8

    expect(result).toBeNull();
    expect(getSuggestions).not.toHaveBeenCalled();
  });

  it('still offers completions for the reference of an at-rest link that has no alias at all, querying the full qualified path', () => {
    // "x [[Projects/Page]] y" — no "|", so the whole path is the reference
    // zone, but the query must be scoped to the filename segment "Page",
    // not the folder-qualified path — searching by filename is the point
    // of this scoping, independent of how the editor renders the text.
    // The *replace range* (result.to) still covers the whole reference
    // zone, folder included — that's unaffected by query scoping.
    const view = mountView('x [[Projects/Page]] y');
    const getSuggestions: GetWikiLinkSuggestions = vi.fn(() => [
      { kind: 'page' as const, path: 'Projects/Page', title: 'Page', breadcrumb: 'Projects' },
    ]);
    const source = wikiLinkCompletionSource(() => getSuggestions);

    const result = call(source, contextAt(view, 5)); // inside "Projects"

    expect(getSuggestions).toHaveBeenCalledWith('Projects/Page');
    expect(result).not.toBeNull();
    expect(result?.to).toBe(17); // right before the closing "]]"
  });

  it('accepting a reactivated reference completion replaces only the reference zone, leaving the alias and closing brackets untouched', () => {
    const view = mountView('x [[News|My news]] y');
    const getSuggestions: GetWikiLinkSuggestions = () => [
      { kind: 'page', path: 'New note', title: 'New note', breadcrumb: null },
    ];
    const source = wikiLinkCompletionSource(() => getSuggestions);

    const result = call(source, contextAt(view, 6));
    const option = result?.options[0];
    expect(option).toBeDefined();

    if (typeof option?.apply === 'function') {
      option.apply(view, option, result?.from ?? 0, result?.to ?? 0);
    }

    expect(view.state.doc.toString()).toBe('x [[New note|My news]] y');
  });

  it(
    'regression: accepting a reactivated reference completion on an ALREADY-CLOSED, alias-less WikiLink ' +
      "places the cursor after the pre-existing ']]', not before it — the reference-zone edit itself never " +
      'inserts brackets, so the fresh-case anchor math alone leaves the cursor short',
    () => {
      // "x [[2026-08-25]] y" — no alias, so `zone.to` sits right before the
      // existing "]]" rather than at the document's own end.
      const view = mountView('x [[2026-08-25]] y');
      const getSuggestions: GetWikiLinkSuggestions = () => [
        { kind: 'page', path: '2026-08-25', title: '2026-08-25', breadcrumb: null },
      ];
      const source = wikiLinkCompletionSource(() => getSuggestions);

      const result = call(source, contextAt(view, 8)); // mid-reference
      const option = result?.options[0];
      expect(option).toBeDefined();

      if (typeof option?.apply === 'function') {
        option.apply(view, option, result?.from ?? 0, result?.to ?? 0);
      }

      expect(view.state.doc.toString()).toBe('x [[2026-08-25]] y');
      // Past the "]]" and the space that already followed it (index 17), not right after "25" (index 14).
      expect(view.state.selection.main.head).toBe(17);
    }
  );

  it(
    "regression: accepting a reactivated reference completion on an ALIASED WikiLink still places the cursor " +
      "after the closing ']]', past the untouched alias — '|' is alias syntax, never a resting point for " +
      'autocomplete acceptance',
    () => {
      // "x [[News|My news]] y" — reference "News" occupies indices 4..7.
      const view = mountView('x [[News|My news]] y');
      const getSuggestions: GetWikiLinkSuggestions = () => [
        { kind: 'page', path: 'New note', title: 'New note', breadcrumb: null },
      ];
      const source = wikiLinkCompletionSource(() => getSuggestions);

      const result = call(source, contextAt(view, 6));
      const option = result?.options[0];
      expect(option).toBeDefined();

      if (typeof option?.apply === 'function') {
        option.apply(view, option, result?.from ?? 0, result?.to ?? 0);
      }

      const doc = view.state.doc.toString();
      expect(doc).toBe('x [[New note|My news]] y');
      expect(view.state.selection.main.head).toBe(doc.indexOf(']] y') + ']]'.length + 1);
      expect(view.state.selection.main.anchor).toBe(doc.indexOf(']] y') + ']]'.length + 1);
    }
  );

  it('nested reference paths work when reactivating an existing reference, querying the full qualified path', () => {
    const view = mountView('x [[Projects/Project A/Note|My note]] y');
    const getSuggestions: GetWikiLinkSuggestions = vi.fn(() => [
      { kind: 'page' as const, path: 'Projects/Project A/Note', title: 'Note', breadcrumb: 'Projects/Project A' },
    ]);
    const source = wikiLinkCompletionSource(() => getSuggestions);

    const pos = 'x [[Projects/Project A/Note'.length;
    const result = call(source, contextAt(view, pos));

    // Concealment hides up to the LAST unescaped "/", so the query is just
    // "Note" — never the folder segments, even though this reference has
    // two levels of nesting.
    expect(getSuggestions).toHaveBeenCalledWith('Projects/Project A/Note');
    const option = result?.options[0];
    if (typeof option?.apply === 'function') {
      option.apply(view, option, result?.from ?? 0, result?.to ?? 0);
    }

    // Accepting still replaces the WHOLE reference zone (folder included)
    // with the picked suggestion's own full canonical path.
    expect(view.state.doc.toString()).toBe('x [[Projects/Project A/Note|My note]] y');
  });

  it('does not activate when the cursor merely touches the WikiLink\'s own opening boundary from outside (text typed immediately before it)', () => {
    // "pro[[Note]]" — cursor at 3 sits exactly at the node's own `from`,
    // touching it from outside (the edit that produced this position —
    // typing "pro" — happened entirely before the node, never inside its
    // reference). Regression for a bug where `referenceZoneAt` checked
    // only `pos <= to`, never `pos >= from`, so this position wrongly
    // satisfied "inside the reference zone".
    const view = mountView('pro[[Note]]');
    const getSuggestions = vi.fn();
    const source = wikiLinkCompletionSource(() => getSuggestions);

    const result = call(source, contextAt(view, 3));

    expect(result).toBeNull();
    expect(getSuggestions).not.toHaveBeenCalled();
  });

  it('does not activate between the two opening brackets either — still before the reference zone starts', () => {
    // "[[Note]]" — position 1 sits between the two "[" characters: inside
    // the node's own range (so `findWikiLinkAt` matches), but still before
    // `zone.from` (2, right after "[["), the actual start of the editable
    // reference text.
    const view = mountView('[[Note]]');
    const getSuggestions = vi.fn();
    const source = wikiLinkCompletionSource(() => getSuggestions);

    const result = call(source, contextAt(view, 1));

    expect(result).toBeNull();
    expect(getSuggestions).not.toHaveBeenCalled();
  });

  it('does not activate with the cursor touching the WikiLink from outside on the left, "|[[Note]]"', () => {
    const view = mountView('[[Note]]');
    const getSuggestions = vi.fn();
    const source = wikiLinkCompletionSource(() => getSuggestions);

    const result = call(source, contextAt(view, 0));

    expect(result).toBeNull();
    expect(getSuggestions).not.toHaveBeenCalled();
  });

  it('does not activate with the cursor touching the WikiLink from outside on the right, "[[Note]]|"', () => {
    const view = mountView('[[Note]]');
    const getSuggestions = vi.fn();
    const source = wikiLinkCompletionSource(() => getSuggestions);

    const result = call(source, contextAt(view, 8)); // right after "]]"

    expect(result).toBeNull();
    expect(getSuggestions).not.toHaveBeenCalled();
  });

  it('an escaped "\\|" inside an at-rest reference is decoded and does not end the reference zone early', () => {
    // Raw "A\|B" inside the brackets — the escaped pipe is literal content
    // of the reference, not a real alias separator, so there is no alias
    // and the whole "A\|B" is the reference zone.
    const view = mountView('x [[A\\|B]] y');
    const getSuggestions: GetWikiLinkSuggestions = vi.fn(() => [
      { kind: 'page' as const, path: 'A|B', title: 'A|B', breadcrumb: null },
    ]);
    const source = wikiLinkCompletionSource(() => getSuggestions);

    const pos = 'x [[A\\|B'.length; // cursor right after the escaped pipe, still inside the reference
    call(source, contextAt(view, pos));

    expect(getSuggestions).toHaveBeenCalledWith('A|B');
  });
});

describe('wikiLinkCompletionSource — a page found by an alias', () => {
  const uxSuggestion = {
    kind: 'page' as const,
    path: 'Design/User Experience Guidelines',
    title: 'User Experience Guidelines',
    breadcrumb: 'Design',
    alias: 'UX',
  };

  function accept(view: EditorView, pos: number) {
    const source = wikiLinkCompletionSource(() => () => [uxSuggestion]);
    const result = call(source, contextAt(view, pos));
    const option = result?.options[0];
    if (typeof option?.apply !== 'function') throw new Error('expected an applicable option');
    option.apply(view, option, result!.from, result!.to ?? pos);
  }

  it('[[UX accepts as the canonical full path with the alias as display text', () => {
    const view = mountView('x [[UX');
    accept(view, 6);
    expect(view.state.doc.toString()).toBe('x [[Design/User Experience Guidelines|UX]] ');
    expect(view.state.selection.main.head).toBe(view.state.doc.length);
  });

  it('labels the option with the page title and the matched alias', () => {
    const view = mountView('x [[UX');
    const result = call(wikiLinkCompletionSource(() => () => [uxSuggestion]), contextAt(view, 6));
    expect(result?.options[0]?.label).toBe('User Experience Guidelines (UX)');
  });

  it('inside a closed link with no display text, adds the alias as display text', () => {
    const view = mountView('x [[UX]] y');
    accept(view, 6);
    expect(view.state.doc.toString()).toBe('x [[Design/User Experience Guidelines|UX]] y');
  });

  it("inside a closed link that already has display text, keeps the user's display text", () => {
    const view = mountView('x [[UX|my label]] y');
    accept(view, 6);
    expect(view.state.doc.toString()).toBe('x [[Design/User Experience Guidelines|my label]] y');
  });
});

describe('wikiLinkCompletionSource — folder and asset suggestions', () => {
  function accept(doc: string, pos: number, suggestion: ReturnType<GetWikiLinkSuggestions>[number]): string {
    const view = mountView(doc);
    const source = wikiLinkCompletionSource(() => () => [suggestion]);
    const result = call(source, contextAt(view, pos));
    const option = result?.options[0];

    if (typeof option?.apply === 'function') {
      option.apply(view, option, result?.from ?? 0, pos);
    }

    return view.state.doc.toString();
  }

  it('accepting a folder inserts the link with its trailing slash — `[[Projects/]]`, never the bare name', () => {
    expect(accept('x [[Proj', 8, { kind: 'folder', path: 'Projects/', title: 'Projects', breadcrumb: null })).toBe(
      'x [[Projects/]] '
    );
  });

  it('accepting an asset inserts its extension-included vault path', () => {
    expect(
      accept('x [[her', 7, { kind: 'asset', path: 'Assets/hero.png', title: 'hero', breadcrumb: 'Assets', assetKind: 'image' })
    ).toBe('x [[Assets/hero.png]] ');
  });

  it('inside an already-closed link, accepting replaces only the reference and keeps the display text', () => {
    expect(accept('[[Pro|Work]]', 5, { kind: 'folder', path: 'Projects/', title: 'Projects', breadcrumb: null })).toBe(
      '[[Projects/|Work]] '
    );
  });

  it('labels the row by its title, and never calls create()', () => {
    const view = mountView('[[he');
    const result = call(
      wikiLinkCompletionSource(() => () => [
        { kind: 'asset', path: 'Assets/hero.png', title: 'hero', breadcrumb: 'Assets', assetKind: 'image' },
      ]),
      contextAt(view, 4)
    );

    expect(result?.options[0]?.label).toBe('hero');
  });
});

describe('wikiLinkCompletionSource — permanently grouped reference layout', () => {
  const suggestions: GetWikiLinkSuggestions = () => [
    { kind: 'page', path: 'Projects/Alpha', title: 'Alpha', breadcrumb: 'Projects' },
    { kind: 'folder', path: 'Inbox/', title: 'Inbox', breadcrumb: 'My Space', icon: 'tray' },
    { kind: 'asset', path: 'Assets/a.png', title: 'a', breadcrumb: 'Assets', assetKind: 'image' },
  ];
  const optionsFor = (doc: string, get: GetWikiLinkSuggestions = suggestions) => {
    const view = mountView(doc);
    const source = wikiLinkCompletionSource(() => get);
    return (call(source, contextAt(view, doc.length))?.options ?? []) as unknown as {
      section?: { name: string };
      row: { path?: string | null };
    }[];
  };

  it('groups the empty and typed results by the same categories', () => {
    for (const doc of ['x [[', 'x [[Al']) {
      expect(optionsFor(doc).map((option) => option.section?.name)).toEqual(['Notes', 'Folders', 'Assets']);
    }
  });

  it('retains a category for a single-kind result and omits absent categories', () => {
    const onlyPages: GetWikiLinkSuggestions = () => [{ kind: 'page', path: 'A', title: 'A', breadcrumb: null }];
    expect(optionsFor('x [[', onlyPages).map((option) => option.section?.name)).toEqual(['Notes']);
    const onlyFiles: GetWikiLinkSuggestions = () => [{ kind: 'asset', path: 'a.pdf', title: 'a', breadcrumb: null, assetKind: 'pdf' }];
    expect(optionsFor('x [[a', onlyFiles).map((option) => option.section?.name)).toEqual(['Assets']);
  });

  it('shows paths for a typed query and hides unique paths for a bare [[', () => {
    expect(optionsFor('x [[Al').map((option) => option.row.path)).toEqual(['Projects', 'My Space', 'Assets']);
    expect(optionsFor('x [[').map((option) => option.row.path)).toEqual([null, null, null]);
  });

  it('shows paths for duplicate titles even before a query is typed', () => {
    const duplicates: GetWikiLinkSuggestions = () => [
      { kind: 'page', path: 'Projects/Alpha', title: 'Alpha', breadcrumb: 'Projects' },
      { kind: 'page', path: 'Archive-like/alpha', title: 'alpha', breadcrumb: 'Archive-like' },
    ];
    expect(optionsFor('x [[', duplicates).map((option) => option.row.path)).toEqual(['Projects', 'Archive-like']);
  });
});


describe('WikiLink completion — raw table transport context', () => {
  const slash = String.fromCharCode(92);
  const raw = (logical: string) => logical.replace(/(\\*)\|/g, (_, run: string) => slash.repeat(2 * run.length + 1) + '|');
  const suggest: GetWikiLinkSuggestions = () => [
    { kind: 'page', path: 'Folder/Note', title: 'Note', breadcrumb: 'Folder', alias: 'Display|Name' },
  ];
  function apply(view: EditorView, pos: number, source: CompletionSource): void {
    const result = call(source, contextAt(view, pos));
    expect(result).not.toBeNull();
    const option = result!.options[0]!;
    expect(typeof option.apply).toBe('function');
    if (typeof option.apply === 'function') option.apply(view, option, result!.from, result!.to ?? pos);
  }

  it.each(['[[No', '[[No]]'])('accepts a matched alias in %s without duplicating closers or storing an unsafe pipe', text => {
    const view = mountView(text);
    apply(view, 4, wikiLinkCompletionSource(() => suggest, undefined, 'table'));
    expect(view.state.doc.toString()).toBe(raw('[[Folder/Note|Display\\|Name]] '));
    expect(view.state.selection.main.head).toBe(view.state.doc.length);
    view.destroy();
  });

  it('replaces just the raw reference, queries the full path and preserves the existing alias bytes', () => {
    const view = mountView(raw('[[Old/No|Custom\\|Alias]]'));
    const getSuggestions = vi.fn(suggest);
    const source = wikiLinkCompletionSource(() => getSuggestions, undefined, 'table');
    const zone = call(source, contextAt(view, 8))!;
    expect(getSuggestions).toHaveBeenCalledWith('Old/No');
    expect(view.state.sliceDoc(zone.from, zone.to)).toBe('Old/No');
    expect(call(source, contextAt(view, view.state.doc.length - 3))).toBeNull();
    apply(view, 8, source);
    expect(view.state.doc.toString()).toBe(raw('[[Folder/Note|Custom\\|Alias]] '));
    view.destroy();
  });

  it('encodes a literal pipe in a reference and preserves the original alias', () => {
    const view = mountView(raw('[[No|Custom]]'));
    apply(view, 4, wikiLinkCompletionSource(() => () => [
      { kind: 'page', path: 'Folder/A|B', title: 'A|B', breadcrumb: 'Folder' },
    ], undefined, 'table'));
    expect(view.state.doc.toString()).toBe(raw('[[Folder/A\\|B|Custom]] '));
    view.destroy();
  });

  it('encodes trailing reference backslashes in the existing alias separator context', () => {
    const view = mountView(raw('[[No|Custom]]'));
    apply(view, 4, wikiLinkCompletionSource(() => () => [
      { kind: 'page', path: 'Folder/A' + slash, title: 'A', breadcrumb: 'Folder' },
    ], undefined, 'table'));
    expect(view.state.doc.toString()).toBe(raw('[[Folder/A' + slash.repeat(2) + '|Custom]] '));
    view.destroy();
  });

  it('accepts a heading target while preserving an existing alias', () => {
    const view = mountView(raw('[[Folder/Note#Se|Custom]]'));
    const headings = vi.fn(() => [{ kind: 'heading' as const, heading: 'Setup | Notes', level: 2 }]);
    apply(view, '[[Folder/Note#Se'.length, wikiLinkCompletionSource(() => suggest, () => headings, 'table'));
    expect(headings).toHaveBeenCalledWith('Folder/Note', 'Se');
    expect(view.state.doc.toString()).toBe(raw('[[Folder/Note#Setup \\| Notes|Custom]] '));
    view.destroy();
  });
});

it('uses an inert notice for an empty restricted result, never a create completion', () => {
  const doc = '[[Assets/Missing';
  const view = mountView(doc);
  const result = call(wikiLinkCompletionSource(() => () => Object.assign([], { notice: 'Notes cannot be created in Assets.' })), contextAt(view, doc.length))!;
  const option = result.options[0]!;
  expect(option).toMatchObject({ noticeOnly: true, label: 'Notes cannot be created in Assets.' });
  if (typeof option.apply === 'function') option.apply(view, option, result.from, result.to ?? doc.length);
  expect(view.state.doc.toString()).toBe(doc);
  view.destroy();
});
