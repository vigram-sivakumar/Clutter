import { EmbedExtractor } from '../../vault/ingest/extractors/EmbedExtractor';
import { LinkExtractor } from '../../vault/ingest/extractors/LinkExtractor';
import { VaultPath } from '../../vault/ingest/VaultPath';
import type { Page } from '../../vault/models/Page';

const linkExtractor = new LinkExtractor();
const embedExtractor = new EmbedExtractor();

/** Why a source note's references to a renamed note were left as they were. */
export type ReferenceRewriteSkipReason =
  /** The file on disk no longer matches what the Vault last read — never overwritten. */
  | 'changed-on-disk'
  /** The new name has no spelling the wiki-link grammar and its index can both read. */
  | 'unsupported-title'
  /** Another note now sits at the old path, so the old text may mean that note instead. */
  | 'old-path-reoccupied'
  /** The renamed heading has no spelling a `#fragment` can carry (empty, `^…`, or one of `\\ | ] #`). */
  | 'unsupported-heading';

/** What rewriting the references to one renamed note did. */
export interface ReferenceRewriteSummary {
  readonly rewrittenPageIds: readonly string[];
  readonly skipped: readonly { readonly pageId: string; readonly path: string; readonly reason: ReferenceRewriteSkipReason }[];
  readonly failed: readonly { readonly pageId: string; readonly path: string; readonly message: string }[];
  /** True when every source that needed a rewrite got one. */
  readonly complete: boolean;
}

export const NO_REFERENCE_REWRITE: ReferenceRewriteSummary = {
  rewrittenPageIds: [],
  skipped: [],
  failed: [],
  complete: true,
};

/** The canonical wiki-link target of a note: vault-relative, no extension (`Projects/Roadmap`). */
export function pageLinkTarget(path: string, root: string): string {
  return VaultPath.withoutExtension(VaultPath.relativeTo(path, root));
}

/** A path target belonging to a page or folder before an admitted relocation. */
export interface RelocationReferenceBaselineEntry {
  readonly kind: 'page' | 'folder';
  readonly id: string;
  readonly oldPath: string;
}

/** The destination actually installed by the relocation interpreter. */
export interface RelocationReferenceEntry extends RelocationReferenceBaselineEntry {
  readonly newPath: string;
}

export function relocationReferenceTarget(kind: RelocationReferenceBaselineEntry['kind'], path: string, root: string): string {
  const target = pageLinkTarget(path, root);
  return kind === 'folder' ? `${target}/` : target;
}

/**
 * Shared exact-target mapping and mutation guard. The caller owns entry
 * eligibility (including how unsupported targets are reported); no new
 * path is inferred here. All mapped identities are revalidated together.
 */
export function buildRelocationReferencePlan(
  root: string,
  entries: readonly RelocationReferenceEntry[],
  assertRelocationCurrent: (entry: RelocationReferenceEntry) => void
) {
  const mapping = new Map<string, string>();
  const moved: RelocationReferenceEntry[] = [];
  for (const entry of entries) {
    const from = relocationReferenceTarget(entry.kind, entry.oldPath, root);
    const to = relocationReferenceTarget(entry.kind, entry.newPath, root);
    if (from === to) continue;
    mapping.set(from, to);
    moved.push(entry);
  }
  return {
    mapping,
    guard: {
      paths: moved.flatMap(entry => [entry.oldPath, entry.newPath]),
      assertCurrent: () => {
        for (const entry of moved) assertRelocationCurrent(entry);
      },
    },
  };
}

/**
 * Whether `target` can be written as `[[target]]` / `![[target]]` and still be read back, identically,
 * by both the editor's scanner and the ingest extractors. `\` `|` `]` are the grammar's escape and
 * delimiter characters — the editor can escape them, but the legacy embed extractor cannot read an escape — and `#` / `^` would turn the tail into a heading or block
 * reference. There is no escape for `#`, and none of these is invented here.
 */
export function isRepresentableLinkTarget(target: string): boolean {
  return target.trim().length > 0 && !/[\\|\]#\r\n]/.test(target);
}

interface ReferenceSpan {
  readonly start: number;
  readonly end: number;
  readonly target: string;
  /** Length of the `[[` / `![[` opener inside the span. */
  readonly openerLength: number;
  readonly source?: { readonly heading: string | undefined; readonly targetRange: { readonly from: number; readonly to: number } | null; readonly headingRange: { readonly from: number; readonly to: number } | null };
}

/** Every genuine `[[…]]` link and `![[…]]` embed in `markdown` (code is already excluded by the extractors). */
function findReferenceSpans(markdown: string): ReferenceSpan[] {
  return [
    ...linkExtractor.extractWithSource(markdown).map(({ link, targetRange, headingRange }) => ({
      start: link.startOffset, end: link.endOffset, target: link.target, openerLength: 2,
      source: { heading: link.heading, targetRange, headingRange },
    })),
    ...embedExtractor.extract(markdown).map((ref) => ({
      start: ref.startOffset, end: ref.endOffset, target: ref.target, openerLength: 3,
    })),
  ];
}

/** Whether `markdown` holds at least one link or embed whose target is exactly `target`. */
export function referencesTarget(markdown: string, target: string): boolean {
  return findReferenceSpans(markdown).some((span) => span.target === target);
}

/** Whether `markdown` holds at least one link or embed whose target is one of `targets` — `referencesTarget`'s batch form. */
export function referencesAnyTarget(markdown: string, targets: ReadonlySet<string>): boolean {
  return findReferenceSpans(markdown).some((span) => targets.has(span.target));
}

/**
 * Points every link and embed whose target is a key of `mapping` at that key's value, in one pass over
 * `markdown` — `rewriteReferenceTargets`'s batch form, for when several targets changed in the same
 * operation (a moved folder's own folder-link target plus every descendant page/folder inside it), so a
 * note referencing several of them is rewritten — and so saved — once, not once per target. Only the
 * target segment of each matching reference is replaced, so an alias, `#heading`, `^block` and everything
 * outside the reference are kept byte for byte. Returns `markdown` itself when nothing matched.
 */
export function rewriteReferenceTargetMap(markdown: string, mapping: ReadonlyMap<string, string>): string {
  if (mapping.size === 0) {
    return markdown;
  }

  const spans = findReferenceSpans(markdown)
    .filter((span) => mapping.has(span.target))
    .sort((a, b) => b.start - a.start);

  let next = markdown;

  for (const span of spans) {
    const from = span.target;
    const to = mapping.get(from)!;
    if (span.source) {
      const range = span.source.targetRange;
      if (range) next = next.slice(0, range.from) + to + next.slice(range.to);
      continue;
    }
    // Embeds retain their established literal-target contract.
    const targetStart = next.indexOf(from, span.start + span.openerLength);

    if (targetStart === -1 || targetStart >= span.end) {
      continue;
    }

    next = next.slice(0, targetStart) + to + next.slice(targetStart + from.length);
  }

  return next;
}

/**
 * Points every link and embed whose target is exactly `from` at `to` — the single-target case of
 * `rewriteReferenceTargetMap`, kept as its own named entry point since every existing caller names one
 * old/new pair, not a map.
 */
export function rewriteReferenceTargets(markdown: string, from: string, to: string): string {
  return rewriteReferenceTargetMap(markdown, new Map([[from, to]]));
}

/**
 * Ids of the pages (archived and Templates included — this is maintenance, like a tag rename) whose
 * current text links to or embeds any of `targets` — the shared scan behind
 * `PageOperations.rename()`/`.move()` (one target: the moved page's own) and
 * `FolderOperations.move()`/`.rename()` (one target per affected folder-link and descendant page) alike,
 * so the "who references what moved" rule has exactly one implementation. Cheap checks first: a page's
 * text is only parsed when its saved analysis already names one of the targets, or when
 * `getUnsavedMarkdown` returns an open editor's text the saved analysis cannot answer for.
 */
export function findReferencingPageIds(
  pages: Iterable<Page>,
  getUnsavedMarkdown: (pageId: string) => string | undefined,
  targets: ReadonlySet<string>
): string[] {
  if (targets.size === 0) {
    return [];
  }

  return Array.from(pages)
    .filter((candidate) => {
      const saved = candidate.analysis.links.some((link) => targets.has(link.target))
        || candidate.analysis.embeds.some((embed) => targets.has(embed.target));

      if (saved) {
        return true;
      }

      const unsaved = getUnsavedMarkdown(candidate.id);

      return unsaved !== undefined && unsaved !== candidate.source.markdown && referencesAnyTarget(unsaved, targets);
    })
    .sort((a, b) => a.path.localeCompare(b.path))
    .map((candidate) => candidate.id);
}

/** The one heading whose text changed between two saves: its index in the ATX-heading list, and its old and new text. */
export interface HeadingRename {
  readonly index: number;
  readonly from: string;
  readonly to: string;
}

/**
 * Infers a heading rename from the heading texts of a baseline and of the newly saved note — or `null`
 * when it cannot be inferred unambiguously. A heading has no identity but its text and its place in the
 * list, so a rename is exactly: the same number of headings, and ONE heading whose text differs. An
 * insertion, a deletion, a reorder, several simultaneous changes, or a level-only change (same text)
 * is not a rename, and a deleted heading's references are never redirected.
 *
 * References resolve to the FIRST heading with their text, so the renamed heading must have been the
 * first with its old text (renaming a later duplicate cannot have moved a reference), and the new text
 * must not already belong to an earlier heading (the rewritten references would resolve there instead).
 */
export function detectHeadingRename(baseline: readonly string[], current: readonly string[]): HeadingRename | null {
  if (baseline.length !== current.length) {
    return null;
  }

  let index = -1;

  for (let i = 0; i < baseline.length; i++) {
    if (baseline[i] !== current[i]) {
      if (index !== -1) {
        return null;
      }

      index = i;
    }
  }

  if (index === -1) {
    return null;
  }

  const from = baseline[index]!;
  const to = current[index]!;

  if (from.startsWith('^') || baseline.indexOf(from) !== index || current.indexOf(to) < index) {
    return null;
  }

  return { index, from, to };
}

/** Whether `heading` can be the text after `#` in `[[Note#heading]]` and be read back as that heading (not a block reference). */
export function isRepresentableHeadingFragment(heading: string): boolean {
  return isRepresentableLinkTarget(heading) && !heading.startsWith('^');
}

/**
 * Points every link and embed that names the heading `from` — in a note `targetsPage` says is the edited one —
 * at `to`. Only the heading text is replaced: the note part, a `|alias`, the whitespace around the fragment and
 * everything outside the reference are kept byte for byte. A `#^block` reference is never a heading, and code
 * is skipped (both by the shared extractors). Returns `markdown` itself when nothing matched.
 */
export function rewriteHeadingReferences(
  markdown: string,
  from: string,
  to: string,
  targetsPage: (target: string) => boolean
): string {
  const spans = findReferenceSpans(markdown).sort((a, b) => b.start - a.start);
  let next = markdown;

  for (const span of spans) {
    if (span.source) {
      const range = span.source.headingRange;
      if (range && targetsPage(span.target) && span.source.heading === from) {
        next = next.slice(0, range.from) + to + next.slice(range.to);
      }
      continue;
    }
    const text = next.slice(span.start, span.end);
    const hash = text.indexOf('#', span.openerLength);
    const pipe = text.indexOf('|', span.openerLength);
    const fragmentEnd = pipe === -1 ? text.length - 2 : pipe;

    // A `#` inside the alias is the alias's, not a heading's.
    if (hash === -1 || hash >= fragmentEnd || !targetsPage(span.target)) {
      continue;
    }

    const raw = text.slice(hash + 1, fragmentEnd);

    if (raw.trim() !== from) {
      continue;
    }

    const start = span.start + hash + 1 + (raw.length - raw.trimStart().length);
    next = next.slice(0, start) + to + next.slice(start + from.length);
  }

  return next;
}

/** Whether `markdown` has a link or embed whose `#fragment` is the heading `from`, in a note `targetsPage` accepts. */
export function referencesHeading(markdown: string, from: string, targetsPage: (target: string) => boolean): boolean {
  return rewriteHeadingReferences(markdown, from, '\u0000', targetsPage) !== markdown;
}
