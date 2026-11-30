import { encodeWikiLinkTableSource } from './wikiLinkScanner';

/** Derived offsets only: the nested document remains exact raw table source.
 * Each odd run of 2n+1 backslashes + pipe is n logical slashes + pipe.
 * Each transported character occupies two raw positions; hide the first,
 * and make the entire pair atomic. No WikiLink node is required, so this
 * also works while its syntax is incomplete and in ordinary cell text.
 */
export function projectTableCellSource(raw: string) {
  const hidden = new Set<number>();
  for (const match of raw.matchAll(/(\\+)\|/g)) {
    const count = match[1]!.length;
    if (count % 2 === 0) continue;
    for (let i = 0; i < count; i += 2) hidden.add(match.index! + i);
  }
  const rawOffsets = [0];
  const logicalOffsets = [0];
  let logical = '';
  for (let i = 0; i < raw.length; i++) {
    if (!hidden.has(i)) {
      logical += raw[i];
      rawOffsets.push(i + 1);
    }
    logicalOffsets.push(logical.length);
  }
  // A noncanonical imported cell must not be silently rewritten by editing
  // elsewhere. Leave that cell in the existing raw-source/preflight mode.
  const canonical = encodeWikiLinkTableSource(logical) === raw;
  return { raw, logical, rawOffsets, logicalOffsets, hidden, canonical };
}

export function logicalCellText(raw: string): string {
  const p = projectTableCellSource(raw);
  return p.canonical ? p.logical : raw;
}

