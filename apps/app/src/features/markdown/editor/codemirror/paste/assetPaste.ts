import type { EditorView } from '@codemirror/view';
import { serializeEmbed } from '../embed/embedSerialize';
import { insertRootPaste } from './rootPasteTransaction';
import { captureAssetPasteTarget, type AssetPasteRefusal } from './assetPasteLifetime';
import { traceClipboard } from '@shared/helpers/clipboardDiagnostics';
import { clipboardLimits, ClipboardResourceError, type ClipboardRejection } from '@shared/helpers/clipboardLimits';

import { findEnclosingTable } from '../table/tableGeometry';
import { decodeDataImage, type HtmlPiece } from './htmlToMarkdown';
import { normalizeExternalPaste } from './clipboardMarkdown';
import type { AssetPasteInput } from './pasteClassification';

/** What the editor needs from the app to keep a pasted file: store it, and say what could not be stored. */
export interface PasteAssets {
  /** Stores one pasted image/PDF and returns its local media reference. Rejects when it can't. */
  readonly importFile: (file: { name: string; type: string }, bytes: Uint8Array) => Promise<string>;
  /** Called once with the names of files that were not stored — the rest of the paste is still inserted. */
  readonly onFailed: (names: readonly string[]) => void;
  /**
   * Called once when files were stored but the editor could no longer take them, so nothing was inserted: they are
   * kept in the Space. Reports closure, read-only mode, target changes,
   * or rejection of the final root transaction.
   */
  readonly onNotInserted?: (stored: number, reason: AssetPasteRefusal) => void;
  /** Called once per paste with the names of files deliberately left out (see `skippedFiles.ts`): `unsupported` types, or a `target` (a table) that takes no files. Not a failure — nothing was attempted. */
  readonly onSkipped?: (names: readonly string[], reason: 'unsupported' | 'target') => void;
  /** The root selection cannot safely accept this paste strategy. */
  readonly onSelectionBlocked?: () => void;
  /** Explicit admission failure, independent of the selected target. */
  readonly onRejected?: (reason: ClipboardRejection) => void;
}

export function reportClipboardRejection(assets: PasteAssets | undefined, reason: ClipboardRejection): void {
  traceClipboard('clipboard.reject', () => ({ reason }));
  if (assets?.onRejected) assets.onRejected(reason);
  else assets?.onSelectionBlocked?.();
}

const REMOTE_IMAGE = /^https?:\/\//i;

function sameBytes(a: Uint8Array, b: Uint8Array): boolean {
  return a.byteLength === b.byteLength && a.every((value, index) => value === b[index]);
}

/** One piece of what is being pasted, in order: ready Markdown, a file to store and embed, or something that could not be recovered. */
type Part =
  | { readonly kind: 'markdown'; readonly text: string }
  | { readonly kind: 'asset'; readonly name: string; readonly type: string; readonly bytes: () => Promise<Uint8Array>; readonly embeddedBytes?: Uint8Array }
  | { readonly kind: 'unrecoverable'; readonly name: string };

interface Plan {
  readonly parts: readonly Part[];
  readonly alternateFiles?: readonly File[];
  /** Joins the parts, and shapes the result (Markdown from HTML is compacted like any external paste). */
  readonly separator: string;
  readonly finish: (joined: string) => string;
  /** Content converted from HTML: made of blocks, it gets a block of its own when it lands in ordinary text (see `blockBoundaries`). */
  readonly block: boolean;
}

/** Resolve already decoded pieces; MIME arbitration and HTML parsing
 * belong to the classifier's representation boundary. */
function planFromHtml(pieces: readonly HtmlPiece[], files: readonly File[] = []): Plan | null {
  const parts: Part[] = pieces.map((piece): Part => {
    if (piece.kind === 'markdown') {
      return piece;
    }

    const image = decodeDataImage(piece.src);
    if (image) {
      return { kind: 'asset', name: piece.alt || 'image', type: image.type, bytes: async () => image.bytes, embeddedBytes: image.bytes };
    }

    // A web image is kept as the Markdown image it is — nothing is downloaded. Anything else (blob:, file:,
    // a relative path) names nothing this editor can reach.
    return REMOTE_IMAGE.test(piece.src.trim()) && !/[\s()<>]/.test(piece.src.trim())
      ? { kind: 'markdown', text: `![${piece.alt.replace(/[\\[\]]/g, '')}](${piece.src.trim()})` }
      : { kind: 'unrecoverable', name: piece.alt || 'image' };
  });

  return parts.length === 0 && !files.length ? null : { parts, alternateFiles: files, separator: '\n\n', block: true, finish: (joined) => normalizeExternalPaste(joined, { origin: 'html' }) };
}

/** One occurrence in a file representation. Read once during resolution. */
function filePart(file: File): Extract<Part, { kind: 'asset' }> {
  return { kind: 'asset', name: file.name, type: file.type, bytes: async () => {
    if (file.size > clipboardLimits.fileBytes) throw new ClipboardResourceError();
    const bytes = new Uint8Array(await file.arrayBuffer());
    if (bytes.byteLength > clipboardLimits.fileBytes || bytes.byteLength !== file.size) throw new ClipboardResourceError();
    return bytes;
  } };
}

/** Match alternate file occurrences one-to-one with embedded HTML
 * images using declared MIME, length and exact bytes. Preserve every
 * HTML position; append unmatched files in their clipboard order.
 * No filename, URL, count or proximity guessing. Repeated occurrences
 * within one representation remain intentional. */
async function reconcileAlternateFiles(plan: Plan): Promise<readonly Part[]> {
  if (!plan.alternateFiles?.length) return plan.parts;
  const candidates = new Map<string, { bytes: Uint8Array; remaining: number }[]>();
  const keyOf = (type: string, bytes: Uint8Array) => type.toLowerCase() + ':' + bytes.byteLength;
  for (const part of plan.parts) {
    if (part.kind !== 'asset' || !part.embeddedBytes) continue;
    const bytes = part.embeddedBytes;
    const key = keyOf(part.type, bytes);
    const bucket = candidates.get(key) ?? [];
    const match = bucket.find(entry => sameBytes(entry.bytes, bytes));
    if (match) match.remaining++;
    else { bucket.push({ bytes, remaining: 1 }); candidates.set(key, bucket); }
  }
  const parts = [...plan.parts];
  let matched = 0;
  for (const file of plan.alternateFiles) {
    const part = filePart(file);
    try {
      const bytes = await part.bytes();
      const match = candidates.get(keyOf(part.type, bytes))?.find(entry => entry.remaining > 0 && sameBytes(entry.bytes, bytes));
      if (match) { match.remaining--; matched++; continue; }
      parts.push({ ...part, bytes: async () => bytes });
    } catch {
      parts.push({ kind: 'unrecoverable', name: part.name || 'file' });
    }
  }
  traceClipboard('asset.reconcile', () => ({ matched, files: plan.alternateFiles?.length ?? 0, appended: parts.length - plan.parts.length }));
  return parts;
}

/** The plan for pasted files: any plain text first, then one embed per file. */
function planFromFiles(files: readonly File[], text: string): Plan {
  const parts: Part[] = [
    ...(text === '' ? [] : [{ kind: 'markdown', text } as const]),
    ...files.map(filePart),
  ];

  return { parts, separator: '\n', block: false, finish: (joined) => joined };
}

/**
 * Pasting content that carries files — screenshots, copied images, PDFs, and rich HTML with embedded images
 * (Notion, Anytype, web pages). Each image/PDF is stored as an asset (the app's own import) and an embed —
 * `![[Attachments/<name>]]`, the syntax the editor already renders for images and PDFs — is inserted in the order
 * it appeared. One undoable `input.paste` transaction.
 *
 * A file-only selection uses its plain-text caption; an admitted rich
 * HTML sequence preserves its structure and reconciles alternate file
 * occurrences by exact bytes. Only embedded `data:image/` images are stored; a web image stays a
 * Markdown image link and nothing is downloaded. This is a strategy, not a handler: `classifyPaste`
 * (`pasteClassification.ts`) decides whether a paste is `files` or `richHtml` — spreadsheet tables, code, list items,
 * plain text and the rest never get here — and `pasteRouting.ts` runs it. Identical bytes appearing twice in one paste are stored once and referenced twice. An image that
 * can't be stored or recovered is skipped and reported, never silently dropped, and never blocks the rest.
 * The insertion target is captured before any await. A changed document,
 * selection, mode or closed editor refuses insertion; stored assets are retained.
 */
export function embedPasted(view: EditorView, assets: PasteAssets | undefined, input: AssetPasteInput): boolean {
  // Pure Markdown conversion does not need an asset importer. Do not
  // start an asset-bearing plan if the target cannot store its assets.
  if (!assets && (input.strategy === 'files' || input.files?.length || input.pieces.some(piece => piece.kind !== 'markdown'))) return false;
  let plan: Plan | null;
  try {
    plan = input.strategy === 'files'
      ? planFromFiles(input.files, normalizePastedText(input.text, input.files))
      : planFromHtml(input.pieces, input.files);
    // Include both representations before matching. This bounds memory
    // and comparison work, even when many candidates are identical.
    const files = input.files ?? [];
    const embedded = plan?.parts.filter(part => part.kind === 'asset') ?? [];
    const fileBytes = files.reduce((sum, file) => sum + file.size, 0);
    const embeddedBytes = embedded.reduce((sum, part) => sum + (part.embeddedBytes?.byteLength ?? 0), 0);
    // In the file-only plan, its parts and files are the same occurrences.
    const count = input.strategy === 'files' ? files.length : files.length + embedded.length;
    if (count > clipboardLimits.files || fileBytes + embeddedBytes > clipboardLimits.batchBytes ||
        files.some(file => file.size > clipboardLimits.fileBytes)) throw new ClipboardResourceError();
  } catch (error) {
    if (!(error instanceof ClipboardResourceError)) throw error;
    reportClipboardRejection(assets, 'resource-limit');
    return true;
  }
  if (!plan) {
    return false;
  }

  const target = captureAssetPasteTarget(view);
  if (!target) return false;

  void (async () => {
    const stored = new Map<string, { bytes: Uint8Array; reference: string }[]>();
    let storedCount = 0;
    const pieces: { readonly text?: string; readonly reference?: string }[] = [];
    const failed: string[] = [];

    const parts = plan.alternateFiles?.length ? await reconcileAlternateFiles(plan) : plan.parts;
    for (const part of parts) {
      if (part.kind === 'markdown') {
        pieces.push({ text: part.text });
      } else if (part.kind === 'unrecoverable') {
        failed.push(part.name);
      } else {
        if (!assets) { failed.push(part.name); continue; }
        try {
          const bytes = await part.bytes();
          const key = part.type.toLowerCase() + ':' + bytes.byteLength;
          const bucket = stored.get(key) ?? [];
          const duplicate = bucket.find(entry => sameBytes(entry.bytes, bytes));
          const reference = duplicate?.reference ?? (await assets.importFile(part, bytes));
          if (!duplicate) {
            bucket.push({ bytes, reference });
            stored.set(key, bucket);
            storedCount++;
          }
          pieces.push({ reference });
        } catch {
          failed.push(part.name || 'image');
        }
      }
    }

    const reportRefusal = (reason: AssetPasteRefusal) => {
      traceClipboard('asset.insert', () => ({ outcome: reason, stored: storedCount, failed: failed.length }));
      if (storedCount > 0) assets?.onNotInserted?.(storedCount, reason);
      else if (pieces.length > 0) assets?.onSelectionBlocked?.();
    };
    const refusal = target.refusal();
    if (refusal) {
      reportRefusal(refusal);
      if (failed.length > 0) assets?.onFailed(failed);
      return;
    }

    // Inside a table a row is one line: a newline would split it, so everything goes in on one line.
    const inTable = findEnclosingTable(view.state, target.from) !== null;
    const joined = pieces
      .map((piece) => piece.text ?? serializeEmbed(piece.reference!))
      .filter((text) => text !== '')
      .join(inTable ? ' ' : plan.separator);
    const insert = inTable ? joined.replace(/\s*\n\s*/g, ' ') : plan.finish(joined);

    if (insert !== '') {
      const insertedEmbeds = new Set(pieces.flatMap(piece => piece.reference === undefined ? [] : [serializeEmbed(piece.reference)]));
      const accepted = insertRootPaste(view, { at: { from: target.from, to: target.to }, insert, block: plan.block, insertedEmbeds });
      if (!accepted) reportRefusal('rejected');
      else traceClipboard('asset.insert', () => ({ outcome: 'accepted', stored: storedCount, failed: failed.length }));
    }

    if (failed.length > 0) {
      assets?.onFailed(failed);
    }
  })();

  return true;
}

/**
 * The plain text that came with the files, or ''. Copying a file in a file manager puts its name on the
 * clipboard as text; that is not content to insert next to the embed.
 */
function normalizePastedText(text: string, files: readonly File[]): string {
  const trimmed = text.replace(/\r\n?/g, '\n').trim();
  const names = new Set(files.map((file) => file.name));

  return trimmed === '' || names.has(trimmed) || trimmed.split('\n').every((line) => names.has(line.trim()))
    ? ''
    : trimmed;
}
