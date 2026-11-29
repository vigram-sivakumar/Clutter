import type { Page } from '../models/Page';
import type { Vault } from '../models/Vault';
import type { VaultFileSystem } from '../providers/VaultFileSystem';
import type { FrontmatterSerializer } from '../ingest/FrontmatterSerializer';
import type { FrontmatterParser } from '../ingest/FrontmatterParser';
import type { PageRebuilder } from '../ingest/PageRebuilder';
import { readPageFileTimes } from '../ingest/readResourceMetadata';
import { contentIdentity } from '../../shared/identity/textFingerprint';

interface ReplacementDeps {
  readonly fileSystem: VaultFileSystem;
  readonly vault: Vault;
  readonly serializer: FrontmatterSerializer;
  readonly parser: FrontmatterParser;
  readonly rebuilder: PageRebuilder;
}

type ReplacementResult =
  | { readonly status: 'installed'; readonly page: Page }
  | { readonly status: 'skipped' }
  | { readonly status: 'install-rejected'; readonly error: unknown };

/**
 * Spec §§4–5 / implementation-rules §6: the one internal replacement
 * pipeline shared by the Gate and Sync. Only those owners call it.
 * The caller supplies its existing write policy, including preconditions,
 * idempotent success and stale refusal (false). Never parse or install a
 * refused write. A rejected Vault install is distinct from a failed write
 * or parse, so the caller retains its established error contract.
 *
 * No new queue, writer, lock, or public persistence entry point.
 */
export async function writeParseRebuildReplace(
  deps: ReplacementDeps,
  page: Page,
  markdown: string,
  write: (document: string) => Promise<void | false>
): Promise<ReplacementResult> {
  const document = deps.serializer.serializeDocument(page, markdown);
  if (await write(document) === false) return { status: 'skipped' };

  const parsed = deps.parser.parse(document);
  const rebuilt = deps.rebuilder.rebuild(
    page,
    parsed,
    await readPageFileTimes(deps.fileSystem, page.path),
    contentIdentity(document)
  );
  try {
    deps.vault.replacePage(rebuilt);
  } catch (error) {
    return { status: 'install-rejected', error };
  }
  return { status: 'installed', page: rebuilt };
}
