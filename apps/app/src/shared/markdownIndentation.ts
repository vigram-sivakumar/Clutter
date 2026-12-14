/** CommonMark horizontal indentation uses four-column tab stops.
 * Source offsets remain UTF-16 offsets; these helpers only measure a
 * leading horizontal whitespace prefix. No source normalization. */
export const MARKDOWN_INDENT_COLUMNS = 4;

export function indentColumnAdvance(character: string, column: number): number {
  return character === '\t' ? MARKDOWN_INDENT_COLUMNS - column % MARKDOWN_INDENT_COLUMNS : 1;
}

export function leadingIndentColumns(text: string): number {
  let column = 0;
  for (const character of text) {
    if (character !== ' ' && character !== '\t') break;
    column += indentColumnAdvance(character, column);
  }
  return column;
}
