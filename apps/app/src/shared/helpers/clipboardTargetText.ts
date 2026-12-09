/** Titles, names and single-line property fields are text targets, not
 * Markdown documents. Preserve their existing newline-to-space policy
 * and never interpret HTML, grid or asset representations here. */
export function singleLineClipboardText(text: string): string {
  return text.replace(/\s*[\r\n]+\s*/g, ' ');
}
