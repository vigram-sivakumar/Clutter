import { recordClipboardText, type ClipboardTextKind } from './clipboardProvenance';
import { traceClipboard } from './clipboardDiagnostics';

/** One synchronous event writer for app-owned clipboard serialization.
 * The primary text flavor must be accepted before a caller may delete
 * source. Optional flavors are best effort. DataTransfer is not an
 * OS clipboard acknowledgement: a WebKit bridge may omit a flavor. */
export function writeClipboardEventText(data: Pick<DataTransfer, 'setData'>,
  text: string, kind: ClipboardTextKind,
  alternatives: readonly (readonly [string, string])[] = []): boolean {
  try { data.setData('text/plain', text); }
  catch {
    traceClipboard('shared.event-write', () => ({ kind, accepted: false }));
    return false;
  }
  let omitted = 0;
  for (const [type, value] of alternatives) {
    try { data.setData(type, value); }
    catch { omitted++; }
  }
  recordClipboardText(text, kind);
  traceClipboard('shared.event-write', () => ({ kind, accepted: true, omitted }));
  return true;
}
