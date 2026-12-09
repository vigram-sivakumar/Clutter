import { describeClipboardText, traceClipboard } from './clipboardDiagnostics';
import { recordClipboardText, type ClipboardTextKind } from './clipboardProvenance';

/** Standard platform writer, initiated by the caller's user gesture.
 * Only successful writes update the shared compatibility evidence. */
export async function copyTextToClipboard(text: string, kind: ClipboardTextKind = 'plain'): Promise<void> {
  await navigator.clipboard.writeText(text);
  recordClipboardText(text, kind);
  traceClipboard('shared.text-write', () => ({ kind, output: describeClipboardText(text) }));
}
