import type { CollectionEntryModel } from '../../page/CollectionEntryModel';

/** Shared folder contents description, distinct from its Description property.
 * The asset count's presence selects the Assets label, including zero.
 * Entries without counts (e.g. Daily Notes years) remain title-only. */
export function folderSummary(entry: CollectionEntryModel, layout: 'row' | 'card' = 'row'): string | undefined {
  if (entry.subfolderCount === undefined && entry.noteCount === undefined && entry.assetCount === undefined) return undefined;
  const assets = entry.assetCount !== undefined;
  const count = entry.assetCount ?? entry.noteCount ?? 0;
  const subfolders = entry.subfolderCount ?? 0;
  // Preserve the card's existing label casing and plural style.
  if (layout === 'card') return `${subfolders} Subfolders · ${count} ${assets ? 'Assets' : 'Notes'}`;
  const plural = (value: number, one: string, many: string) => `${value} ${value === 1 ? one : many}`;
  return `${plural(subfolders, 'subfolder', 'subfolders')} · ${assets ? plural(count, 'asset', 'assets') : plural(count, 'note', 'notes')}`;
}
