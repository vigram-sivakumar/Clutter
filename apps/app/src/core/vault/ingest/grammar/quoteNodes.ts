/** Shared standard Markdown quote identity and physical prefix facts. */
export const QUOTE_NODE_NAMES: ReadonlySet<string> = new Set(['Blockquote']);

export function isQuoteNodeName(name: string): boolean {
  return QUOTE_NODE_NAMES.has(name);
}

const QUOTE_TOKEN = /[ \t]*>[ \t]?/y;

/** Count the leading quote markers and locate the content start. */
export function quotePrefixOf(text: string): { readonly count: number; readonly end: number } {
  let count = 0;
  let end = 0;
  for (;;) {
    QUOTE_TOKEN.lastIndex = end;
    const match = QUOTE_TOKEN.exec(text);
    if (!match) return { count, end };
    count++;
    end += match[0].length;
  }
}

/** Leading quote markers and following indentation, shared by hard-break insertion and joining. */
export function quoteIndentPrefixEnd(text: string): number {
  const { end } = quotePrefixOf(text);
  return end + /^[ \t]*/.exec(text.slice(end))![0].length;
}
