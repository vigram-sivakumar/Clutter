import { readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

/** The root router and engine projection own disjoint paste targets. */
const EDITOR = join(dirname(fileURLToPath(import.meta.url)), '..', '..');

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) {
      return sourceFiles(path);
    }
    return /\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name) ? [path] : [];
  });
}

/** Code only: comments are free to name a handler. */
const strip = (text: string) => text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');

/** A `paste` key of a DOM event handler map: `paste(event…) {` or `paste: …`. */
const PASTE_HANDLER = /\bpaste\s*(?:\(\s*(?:event|e|_event)\b[^)]*\)\s*\{|:\s*(?:\(|function|async))/;

describe('paste handler ownership', () => {
  const files = sourceFiles(EDITOR).map((path) => ({ path: relative(EDITOR, path), code: strip(readFileSync(path, 'utf8')) }));

  it('only pasteRouting.ts registers a paste handler for the clipboard', () => {
    const owners = files.filter((file) => PASTE_HANDLER.test(file.code)).map((file) => file.path);

    expect(owners).toEqual(['codemirror/paste/pasteRouting.ts']);
  });

  it('the root router registers exactly one paste handler and the projection owns cell clipboard events', () => {
    const router = files.find((file) => file.path === 'codemirror/paste/pasteRouting.ts')!;

    expect(router.code.match(new RegExp(PASTE_HANDLER.source, 'g'))).toHaveLength(1);
    const projection = files.find(file => file.path === 'codemirror/table/engine/tableProjection.ts')!.code;
    expect(projection).toContain("root.addEventListener('paste', clipboard, true)");
    expect(router.code).not.toContain('cellPasteRouting');
  });

  it('the editor extensions install the router once, and none of the retired handlers', () => {
    const build = files.find((file) => file.path === 'codemirror/buildEditorExtensions.ts')!.code;

    expect(build.match(/pasteRouting\(/g)).toHaveLength(1);
    for (const retired of ['tableCreatePaste(', 'tablePaste(', 'tableCellPaste(', 'pasteAssets(', 'reportSkippedFiles(', 'ignoreEmptyPaste(']) {
      expect(build).not.toContain(retired);
    }
  });

  it('only the root classifier and cell controller capture editor clipboard data', () => {
    const owners = files.filter(file => /\bcaptureClipboard\(/.test(file.code)).map(file => file.path).sort();
    // The decoder convenience entry is used by tests; event adapters
    // capture once and pass the already captured snapshot.
    expect(owners).toEqual([
      'codemirror/paste/clipboardRepresentations.ts',
      'codemirror/paste/pasteClassification.ts',
      'codemirror/table/engine/tableCellEditor.ts',
    ]);
    const grid = files.find(file => file.path === 'codemirror/table/engine/tableClipboard.ts')!.code;
    expect(grid).not.toMatch(/\b(?:readGrid|readScalarCell|readClipboardGrid|readHtmlGrid|decodeClipboardRepresentations)\b/);
    const root = files.find(file => file.path === 'codemirror/paste/pasteClassification.ts')!.code;
    const cell = files.find(file => file.path === 'codemirror/table/engine/tableCellEditor.ts')!.code;
    expect(root).toContain('chooseDocumentRepresentation(');
    expect(cell).toContain('chooseCellRepresentation(');
  });

  it('shares grid shape and transaction admission without importing another execution strategy', () => {
    const grid = files.find(file => file.path === 'codemirror/paste/clipboardGrid.ts')!.code;
    expect(grid).not.toContain('clipboardTextTables');
    expect(grid).not.toContain('@codemirror/view');
    const output = files.find(file => file.path === 'codemirror/table/engine/tableClipboard.ts')!.code;
    expect(output).toContain('clipboardGrid');
    expect(output).not.toContain('clipboardTextTables');
    const cell = files.find(file => file.path === 'codemirror/table/engine/tableCellEditor.ts')!.code;
    expect(cell).not.toMatch(/from ['"][^'"]*\/paste\/rootPasteTransaction['"]/);
    for (const path of ['codemirror/paste/rootPasteTransaction.ts', 'codemirror/paste/selectedTextCut.ts']) {
      expect(files.find(file => file.path === path)!.code).toMatch(/from ['"][^'"]*clipboardTransaction['"]/);
    }
    // The clipboard facade re-exports the same general mutation admission
    // used directly by the table controller. Neither owns another writer.
    const facade = files.find(file => file.path === 'codemirror/paste/clipboardTransaction.ts')!.code;
    expect(facade).toContain("export { dispatchEditorTransaction as dispatchClipboardTransaction } from '../editorTransactionAdmission'");
    expect(cell).toContain("import { dispatchEditorTransaction } from '../../editorTransactionAdmission'");
    expect(cell).toContain('dispatchEditorTransaction(this.root, tr)');
    for (const path of ['codemirror/paste/rootPasteTransaction.ts', 'codemirror/paste/selectedTextCut.ts']) {
      expect(files.find(file => file.path === path)!.code).toContain('dispatchClipboardTransaction(view, tr)');
    }
  });

  it('keeps pure clipboard decoders independent of CM6 event adapters', () => {
    for (const name of ['clipboardMarkdown', 'clipboardGrid', 'clipboardTextTables', 'clipboardRepresentations', 'htmlToMarkdown', 'clipboardRepresentationPolicy']) {
      const code = files.find(file => file.path === `codemirror/paste/${name}.ts`)!.code;
      expect(code).not.toMatch(/from ['"][^'"]*\/(?:externalPaste|pasteRouting|assetPaste|rootPasteTransaction|selectedTextCut)['"]/);
      expect(code).not.toMatch(/@codemirror\/view/);
    }
  });

  it('keeps clipboard refusal feedback independent of asset resolution', () => {
    const feedback = files.find(file => file.path === 'codemirror/paste/clipboardFeedback.ts')!.code;
    expect(feedback).not.toMatch(/assetPaste|@codemirror\/view/);
    for (const path of ['codemirror/paste/pasteRouting.ts', 'codemirror/table/engine/tableCellEditor.ts']) {
      const code = files.find(file => file.path === path)!.code;
      expect(code).toMatch(/import \{ reportClipboardRejection \} from ['"][^'"]*clipboardFeedback['"]/);
    }
  });

  it('execution strategies consume decoded content, never reread clipboard data', () => {
    for (const path of ['codemirror/table/engine/tableCreatePaste.ts', 'codemirror/paste/assetPaste.ts']) {
      const code = files.find((file) => file.path === path)!.code;

      expect(code).not.toMatch(/readClipboard(?:Table|Grid)\(/);
      expect(code).not.toMatch(/hasRichHtml\(\s*data/);
    }
    const assets = files.find((file) => file.path === 'codemirror/paste/assetPaste.ts')!.code;
    expect(assets).not.toMatch(/\b(?:DataTransfer|SUPPORTED_TYPE|hasRichHtml)\b/);
    expect(assets).not.toMatch(/\.getData\(/);
  });
});
