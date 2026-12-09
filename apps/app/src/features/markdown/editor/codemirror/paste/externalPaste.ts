import type { Extension } from '@codemirror/state';
import { EditorView } from '@codemirror/view';

import { pasteContextAt } from './pasteContext';
import { describeClipboardText, traceClipboard } from '@shared/helpers/clipboardDiagnostics';
import { recoverMultilineMarkdownTable } from './tableMarkdownImport';
import { recognizeTsvAt } from './clipboardTextTables';
import { inSemanticBlockMode } from '../semanticBlockSelection/semanticBlockMode';
import { preservesClipboardText, recordClipboardText } from '@shared/helpers/clipboardProvenance';
import { selectedTextCut } from './selectedTextCut';
import { clipboardLimits, ClipboardResourceError } from '@shared/helpers/clipboardLimits';
import type { EditorState } from '@codemirror/state';

/**
 * Compact formatting for text pasted from outside Clutter.
 *
 * Other apps write one blank line between every block (Notion puts one between each paragraph, list and task).
 * Clutter keeps consecutive blocks on consecutive lines, so an external paste is compacted; text Clutter itself
 * put on the clipboard is pasted as it is.
 *
 * Built on CodeMirror's own `clipboardOutputFilter` / `clipboardInputFilter`, so the normal paste (selection
 * replacement, one undoable `input.paste` transaction) is untouched, and table pasting — which handles its own
 * `paste` event before the default — is not involved.
 */

const normalizeNewlines = (text: string): string => text.replace(/\r\n?/g, '\n');

/** Compatibility entry for callers/tests predating the shared boundary. */
export function recordInternalClipboardText(text: string): void {
  recordClipboardText(text, 'source');
}

const FENCE_OPEN = /^( *)(`{3,}|~{3,})/;
const LIST_ITEM = /^\s*(?:[-*+]|\d+[.)])(?:[ \t]|$)/;
/** A task marker whose brackets an exporter backslash-escaped (`- \\[ \\] Task`), which Markdown reads as literal text, not a task. */
const TASK_ESCAPED = /^(\s*(?:[-*+]|\d+[.)])[ \t]+)\\\[([ xX])\\\](?=[ \t]|$)/;
const TASK_GAP = /^(\s*(?:[-*+]|\d+[.)])[ \t]+\[[ xX]\])[ \t]{2,}(?=\S)/;

interface Fence {
  readonly char: string;
  readonly length: number;
  /** The most the closing fence may be indented: 3 columns past the opening one's container. */
  readonly closeIndent: number;
}

/**
 * The code fence `line` opens, or null. A fence is indented 0–3 spaces. With `indentedFences`, one indented further is
 * also a fence when it comes right after a list item or another indented line: that is where HTML conversion puts a
 * `<pre>` inside a list item, indented to the item's content column. Without it (plain text) four spaces make indented
 * code and the backticks are its text, as Markdown says.
 */
function openingFence(line: string, previous: string | null, indentedFences: boolean): Fence | null {
  const match = FENCE_OPEN.exec(line);

  if (!match) {
    return null;
  }

  const indent = match[1]!.length;

  if (indent > 3 && !(indentedFences && previous !== null && (LIST_ITEM.test(previous) || previous.startsWith(' ')))) {
    return null;
  }

  return { char: match[2]![0]!, length: match[2]!.length, closeIndent: indent > 3 ? indent + 3 : 3 };
}

const closesFence = (fence: Fence, line: string): boolean =>
  new RegExp(`^ {0,${fence.closeIndent}}${fence.char}{${fence.length},}[ \\t]*$`).test(line);
/** A line that starts a block of its own (so it can follow a list or quote line without becoming part of it). */
const BLOCK_START =
  /^(?:\s*(?:[-*+]|\d+[.)])(?:[ \t]|$)|\s*>|\s{0,3}#{1,6}(?:[ \t]|$)|\s{0,3}(?:`{3,}|~{3,})|\s{0,3}(?:\*{3,}|_{3,}|-{3,})\s*$)/;
const TABLE_ROW = /^\s*\|/;
const SETEXT_UNDERLINE = /^ {0,3}(?:-+|=+)[ \t]*$/;
const INDENTED = /^(?: {4}|\t)/;

/**
 * Whether the blank line between `prev` and `next` is what keeps them apart. Removing it must never change what
 * the Markdown means: a plain line right after a list item or quote line would become its lazy continuation, a
 * line right after a table row would become a table row, a table straight after a paragraph is no longer a
 * table, `---` / `===` right after a paragraph would turn it into a heading, and a blank line inside indented
 * code is part of the code. With `html`, also what merges independent blocks (see inside).
 */
function blankSeparates(prev: string, next: string, html = false): boolean {
  if (TABLE_ROW.test(prev) !== TABLE_ROW.test(next)) {
    return true;
  }

  // From HTML a blank line is a real block boundary, and removing it merges two independent blocks into one: two tables or
  // two quotes. (Two plain paragraphs are compacted like any pasted text: they become one paragraph with a line break.)
  if ((TABLE_ROW.test(prev) && TABLE_ROW.test(next)) ||
      (html && /^\s*>/.test(prev) && /^\s*>/.test(next))) {
    return true;
  }

  if (SETEXT_UNDERLINE.test(next)) {
    return true;
  }

  if (
    !BLOCK_START.test(next) &&
    (LIST_ITEM.test(prev) || /^\s*>/.test(prev) || /^(?: {2,}|\t)/.test(prev))
  ) {
    return true;
  }

  return INDENTED.test(prev) && INDENTED.test(next) && !BLOCK_START.test(next);
}

/** A list item line indented with spaces only: indent, marker, the 1–4 spaces after it (none when the item is empty), the rest. */
const SPACED_LIST_LINE = /^( *)([-*+]|\d+[.)])( {1,4}|$)(.*)$/;

/** Clutter's nesting step: one level is 4 spaces, the only width at which a nested marker lines up with its parent's text (see `INDENT_STEP_SPACES`). */
const LEVEL_SPACES = 4;

/**
 * Re-expresses one run of consecutive list item lines with Clutter's indentation (4 spaces per level), keeping
 * the nesting the Markdown already has: an item is nested under the nearest earlier item whose content column
 * (marker included) it reaches, exactly as the parser decides. Other apps nest with 2 spaces (or 3 under
 * `1.`), which parses fine but renders as a sub-level step, left of its parent's text. Returns the run
 * unchanged whenever the result could not keep the same structure: it starts indented, an item sits 4+ columns
 * past its parent's content (that is code or a continuation, not an item), or a parent's marker is wider than 4
 * columns (`100. `), which a 4-space child would not reach.
 */
function reindentListRun(run: readonly string[]): string[] {
  const stack: { contentCol: number; width: number }[] = [];
  const result: string[] = [];

  for (const line of run) {
    const match = SPACED_LIST_LINE.exec(line)!;
    const indent = match[1]!.length;
    const width = match[2]!.length + Math.max(match[3]!.length, 1);

    while (stack.length > 0 && stack[stack.length - 1]!.contentCol > indent) {
      stack.pop();
    }

    const parent = stack[stack.length - 1];

    if (
      (parent ? indent - parent.contentCol >= LEVEL_SPACES : indent >= LEVEL_SPACES) ||
      (parent && parent.width > LEVEL_SPACES) ||
      (stack.length === 0 && result.length === 0 && indent > 0)
    ) {
      return [...run];
    }

    result.push(' '.repeat(stack.length * LEVEL_SPACES) + line.slice(indent));
    stack.push({ contentCol: indent + width, width });
  }

  return result;
}

/** Applies `reindentListRun` to every run of list item lines outside fenced code; every other line is kept. */
function reindentLists(lines: readonly string[], indentedFences: boolean): string[] {
  const out: string[] = [];
  let run: string[] = [];
  let fence: Fence | null = null;

  const endRun = (): void => {
    out.push(...reindentListRun(run));
    run = [];
  };

  for (const line of lines) {
    if (fence) {
      out.push(line);

      if (closesFence(fence, line)) {
        fence = null;
      }

      continue;
    }

    if (SPACED_LIST_LINE.test(line)) {
      run.push(line);
      continue;
    }

    endRun();

    // The last line with content decides whether an indented fence is inside a list item.
    const open = openingFence(line, out.findLast((previous) => previous.trim() !== '') ?? null, indentedFences);
    out.push(line);

    if (open) {
      fence = open;
    }
  }

  endRun();

  return out;
}

export interface NormalizeExternalPasteOptions {
  /**
   * Where the Markdown came from (default `text`). `html` is Markdown Clutter's own HTML conversion produced: every blank
   * line in it separates two blocks on purpose (two paragraphs, two quotes, two tables stay two), a task marker is never
   * an escaped export artifact, and a fence may be indented into a list item. `text` is any other pasted text, compacted
   * as described below. The two flags below default from it and can still be set on their own.
   */
  readonly origin?: 'text' | 'html';
  /**
   * Turn a backslash-escaped task marker right after a list marker back into a task (default `true`). Right for
   * Markdown text an exporter wrote; wrong for Markdown Clutter's own HTML conversion produced, where the escape
   * is deliberate (`<li>[ ] x</li>` is the literal text `[ ] x`, not a task).
   */
  readonly restoreEscapedTasks?: boolean;
  /**
   * Recognise a code fence indented 4+ columns when it follows a list item or other indented line (default `false`).
   * For Markdown Clutter's own HTML conversion produced, which indents a `<pre>` in a list item to the item's content
   * column. Plain text keeps Markdown's rule: four spaces of indentation make indented code, not a fence.
   */
  readonly indentedFences?: boolean;
  /** Structured text tables are admitted only at document targets. */
  readonly recognizeTextGrids?: boolean;
}

/**
 * Compacts external Markdown text:
 *
 *  - a single blank line between two blocks is removed (unless that would change the Markdown's meaning, see
 *    `blankSeparates`); a run of two or more blank lines — an intentional gap — becomes one blank line;
 *  - leading and trailing blank lines are reduced to one newline;
 *  - the extra spaces after a task marker are removed (`- [ ]  Task` → `- [ ] Task`), and a task marker an
 *    exporter backslash-escaped right after the list marker is restored (`- \\[ \\] Task` → `- [ ] Task`; an
 *    escape anywhere else in a line is literal text and stays);
 *  - nested list items are re-indented to Clutter's 4 spaces per level, keeping the nesting they already have;
 *  - the inside of a fenced code block (``` or ~~~) is kept exactly, blank lines and whitespace included.
 *
 * Line-based, with no Markdown parsing: the rules only need to know fences, list/quote/table/heading line
 * starts, and blank lines.
 */
export function normalizeExternalPaste(input: string, options: NormalizeExternalPasteOptions = {}): string {
  // Clipboard event admission rejects oversized payloads. This helper
  // also serves native drop and other callers: preserve exact text
  // rather than unexpectedly discard it when structural work is denied.
  if (input.length > clipboardLimits.text) return input;
  const html = options.origin === 'html';
  const restoreEscapedTasks = options.restoreEscapedTasks ?? !html;
  const indentedFences = options.indentedFences ?? html;
  const lines = normalizeNewlines(input).split('\n');
  const out: string[] = [];
  let fence: Fence | null = null;
  let blanks = 0;
  let previous: string | null = null;

  for (let index = 0; index < lines.length; index++) {
    if (!fence && !html) {
      const recovery = recoverMultilineMarkdownTable(lines, index);
      if (recovery) lines.splice(index, recovery.consumed, ...recovery.lines);
      else if (options.recognizeTextGrids !== false &&
          (index === 0 || lines[index - 1]!.trim() === '')) {
        try {
          const segment = recognizeTsvAt(lines, index);
          if (segment) lines.splice(index, segment.consumed, ...segment.markdown.split('\n'));
        } catch (error) {
          if (!(error instanceof ClipboardResourceError)) throw error;
          return input;
        }
      }
    }
    const line = lines[index]!;
    if (fence) {
      out.push(line);
      previous = line;

      if (closesFence(fence, line)) {
        fence = null;
      }

      continue;
    }

    if (line.trim() === '') {
      blanks++;
      continue;
    }

    const compact = (restoreEscapedTasks ? line.replace(TASK_ESCAPED, (_all, head: string, mark: string) => `${head}[${mark}]`) : line).replace(
      TASK_GAP,
      '$1 '
    );

    if (
      blanks > 0 &&
      (previous === null || blanks > 1 || blankSeparates(previous, compact, html))
    ) {
      out.push('');
    }

    blanks = 0;
    out.push(compact);
    const open = openingFence(line, previous, indentedFences);
    previous = compact;

    if (open) {
      fence = open;
    }
  }

  if (previous === null) {
    return input;
  }

  if (blanks > 0) {
    out.push('');
  }

  return reindentLists(out, indentedFences).join('\n');
}

/** Pure source serializer shared by the native output filter and the
 * selected cut adapter. Disjoint semantic runs stay independently
 * parseable, and adjacent blocks retain exact source. */
function serializeRootClipboardText(text: string, state: EditorState): string {
  return inSemanticBlockMode(state) && state.selection.ranges.length > 1
    ? state.selection.ranges.map(range => state.sliceDoc(range.from, range.to)).join('\n\n')
    : text;
}

export function externalPasteNormalization(): Extension {
  return [
    selectedTextCut(serializeRootClipboardText),
    // Observers identify actual clipboard events without consuming
    // native copy/cut/drag. A filter call alone cannot prove a write.
    EditorView.domEventObservers({
      copy(_event, view) {
        traceClipboard('editor.native-copy', () => ({ ranges: view.state.selection.ranges.length,
          linewise: view.state.selection.ranges.every(range => range.empty) }));
      },
      dragstart(_event, view) {
        traceClipboard('editor.native-drag', () => ({ ranges: view.state.selection.ranges.length }));
      },
    }),
    EditorView.clipboardOutputFilter.of((text, state) => {
      const output = serializeRootClipboardText(text, state);
      recordClipboardText(output, 'source');
      traceClipboard('editor.output-filter', () => ({ output: describeClipboardText(output),
        semantic: inSemanticBlockMode(state), ranges: state.selection.ranges.length }));
      return output;
    }),
    EditorView.clipboardInputFilter.of((text, state) => {
      // Preserve the existing literal and internal-equality paths.
      const literal = !inSemanticBlockMode(state) && pasteContextAt(state, state.selection.main.from) === 'code';
      const matchesLastCopy = preservesClipboardText(text);
      const output = literal || matchesLastCopy ? text : normalizeExternalPaste(text, {
        recognizeTextGrids: pasteContextAt(state, state.selection.main.from) === null && !inSemanticBlockMode(state),
      });
      traceClipboard('editor.input-filter', () => ({ literal, matchesLastCopy,
        input: describeClipboardText(text), output: describeClipboardText(output), changed: text !== output }));
      return output;
    }),
  ];
}

/**
 * Whether pasted Markdown is made of blocks — several (a blank line between them), or one that starts with block syntax (a
 * heading, list, quote, fence, rule or table row) — as opposed to inline text that belongs inside the paragraph it lands in.
 */
export function isBlockMarkdown(markdown: string): boolean {
  const trimmed = markdown.trim();
  return /\n[ \t]*\n/.test(trimmed) || BLOCK_START.test(trimmed) || TABLE_ROW.test(trimmed);
}
