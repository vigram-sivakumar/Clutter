/**
 * Clipboard HTML → Clutter Markdown, for rich content copied from other apps (Notion, Anytype, web pages).
 *
 * The HTML is untrusted: it is parsed into a detached document and only read — never inserted anywhere.
 * Only constructs Clutter's Markdown already has are kept
 * (emphasis, links, headings, lists, quotes, code, rules, tables, images); everything else contributes its text.
 *
 * The result is an ordered list of pieces: Markdown text, and images exactly where they appeared, so the
 * caller can store the images it can recover and keep the original order.
 */

import { encodeWikiLinkTableSource, scanWikiLink } from '../../../../../core/vault/ingest/grammar/wikiLinkScanner';
import { sharedMarkdownParser } from '@core/presentation/sharedMarkdownParser';
import { modelsEqual, readTable, serializeTable, TableEngineError, type TableModel } from '../table-engine/tableModel';
import { rectangular } from './clipboardTextTables';
import { clipboardLimits, ClipboardResourceError } from '@shared/helpers/clipboardLimits';

export type HtmlPiece =
  | { readonly kind: 'markdown'; readonly text: string }
  | { readonly kind: 'image'; readonly src: string; readonly alt: string };

/** Tags that mean the HTML carries structure worth converting. Plain wrappers (`div`/`span`, as editors and terminals put on the clipboard) do not. */
const SEMANTIC_SELECTOR = 'strong, b, em, i, del, s, strike, a[href], h1, h2, h3, h4, h5, h6, ul, ol, blockquote, pre, code, br, hr, img, table';

const SKIPPED = new Set(['HEAD', 'STYLE', 'SCRIPT', 'META', 'LINK', 'TITLE', 'TEMPLATE', 'NOSCRIPT', 'IFRAME', 'OBJECT', 'EMBED', 'SVG', 'CANVAS', 'VIDEO', 'AUDIO']);
const BLOCKS = new Set(['P', 'DIV', 'SECTION', 'ARTICLE', 'HEADER', 'FOOTER', 'MAIN', 'ASIDE', 'FIGURE', 'FIGCAPTION', 'TABLE', 'THEAD', 'TBODY', 'TFOOT', 'TR', 'TD', 'TH', 'DL', 'DT', 'DD', 'ADDRESS', 'DETAILS', 'SUMMARY']);
const BLOCK_DESCENDANT = 'p, div, ul, ol, li, h1, h2, h3, h4, h5, h6, pre, blockquote, table, hr';
const SAFE_LINK = /^(?:https?:|mailto:)/i;

function parse(html: string): Document | null {
  if (html.length > clipboardLimits.html) throw new ClipboardResourceError();
  let document: Document;
  try { document = new DOMParser().parseFromString(html, 'text/html'); }
  catch { return null; }
  // Bound the detached tree before recursive conversion or selectors.
  // Iterative traversal does not itself recurse into hostile nesting.
  let count = 0;
  let node: Node | null = document.body;
  let depth = 0;
  while (node) {
    if (++count > clipboardLimits.htmlNodes || depth > clipboardLimits.htmlDepth) throw new ClipboardResourceError();
    if (node.firstChild) { node = node.firstChild; depth++; continue; }
    while (node && node !== document.body && !node.nextSibling) { node = node.parentNode; depth--; }
    if (!node || node === document.body) break;
    node = node.nextSibling;
  }
  return document;
}

/** Whether `html` has structure (or an image) that is worth converting; plain-looking HTML is left to the ordinary text paste. */
export function hasRichHtml(html: string): boolean {
  return decodeClipboardHtml(html).rich;
}

const ESCAPE_CHARS = /[\\*_`[\]<]/g;

function escapeRun(text: string): string {
  return text.replace(ESCAPE_CHARS, '\\$&');
}

/**
 * Escapes `text` for Markdown, except a well-formed `[[...]]` pair — Clutter's own WikiLink syntax, recognized
 * with the same scanner the editor's grammar uses (`scanWikiLink`, `core/vault/ingest/grammar/wikiLinkScanner.ts`)
 * rather than a second, regex-based notion of "what a WikiLink looks like" — which is kept exactly as written so
 * it keeps working as a WikiLink after paste, the same as if it had been typed directly into the editor. An
 * unpaired or malformed `[`/`]` is still escaped, same as before.
 *
 * `allowWikiLink: false` (used for an `<a>` element's own label text, see `inline()`) restores plain,
 * no-exception escaping: an unescaped `[[`/`]]` pair inside a link's label would corrupt the enclosing
 * `[label](url)` syntax instead of becoming a WikiLink.
 */
function escapeText(text: string, allowWikiLink = true): string {
  if (!allowWikiLink || !text.includes('[[')) {
    return escapeRun(text);
  }

  let out = '';
  let plainStart = 0;
  let i = 0;

  while (i < text.length) {
    if (text[i] === '[' && text[i + 1] === '[') {
      const match = scanWikiLink(text, i);
      if (match) {
        out += escapeRun(text.slice(plainStart, i)) + text.slice(i, match.end);
        i = match.end;
        plainStart = i;
        continue;
      }
    }
    i += 1;
  }

  return out + escapeRun(text.slice(plainStart));
}

/**
 * A line that would start a block when it is only text is kept as text. A `#`, `>`, `+` or `-` marker has its own
 * character escaped. An ordered marker has its *delimiter* escaped (`1\.`): a backslash in front of the digits is
 * not an escape (`\1.` shows the backslash), only a backslash before ASCII punctuation is.
 */
function escapeBlockStart(line: string): string {
  return line.replace(/^(\s*)(?:([#>+-])|(\d+)([.)]))(?=\s|$)/, (_all, space: string, mark: string | undefined, digits: string | undefined, delimiter: string | undefined) =>
    mark !== undefined ? `${space}\\${mark}` : `${space}${digits}\\${delimiter}`
  );
}

interface Context {
  /** Finished pieces, in order. */
  readonly pieces: HtmlPiece[];
  /** Markdown blocks collected since the last image. */
  blocks: string[];
  /** Inside a list item or quote an image can't split the surrounding Markdown: it is set aside here and emitted right after that block. */
  readonly deferred?: HtmlPiece[];
  readonly cellBreaks?: boolean;
}

function flush(context: Context): void {
  const text = context.blocks.join('\n\n').trim();

  if (text !== '') {
    context.pieces.push({ kind: 'markdown', text });
  }

  context.blocks = [];
}

/**
 * Inline content of `node` as one Markdown string; images found on the way are emitted as their own pieces (the
 * text so far is flushed first). `allowWikiLink` is false only inside a real HTML link's own label (see the `A`
 * case below) — everywhere else a `[[...]]` pair in plain text is preserved as Clutter's own WikiLink syntax.
 */
function inline(node: Node, context: Context, buffer: { text: string }, allowWikiLink = true): void {
  if (node.nodeType === Node.TEXT_NODE) {
    buffer.text += escapeText((node.textContent ?? '').replace(/\s+/g, ' '), allowWikiLink);
    return;
  }

  if (node.nodeType !== Node.ELEMENT_NODE) {
    return;
  }

  const element = node as Element;
  const tag = element.tagName.toUpperCase();

  if (SKIPPED.has(tag)) {
    return;
  }

  if (tag === 'IMG') {
    const image: HtmlPiece = { kind: 'image', src: element.getAttribute('src') ?? '', alt: element.getAttribute('alt') ?? '' };
    if (context.deferred) {
      context.deferred.push(image);
      return;
    }
    // Text so far becomes its own block, the image is its own piece, text after it starts a new block.
    commitBuffer(context, buffer);
    flush(context);
    context.pieces.push(image);
    return;
  }

  if (tag === 'BR') {
    buffer.text += context.cellBreaks ? '<br>' : '  \n';
    return;
  }

  const wrap = (mark: string): void => {
    const inner = { text: '' };
    for (const child of Array.from(element.childNodes)) {
      inline(child, context, inner, allowWikiLink);
    }
    const body = inner.text.trim();
    // Marks must hug the text; whitespace stays outside them.
    buffer.text += body === '' ? inner.text : `${inner.text.match(/^\s*/)?.[0] ?? ''}${mark}${body}${mark}${inner.text.match(/\s*$/)?.[0] ?? ''}`;
  };

  switch (tag) {
    case 'STRONG':
    case 'B':
      return wrap('**');
    case 'EM':
    case 'I':
      return wrap('*');
    case 'DEL':
    case 'S':
    case 'STRIKE':
      return wrap('~~');
    case 'CODE': {
      // Use the Markdown delimiter contract instead of modifying literal
      // backticks. Inline-code line endings become spaces per CommonMark.
      const code = (element.textContent ?? '').replace(/\r\n?|\n/g, ' ');
      if (code.trim() === '') { buffer.text += code; return; }
      let width = 1;
      for (const match of code.matchAll(/`+/g)) width = Math.max(width, match[0].length + 1);
      const delimiter = '`'.repeat(width);
      const pad = code.startsWith('`') || code.endsWith('`') ||
        (code.startsWith(' ') && code.endsWith(' ')) ? ' ' : '';
      buffer.text += delimiter + pad + code + pad + delimiter;
      return;
    }
    case 'A': {
      const href = element.getAttribute('href') ?? '';
      const inner = { text: '' };
      for (const child of Array.from(element.childNodes)) {
        // A WikiLink-shaped pair in a link's own label stays fully escaped (`allowWikiLink: false`): left
        // unescaped it would close/reopen the enclosing `[...]` link syntax instead of becoming a WikiLink.
        inline(child, context, inner, false);
      }
      buffer.text += SAFE_LINK.test(href.trim()) && inner.text.trim() !== '' ? `[${inner.text.trim()}](${href.trim().replace(/[()\s]/g, (char) => `%${char.charCodeAt(0).toString(16).toUpperCase().padStart(2, '0')}`)})` : inner.text;
      return;
    }
    default:
      if (context.cellBreaks) cellInlineChildren(element, context, buffer, allowWikiLink);
      else for (const child of Array.from(element.childNodes)) {
        inline(child, context, buffer, allowWikiLink);
      }
  }
}

/** Block siblings in a cell represent visual lines. A placeholder BR
 * in an empty paragraph represents that paragraph's one empty line. */
function cellInlineChildren(element: Element, context: Context, buffer: { text: string }, allowWikiLink: boolean): void {
  const children = Array.from(element.childNodes);
  const isBlock = (node: Node | undefined): boolean =>
    node instanceof Element && /^(P|DIV|SECTION|ARTICLE)$/i.test(node.tagName);
  let seen = false;
  let previousBlock = false;
  for (let i = 0; i < children.length; i++) {
    const child = children[i]!;
    const block = isBlock(child);
    if (child.nodeType === Node.TEXT_NODE && !(child.textContent ?? '').trim() &&
        (previousBlock || isBlock(children[i + 1]))) continue;
    if (seen && (block || previousBlock)) buffer.text = buffer.text.trimEnd() + '<br>';
    const placeholder = block && child instanceof Element &&
      child.children.length === 1 && child.firstElementChild?.tagName === 'BR' &&
      !(child.textContent ?? '').trim();
    if (!placeholder) inline(child, context, buffer, allowWikiLink);
    seen = true;
    previousBlock = block;
  }
}

/** One source conversion for standalone HTML grids and rich documents. */
export function tableCellHtmlToMarkdown(cell: Element, deferred: HtmlPiece[] = []): string {
  const buffer = { text: '' };
  cellInlineChildren(cell, { pieces: [], blocks: [], deferred, cellBreaks: true }, buffer, true);
  return encodeWikiLinkTableSource(buffer.text.trim());
}

function commitBuffer(context: Context, buffer: { text: string }): void {
  const text = buffer.text
    .split('\n')
    .map((line, index) => (index === 0 ? line : line.replace(/^\s+/, '')))
    .join('\n')
    .replace(/^\s+|\s+$/g, '');

  if (text !== '') {
    context.blocks.push(text.split('\n').map(escapeBlockStart).join('\n'));
  }

  buffer.text = '';
}

/** Table eligibility belongs to the format decoder, not the target.
 * Complex layout tables are read as blocks; grid targets cannot discard
 * embedded assets or unsupported structure to manufacture a rectangle. */
const TABLE_CELL_BLOCKS = 'table, ul, ol, dl, h1, h2, h3, h4, h5, h6, pre, blockquote, hr';
const NON_GRID_CONTENT = 'img, svg, iframe, object, input, video, audio';
const STRUCTURAL_CONTENT = 'table, img, svg, video, audio, iframe, object, a[href], pre, hr, ol, ul, blockquote, h1, h2, h3, h4, h5, h6';
const OUTSIDE_CONTENT = 'img, svg, hr, iframe, input, video, audio, table';

/** Shared shape, cell encoding and source validation. No DOM nodes
 * escape the decoder. Deferred images are only committed after validation. */
function decodeTable(table: HTMLTableElement, target: 'grid' | 'document'):
  { grid: string[][]; markdown: string; deferred: HtmlPiece[] } | null {
  if (table.querySelector(TABLE_CELL_BLOCKS) ||
      (target === 'grid' && table.querySelector(NON_GRID_CONTENT))) return null;
  const rows = Array.from(table.rows).map(row => Array.from(row.cells));
  if (!rows.length || !rows.some(row => row.length)) return null;
  if (rows.some(row => row.some(cell => cell.colSpan !== 1 || cell.rowSpan !== 1))) {
    if (target === 'grid') throw new TableEngineError('Merged spreadsheet cells are not supported');
    // No silent span collapse or invented cells in document conversion.
    return null;
  }
  const deferred: HtmlPiece[] = [];
  try {
    const grid = rectangular(rows.map(row => row.map(cell => tableCellHtmlToMarkdown(cell, deferred))));
    const header = grid[0]!;
    const model: TableModel = { header, rows: grid.slice(1), alignments: header.map(() => 'none') };
    const markdown = serializeTable(model);
    const parsed = readTable(markdown, 0, source => sharedMarkdownParser.parse(source));
    if (parsed.to !== markdown.length || !modelsEqual(parsed.model, model)) {
      throw new TableEngineError('HTML table failed Markdown validation');
    }
    return { grid, markdown, deferred };
  } catch (error) {
    if (target === 'document' && error instanceof TableEngineError) return null;
    throw error;
  }
}

/** A standalone table must not consume surrounding content or flatten a
 * mixed selection. Use the same structural eligibility and serializer. */
function standaloneTable(document: Document): string[][] | null {
  const tables = document.body.querySelectorAll('table');
  if (tables.length !== 1) return null;
  const table = tables[0]!;
  for (let node: Node = table; node !== document.body;) {
    const parent = node.parentNode;
    if (!parent) return null;
    for (const sibling of Array.from(parent.childNodes)) {
      if (sibling === node || sibling.nodeType === 8) continue;
      if (sibling instanceof Element && sibling.matches('style, meta, script, link, template')) continue;
      if ((sibling.textContent ?? '').trim() ||
          (sibling instanceof Element && (sibling.matches(OUTSIDE_CONTENT) || sibling.querySelector(OUTSIDE_CONTENT)))) return null;
    }
    node = parent;
  }
  return decodeTable(table, 'grid')?.grid ?? null;
}

/** The code a `<pre>` holds, without trailing blank lines, or null when it is empty. */
function preCode(pre: Element): string | null {
  const code = (pre.textContent ?? '').replace(/\n+$/, '');
  return code.trim() === '' ? null : code;
}

/** A backtick fence one longer than any run of backticks in `code`, and at least three. */
const fenceFor = (code: string): string => '`'.repeat(Math.max(3, ...(code.match(/`+/g) ?? []).map((run) => run.length + 1)));

const CODE_LANGUAGE_CLASS = /(?:^|\s)(?:language|lang)-([A-Za-z0-9_+#.-]+)/;

/** The language a `<pre>` names, from a `language-js` / `lang-js` class on it or on its `<code>`; '' when it names none. */
function preLanguage(pre: Element): string {
  for (const element of [pre.querySelector(':scope > code'), pre]) {
    const match = CODE_LANGUAGE_CLASS.exec(element?.getAttribute('class') ?? '');

    if (match) {
      return match[1]!;
    }
  }

  return '';
}

/** One piece of a list item's content, in order: a paragraph of inline Markdown, or finished lines (a nested list, or a fenced code block). */
type ItemPart = { readonly kind: 'text'; readonly text: string } | { readonly kind: 'lines'; readonly lines: string };

function listItems(list: Element, context: Context, depth: number): string {
  // `context` carries the `deferred` images of the whole list (see `block`).
  const ordered = list.tagName.toUpperCase() === 'OL';
  let index = Number.parseInt(list.getAttribute('start') ?? '1', 10) || 1;
  const lines: string[] = [];

  for (const item of Array.from(list.children)) {
    if (item.tagName.toUpperCase() !== 'LI') {
      continue;
    }

    const marker = ordered ? `${index++}.` : '-';
    const checkbox = item.querySelector(':scope > input[type="checkbox"]');
    const task = checkbox ? (checkbox.hasAttribute('checked') ? '[x] ' : '[ ] ') : '';
    const parts: ItemPart[] = [];
    let own = { text: '' };
    // Content that continues the item on later lines is indented to its content column (`- ` is 2, `10. ` is 4).
    const continuation = `${'    '.repeat(depth)}${' '.repeat(marker.length + 1)}`;

    // Ends the paragraph being collected. Its text follows a list marker (or sits on a line of its own under the
    // item), so marker-looking text at its start (`- x`, `1. x`, `# x`, `> x`) would open a nested list, heading or
    // quote there. It is the paragraph's literal text: escape it, as any paragraph's is.
    const endText = (): void => {
      const text = escapeBlockStart(own.text.replace(/\s+/g, ' ').trim());

      if (text !== '') {
        parts.push({ kind: 'text', text });
      }

      own = { text: '' };
    };

    // A `<p>`/`<div>` is a paragraph of its own, and a nested list ends the paragraph before it. Everything else
    // (text, emphasis, links, code, `<br>`, images) is inline content of the paragraph being collected.
    const visit = (child: Node): void => {
      if (child.nodeType === Node.ELEMENT_NODE) {
        const element = child as Element;
        const tag = element.tagName.toUpperCase();

        if (tag === 'UL' || tag === 'OL') {
          endText();
          parts.push({ kind: 'lines', lines: listItems(element, context, depth + 1) });
          return;
        }

        // A code block stays a fenced block inside the item, right where it is among the paragraphs and lists.
        if (tag === 'PRE') {
          endText();
          const code = preCode(element);

          if (code !== null) {
            const fence = fenceFor(code);
            const language = preLanguage(element);
            const fenced = [`${fence}${language}`, ...code.split('\n'), fence];
            parts.push({ kind: 'lines', lines: fenced.map((line) => (line === '' ? line : `${continuation}${line}`)).join('\n') });
          }

          return;
        }

        if (tag === 'P' || tag === 'DIV') {
          endText();

          if (element.querySelector(BLOCK_DESCENDANT) === null) {
            inline(element, context, own);
          } else {
            Array.from(element.childNodes).forEach(visit);
          }

          endText();
          return;
        }
      }

      inline(child, context, own);
    };

    Array.from(item.childNodes).forEach(visit);
    endText();

    // The first paragraph shares the marker's line. Each later paragraph follows a blank line and is indented to the
    // item's content column, which is what keeps it inside the item.
    const [first, ...rest] = parts;
    const head = first?.kind === 'text' ? first.text : '';
    const tail = first?.kind === 'text' ? rest : parts;

    lines.push(`${'    '.repeat(depth)}${marker} ${task}${head}`.trimEnd());

    for (const part of tail) {
      if (part.kind === 'text') {
        lines.push('', `${continuation}${part.text}`);
      } else {
        lines.push(part.lines);
      }
    }
  }

  return lines.join('\n');
}

function block(node: Node, context: Context, buffer: { text: string }): void {
  if (node.nodeType !== Node.ELEMENT_NODE) {
    inline(node, context, buffer);
    return;
  }

  const element = node as Element;
  const tag = element.tagName.toUpperCase();

  if (SKIPPED.has(tag)) {
    return;
  }

  const heading = /^H([1-6])$/.exec(tag);

  if (heading || tag === 'UL' || tag === 'OL' || tag === 'BLOCKQUOTE' || tag === 'PRE' || tag === 'HR' || BLOCKS.has(tag)) {
    commitBuffer(context, buffer);
  }

  if (heading) {
    const inner = { text: '' };
    inline(element, context, inner);
    const text = inner.text.replace(/\s+/g, ' ').trim();
    if (text !== '') {
      context.blocks.push(`${'#'.repeat(Number(heading[1]))} ${text}`);
    }
    return;
  }

  if (tag === 'TABLE') {
    const decoded = decodeTable(element as HTMLTableElement, 'document');

    if (decoded) {
      context.blocks.push(decoded.markdown);
      for (const image of decoded.deferred) {
        flush(context);
        context.pieces.push(image);
      }
      return;
    }
  }

  switch (tag) {
    case 'UL':
    case 'OL': {
      const deferred: HtmlPiece[] = [];
      const text = listItems(element, { pieces: [], blocks: [], deferred }, 0);
      if (text !== '') {
        context.blocks.push(text);
      }
      // Images inside list items go right after the list.
      for (const image of deferred) {
        flush(context);
        context.pieces.push(image);
      }
      return;
    }
    case 'PRE': {
      const code = preCode(element);
      if (code !== null) {
        const fence = fenceFor(code);
        context.blocks.push(`${fence}${preLanguage(element)}\n${code}\n${fence}`);
      }
      return;
    }
    case 'HR':
      context.blocks.push('---');
      return;
    case 'BLOCKQUOTE': {
      const inner: Context = { pieces: [], blocks: [], deferred: [] };
      const innerBuffer = { text: '' };
      for (const child of Array.from(element.childNodes)) {
        block(child, inner, innerBuffer);
      }
      commitBuffer(inner, innerBuffer);
      // Images inside a quote are kept (after the quote); the quote itself holds its text.
      const text = inner.blocks.join('\n\n');
      if (text !== '') {
        context.blocks.push(text.split('\n').map((line) => (line === '' ? '>' : `> ${line}`)).join('\n'));
      }
      for (const piece of inner.deferred ?? []) {
        flush(context);
        context.pieces.push(piece);
      }
      return;
    }
    default:
      // An inline element (bold, link, span, image…) with no block inside it is plain inline content.
      if (!BLOCKS.has(tag) && element.querySelector(BLOCK_DESCENDANT) === null) {
        inline(element, context, buffer);
        return;
      }
      for (const child of Array.from(element.childNodes)) {
        block(child, context, buffer);
      }
      if (BLOCKS.has(tag)) {
        commitBuffer(context, buffer);
      }
  }
}

/** Ordered pieces from the already parsed representation. */
function documentToPieces(document: Document): HtmlPiece[] {
  const context: Context = { pieces: [], blocks: [] };
  const buffer = { text: '' };

  for (const child of Array.from(document.body.childNodes)) {
    block(child, context, buffer);
  }

  commitBuffer(context, buffer);
  flush(context);

  return context.pieces;
}

/** One ephemeral parsed HTML representation per clipboard event.
 * Lazy projections share the detached DOM, never reread the platform
 * clipboard and never dispatch. Consumers select a representation
 * without parsing or converting the same HTML again. */
export interface ClipboardHtml {
  readonly rich: boolean;
  readonly hasTable: boolean;
  readonly hasIndependentStructure: boolean;
  standaloneGrid(): string[][] | null;
  pieces(): readonly HtmlPiece[];
}
export function decodeClipboardHtml(html: string): ClipboardHtml {
  const document = html ? parse(html) : null;
  const body = document?.body;
  let grid: string[][] | null | undefined;
  let pieces: HtmlPiece[] | undefined;
  return {
    rich: !!body?.querySelector(SEMANTIC_SELECTOR),
    hasTable: !!body?.querySelector('table'),
    hasIndependentStructure: !!body?.querySelector(STRUCTURAL_CONTENT),
    standaloneGrid() {
      if (grid === undefined) grid = document ? standaloneTable(document) : null;
      return grid;
    },
    pieces() {
      return pieces ??= document ? documentToPieces(document) : [];
    },
  };
}

/** Compatibility helper for non-event consumers and converter tests. */
export function htmlToPieces(html: string): HtmlPiece[] {
  return [...decodeClipboardHtml(html).pieces()];
}

const DATA_IMAGE = /^data:(image\/(?:png|jpeg|gif|webp|svg\+xml));base64,([A-Za-z0-9+/=\s]+)$/i;

/** The bytes of an embedded `data:image/...;base64,` image, or null for anything else. */
export function decodeDataImage(src: string): { type: string; bytes: Uint8Array } | null {
  const match = DATA_IMAGE.exec(src.trim());

  if (!match) {
    return null;
  }

  try {
    const encoded = match[2]!.replace(/\s+/g, '');
    if (encoded.length > Math.ceil(clipboardLimits.fileBytes / 3) * 4) throw new ClipboardResourceError();
    const binary = atob(encoded);
    if (binary.length > clipboardLimits.fileBytes) throw new ClipboardResourceError();
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) {
      bytes[i] = binary.charCodeAt(i);
    }
    return { type: match[1]!.toLowerCase(), bytes };
  } catch (error) {
    if (error instanceof ClipboardResourceError) throw error;
    return null;
  }
}
