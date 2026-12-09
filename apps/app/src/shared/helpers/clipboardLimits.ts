import type { ClipboardSnapshot } from './clipboardSnapshot';

/** Clipboard-only admission budgets. Character limits are UTF-16 code
 * units, not bytes. File budgets are bytes. Do not apply to direct file
 * imports or opening existing notes. No silent truncation. */
export const clipboardLimits = Object.freeze({
  text: 8_000_000,
  html: 32_000_000,
  internalTable: 4_000_000,
  uriList: 65_536,
  files: 64,
  fileBytes: 64 * 1024 * 1024,
  batchBytes: 128 * 1024 * 1024,
  htmlNodes: 100_000,
  htmlDepth: 128,
  recoveryLines: 2000,
  recoveryChars: 1_000_000,
  gridCells: 100_000,
});

export type ClipboardRejection = 'resource-limit' | 'unsupported-format' | 'invalid-grid';
export class ClipboardResourceError extends Error {
  constructor() { super('Clipboard resource limit exceeded'); this.name = 'ClipboardResourceError'; }
}

/** Reject the whole operation rather than silently lose a flavor or
 * part of a selection. Inspect file metadata before reading any bytes. */
export function clipboardWithinLimits(value: ClipboardSnapshot): boolean {
  if (value.text.length > clipboardLimits.text || value.html.length > clipboardLimits.html ||
      value.internalTable.length > clipboardLimits.internalTable || value.uriList.length > clipboardLimits.uriList ||
      value.files.length > clipboardLimits.files) return false;
  let total = 0;
  for (const file of value.files) {
    if (!Number.isSafeInteger(file.size) || file.size < 0 || file.size > clipboardLimits.fileBytes) return false;
    total += file.size;
    if (total > clipboardLimits.batchBytes) return false;
  }
  return true;
}

/** Only unsupported-only payloads need this notice. A usable alternate
 * representation is already the intended fallback for unknown MIME. */
export function hasUnsupportedOnlyRepresentation(value: ClipboardSnapshot): boolean {
  return !value.text && !value.html && !value.internalTable && !value.uriList && !value.files.length &&
    value.types.some(type => !/^(?:text\/(?:plain|html|uri-list)|application\/x-clutter-table|Files)$/i.test(type));
}
