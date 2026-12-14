import { MARKDOWN_INDENT_COLUMNS } from '@shared/markdownIndentation';
import { recoverMultilineMarkdownTable } from './tableMarkdownImport';
import { sharedMarkdownParser } from '@core/presentation/sharedMarkdownParser';
import { recognizeTsvAt } from './clipboardTextTables';
import { clipboardLimits, ClipboardResourceError } from '@shared/helpers/clipboardLimits';

/** Pure clipboard Markdown normalization; independent of view and event ownership. */
const normalizeNewlines = (text: string): string => text.replace(/\r\n?/g, '\n');

const FENCE_OPEN = /^( *)(`{3,}|~{3,})/;
const LIST_ITEM = /^\s*(?:[-*+]|\d+[.)])(?:[ \t]|$)/;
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
const LEVEL_SPACES = MARKDOWN_INDENT_COLUMNS;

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
  /** HTML conversion produces generated Markdown, not original source. */
  readonly origin?: 'text' | 'html';
  /** Structured text tables are admitted only at document targets. */
  readonly recognizeTextGrids?: boolean;
}

/** Native source is never compacted or reformatted. The only source
 * conversion here is an established, positively admitted table import.
 * Use the shared grammar to protect literal code, including nested fences
 * and mixed indentation, rather than a second fence recognizer. */
function preserveSourcePaste(input: string, recognizeTextGrids: boolean): string {
  const source = normalizeNewlines(input);
  const lines = source.split('\n');
  const code: { from: number; to: number }[] = [];
  sharedMarkdownParser.parse(source).iterate({
    enter(node) {
      if (node.name === 'CodeBlock' || node.name === 'FencedCode') {
        code.push({ from: node.from, to: node.to });
        return false;
      }
    },
  });
  // One monotonic pass over physical lines and disjoint parsed ranges.
  // Prefix counts let a bounded table candidate prove it consumes no code.
  const protectedCount = [0];
  let offset = 0, range = 0;
  for (const line of lines) {
    const end = offset + line.length + 1;
    while (range < code.length && code[range]!.to <= offset) range++;
    const protectedLine = range < code.length && code[range]!.from < end;
    protectedCount.push(protectedCount[protectedCount.length - 1]! + Number(protectedLine));
    offset = end;
  }
  const safe = (start: number, count: number) =>
    protectedCount[start] === protectedCount[start + count];
  const out: string[] = [];
  for (let index = 0; index < lines.length;) {
    if (safe(index, 1)) {
      const repaired = recoverMultilineMarkdownTable(lines, index);
      if (repaired && safe(index, repaired.consumed)) {
        out.push(...repaired.lines);
        index += repaired.consumed;
        continue;
      }
      if (recognizeTextGrids && (index === 0 || lines[index - 1]!.trim() === '')) {
        try {
          const grid = recognizeTsvAt(lines, index);
          if (grid && safe(index, grid.consumed)) {
            out.push(...grid.markdown.split('\n'));
            index += grid.consumed;
            continue;
          }
        } catch (error) {
          if (!(error instanceof ClipboardResourceError)) throw error;
          return input;
        }
      }
    }
    out.push(lines[index++]!);
  }
  return out.join('\n');
}

/** Existing generated-HTML canonicalization remains scoped to the HTML
 * decoder. Native text does not enter this legacy formatting path. */
export function normalizeExternalPaste(input: string, options: NormalizeExternalPasteOptions = {}): string {
  if (input.length > clipboardLimits.text) return input;
  if (options.origin !== 'html') return preserveSourcePaste(input, options.recognizeTextGrids !== false);
  const indentedFences = true;
  const lines = normalizeNewlines(input).split('\n');
  // Recognize actual source table edges before text compaction. For
  // already-valid Markdown, preserve every extra blank in a table gap.
  // Recovered/converted grids still follow the established import policy.
  const tableEdges = new Set<number>();
  const source = lines.join('\n');
  const parsed = sharedMarkdownParser.parse(source);
  for (let node = parsed.topNode.firstChild; node; node = node.nextSibling) {
    if (node.name === 'Table') { tableEdges.add(node.from); tableEdges.add(node.to); }
  }
  // Offsets remain valid only while recovery has not rewritten the
  // line array. Use the original offsets by index in the unchanged case.
  const offsets: number[] = [];
  let offset = 0;
  for (const line of lines) { offsets.push(offset); offset += line.length + 1; }
  const out: string[] = [];
  let fence: Fence | null = null;
  let blanks = 0;
  let previous: string | null = null;

  for (let index = 0; index < lines.length; index++) {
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

    const compact = line.replace(TASK_GAP, '$1 ');

    if (
      blanks > 0 &&
      (previous === null || blanks > 1 || blankSeparates(previous, compact, true))
    ) {
      const beforeTable = tableEdges.has(offsets[index]!);
      const previousIndex = index - blanks - 1;
      const afterTable = previousIndex >= 0 &&
        tableEdges.has(offsets[previousIndex]! + lines[previousIndex]!.length);
      const count = previous !== null && (beforeTable || afterTable) ? blanks : 1;
      for (let i = 0; i < count; i++) out.push('');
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

/**
 * Whether pasted Markdown is made of blocks — several (a blank line between them), or one that starts with block syntax (a
 * heading, list, quote, fence, rule or table row) — as opposed to inline text that belongs inside the paragraph it lands in.
 */
export function isBlockMarkdown(markdown: string): boolean {
  const trimmed = markdown.trim();
  return /\n[ \t]*\n/.test(trimmed) || BLOCK_START.test(trimmed) || TABLE_ROW.test(trimmed);
}
