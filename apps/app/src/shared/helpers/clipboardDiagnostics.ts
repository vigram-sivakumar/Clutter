import type { ClipboardSnapshot } from './clipboardSnapshot';

/** Temporary, opt-in local diagnostic. No clipboard polling, raw text,
 * HTML, filenames, URLs, hashes, storage of captured data, or telemetry.
 * The session flag only enables logging during development. */
export function clipboardDiagnosticsEnabled(): boolean {
  if (!import.meta.env.DEV) return false;
  try { return sessionStorage.getItem('clutter:clipboard-diagnostics') === '1'; }
  catch { return false; }
}

export function describeClipboardText(text: string) {
  let lines = 1, tabLines = 0, blankLines = 0, pipeLines = 0;
  const shape: Array<{ length: number; tabs: number; pipes: number; blank: boolean }> = [];
  const physical = text.replace(/\r\n?/g, '\n').split('\n');
  lines = physical.length;
  for (const line of physical) {
    const tabs = (line.match(/\t/g) ?? []).length;
    const pipes = (line.match(/\|/g) ?? []).length;
    const blank = line.trim() === '';
    if (tabs) tabLines++;
    if (blank) blankLines++;
    if (/^\s*\|/.test(line)) pipeLines++;
    if (shape.length < 24) shape.push({ length: line.length, tabs, pipes, blank });
  }
  return { length: text.length, lines, tabLines, blankLines, pipeLines,
    breakTags: (text.match(/<br\s*\/?>/gi) ?? []).length, shape, truncated: physical.length > shape.length };
}

export function describeClipboard(snapshot: ClipboardSnapshot) {
  const html = snapshot.html;
  // Count only known structural markers. This is diagnostic evidence,
  // not an HTML parser or an admission decision.
  return {
    types: snapshot.types.filter(type => /^(?:text\/(?:plain|html|uri-list|rtf|markdown|csv|tab-separated-values)|application\/(?:x-clutter-table|rtf|pdf)|image\/(?:png|jpeg|gif|webp|svg\+xml)|Files)$/i.test(type)),
    otherTypeCount: snapshot.types.filter(type => !/^(?:text\/(?:plain|html|uri-list|rtf|markdown|csv|tab-separated-values)|application\/(?:x-clutter-table|rtf|pdf)|image\/(?:png|jpeg|gif|webp|svg\+xml)|Files)$/i.test(type)).length,
    text: describeClipboardText(snapshot.text),
    html: { length: html.length, tables: (html.match(/<table(?:\s|>)/gi) ?? []).length,
      rows: (html.match(/<tr(?:\s|>)/gi) ?? []).length,
      cells: (html.match(/<t[dh](?:\s|>)/gi) ?? []).length,
      breaks: (html.match(/<br(?:\s|\/|>)/gi) ?? []).length },
    internalTableLength: snapshot.internalTable.length,
    uriListLength: snapshot.uriList.length,
    files: { count: snapshot.files.length,
      images: snapshot.files.filter(file => file.type.startsWith('image/')).length,
      pdfs: snapshot.files.filter(file => file.type === 'application/pdf').length },
  };
}

/** Callers supply fixed labels and metadata only, never raw payloads. */
export function traceClipboard(stage: string, metadata: () => object): void {
  if (!clipboardDiagnosticsEnabled()) return;
  console.info('[clipboard]', stage, metadata());
}
