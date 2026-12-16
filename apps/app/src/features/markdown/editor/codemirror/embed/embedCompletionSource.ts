import { closeCompletion, startCompletion, type CompletionResult, type CompletionSource } from '@codemirror/autocomplete';
import type { EditorState } from '@codemirror/state';
import type { EditorView } from '@codemirror/view';

import { findEmbedAt } from './embedEngagement';
import { normalizeStructuralInsertion } from '../block-ownership/structuralNormalization';
import { isStandaloneEmbed } from '../block-ownership/standaloneMediaSource';
import { wikiLinkRow } from '../wikilink/wikiLinkCompletionRow';
import { embedPageRow, embedResourceRow, type EmbedCompletion } from './embedCompletionRow';
import { serializeEmbed } from './embedSerialize';
import { splitAtFirstUnescapedPipe } from '../../../../../core/vault/ingest/grammar/wikiLinkScanner';
import { withCompletionNotice } from '../completion-popup/completionNotice';
import { referencePathVisibility } from '../completion-popup/completionRow';
import { headingCompletionResult, type GetHeadingSuggestions } from '../completion-popup/headingCompletion';
import { isTabCompletion } from '../completion-popup/completionAcceptance';
import { getImageUiState, setImageUiState, embedCompletionPresentation } from '../image/imageUiState';
import { insertedEmbedEffects } from './insertedEmbedEffects';
import { semanticBlockMode } from '../semantic-block-selection/semanticBlockMode';
import { planTerminalEditableLine } from '../block-ownership/terminalEditableLine';
import { ensureSyntaxTree } from '@codemirror/language';
import { sourceBoundaryRoles } from '../block-ownership/sourceBlockPartition';
import { syncEmbedObjectSelection } from './embedObjectSelection';
import type { EmbedTargetSuggestion, GetEmbedSuggestions } from './embedSuggestion';

/**
 * Matches from the most recent unclosed `![[` up to the cursor — a fresh,
 * in-progress Embed that hasn't closed yet. The resource-scoped
 * counterpart to WIKILINK_TRIGGER_PATTERN
 * (wikilink/wikiLinkCompletionSource.ts), with one addition: the leading
 * `!` is part of the pattern itself, not merely implied — this is exactly
 * what keeps this pattern from ever matching a bare `[[query` (no `!`
 * immediately before it), and it's also why WIKILINK_TRIGGER_PATTERN
 * needed its own explicit "reject if preceded by `!`" guard added
 * (wikiLinkCompletionSource.ts) rather than relying on this pattern's mere
 * existence to keep the two sources from racing: an unanchored `/\[\[.../`
 * still matches starting at the second bracket of `![[`, so both sources
 * would otherwise fire for the same keystroke.
 */
export const EMBED_TRIGGER_PATTERN = /!\[\[[^\]|\n]*$/;

/**
 * Shared `apply()` body — both a resource/heading suggestion insert the
 * same way, differing only in what `insert` text they compose (a
 * resource's own `path`, or `${pagePart}#${heading}` for a heading
 * suggestion — see `toCompletion`/`toHeadingCompletion`).
 * Final acceptance renders/selects every standalone embed. Tab instead keeps source editable.
 * A terminal standalone embed reserves a real editable line in the same source edit.
 */
function applyEmbedInsert(insert: string, view: EditorView, from: number, to: number): boolean {
  const state = view.state;
  const existing = findEmbedAt(state, from);
  const original = state.changes({ from, to, insert });
  const originalStart = existing?.from ?? from;
  const provisionalEnd = existing ? existing.to + insert.length - (to - from) : from + insert.length;
  const normalized = normalizeStructuralInsertion(state, original);
  let changes = normalized.changes;
  const embedStart = normalized.boundaries.mapPos(original.mapPos(originalStart, -1), 1);
  const embedEnd = normalized.boundaries.mapPos(provisionalEnd, -1);
  if (state.field(semanticBlockMode, false) !== undefined) {
    const preview = state.update({ changes, filter: false }).state;
    if (ensureSyntaxTree(preview, preview.doc.length, 100)) {
      const roles = sourceBoundaryRoles(preview);
      const last = roles?.raw[roles.raw.length - 1];
      if (last?.kind === 'Embed' && last.from <= embedStart && last.to >= embedEnd) {
        const terminal = planTerminalEditableLine(state, changes);
        if (!terminal) return false;
        changes = terminal.changes;
      }
    }
  }

  if (isTabCompletion(view)) {
    // The same standalone boundary planner applies to progressive
    // completion. Stay in the existing raw-first-leave lifecycle, not
    // inside a replacement widget; keep occurrence presentation metadata.
    const provisionalCaret = existing ? from + insert.length : provisionalEnd - 2;
    const caret = normalized.boundaries.mapPos(provisionalCaret, -1);
    const scratch = state.update({ changes, selection: { anchor: caret } }).state;
    const node = findEmbedAt(scratch, embedStart);
    const effects = node && isStandaloneEmbed(scratch, node)
      ? [setImageUiState.of({
          pos: node.from, to: node.to,
          state: { ...getImageUiState(scratch, node.from, node.to), revealed: false, pendingFirstLeave: true },
        }), embedCompletionPresentation.of({ from: node.from, to: node.to, mode: 'raw', source: scratch.sliceDoc(node.from, node.to) })]
      : [];
    const expected = changes.apply(state.doc);
    view.dispatch({ changes, selection: { anchor: caret }, effects, scrollIntoView: true });
    const accepted = view.state !== state && view.state.doc.eq(expected);
    if (accepted) { closeCompletion(view); syncEmbedObjectSelection(view); }
    return accepted;
  }

  // The target is a real parsed node only in its allowed grammar context.
  // Mixed protected contexts stay raw and do not receive block selection.
  const scratch = state.update({ changes, selection: { anchor: embedEnd } });
  const node = findEmbedAt(scratch.state, embedStart);
  if (!node || !isStandaloneEmbed(scratch.state, node)) {
    const expected = changes.apply(state.doc);
    view.dispatch({ changes, selection: { anchor: embedEnd }, userEvent: 'input.complete' });
    return view.state !== state && view.state.doc.eq(expected);
  }

  const effects = insertedEmbedEffects(scratch.state, node.from, node.to);
  // Finishing an explicitly editable occurrence must be reversible back
  // to its real source caret, rather than restoring that caret in a card.
  if (existing && getImageUiState(state, existing.from, existing.to).pendingFirstLeave) {
    effects.push(embedCompletionPresentation.of({ from: node.from, to: node.to, mode: 'selected', source: scratch.state.sliceDoc(node.from, node.to) }));
  }
  view.dispatch({ changes, selection: { anchor: embedEnd }, effects, scrollIntoView: true, userEvent: 'input.complete' });
  const accepted = view.state !== state && view.state.doc.eq(changes.apply(state.doc));
  if (accepted) syncEmbedObjectSelection(view);
  return accepted;
}

function toCompletion(
  suggestion: EmbedTargetSuggestion,
  insertText: (path: string) => string,
  showPath: boolean
): EmbedCompletion {
  const completion: EmbedCompletion = {
    label: suggestion.kind === 'create' ? `Create “${suggestion.path}”` : suggestion.kind === 'page' && suggestion.alias ? `${suggestion.title} (${suggestion.alias})` : suggestion.title,
    suggestion,
    ...(suggestion.kind === 'create' || suggestion.kind === 'folder' ? wikiLinkRow(suggestion, showPath) : suggestion.kind === 'page' ? embedPageRow(suggestion, showPath) : embedResourceRow(suggestion, showPath)),
    apply(view, _completion, from, to) {
      if (suggestion.kind === 'folder') {
        // Existing folder navigation is source-only. Never complete a folder as an embed.
        if (view.state.readOnly) return;
        const before = view.state;
        const existing = findEmbedAt(before, from);
        const insert = existing ? suggestion.path : serializeEmbed(suggestion.path).slice(0, -2);
        const changes = before.changes({ from, to, insert });
        const expected = changes.apply(before.doc);
        view.dispatch({ changes, selection: { anchor: from + insert.length }, userEvent: 'input.type' });
        if (view.state !== before && view.state.doc.eq(expected)) startCompletion(view);
        return;
      }
      const accepted = applyEmbedInsert(insertText(suggestion.path), view, from, to);
      if (accepted && suggestion.kind === 'create') suggestion.create();
    },
  };

  return completion;
}

export interface EmbedReferenceZone {
  /** Start of the reference text, right after the opening `![[`. */
  readonly from: number;
  /** End of the reference text — right before the existing `|`, or right before the closing `]]` when there's no alias. */
  readonly to: number;
}

/**
 * Returns the reference-zone range of the already-closed Embed at `pos`,
 * if `pos` sits within it (inclusive of its own boundaries) — `null` if
 * `pos` isn't inside any closed Embed at all, or is past the reference
 * zone (inside the alias, if the syntax happens to carry one — see
 * embedScanner.ts's doc comment on why this milestone doesn't build any
 * alias-editing affordance even though the underlying grammar permits the
 * syntax). Mirrors wikilink/wikiLinkCompletionSource.ts's
 * `referenceZoneAt` exactly, one node type over.
 */
export function embedReferenceZoneAt(state: EditorState, pos: number): EmbedReferenceZone | null {
  const existing = findEmbedAt(state, pos);
  if (!existing) {
    return null;
  }

  // The reference text starts right after the opening `![[` — three
  // characters in, unlike WikiLink's two (`[[`).
  const from = existing.from + 3;
  const raw = state.sliceDoc(from, existing.to);
  const { pipeIndex } = splitAtFirstUnescapedPipe(raw);
  const to = pipeIndex !== null ? from + pipeIndex : existing.to - 2;

  return pos >= from && pos <= to ? { from, to } : null;
}

function buildResult(
  from: number,
  to: number,
  query: string,
  suggestions: GetEmbedSuggestions,
  insertText: (path: string) => string
): CompletionResult | null {
  const items = suggestions(query);
  if (items.length === 0 && !items.notice) {
    return null;
  }

  const showPaths = referencePathVisibility(items, query);
  return {
    from,
    to,
    options: withCompletionNotice(items.notice, items.map((suggestion, index) => toCompletion(suggestion, insertText, showPaths[index]!))),
    // Suggestions are already filtered by the app-layer suggester's own
    // substring match — same reasoning wikiLinkCompletionSource.ts's
    // buildResult already documents: CM6's own fuzzy re-filter/re-rank on
    // top would be a second, competing matching algorithm over the same
    // list.
    filter: false,
  };
}

/**
 * Embed's `CompletionSource` — the resource-scoped counterpart to
 * wikilink/wikiLinkCompletionSource.ts's `wikiLinkCompletionSource`, same
 * two-branch shape: a fresh, not-yet-closed `![[query`, or the cursor
 * sitting inside the reference portion of an already-closed
 * `![[reference]]`. See that file's own doc comment for the full reasoning
 * behind this shape — repeated here only where Embed's behavior actually
 * differs:
 *
 * - No alias-insertion variant: unlike WikiLink's `|`-key command
 *   (wikiLinkAutocomplete.ts), accepting an Embed suggestion always
 *   inserts the full `![[path]]` in the fresh case, or just the bare path
 *   in the reference-zone-edit case — there is no "commit as reference,
 *   keep editing the display name" flow for this milestone.
 * - Create runs only after accepted source insertion.
 *
/**
 * ADR-032: once the typed target contains `#`, suggestions switch from
 * resource targets to headings within that one already-typed page — never a
 * second `CompletionSource`/trigger/`autocompletion()` registration, just a
 * content-based branch inside this same source. That branch is the one
 * shared `headingCompletionResult` (completion-popup/headingCompletion.ts),
 * the same one `[[Page#` uses; only how the finished target is inserted
 * (`applyEmbedInsert`) is Embed's own.
 */
export function embedCompletionSource(
  getSuggestions: () => GetEmbedSuggestions | undefined,
  getHeadingSuggestions: () => GetHeadingSuggestions | undefined = () => undefined,
  canEmbedPage: (path: string) => boolean = () => true,
): CompletionSource {
  return (context) => {
    const suggestions = getSuggestions();
    if (!suggestions) {
      return null;
    }

    const allowedSuggestions: GetEmbedSuggestions = (query) => {
      const found = suggestions(query);
      return Object.assign(found.filter(item => item.kind !== 'page' || canEmbedPage(item.path)), { notice: found.notice });
    };
    const allowedHeadingSuggestions: GetHeadingSuggestions = (path, query) =>
      canEmbedPage(path) ? getHeadingSuggestions()?.(path, query) ?? [] : [];

    const zone = embedReferenceZoneAt(context.state, context.pos);
    if (zone) {
      // Checked against the FULL zone reference (pipe-split for a `|alias`
      // if present, but not yet slash-narrowed) — a heading query's page
      // portion must keep any folder prefix, unlike the resource-query
      // "visible segment" narrowing below, which only ever applies once
      // it's confirmed there's no `#` to handle instead.
      const zoneReference = splitAtFirstUnescapedPipe(context.state.sliceDoc(zone.from, zone.to)).reference;
      const headingResult = headingCompletionResult(
        zoneReference,
        zone.from,
        zone.to,
        allowedHeadingSuggestions,
        (view, target, from, to) => applyEmbedInsert(target, view, from, to)
      );
      if (headingResult !== undefined) {
        return headingResult;
      }
      // Keep the full qualified path; Create must never lose the folder prefix.
      return buildResult(zone.from, zone.to, zoneReference, allowedSuggestions, (path) => path);
    }

    // `embedReferenceZoneAt` returning `null` covers two cases the
    // fresh-Embed branch below must not also match: the cursor is past the
    // reference portion of a closed Embed (ordinary text editing), or it
    // isn't inside any closed Embed at all. Only the latter should fall
    // through.
    if (findEmbedAt(context.state, context.pos)) {
      return null;
    }

    const match = context.matchBefore(EMBED_TRIGGER_PATTERN);
    if (!match) {
      return null;
    }

    const query = match.text.slice(3);
    const headingResult = headingCompletionResult(
      query,
      match.from,
      context.pos,
      allowedHeadingSuggestions,
      (view, target, from, to) => applyEmbedInsert(serializeEmbed(target), view, from, to)
    );
    if (headingResult !== undefined) {
      return headingResult;
    }

    return buildResult(match.from, context.pos, query, allowedSuggestions, (path) => serializeEmbed(path));
  };
}
