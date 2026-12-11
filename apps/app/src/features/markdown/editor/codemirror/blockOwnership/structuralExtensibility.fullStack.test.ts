// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { undo, redo, undoDepth } from '@codemirror/commands';
import { ensureSyntaxTree } from '@codemirror/language';
import { EditorView, runScopeHandlers } from '@codemirror/view';
import type { BlockContext, Line, MarkdownConfig } from '@lezer/markdown';

// Simulate precisely the static declarations a developer would add for
// a new independent block. This mock extends the data, not the partition,
// policy evaluation, mutation planners, transaction filters or renderer.
// There is no runtime extension API or production fixture block.
vi.mock('./structuralBlockPolicy', async importOriginal => {
  const actual = await importOriginal<typeof import('./structuralBlockPolicy')>();
  return {
    ...actual,
    BLOCK_DEFINITIONS: {
      ...actual.BLOCK_DEFINITIONS,
      TestBoundaryBlock: { source: 'root', separator: { before: true, after: true } },
      TestTerminalBlock: { source: 'root', terminalWritingLine: true },
      TestAtomicBlock: { source: 'root', atomic: true },
    },
  };
});

// The real editor's Lezer language receives the same production grammar
// plus one new whole-line parser. Its source is deliberately unambiguous
// and interrupts ordinary paragraphs; the policy is a product boundary
// rule, not necessary to make the synthetic parser recognise the node.
vi.mock('@core/vault/ingest/grammar/markdownGrammarExtensions', async importOriginal => {
  const actual = await importOriginal<typeof import('@core/vault/ingest/grammar/markdownGrammarExtensions')>();
  const parsers = [
    { name: 'TestBoundaryBlock', pattern: /^::fixture:: [^\s].*$/ },
    { name: 'TestTerminalBlock', pattern: /^::terminal:: [^\s].*$/ },
    { name: 'TestAtomicBlock', pattern: /^::atomic:: [^\s].*$/ },
  ];
  const fixture: MarkdownConfig = {
    defineNodes: parsers.map(({ name }) => name),
    parseBlock: parsers.map(({ name, pattern }) => {
      const matches = (line: Line) => pattern.test(line.text.slice(line.pos));
      return {
        name,
        before: 'HorizontalRule',
        parse(cx: BlockContext, line: Line) {
          if (!matches(line)) return false;
          const from = cx.lineStart + line.pos;
          const to = cx.lineStart + line.text.length;
          cx.nextLine();
          cx.addElement(cx.elt(name, from, to));
          return true;
        },
        endLeaf(_cx: BlockContext, line: Line) { return matches(line); },
      };
    }),
  };
  return { ...actual, markdownGrammarFor: (emojiLists: boolean) => [actual.markdownGrammarFor(emojiLists), fixture] };
});

import { buildEditorExtensions, type BuildEditorExtensionsOptions } from '../buildEditorExtensions';
import { createEditorView } from '../createEditorView';
import { planStructuralNormalization } from './structuralNormalization';
import { isAtomicSourceBlockKind, isReplacementBlockKind, sourceBoundaryRoles, requiresTerminalEditableLine } from './sourceBlockPartition';
import { applySemanticSelection, inSemanticBlockMode } from '../semanticBlockSelection/semanticBlockMode';
import { selectionForBlocks, selectedSemanticBlocks } from '../semanticBlockSelection/semanticBlockRanges';
import { runSemanticBlockOperation } from '../semanticBlockSelection/semanticBlockOperations';

const options: Omit<BuildEditorExtensionsOptions, 'readOnly' | 'hostPageId'> = {
  resolveWikiLink: () => undefined, resolveEmbedImage: () => undefined,
  resolveEmbedPdf: () => undefined, onImageClick: () => undefined,
  onOpenImageMenu: () => undefined, onPdfEmbedClick: () => undefined,
  onOpenPdfMenu: () => undefined, resolveImageSrc: () => undefined,
  resolveTag: () => undefined, resolveDate: () => undefined,
};
const views: EditorView[] = [];
afterEach(() => { for (const view of views.splice(0)) view.destroy(); document.body.innerHTML = ''; });
const marker = '::fixture:: Sample';
const compact = 'Before\n' + marker + '\nAfter';
const separated = 'Before\n\n' + marker + '\n\nAfter';

function mount(doc: string) {
  const view = createEditorView({
    doc, parent: document.body,
    extensions: buildEditorExtensions({ ...options, readOnly: false, hostPageId: 'structural-extensibility-test' }),
  });
  views.push(view);
  expect(ensureSyntaxTree(view.state, view.state.doc.length, 1000)).not.toBeNull();
  return view;
}

function roles(view: EditorView) {
  expect(ensureSyntaxTree(view.state, view.state.doc.length, 1000)).not.toBeNull();
  const result = sourceBoundaryRoles(view.state);
  expect(result).not.toBeNull();
  return result!;
}
function expectSource(view: EditorView, source: string, kinds: readonly string[], reserved: number) {
  expect(view.state.doc.toString()).toBe(source);
  expect(roles(view).editable.map(unit => unit.kind)).toEqual(kinds);
  expect(roles(view).structural.size).toBe(reserved);
  expect(view.contentDOM.querySelectorAll('[data-structural-separator]')).toHaveLength(reserved);
}
function selectFixture(view: EditorView) {
  const unit = roles(view).selectable.find(unit => String(unit.kind) === 'TestBoundaryBlock');
  expect(unit).toBeDefined();
  expect(applySemanticSelection(view, selectionForBlocks(view.state, [unit!], unit!))).toBe(true);
}
function applyOpeningPlan(view: EditorView) {
  const repair = planStructuralNormalization(view.state, null);
  view.dispatch({ changes: repair, userEvent: 'input' });
  expect(planStructuralNormalization(view.state, null).empty).toBe(true);
}

describe('new static structural policy through production editor consumers', () => {
  it('normalizes compact imported source and hides both required blanks using the existing renderer', () => {
    const view = mount(compact);
    expect(roles(view).editable.map(unit => unit.kind)).toEqual(['Paragraph', 'TestBoundaryBlock', 'Paragraph']);
    applyOpeningPlan(view);
    expectSource(view, separated, ['Paragraph', 'TestBoundaryBlock', 'Paragraph'], 2);
  });

  it('creates and removes both gaps during a type change in one root history', () => {
    const view = mount('Before\nSample\nAfter');
    const line = view.state.doc.line(2);
    view.dispatch({ changes: { from: line.from, insert: '::fixture:: ' }, userEvent: 'input.type' });
    expectSource(view, separated, ['Paragraph', 'TestBoundaryBlock', 'Paragraph'], 2);
    expect(undoDepth(view.state)).toBe(1);
    expect(undo(view)).toBe(true);
    expectSource(view, 'Before\nSample\nAfter', ['Paragraph', 'Paragraph', 'Paragraph'], 0);
    expect(redo(view)).toBe(true);
    expectSource(view, separated, ['Paragraph', 'TestBoundaryBlock', 'Paragraph'], 2);
    view.dispatch({ changes: { from: view.state.doc.line(3).from, to: view.state.doc.line(3).from + '::fixture:: '.length }, userEvent: 'delete.backward' });
    expectSource(view, 'Before\nSample\nAfter', ['Paragraph', 'Paragraph', 'Paragraph'], 0);
  });

  it('preserves originally editable blank lines through both directions', () => {
    const view = mount('Before\n\nSample\n \t\nAfter');
    view.dispatch({ changes: { from: view.state.doc.line(3).from, insert: '::fixture:: ' }, userEvent: 'input.type' });
    expectSource(view, 'Before\n\n\n' + marker + '\n\n \t\nAfter',
      ['Paragraph', 'BlankLine', 'TestBoundaryBlock', 'BlankLine', 'Paragraph'], 2);
    const at = view.state.doc.line(4).from;
    view.dispatch({ changes: { from: at, to: at + '::fixture:: '.length }, userEvent: 'delete.backward' });
    expectSource(view, 'Before\n\nSample\n \t\nAfter', ['Paragraph', 'BlankLine', 'Paragraph', 'BlankLine', 'Paragraph'], 0);
  });

  it('applies the same policy on a root paste transaction', () => {
    const view = mount('');
    view.dispatch({ changes: { from: 0, insert: compact }, userEvent: 'input.paste' });
    expectSource(view, separated, ['Paragraph', 'TestBoundaryBlock', 'Paragraph'], 2);
  });

  it('inherits move, duplicate and delete without feature-specific commands', () => {
    const view = mount(separated);
    selectFixture(view);
    expect(runSemanticBlockOperation(view, 'moveUp')).toBe(true);
    expectSource(view, marker + '\n\nBefore\nAfter', ['TestBoundaryBlock', 'Paragraph', 'Paragraph'], 1);
    expect(runSemanticBlockOperation(view, 'duplicate')).toBe(true);
    expectSource(view, marker + '\n\n' + marker + '\n\nBefore\nAfter',
      ['TestBoundaryBlock', 'TestBoundaryBlock', 'Paragraph', 'Paragraph'], 2);
    expect(runSemanticBlockOperation(view, 'delete')).toBe(true);
    expectSource(view, marker + '\n\nBefore\nAfter', ['TestBoundaryBlock', 'Paragraph', 'Paragraph'], 1);
  });

  it('does not admit structural blanks as semantic selection members', () => {
    const view = mount(separated);
    const blank = [...roles(view).structural][0]!;
    expect(selectionForBlocks(view.state, [blank], blank)).toBeNull();
    expect(roles(view).selectable.map(unit => unit.kind)).toEqual(['Paragraph', 'TestBoundaryBlock', 'Paragraph']);
  });

  it('inherits terminal writing-line admission without inheriting atomic or replacement eligibility', () => {
    const view = mount('Sample');
    view.dispatch({ changes: { from: 0, insert: '::terminal:: ' }, userEvent: 'input.type' });
    expectSource(view, '::terminal:: Sample\n', ['TestTerminalBlock', 'BlankLine'], 0);
    expect(roles(view).terminal?.from).toBe(view.state.doc.length);
    expect(roles(view).selectable.map(unit => unit.kind)).toEqual(['TestTerminalBlock']);
    expect(requiresTerminalEditableLine('TestTerminalBlock')).toBe(true);
    expect(isAtomicSourceBlockKind('TestTerminalBlock')).toBe(false);
    expect(isReplacementBlockKind('TestTerminalBlock')).toBe(false);
  });

  it('arms a native-text atomic block from its boundary without requiring a replacement widget', () => {
    const atom = '::atomic:: Sample';
    const source = atom + '\nAfter';
    const view = mount(source);
    view.dispatch({ selection: { anchor: atom.length + 1 } });
    view.focus();
    expect(runScopeHandlers(view, new KeyboardEvent('keydown', {
      key: 'Backspace', bubbles: true, cancelable: true,
    }), 'editor')).toBe(true);
    expect(view.state.doc.toString()).toBe(source);
    expect(inSemanticBlockMode(view.state)).toBe(true);
    expect(selectedSemanticBlocks(view.state)?.map(unit => unit.kind)).toEqual(['TestAtomicBlock']);
    expect(isAtomicSourceBlockKind('TestAtomicBlock')).toBe(true);
    expect(isReplacementBlockKind('TestAtomicBlock')).toBe(false);
  });

  it('preserves document edges and literal fenced content', () => {
    const view = mount(marker);
    applyOpeningPlan(view);
    expectSource(view, marker, ['TestBoundaryBlock'], 0);
    const fenced = '~~~md\n' + compact + '\n~~~';
    const literal = mount(fenced);
    applyOpeningPlan(literal);
    expectSource(literal, fenced, ['FencedCode'], 0);
  });
});
