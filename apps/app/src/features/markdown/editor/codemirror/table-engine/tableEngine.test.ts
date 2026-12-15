import { describe, expect, it } from 'vitest';
import { parser } from '@lezer/markdown';
import { history, redo, undo, undoDepth } from '@codemirror/commands';
import { Annotation, EditorState, Transaction } from '@codemirror/state';
import { markdownGrammarExtensions } from '@core/vault/ingest/grammar/markdownGrammarExtensions';
import { readTable, TableEngineError, validateModel } from './tableModel';
import { applyTableCommand, planTableEdit, type TableCommand } from './tableCommands';
import { tableRootSelectionSnap } from '../table/tableRootSelectionSnap';
import { markdownLanguageExtension } from '../markdownLanguage';
import { validatedRootEdit, createTableTransaction } from './tableTransaction';

const configured = parser.configure(markdownGrammarExtensions);
const parse = (source: string) => configured.parse(source);
const before = 'Before\n\n';
const after = '\n\nAfter';
const table = '| A | B |\n| --- | :---: |\n| one | two |';
const doc = before + table + after;
const start = before.length;

describe('table engine model and structural commands', () => {
  it.each(['--- | ---', '--- | :--- | ---', '| --- | --- |'])(
    'gives GFM delimiter rows precedence over Clutter labelled dividers: %s',
    (delimiter) => {
      const header = delimiter === '--- | :--- | ---' ? 'A | B | C' : 'A | B';
      const text = header + '\n' + delimiter;
      const snapshot = readTable(text, 0, parse);
      expect(snapshot.model.header).toEqual(header.split(' | '));
      expect(snapshot.source).toBe(text);
      expect(parse(text).toString()).not.toContain('LabeledHorizontalRule');
    }
  );

  it('still recognises an ordinary labelled divider after a paragraph', () => {
    expect(parse('Paragraph\n--- Chapter 1 ---').toString()).toContain('LabeledHorizontalRule');
  });

  it('derives one model and range map from the shared parser', () => {
    const snapshot = readTable(doc, start, parse);
    expect(snapshot.model).toEqual({ header: ['A', 'B'], rows: [['one', 'two']], alignments: ['none', 'center'] });
    const cell = snapshot.cells[1]![1]!;
    expect(doc.slice(cell.from, cell.to)).toBe('two');
    expect(snapshot.source).toBe(table);
  });

  it('preserves optional outer pipes, missing cell source and escaped Markdown on read', () => {
    const text = String.raw`A \| B | C` + '\n--- | ---\nonly |';
    // The existing Clutter grammar recognises the optional outer pipes.
    const snapshot = readTable(text, 0, parse);
    expect(snapshot.model.header).toEqual(['A \\| B', 'C']);
    expect(snapshot.model.rows).toEqual([['only', '']]);
    expect(snapshot.cells[1]![1]).toBeNull();
    expect(snapshot.source).toBe(text);
  });

  it('keeps column alignment during structural edits', () => {
    const input = table;
    const moved = planTableEdit(input, 0, { kind: 'moveColumn', from: 0, to: 1 }, parse)!;
    expect(moved.after.model.header).toEqual(['B', 'A']);
    expect(moved.after.model.alignments).toEqual(['center', 'none']);
    expect(moved.expectedDocument).not.toContain('table-col-widths');
    const duplicate = planTableEdit(moved.expectedDocument, 0, { kind: 'duplicateColumn', index: 0 }, parse)!;
    expect(duplicate.after.model.alignments).toEqual(['center', 'center', 'none']);
    const deleted = planTableEdit(duplicate.expectedDocument, 0, { kind: 'deleteColumn', index: 1 }, parse)!;
    expect(deleted.expectedDocument).toBe(moved.expectedDocument);
  });

  it('materialises absent cells without applying explicit source alignment', () => {
    const source = '| A | B |\n| --- | --- |\n| one |';
    const materialized = planTableEdit(source, 0, { kind: 'materialize' }, parse)!;
    expect(materialized.expectedDocument).toBe('| A | B |\n| --- | --- |\n| one |  |');
    expect(materialized.after.model).toEqual(materialized.before.model);
    expect(materialized.after.cells[1]![1]).not.toBeNull();
    expect(planTableEdit(materialized.expectedDocument, 0, { kind: 'materialize' }, parse)).toBeNull();
    const formatted = planTableEdit(source, 0, { kind: 'format' }, parse)!;
    expect(formatted.expectedDocument).not.toBe(materialized.expectedDocument);
  });
  it('formats source columns, preserving alignment and Markdown', () => {
    const source = '|A|B|\n|---|:---:|\n|longer|**x**|';
    const result = planTableEdit(source, 0, { kind: 'format' }, parse)!;
    expect(result.expectedDocument).toBe('| A      | B     |\n| ------ | :---: |\n| longer | **x** |');
    expect(result.after.model).toEqual(result.before.model);
    expect(planTableEdit(result.expectedDocument, 0, { kind: 'format' }, parse)).toBeNull();
  });
  it('grows every row and alignment array together on paste', () => {
    const input = before + table + after;
    const edit = planTableEdit(input, start, { kind: 'paste', row: 1, col: 1, grid: [['x', 'y'], ['z', 'w']] }, parse)!;
    expect(edit.after.model.header).toEqual(['A', 'B', '']);
    expect(edit.after.model.rows).toEqual([['one', 'x', 'y'], ['', 'z', 'w']]);
    expect(edit.after.model.alignments).toEqual(['none', 'center', 'none']);
    expect(edit.expectedDocument).not.toContain('table-col-widths');
    expect(edit.expectedDocument.startsWith(before)).toBe(true);
    expect(edit.expectedDocument.endsWith(after)).toBe(true);
  });

  it('rejects a raw pipe that would create an unintended new column', () => {
    expect(() => planTableEdit(doc, start, { kind: 'setCell', row: 1, col: 0, markdown: 'a|b' }, parse)).toThrow(TableEngineError);
    expect(planTableEdit(doc, start, { kind: 'setCell', row: 1, col: 0, markdown: 'a\\|b' }, parse)!.after.model.rows[0]![0]).toBe('a\\|b');
  });

  it('rejects multiline cells before committing', () => {
    expect(() => planTableEdit(doc, start, { kind: 'setCell', row: 1, col: 0, markdown: 'a\nb' }, parse)).toThrow(TableEngineError);

  });

  it('projects every overflow cell and pads only the derived model on read', () => {
    const original = '| A | B |\n| --- | :---: |\n| x | y | z |\n| q |';
    const snapshot = readTable(original, 0, parse);
    expect(snapshot.source).toBe(original);
    expect(snapshot.model).toEqual({
      header: ['A', 'B', ''], rows: [['x', 'y', 'z'], ['q', '', '']],
      alignments: ['none', 'center', 'none'],
    });
    expect(snapshot.cells[0]![2]).toBeNull();
    expect(snapshot.cells[2]![2]).toBeNull();
    const extra = snapshot.cells[1]![2]!;
    expect(original.slice(extra.from, extra.to)).toBe('z');
  });

  it('materialises overflow columns with no dropped content and exact undo/redo', () => {
    const original = '| A | B |\n| --- | --- |\n| x | y | z |';
    const input = before + original + after;
    const target = makeHistory(input);
    const transaction = createTableTransaction(target.state, start, { kind: 'materialize' }, parse)!;
    target.dispatch(transaction);
    const materialized = before + '| A | B |  |\n| --- | --- | --- |\n| x | y | z |' + after;
    expect(target.state.doc.toString()).toBe(materialized);
    expect(undoDepth(target.state)).toBe(1);
    expect(undo(target)).toBe(true);
    expect(target.state.doc.toString()).toBe(input);
    expect(redo(target)).toBe(true);
    expect(target.state.doc.toString()).toBe(materialized);
  });

  it('does not normalise the document for a semantic no-op', () => {
    expect(planTableEdit(doc, start, { kind: 'setCell', row: 0, col: 0, markdown: 'A' }, parse)).toBeNull();
    expect(planTableEdit(doc, start, { kind: 'moveColumn', from: 0, to: 0 }, parse)).toBeNull();
  });
});

function makeHistory(source: string) {
  let state = EditorState.create({ doc: source, extensions: [history({ minDepth: 1000 })], selection: { anchor: source.length } });
  const target = {
    get state() { return state; },
    dispatch(tr: Transaction) { state = tr.state; },
  };
  return target;
}

describe('table engine root history', () => {
  it('deletes only the addressed table in a single reversible edit', () => {
    const original = table;
    const prefix = doc + '\n\n';
    const suffix = '\n\n{unrelated="attribute"}';
    const target = makeHistory(prefix + original + suffix);
    target.dispatch(createTableTransaction(target.state, prefix.length, { kind: 'deleteTable' }, parse)!);
    expect(target.state.doc.toString()).toBe(prefix + suffix);
    expect(target.state.selection.main.head).toBe(prefix.length);
    expect(undoDepth(target.state)).toBe(1);
    expect(undo(target)).toBe(true);
    expect(target.state.doc.toString()).toBe(prefix + original + suffix);
    expect(redo(target)).toBe(true);
    expect(target.state.doc.toString()).toBe(prefix + suffix);
  });

  it('retains root history identity when the production caret filter corrects a validated edit', () => {
    let state = EditorState.create({ doc, extensions: [markdownLanguageExtension(), tableRootSelectionSnap(), history()] });
    const target = { get state() { return state; }, dispatch(tr: Transaction) { state = tr.state; } };
    const expected = doc.replace('one', 'ONE');
    const at = doc.indexOf('one');
    const tr = validatedRootEdit(state, { from: at, to: at + 3, insert: 'ONE' }, expected,
      'input.table', true, undefined, { selection: { anchor: at + 1 } });
    target.dispatch(tr);
    expect(state.doc.toString()).toBe(expected);
    expect(state.selection.main.head < start || state.selection.main.head >= start + table.length).toBe(true);
    expect(undoDepth(state)).toBe(1);
    expect(undo(target)).toBe(true);
    expect(state.doc.toString()).toBe(doc);
    expect(redo(target)).toBe(true);
    expect(state.doc.toString()).toBe(expected);
  });

  it('preserves caller annotations and history exclusion through caret correction', () => {
    const external = Annotation.define<string>();
    const state = EditorState.create({ doc, extensions: [markdownLanguageExtension(), tableRootSelectionSnap(), history()] });
    const tr = state.update({
      selection: { anchor: start + 2 },
      annotations: [external.of('disk-refresh'), Transaction.addToHistory.of(false)],
    });
    expect(tr.annotation(external)).toBe('disk-refresh');
    expect(tr.annotation(Transaction.addToHistory)).toBe(false);
    expect(undoDepth(tr.state)).toBe(0);
  });

  it('adds 100 rows, undoes each exact source revision, then redoes each', () => {
    const target = makeHistory(doc);
    const snapshots = [doc];
    for (let i = 0; i < 100; i++) {
      const tr = createTableTransaction(target.state, start, { kind: 'insertRow', index: i + 2 }, parse)!;
      target.dispatch(tr);
      snapshots.push(target.state.doc.toString());
    }
    expect(undoDepth(target.state)).toBe(100);
    for (let i = 99; i >= 0; i--) {
      expect(undo(target)).toBe(true);
      expect(target.state.doc.toString()).toBe(snapshots[i]);
      expect(readTable(snapshots[i]!, start, parse).model.rows).toHaveLength(i + 1);
    }
    for (let i = 1; i <= 100; i++) {
      expect(redo(target)).toBe(true);
      expect(target.state.doc.toString()).toBe(snapshots[i]);
    }
  });

  it('round-trips a deterministic mixed command sequence and keeps surrounding Markdown byte-identical', () => {
    const target = makeHistory(doc);
    const snapshots = [doc];
    let seed = 73519;
    const pick = (n: number) => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed % n; };
    for (let i = 0; i < 160; i++) {
      const model = readTable(target.state.doc.toString(), start, parse).model;
      const n = model.header.length;
      const r = model.rows.length + 1;
      const col = pick(n);
      const row = pick(r);
      const choices: TableCommand[] = [
        { kind: 'insertRow', index: 1 + pick(r) },
        { kind: 'insertColumn', index: pick(n + 1) },
        { kind: 'setCell', row, col, markdown: 'value ' + i },
        { kind: 'duplicateColumn', index: col },
        { kind: 'moveColumn', from: col, to: pick(n) },
        { kind: 'moveRow', from: row, to: pick(r) },
        { kind: 'setAlignment', col, alignment: 'right' },
        ...(n > 1 ? [{ kind: 'deleteColumn', index: col } as const] : []),
        ...(r > 1 ? [{ kind: 'deleteRow', index: row } as const] : []),
      ];
      const command = choices[pick(choices.length)]!;
      const expected = applyTableCommand(model, command);
      const tr = createTableTransaction(target.state, start, command, parse);
      if (!tr) continue;
      target.dispatch(tr);
      const source = target.state.doc.toString();
      expect(source.startsWith(before)).toBe(true);
      expect(source.endsWith(after)).toBe(true);
      const actual = readTable(source, start, parse).model;
      validateModel(actual);
      expect(actual).toEqual(expected);
      snapshots.push(source);
    }
    expect(undoDepth(target.state)).toBe(snapshots.length - 1);
    for (let i = snapshots.length - 2; i >= 0; i--) {
      expect(undo(target)).toBe(true);
      expect(target.state.doc.toString()).toBe(snapshots[i]);
    }
    for (let i = 1; i < snapshots.length; i++) {
      expect(redo(target)).toBe(true);
      expect(target.state.doc.toString()).toBe(snapshots[i]);
    }
  });

  it('refuses a filter that changes a validated command', () => {
    const state = EditorState.create({ doc, extensions: [history(), EditorState.transactionFilter.of(() => [])] });
    expect(() => createTableTransaction(state, start, { kind: 'insertRow', index: 2 }, parse)).toThrow(TableEngineError);
    expect(state.doc.toString()).toBe(doc);
  });

  it('never changes a read-only document', () => {
    const state = EditorState.create({ doc, extensions: [EditorState.readOnly.of(true)] });
    expect(createTableTransaction(state, start, { kind: 'insertRow', index: 2 }, parse)).toBeNull();
  });
});

describe('contiguous structural commands', () => {
  const source = '| A | B | C | D |\n| --- | :---: | ---: | :--- |\n| a | b | c | d |\n| e | f | g | h |\n| i | j | k | l |';
  const model = readTable(source, 0, parse).model;
  const apply = (command: TableCommand) => applyTableCommand(model, command);
  it('moves contiguous rows in both directions without reversing the group', () => {
    expect(apply({ kind: 'moveRow', from: 1, to: 2, count: 2 }).rows).toEqual([model.rows[2], model.rows[0], model.rows[1]]);
    expect(apply({ kind: 'moveRow', from: 2, to: 0, count: 2 }).header).toEqual(model.rows[1]);
    expect(apply({ kind: 'moveRow', from: 2, to: 0, count: 2 }).rows).toEqual([model.rows[2], model.header, model.rows[0]]);
  });
  it('moves and duplicates column groups with their alignments', () => {
    const moved = apply({ kind: 'moveColumn', from: 1, to: 2, count: 2 });
    expect(moved.header).toEqual(['A', 'D', 'B', 'C']);
    expect(moved.alignments).toEqual(['none', 'left', 'center', 'right']);
    expect(moved.rows[0]).toEqual(['a', 'd', 'b', 'c']);
    const duplicate = apply({ kind: 'duplicateColumn', index: 1, count: 2 });
    expect(duplicate.header).toEqual(['A', 'B', 'C', 'B', 'C', 'D']);
    expect(duplicate.alignments).toEqual(['none', 'center', 'right', 'center', 'right', 'left']);
    expect(applyTableCommand(duplicate, { kind: 'deleteColumn', index: 3, count: 2 })).toEqual(model);
  });
  it('inserts independent blank rows and columns, and duplicates a group', () => {
    const inserted = apply({ kind: 'insertRow', index: 0, count: 2 });
    expect(inserted.header).toEqual(['', '', '', '']);
    expect(inserted.rows[0]).toEqual(['', '', '', '']);
    expect(inserted.rows[1]).toEqual(model.header);
    expect(inserted.header).not.toBe(inserted.rows[0]);
    const cols = apply({ kind: 'insertColumn', index: 2, count: 2 });
    expect(cols.header).toEqual(['A', 'B', '', '', 'C', 'D']);
    expect(cols.alignments).toEqual(['none', 'center', 'none', 'none', 'right', 'left']);
    const dup = apply({ kind: 'duplicateRow', index: 1, count: 2 });
    expect(dup.rows).toEqual([model.rows[0], model.rows[1], model.rows[0], model.rows[1], model.rows[2]]);
  });
  it('aligns an entire group, promotes surviving header and rejects invalid spans', () => {
    expect(apply({ kind: 'setAlignment', col: 1, alignment: 'left', count: 2 }).alignments).toEqual(['none', 'left', 'left', 'left']);
    expect(apply({ kind: 'deleteRow', index: 0, count: 2 }).header).toEqual(model.rows[1]);
    for (const command of [
      { kind: 'deleteRow', index: 0, count: 4 },
      { kind: 'deleteColumn', index: 0, count: 4 },
      { kind: 'moveRow', from: 1, to: 3, count: 2 },
      { kind: 'duplicateColumn', index: 3, count: 2 },
      { kind: 'insertRow', index: 0, count: 0 },
      { kind: 'setAlignment', col: 0, alignment: 'left', count: 1.5 },
    ] satisfies TableCommand[]) expect(() => apply(command)).toThrow(TableEngineError);
    expect(model.header).toEqual(['A', 'B', 'C', 'D']);
  });
  it('commits a group operation through root history in a single reversible edit', () => {
    const original = before + source + after;
    const target = makeHistory(original);
    target.dispatch(createTableTransaction(target.state, before.length, { kind: 'deleteRow', index: 1, count: 2 }, parse)!);
    const changed = target.state.doc.toString();
    expect(readTable(changed, before.length, parse).model.rows).toEqual([model.rows[2]]);
    expect(changed.startsWith(before)).toBe(true);
    expect(changed.endsWith(after)).toBe(true);
    expect(undoDepth(target.state)).toBe(1);
    expect(undo(target)).toBe(true);
    expect(target.state.doc.toString()).toBe(original);
    expect(redo(target)).toBe(true);
    expect(target.state.doc.toString()).toBe(changed);
  });
});
