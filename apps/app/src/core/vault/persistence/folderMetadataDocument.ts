import type { Folder } from '../models/Folder';
import type { FolderMetadata } from '../models/FolderMetadata';
import type { FolderBuilder } from '../ingest/FolderBuilder';
import type { FrontmatterParser } from '../ingest/FrontmatterParser';
import type { VaultFileSystem } from '../providers/VaultFileSystem';

/** One semantic comparison for Gate and Sync's inspected folder metadata. */
export function sameFolderMetadata(a: FolderMetadata, b: FolderMetadata): boolean {
  const keys = new Set([...Object.keys(a), ...Object.keys(b)] as (keyof FolderMetadata)[]);
  return [...keys].every(key => JSON.stringify(a[key] ?? null) === JSON.stringify(b[key] ?? null));
}

export function folderDocumentMatches(
  folder: Folder,
  text: string,
  parser: FrontmatterParser,
  builder: FolderBuilder,
  acceptsId: (id: string | undefined) => boolean
): boolean {
  const { frontmatter } = parser.parse(text);
  if (!acceptsId(frontmatter.id)) return false;
  const onDisk = builder.build({
    parentId: folder.parentId,
    directory: { path: folder.path, parentPath: null, frontmatter },
  });
  return sameFolderMetadata(folder.metadata, onDisk.metadata);
}

/**
 * Existing Gate and Sync owners supply their own admission/conflict policy.
 * null means inspected absence, not permission to replace an arriving file.
 * undefined retains the legacy non-atomic provider contract.
 */
export function writeInspectedFolderDocument(
  fileSystem: VaultFileSystem,
  path: string,
  document: string,
  inspected: string | null | undefined,
  legacyIntent: 'upsert' | 'replace' = 'upsert'
): Promise<void> {
  return fileSystem.writeFile(path, document,
    inspected === undefined ? legacyIntent : inspected === null ? 'create' : { replaceIf: inspected });
}
