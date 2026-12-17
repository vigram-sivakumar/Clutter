// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { EditorSelection, EditorState, StateEffect, Transaction } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import { history, undo, redo, undoDepth } from '@codemirror/commands';
import { createMarkdownProofState, markdownLanguageExtension } from '../markdownLanguage';
import { planRootPaste, insertRichMarkdown, planEmptyFormattedPaste, planTextStructuralPaste, planNestedPasteSource } from './rootPasteTransaction';
import { dispatchClipboardTransaction } from './clipboardTransaction';
import { pasteRouting } from './pasteRouting';
import { externalPasteNormalization } from './externalPaste';
import { structuralBlockNormalization } from '../block-ownership/structuralNormalization';
import { orderedListStructuralNormalization } from '../list/orderedListStructuralNormalization';
import { codeFolding, ensureSyntaxTree, foldEffect, foldedRanges, unfoldEffect } from '@codemirror/language';
import { getFoldRange } from '../fold/foldSemantics';
import { pastedBlockSelection } from '../semantic-block-selection/semanticPasteSelection';
import { semanticBlockSelection } from '../semantic-block-selection/semanticBlockSelection';
import { inSemanticBlockMode, setSemanticBlockMode } from '../semantic-block-selection/semanticBlockMode';
import { semanticBlockSpan, selectedSemanticBlocks } from '../semantic-block-selection/semanticBlockRanges';
import { planLogicalBlockSequence } from '../block-ownership/logicalBlockSequence';

const views: EditorView[] = [];
afterEach(() => { for (const view of views.splice(0)) view.destroy(); });
function mount(admit = true) {
  const view = new EditorView({
    parent: document.body,
    state: EditorState.create({ doc: 'Before after', selection: { anchor: 0, head: 6 },
      extensions: [markdownLanguageExtension(), history()] }),
    dispatchTransactions(trs, current) { if (admit || !trs.some(tr => tr.docChanged)) current.update(trs); },
  });
  views.push(view);
  return view;
}

describe('root clipboard transaction admission', () => {
  it('replaces exactly the selected text through one filtered history event', () => {
    const view = mount();
    expect(insertRichMarkdown(view, [{ kind: 'markdown', text: '**New**' }])).toBe(true);
    expect(view.state.doc.toString()).toBe('**New** after');
    expect(undoDepth(view.state)).toBe(1);
    expect(undo(view)).toBe(true);
    expect(view.state.doc.toString()).toBe('Before after');
  });
  it('returns refusal without changing source, selection or history when the host denies the edit', () => {
    const view = mount(false);
    const before = view.state;
    expect(insertRichMarkdown(view, [{ kind: 'markdown', text: '**New**' }])).toBe(false);
    expect(view.state).toBe(before);
    expect(undoDepth(view.state)).toBe(0);
  });
  it('does not dispatch stale plans or plans stripped of history intent', () => {
    const view = mount();
    const tr = planRootPaste(view.state, { at: { from: 0, to: 6 }, insert: 'New', block: false })!;
    view.dispatch({ selection: { anchor: 1 } });
    expect(dispatchClipboardTransaction(view, tr)).toBe(false);
    const state = EditorState.create({ doc: 'Before', extensions: [
      EditorState.transactionFilter.of(tr => tr.docChanged ? [tr, { annotations: Transaction.addToHistory.of(false), sequential: true }] : tr),
    ] });
    expect(planRootPaste(state, { at: { from: 0, to: 6 }, insert: 'New', block: false })).toBeNull();
  });
});

describe('single-run root semantic payload proof', () => {
  function selectedRoot(doc: string) {
    const initial = EditorState.create({ doc, extensions: [markdownLanguageExtension(), history(),
      orderedListStructuralNormalization(), structuralBlockNormalization(), semanticBlockSelection()] });
    expect(ensureSyntaxTree(initial, initial.doc.length, 1000)).not.toBeNull();
    const selection = semanticBlockSpan(initial, 0, 0)!;
    const state = initial.update({ selection, effects: setSemanticBlockMode.of(true) }).state;
    expect(inSemanticBlockMode(state)).toBe(true);
    return state;
  }

  it.each([
    ['New', 'New\n\nAfter'],
    ['# New', '# New\n\nAfter'],
    ['  # New', '# New\n\nAfter'],
    ['First\nSecond', 'First\nSecond\n\nAfter'],
  ])('retains the actual incoming root source after approved normalization: %s', (insert, expected) => {
    const old = selectedRoot('Before\n\nAfter');
    const tr = planRootPaste(old, { at: old.selection.main, insert, block: false });
    expect(tr?.newDoc.toString()).toBe(expected);
    expect(inSemanticBlockMode(tr!.state)).toBe(true);
    expect(undoDepth(tr!.state)).toBe(1);
    const view = new EditorView({ parent: document.body, state: old });
    views.push(view);
    view.dispatch(tr!);
    expect(undo(view)).toBe(true);
    expect(view.state.doc.toString()).toBe(old.doc.toString());
    expect(view.state.selection.eq(old.selection)).toBe(true);
    expect(redo(view)).toBe(true);
    expect(view.state.doc.toString()).toBe(expected);
  });

  it('refuses a filter rewrite confined to the replacement even when every neighbour survives', () => {
    const old = selectedRoot('Before\n\nAfter').update({
      effects: StateEffect.appendConfig.of(EditorState.transactionFilter.of(tr =>
        tr.isUserEvent('input.paste') ? [tr, {
          changes: { from: 0, to: 'New'.length, insert: 'Changed' }, sequential: true,
        }] : tr)),
    }).state;
    expect(planRootPaste(old, { at: old.selection.main, insert: 'New', block: false })).toBeNull();
    expect(old.doc.toString()).toBe('Before\n\nAfter');
    expect(inSemanticBlockMode(old)).toBe(true);
    expect(undoDepth(old)).toBe(0);
  });
});

describe('empty formatted root paste', () => {
  function state(doc: string, at = doc.length) {
    const initial = EditorState.create({ doc, selection: { anchor: at },
      extensions: [markdownLanguageExtension(), history(), orderedListStructuralNormalization(),
        structuralBlockNormalization()] });
    expect(ensureSyntaxTree(initial, initial.doc.length, 1000)).not.toBeNull();
    return initial;
  }
  it.each([
    ['- ', '- Apple', '- Apple'],
    ['1. ', '1. Apple', '1. Apple'],
    ['- [ ] ', '- [x] Task', '- [x] Task'],
    ['> ', '> Quote', '> Quote'],
    ['## ', '## Heading', '## Heading'],
    ['- ', '## Heading', '## Heading'],
    ['- ', '- Apple\n- Orange', '- Apple\n- Orange'],
  ])('replaces only the empty parsed owner: %s', (doc, payload, expected) => {
    const old = state(doc);
    const tr = planEmptyFormattedPaste(old, old.selection.main, payload);
    expect(tr?.newDoc.toString()).toBe(expected);
    expect(undoDepth(tr!.state)).toBe(1);
  });
  it('keeps independently owned neighbours in place', () => {
    const doc = '# Before\n- \n# After';
    const old = state(doc, doc.indexOf('- ') + 2);
    const tr = planEmptyFormattedPaste(old, old.selection.main, '- Apple');
    expect(tr?.newDoc.toString()).toBe('# Before\n- Apple\n# After');
  });
  it.each(['- Existing', '- 🍎 ', '🍎 ', '- \n    - Child', '    - Literal', '>> '])(
    'does not treat nonempty, inherited, literal or multiply marked source as an empty root: %s', doc => {
      const old = state(doc, doc.indexOf('\n') >= 0 ? doc.indexOf('\n') : doc.length);
      expect(planEmptyFormattedPaste(old, old.selection.main, '- Apple')).toBeUndefined();
    });
  it.each([
    ['- Parent\n    - \n    - Second\n- Outside', '- Apple',
      '- Parent\n    - Apple\n    - Second\n- Outside'],
    ['- Parent\n    - ', '- Apple\n    - Child\n- Orange',
      '- Parent\n    - Apple\n        - Child\n    - Orange'],
    ['- Parent\n  - ', '- Apple\n  - Child',
      '- Parent\n  - Apple\n    - Child'],
  ])('adapts incoming list source to the actual empty nested destination: %s', (doc, payload, expected) => {
    const at = doc.indexOf('- ', doc.indexOf('\n')) + 2;
    const old = state(doc, at);
    const tr = planEmptyFormattedPaste(old, old.selection.main, payload);
    expect(tr?.newDoc.toString()).toBe(expected);
    expect(undoDepth(tr!.state)).toBe(1);
    expect(tr!.newSelection.main.empty).toBe(true);
    const view = new EditorView({ parent: document.body, state: old });
    views.push(view);
    view.dispatch(tr!);
    expect(undo(view)).toBe(true);
    expect(view.state.doc.toString()).toBe(doc);
    expect(view.state.selection.eq(old.selection)).toBe(true);
    expect(redo(view)).toBe(true);
    expect(view.state.doc.toString()).toBe(expected);
  });
  it('refuses a nested replacement if a filtered edit changes an unrelated sibling', () => {
    const doc = '- Parent\n    - \n    - Second';
    const old = state(doc, doc.indexOf('- ', doc.indexOf('\n')) + 2).update({
      effects: StateEffect.appendConfig.of(EditorState.transactionFilter.of(tr =>
        tr.isUserEvent('input.paste') ? [tr, { changes: { from: tr.newDoc.length, insert: '!' }, sequential: true }] : tr)),
    }).state;
    expect(planEmptyFormattedPaste(old, old.selection.main, '- Apple')).toBeNull();
    expect(old.doc.toString()).toBe(doc);
    expect(undoDepth(old)).toBe(0);
  });
  it('refuses ambiguous literal-code roots and misaligned literal tabs in nested transport', () => {
    const old = state('- Parent\n  - ');
    expect(planEmptyFormattedPaste(old, old.selection.main, '- Apple\n\n# Heading\n\n    literal')).toBeNull();
    expect(planEmptyFormattedPaste(old, old.selection.main, '- Apple\n\t- Child')).toBeNull();
  });
  it('keeps inline text with the native paste owner', () => {
    const old = state('- ');
    expect(planEmptyFormattedPaste(old, old.selection.main, 'Apple')).toBeUndefined();
  });
  it('uses the installed plain-text route and restores the empty marker through one undo', () => {
    const initial = state('- ');
    const view = new EditorView({ parent: document.body, state: initial });
    views.push(view);
    view.dispatch({ effects: StateEffect.appendConfig.of([pasteRouting(() => undefined), externalPasteNormalization()]) });
    view.focus();
    const event = new Event('paste', { bubbles: true, cancelable: true });
    Object.defineProperty(event, 'clipboardData', { value: {
      types: ['text/plain'], files: [], items: [],
      getData: (type: string) => type === 'text/plain' ? '- Apple' : '',
    } });
    view.contentDOM.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(true);
    expect(view.state.doc.toString()).toBe('- Apple');
    expect(undoDepth(view.state)).toBe(1);
    expect(undo(view)).toBe(true);
    expect(view.state.doc.toString()).toBe('- ');
  });
});

describe('structural paste into ordinary root prose', () => {
  function state(doc: string, from: number, to = from) {
    return EditorState.create({ doc, selection: { anchor: from, head: to },
      extensions: [markdownLanguageExtension(), history(), orderedListStructuralNormalization(),
        structuralBlockNormalization()] });
  }
  it.each([
    ['First Second', 6, 6, '- Apple\n- Orange', 'First \n- Apple\n- Orange\nSecond'],
    ['First Second', 6, 6, '# Heading', 'First \n# Heading\nSecond'],
    ['First Second', 0, 0, '# Heading', '# Heading\nFirst Second'],
    ['First Second', 12, 12, '# Heading', 'First Second\n# Heading'],
    ['First Second', 6, 6, '\n- Apple', 'First \n\n- Apple\nSecond'],
    ['First OLD Second', 6, 10, '- Apple', 'First \n- Apple\nSecond'],
    ['one\ntwo', 3, 3, '- Apple', 'one\n- Apple\ntwo'],
    ['one\n\ntwo', 3, 3, '# Heading', 'one\n# Heading\n\ntwo'],
  ] as const)('preserves both fragments and surrounding source with minimal gaps: %s', (doc, from, to, payload, expected) => {
    const old = state(doc, from, to);
    const tr = planTextStructuralPaste(old, old.selection.main, payload);
    expect(tr?.newDoc.toString()).toBe(expected);
    expect(undoDepth(tr!.state)).toBe(1);
    const view = new EditorView({ parent: document.body, state: old });
    views.push(view);
    view.dispatch(tr!);
    expect(undo(view)).toBe(true);
    expect(view.state.doc.toString()).toBe(doc);
    expect(view.state.selection.eq(old.selection)).toBe(true);
    expect(redo(view)).toBe(true);
    expect(view.state.doc.toString()).toBe(expected);
  });
  it('does not claim inline text or literal code and refuses a split inside existing inline markup', () => {
    const ordinary = state('First Second', 6);
    expect(planTextStructuralPaste(ordinary, ordinary.selection.main, '**Inline**')).toBeUndefined();
    const literal = state('```\ncode\n```', 6);
    expect(planTextStructuralPaste(literal, literal.selection.main, '# Heading')).toBeUndefined();
    const protectedText = state('First **Second**', 10);
    expect(planTextStructuralPaste(protectedText, protectedText.selection.main, '- Apple')).toBeNull();
  });
  it('uses the same root planner for rich Markdown', () => {
    const old = state('First Second', 6);
    const view = new EditorView({ parent: document.body, state: old });
    views.push(view);
    expect(insertRichMarkdown(view, [{ kind: 'markdown', text: '- Apple' }])).toBe(true);
    expect(view.state.doc.toString()).toBe('First \n- Apple\nSecond');
  });
  it('uses the admitted native text route for structural source', () => {
    const old = state('First Second', 6);
    const view = new EditorView({ parent: document.body, state: old });
    views.push(view);
    view.dispatch({ effects: StateEffect.appendConfig.of([pasteRouting(() => undefined), externalPasteNormalization()]) });
    view.focus();
    const event = new Event('paste', { bubbles: true, cancelable: true });
    Object.defineProperty(event, 'clipboardData', { value: {
      types: ['text/plain'], files: [], items: [],
      getData: (type: string) => type === 'text/plain' ? '- Apple' : '',
    } });
    view.contentDOM.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(true);
    expect(view.state.doc.toString()).toBe('First \n- Apple\nSecond');
  });
});

describe('nested replacement source admission', () => {
  function plan(doc: string, insert: string, first: number, last = first) {
    const state = EditorState.create({ doc, extensions: [markdownLanguageExtension()] });
    expect(ensureSyntaxTree(state, state.doc.length, 1000)).not.toBeNull();
    const selection = semanticBlockSpan(state, state.doc.line(first).from, state.doc.line(last).from, 'hierarchical');
    expect(selection).not.toBeNull();
    const members = selectedSemanticBlocks(state, selection!, 'hierarchical');
    const payload = createMarkdownProofState(state, state.changes({ from: 0, to: state.doc.length, insert }));
    expect(payload).not.toBeNull();
    return planNestedPasteSource(state, selection!.main, members!, payload!);
  }
  it('replaces a whole child subtree and keeps its unselected sibling and ancestor', () => {
    const candidate = plan('- Parent\n    - Old\n        - Old child\n    - Sibling\n- Outside',
      '- First\n    - Grandchild\n- Second', 2);
    expect(candidate?.expectedDoc.toString()).toBe('- Parent\n    - First\n        - Grandchild\n    - Second\n    - Sibling\n- Outside');
    expect(candidate && candidate.expectedDoc.sliceString(candidate.selection.main.from, candidate.selection.main.to))
      .toBe('    - First\n        - Grandchild\n    - Second');
  });
  it('renumbers the actual destination run without moving a pasted grandchild', () => {
    const candidate = plan('- Parent\n    1. Old\n    2. Sibling\n- Outside',
      '1. First\n    - Grandchild\n2. Second', 2);
    const expected = '- Parent\n    1. First\n        - Grandchild\n    2. Second\n    3. Sibling\n- Outside';
    expect(candidate?.expectedDoc.toString()).toBe(expected);
    expect(candidate && candidate.expectedDoc.sliceString(candidate.selection.main.from, candidate.selection.main.to))
      .toBe('    1. First\n        - Grandchild\n    2. Second');
  });

  it('replaces a contiguous run of sibling subtrees without flattening their parent', () => {
    const candidate = plan('- Parent\n    - Old\n    - Second\n    - Sibling\n- Outside', '- New', 2, 3);
    expect(candidate?.expectedDoc.toString()).toBe('- Parent\n    - New\n    - Sibling\n- Outside');
  });
  it('composes an earlier sibling removal with the one last nested replacement', () => {
    const doc = '- Parent\n    - First\n    - Keep\n    - Last\n    - Outside';
    const state = EditorState.create({ doc, extensions: [markdownLanguageExtension(), EditorState.allowMultipleSelections.of(true)] });
    expect(ensureSyntaxTree(state, state.doc.length, 1000)).not.toBeNull();
    const first = semanticBlockSpan(state, state.doc.line(2).from, state.doc.line(2).from, 'hierarchical')!;
    const last = semanticBlockSpan(state, state.doc.line(4).from, state.doc.line(4).from, 'hierarchical')!;
    const selection = EditorSelection.create([first.main, last.main], 0);
    const members = selectedSemanticBlocks(state, selection, 'hierarchical')!;
    const removal = planLogicalBlockSequence(state, [], [members[0]!])?.change;
    expect(removal).not.toBeNull();
    const payload = createMarkdownProofState(state, state.changes({ from: 0, to: state.doc.length, insert: '- New' }))!;
    const candidate = planNestedPasteSource(state, last.main, members, payload, [removal!]);
    expect(candidate?.expectedDoc.toString()).toBe('- Parent\n    - Keep\n    - New\n    - Outside');
    expect(planNestedPasteSource(state, last.main, members, payload)).toBeNull();
  });
  it('uses the final root destination without carrying an earlier child indentation', () => {
    const doc = '- Parent\n    - Old\n# Keep\n# Last\n# Outside';
    const state = EditorState.create({ doc, extensions: [markdownLanguageExtension(), EditorState.allowMultipleSelections.of(true)] });
    expect(ensureSyntaxTree(state, state.doc.length, 1000)).not.toBeNull();
    const child = semanticBlockSpan(state, state.doc.line(2).from, state.doc.line(2).from, 'hierarchical')!;
    const last = semanticBlockSpan(state, state.doc.line(4).from, state.doc.line(4).from, 'hierarchical')!;
    const selection = EditorSelection.create([child.main, last.main], 0);
    const members = selectedSemanticBlocks(state, selection, 'hierarchical')!;
    const earlier = planLogicalBlockSequence(state, [], [members[0]!])?.change;
    expect(earlier).not.toBeNull();
    const insert = '# New';
    const payload = createMarkdownProofState(state, state.changes({ from: 0, to: state.doc.length, insert }))!;
    const candidate = planNestedPasteSource(state, last.main, members, payload, [earlier!]);
    expect(candidate?.expectedDoc.toString()).toBe('- Parent\n# Keep\n# New\n# Outside');
    expect(candidate?.insert).toBe(insert);
    expect(candidate && candidate.expectedDoc.sliceString(candidate.selection.main.from, candidate.selection.main.to)).toBe(insert);
    // A removed descendant cannot be omitted from the same atomic plan.
    expect(planNestedPasteSource(state, last.main, members, payload)).toBeNull();
  });

  it('restores only the inherited parent column for a complete standalone fence', () => {
    const doc = '- Parent\n\n    ~~~js\n    old\n    ~~~\n\n    - Sibling\n- Outside';
    const payload = '  ~~~js\n    const a = 1;\n  ~~~';
    const candidate = plan(doc, payload, 3);
    expect(candidate?.expectedDoc.toString()).toBe('- Parent\n\n    ~~~js\n      const a = 1;\n    ~~~\n\n    - Sibling\n- Outside');
    expect(candidate?.insert).toBe('    ~~~js\n      const a = 1;\n    ~~~');
    expect(plan(doc, '~~~js\nopen', 3)).toBeNull();
  });

  it('refuses unsupported incoming root code and an ambiguous mixed parent destination', () => {
    expect(plan('- Parent\n    - Old\n- Outside', '- New\n\n# Heading\n\n    literal', 2)).toBeNull();
    expect(plan('- Parent\n    - Old\n- Outside', '- New', 2, 3)).toBeNull();
  });
});


describe('whole-fold paste through the existing writer', () => {
  function folded(doc: string, lines: readonly number[], targets: readonly number[]) {
    let state = EditorState.create({ doc, extensions: [markdownLanguageExtension(), history(), codeFolding(),
      EditorState.allowMultipleSelections.of(true), orderedListStructuralNormalization(), structuralBlockNormalization(),
      semanticBlockSelection()] });
    expect(ensureSyntaxTree(state, state.doc.length, 1000)).not.toBeNull();
    for (const line of lines) {
      const fold = getFoldRange(state, state.doc.line(line));
      expect(fold).not.toBeNull();
      state = state.update({ effects: foldEffect.of(fold!) }).state;
    }
    const ranges = targets.map(n => {
      const from = state.doc.line(n).from;
      const selection = semanticBlockSpan(state, from, from);
      expect(selection).not.toBeNull();
      return selection!.main;
    });
    const active = state.update({ selection: EditorSelection.create(ranges, 0), effects: setSemanticBlockMode.of(true) }).state;
    expect(inSemanticBlockMode(active)).toBe(true);
    return active;
  }

  it('replaces one complete folded section with source and leaves unrelated collapse intact', () => {
    const doc = '# Keep\nHidden\n# Old\nBody\n# Next\nVisible';
    const old = folded(doc, [1, 3], [3]);
    const tr = planRootPaste(old, { at: old.selection.main, insert: '# New\nText', block: false });
    expect(tr?.newDoc.toString()).toBe('# Keep\nHidden\n# New\nText\n# Next\nVisible');
    expect(foldedRanges(tr!.state).size).toBe(1);
    const inserted = pastedBlockSelection(tr!, 'root');
    expect(inserted && tr!.state.sliceDoc(inserted.main.from, inserted.main.to)).toBe('# New\nText');
    expect(undoDepth(tr!.state)).toBe(1);
    const view = new EditorView({ parent: document.body, state: old });
    views.push(view);
    view.dispatch(tr!);
    expect(undo(view)).toBe(true);
    expect(view.state.doc.toString()).toBe(doc);
    expect(redo(view)).toBe(true);
    expect(view.state.doc.toString()).toBe(tr!.newDoc.toString());
  });

  it('inserts once at the last selected folded run, not the main range', () => {
    const old = folded('# A\nA body\n# Keep\nKeep body\n# B\nB body\n# Next', [1, 3, 5], [1, 5]);
    const tr = planRootPaste(old, { at: old.selection.main, insert: '# New\nText', block: false });
    expect(tr?.newDoc.toString()).toBe('# Keep\nKeep body\n# New\nText\n# Next');
    expect(foldedRanges(tr!.state).size).toBe(1);
    const inserted = pastedBlockSelection(tr!, 'root');
    expect(inserted && tr!.state.sliceDoc(inserted.main.from, inserted.main.to)).toBe('# New\nText');
    expect(undoDepth(tr!.state)).toBe(1);
  });

  it('replaces a nested collapsed fence with standalone Markdown without importing collapse', () => {
    const doc = '- Parent\n\n    ~~~js\n    old\n    ~~~\n\n    - Sibling\n- Outside';
    const old = folded(doc, [3], [3]);
    const insert = '  ~~~js\n    literal\n  ~~~';
    const tr = planRootPaste(old, { at: old.selection.main, insert, block: false });
    const expected = '- Parent\n\n    ~~~js\n      literal\n    ~~~\n\n    - Sibling\n- Outside';
    expect(tr?.newDoc.toString()).toBe(expected);
    expect(foldedRanges(tr!.state).size).toBe(0);
    expect(inSemanticBlockMode(tr!.state)).toBe(true);
    expect(selectedSemanticBlocks(tr!.state)?.map(unit => tr!.state.sliceDoc(unit.from, unit.to))).toEqual([
      '    ~~~js\n      literal\n    ~~~',
    ]);
    expect(undoDepth(tr!.state)).toBe(1);
  });

  it('replaces an earlier child and the last folded root once, retaining an intervening native fold', () => {
    const old = folded('- Parent\n    - Old\n# Keep\nHidden\n# Old\nBody\n# Outside', [3, 5], [2, 5]);
    const tr = planRootPaste(old, { at: old.selection.main, insert: '# New\nText', block: false });
    expect(tr?.newDoc.toString()).toBe('- Parent\n# Keep\nHidden\n# New\nText\n# Outside');
    expect(foldedRanges(tr!.state).size).toBe(1);
    expect(inSemanticBlockMode(tr!.state)).toBe(true);
    expect(tr!.state.sliceDoc(tr!.newSelection.main.from, tr!.newSelection.main.to)).toBe('# New\nText');
    expect(undoDepth(tr!.state)).toBe(1);
  });

  it('refuses partial or hostile replacement, including an unrelated fold cleared by a filter', () => {
    const doc = '# Keep\nHidden\n# Old\nBody\n# Next\nVisible';
    const old = folded(doc, [1, 3], [3]);
    const partial = old.update({ selection: EditorSelection.single(old.doc.line(3).from, old.doc.line(3).to),
      effects: setSemanticBlockMode.of(true) }).state;
    expect(inSemanticBlockMode(partial)).toBe(false);
    // A partial ordinary selection cannot request a folded semantic replacement.
    expect(selectedSemanticBlocks(partial)).toBeNull();
    const hidden = old.doc.line(4);
    // Bypass only the selection filter to exercise the writer's
    // independent refusal of a native hidden-source replacement.
    const native = old.update({ selection: EditorSelection.single(hidden.from + 1, old.doc.line(3).from),
      effects: setSemanticBlockMode.of(false), filter: false }).state;
    expect(foldedRanges(native).size).toBe(foldedRanges(old).size);
    expect(planRootPaste(native, { at: native.selection.main, insert: 'No', block: false })).toBeNull();
    const keep = getFoldRange(old, old.doc.line(1))!;
    const hostile = old.update({ effects: StateEffect.appendConfig.of(EditorState.transactionFilter.of(tr =>
      tr.isUserEvent('input.paste') ? [tr, { effects: unfoldEffect.of(keep), sequential: true }] : tr)) }).state;
    expect(planRootPaste(hostile, { at: hostile.selection.main, insert: '# New\nText', block: false })).toBeNull();
    expect(hostile.doc.toString()).toBe(doc);
    expect(foldedRanges(hostile).size).toBe(2);
    expect(undoDepth(hostile)).toBe(0);
  });
});
