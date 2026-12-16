import { sharedMarkdownParser } from '@core/presentation/sharedMarkdownParser';
import { readTable, TableEngineError } from '../table/engine/tableModel';
import { clipboardLimits } from '@shared/clipboard/clipboardLimits';

/** Count explicit unescaped delimiters for import admission only.
 * The reconstructed candidate must still pass the actual grammar. */
function pipes(line: string): number {
  let count = 0, slash = 0;
  for (const ch of line) {
    if (ch === '|') count += slash % 2 === 0 ? 1 : 0;
    slash = ch === '\\' ? slash + 1 : 0;
  }
  return count;
}
const outer = /^\|.*\|[ \t]*$/;
const delimiter = /^\|(?:[ \t]*:?-+:?[ \t]*\|)+[ \t]*$/;

/** Recover a positively identified table's incomplete explicit row
 * (Notion-style export). Require a closing continuation with the exact
 * header width; leave separate tables, ragged complete rows and
 * ambiguous candidates untouched. The caller excludes fenced code. */
export function recoverMultilineMarkdownTable(lines: readonly string[], start: number):
  { lines: string[]; consumed: number } | null {
  const head = lines[start] ?? '';
  const rule = lines[start + 1] ?? '';
  if (!outer.test(head) || !delimiter.test(rule)) return null;
  const width = pipes(rule);
  if (width < 2 || pipes(head) !== width) return null;
  const output = [head, rule];
  let i = start + 2;
  let repaired = false;
  let chars = head.length + rule.length + 2;
  while (i < lines.length) {
    if (i - start >= clipboardLimits.recoveryLines || chars > clipboardLimits.recoveryChars) return null;
    const row = lines[i]!;
    if (!row.startsWith('|') || delimiter.test(row)) break;
    if (outer.test(row)) {
      chars += row.length + 1;
      output.push(row);
      i++;
      continue;
    }
    if (pipes(row) >= width) break;
    const fragments = [row.trimEnd()];
    let total = pipes(row);
    let rowChars = row.length;
    let j = i + 1;
    let complete = false;
    for (; j < lines.length; j++) {
      const part = lines[j]!;
      if (part.startsWith('|') || /^(?: {0,3}(?:`{3,}|~{3,}|#{1,6}[ \t]|>|[-*+][ \t]))/.test(part)) break;
      rowChars += part.length + 4;
      if (j - start >= clipboardLimits.recoveryLines || chars + rowChars > clipboardLimits.recoveryChars) return null;
      fragments.push(part.trim());
      total += pipes(part);
      if (total > width) break;
      if (total === width && /\|[ \t]*$/.test(part)) { complete = true; break; }
      if (total === width) break;
    }
    if (!complete) break;
    output.push(fragments.join('<br>'));
    chars += rowChars;
    i = j + 1;
    repaired = true;
  }
  if (!repaired || chars > clipboardLimits.recoveryChars) return null;
  const candidate = output.join('\n');
  try {
    const parsed = readTable(candidate, 0, source => sharedMarkdownParser.parse(source), clipboardLimits.gridCells);
    if (parsed.to !== candidate.length || parsed.model.header.length !== width - 1 ||
        parsed.model.rows.length !== output.length - 2) return null;
  } catch (error) {
    if (error instanceof TableEngineError) return null;
    throw error;
  }
  return { lines: output, consumed: i - start };
}
