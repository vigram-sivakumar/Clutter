import type { Vault } from '@core/vault/models/Vault';
import type { Page } from '@core/vault/models/Page';
import type { EffectivePageState } from '@core/application/page/EffectivePageState';
import { VaultPath } from '@core/vault/ingest/VaultPath';
import { getReferencePageName } from '@core/presentation/getPageDisplayLabel';
import { formatReferenceLabel } from '@core/presentation/referenceLabels';
import {
  extractHeadingOccurrences,
  findFirstHeadingOccurrence,
  type HeadingOccurrence,
} from '@core/vault/ingest/extractors/headingSemantics';
import { splitTargetFragment } from '@core/vault/ingest/grammar/targetFragment';
import type { PageEmbedResolution, ResolvePageEmbed } from '@features/markdown/render/blocks/pageEmbedResolution';

import { findPagesByAlias, findArchivedReferenceTarget, canCreateReferencedPage } from './resolveWikiLink';
import { resolvePageIdentityIcon } from './resolvePageIdentityIcon';

/**
 * Composes `Vault` + `EffectivePageState` into the editor layer's injected
 * `ResolvePageEmbed` boundary — the CM6 note-embed rendering path
 * (`embedLivePreview.ts`/`NoteEmbedWidget.ts`) never imports either
 * directly (same "editor/feature layer never imports Vault directly"
 * boundary `resolveWikiLink.ts`/`resolveEmbedImage.ts` already respect).
 * Path/alias lookup reuses `resolveWikiLink.ts`'s exact literal-
 * path-then-alias-fallback rule (`findPagesByAlias`, exported from there)
 * rather than a second implementation of the same target-resolution logic
 * — a note embed's `![[path|alias]]` names exactly the same kind of
 * reference a WikiLink's `[[path|alias]]` does.
 *
 * Content resolution is the one deliberate difference from
 * `resolveWikiLink.ts`: `EffectivePageState.getPage(id).markdown` (session-
 * wins-over-committed, ADR-020's existing precedence) rather than
 * `page.source.markdown` — an embedded note reflects the referenced page's
 * *current* content, including a live, unsaved edit, not just what was
 * last saved. `EffectivePageState.getPage()` is synchronous and side-
 * effect-free (safe to call once per render), so this needs no new
 * subscription/session-awareness of its own.
 *
 * Heading-target embeds (`![[Page#Heading]]`, ADR-032): the target is
 * split on the first unescaped `#` (mirroring `LinkExtractor`/
 * `EmbedExtractor`'s own inline split, at Vault Ingest's ingest-time
 * granularity — this resolver's `path` is already a pre-extracted target
 * string from `scanEmbed`, a different input shape, so the two-line split
 * itself is duplicated rather than shared; the actual heading-matching
 * algorithm is not). Heading lookup and matching reuse
 * `extractHeadingOccurrences`/`findFirstHeadingOccurrence`
 * (`headingSemantics.ts`, ADR-032's shared, already-public heading
 * pipeline) against the *effective* markdown, never `Page.analysis.headings`
 * (durable-only) — keeping heading resolution consistent with the same
 * live-content principle embed content itself already follows. Section
 * boundaries are computed directly from the already-public
 * `HeadingOccurrence.from`/`.level` fields returned by
 * `extractHeadingOccurrences` — no new Vault Ingest export, no second
 * heading parser.
 */
export function createPageEmbedResolver(vault: Vault, effectivePageState?: Pick<EffectivePageState, 'getPage'>, resolveIconImage?: (reference: string) => string | null, createNote?: (path: string) => Promise<void>): ResolvePageEmbed {
  function resolvedTo(page: Page, headingQuery: string | null): PageEmbedResolution {
    // Without an effective reader, resolve the same target against the installed durable page.
    // Snapshot admission compares this result with the effective one; normal editors always inject the reader.
    const effective = effectivePageState?.getPage(page.id);
    const markdown = effective?.markdown ?? page.source.markdown;
    const pageTitle = getReferencePageName(page, effective, VaultPath.pageName(page.path));
    // The single shared source of truth for a resolved page's own
    // identity icon/emoji — the exact same computation
    // `resolveWikiLink.ts`'s own resolved WikiLink form uses, so the two
    // constructs can never silently diverge. See that module's own doc
    // comment for the full rationale.
    const { icon, emoji, iconImage } = resolvePageIdentityIcon(
      page,
      effective,
      vault.isFolderWithinReservedFolder(page.parentId, 'templates')
    );

    const iconUrl = iconImage && resolveIconImage?.(iconImage);
    const identity = { icon, emoji, ...(iconUrl && { iconUrl }) };
    if (headingQuery === null) {
      return { status: 'resolved', pageId: page.id, title: pageTitle, markdown, ...identity };
    }

    const section = resolveHeadingSection(markdown, headingQuery);
    if (!section) {
      return { status: 'unresolved-heading', pageId: page.id, displayLabel: formatReferenceLabel([pageTitle, headingQuery.trim()]) };
    }

    return {
      status: 'resolved',
      pageId: page.id,
      title: formatReferenceLabel([pageTitle, section.headingText]),
      markdown: markdown.slice(section.from, section.to),
      ...identity,
    };
  }

  return (path) => {
    // `![[Page#Heading]]` scans with `#` as an ordinary path character; the shared split (also the wiki-link
    // resolver's) separates the page from its fragment. A `^`-prefixed fragment (block reference) is
    // deliberately out of scope for embeds — it falls through to a heading lookup that matches no real
    // heading, the same 'unresolved-heading' a wrong heading name gets.
    const { pagePart: pagePath, fragment: headingQuery } = splitTargetFragment(path);

    const literal = vault.getPageByPath(`${vault.root}/${pagePath}.md`);
    if (literal) {
      return resolvedTo(literal, headingQuery);
    }

    // A bare title falls back to Inbox after an exact vault-root path, but before aliases.
    // Explicit folder-qualified paths are never redirected.
    const inboxPagePath = pagePath.includes('/') ? null : `Inbox/${pagePath}`;
    const inboxLiteral = inboxPagePath ? vault.getPageByPath(`${vault.root}/${inboxPagePath}.md`) : undefined;
    if (inboxLiteral) {
      return resolvedTo(inboxLiteral, headingQuery);
    }

    const aliasMatches = findPagesByAlias(vault, pagePath);
    if (aliasMatches.length === 1) {
      return resolvedTo(aliasMatches[0] as Page, headingQuery);
    }

    if (aliasMatches.length > 1) {
      return { status: 'ambiguous', displayLabel: VaultPath.pageName(pagePath) };
    }

    // Nothing active claims it: the note may have been archived. It still exists, so the embed shows it (found
    // by where it was archived from, by full path); several archived notes claiming the path is `ambiguous`.
    const archived =
      findArchivedReferenceTarget(vault, pagePath, true) ??
      (inboxPagePath ? findArchivedReferenceTarget(vault, inboxPagePath, true) : undefined);
    if (archived === 'ambiguous') {
      return { status: 'ambiguous', displayLabel: VaultPath.pageName(pagePath) };
    }
    if (archived?.kind === 'page') {
      return resolvedTo(archived.page, headingQuery);
    }

    const creatable = headingQuery === null && !VaultPath.extension(pagePath) && canCreateReferencedPage(vault, pagePath) && archived === undefined;
    return { status: 'unresolved', displayLabel: VaultPath.pageName(pagePath), ...(creatable && { creatable: true, ...(createNote && { create: () => createNote(pagePath) }) }) };
  };
}

/**
 * Exact text match (trimmed), first match in document order — the shared
 * `findFirstHeadingOccurrence` rule, never re-decided here. The section
 * is `[matched heading's own start, next occurrence with level <= the
 * matched heading's level, or end of document)` — the matched heading's
 * own line is included in the result (a product decision, not a parser
 * fact: the note-embed rendering path (`NoteEmbedWidget.ts`) renders
 * whatever markdown span it's given, and a heading section without its
 * own heading would read oddly as embedded content).
 */
function resolveHeadingSection(
  markdown: string,
  headingQuery: string
): { from: number; to: number; headingText: string } | null {
  const occurrences = extractHeadingOccurrences(markdown);
  const match = findFirstHeadingOccurrence(occurrences, headingQuery.trim());
  if (!match) {
    return null;
  }

  const matchIndex = occurrences.indexOf(match);
  const nextBoundary = findNextBoundary(occurrences, matchIndex, match.level);

  return { from: match.from, to: nextBoundary?.from ?? markdown.length, headingText: match.text };
}

function findNextBoundary(
  occurrences: readonly HeadingOccurrence[],
  matchIndex: number,
  matchLevel: number
): HeadingOccurrence | undefined {
  for (let i = matchIndex + 1; i < occurrences.length; i++) {
    const occurrence = occurrences[i];
    if (occurrence && occurrence.level <= matchLevel) {
      return occurrence;
    }
  }
  return undefined;
}
