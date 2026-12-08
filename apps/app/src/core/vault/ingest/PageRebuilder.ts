import { Page } from '../models/Page';
import type { PageFileTimes } from '../models/effectivePageDates';
import type { ParsedMarkdown } from './FrontmatterParser';
import { PageAnalysisMapper } from './PageAnalysisMapper';

/**
 * Rebuilds immutable Page instances after committed changes.
 *
 * Responsibilities:
 * - Preserve immutable page identity.
 * - Rebuild metadata, content, and derived analysis from a ParsedMarkdown
 *   document — the same contract PageBuilder consumes on initial scan.
 * - Produce a brand-new immutable Page.
 *
 * Non-responsibilities:
 * - Parsing frontmatter or Markdown (owned by FrontmatterParser).
 * - Filesystem writes.
 * - Vault mutation.
 * - Workspace updates.
 * - Global index rebuilding.
 */
export class PageRebuilder {
  private readonly analysisMapper = new PageAnalysisMapper();

  /**
   * `fileTimes` is the file's freshly read birth/modification times (ADR-057) and
   * replaces whatever the previous page held — a stale value is never carried
   * over; omit it (or pass `undefined`) when the file could not be stat'd.
   */
  rebuild(page: Page, parsedMarkdown: ParsedMarkdown, fileTimes?: PageFileTimes, sourceFingerprint?: string): Page {
    const { frontmatter, frontmatterAnalysis, body, analysis } = parsedMarkdown;

    return {
      id: page.id,
      // Not derived from frontmatter.type (inert legacy data, never
      // authoritative) or recomputed here from path — Vault.replacePage(),
      // this method's one production consumer, already recomputes the
      // correct value from the final path for every caller; this is a
      // passthrough, not a second implementation of that rule.
      type: page.type,
      name: page.name,
      path: page.path,
      parentId: page.parentId,

      metadata: {
        icon: frontmatter.icon ?? null,
        ...(frontmatter.iconImage !== undefined && { iconImage: frontmatter.iconImage }),
        cover: frontmatter.cover ?? null,
        coverCredit: frontmatter.coverCredit ?? null,
        coverHidden: frontmatter.coverHidden ?? false,
        coverLayout: frontmatter.coverLayout ?? 'side',
        coverPositionAbove: frontmatter.coverPositionAbove ?? 50,
        coverPositionSide: frontmatter.coverPositionSide ?? 50,
        description: frontmatter.description ?? null,
        favorite: frontmatter.favorite ?? false,
        ...(frontmatter.locked === true && { locked: true }),
        status: frontmatter.status ?? 'active',
        archivedAt: frontmatter.archivedAt ?? null,
        originalPath: frontmatter.originalPath ?? null,
        originalParentId: frontmatter.originalParentId ?? null,
        // Preserve, never re-derive from the body: once a user (or the
        // Tags sidebar's "+") has set this, an absent `tags` key on a
        // later reparse means "unchanged," not "gone" — this is what
        // keeps frontmatter tags independent of inline #tags. See
        // PageMetadata.tags's own doc comment.
        tags: frontmatter.tags ?? page.metadata.tags ?? [],
        // Unlike tags, always the reparsed document's own list: aliases
        // were always file-authoritative (read straight from frontmatter
        // for link resolution), so an absent key means none, and an
        // external removal is never resurrected. See PageMetadata.aliases.
        aliases: frontmatter.aliases ?? [],
        // Straight from the reparsed document (the file is the source of
        // truth for keys Clutter doesn't own), never carried over from the
        // previous page: an external edit that removed such a key must
        // not be resurrected by the next save.
        ...(frontmatter.unownedLines && {
          unownedFrontmatter: frontmatter.unownedLines,
        }),
        // Also straight from the reparsed document: the file's own
        // spelling of each system key (see PageMetadata.frontmatterKeySpellings).
        ...(frontmatter.keySpellings && {
          frontmatterKeySpellings: frontmatter.keySpellings,
        }),
        // And the physical order of the entries (see PageMetadata.frontmatterEntryOrder).
        ...(frontmatter.entryOrder && {
          frontmatterEntryOrder: frontmatter.entryOrder,
        }),
      },
      ...(fileTimes && { fileTimes }),
      // Like `fileTimes`, replaced and never carried over: a stale identity would let a repair overwrite newer text.
      ...(sourceFingerprint && { sourceFingerprint }),
      source: {
        markdown: body,
      },

      analysis: {
        headings: this.analysisMapper.buildHeadings(analysis.headings),
        aliases: this.analysisMapper.buildAliases(frontmatterAnalysis.aliases),
        blockReferences: this.analysisMapper.buildBlockReferences(
          analysis.blockReferences
        ),
        tasks: this.analysisMapper.buildTasks(page.id, analysis.tasks),
        tags: this.analysisMapper.buildTags(page.id, analysis.tags),
        links: this.analysisMapper.buildLinks(page.id, analysis.links),
        embeds: this.analysisMapper.buildEmbeds(page.id, analysis.embeds),
      },
    };
  }
}
