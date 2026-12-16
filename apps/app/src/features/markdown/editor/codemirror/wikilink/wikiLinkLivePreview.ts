import { refreshInlinePresentation } from '../highlight/refreshEditorPresentation';
import { syntaxTree } from '@codemirror/language';
import { Prec, type Extension, type Range } from '@codemirror/state';
import {
  Decoration,
  type DecorationSet,
  EditorView,
  ViewPlugin,
  type PluginValue,
  type ViewUpdate,
} from '@codemirror/view';
import { collectActiveInlineClasses } from '../highlight/inlineLivePreviewParticipants';
import { isConstructEngaged } from '../semantic-token/tokenEngagement';
import { embedAsWikiLinkPresentation, getWikiLinkMarkerRanges, renderEmbedAsWikiLink, renderWikiLink } from './wikiLinkDecorations';
import { scanEmbed } from '@core/vault/ingest/grammar/embedScanner';
import type { ResolveWikiLink } from './wikiLinkResolution';
import type { WikiLinkSourceContext } from '@core/vault/ingest/grammar/wikiLinkScanner';
import { wikiLinkSourceContextForNode } from '@core/vault/ingest/grammar/wikiLinkSyntax';

/**
 * WikiLink's own, standalone visibility mechanism — deliberately outside
 * `inlineLivePreviewRegion.ts`. At rest: `renderWikiLink` produces the
 * compact at-rest widget, atomic. Engaged: nothing is decorated at all —
 * the complete raw source (`[[`, the full folder-qualified path if any,
 * filename, `|alias` if present, `]]`) is ordinary, undecorated document
 * text, so CM6's own default cursor motion, selection, and Backspace/
 * Delete apply with no interception of any kind. This matches the
 * ordinary reveal-on-engagement contract every other construct in this
 * codebase follows (Tag, Date, headings, emphasis, ...): engaged means the
 * actual document text, in full, with nothing concealed and nothing
 * wrapped.
 *
 * **History, kept for context (full record in
 * docs/decisions/editor-decision-log.md): two workarounds were tried here
 * and both were removed once shown unnecessary.** (1) Folder-path
 * concealment while engaged, paired with a bespoke ArrowLeft/ArrowRight
 * keymap to hop over the hidden text — removed 2026-09-09 once an audit
 * found WikiLink was the only construct whose engaged state didn't show
 * real source. (2) A `Decoration.mark({})` wrapping the engaged text,
 * added to work around a suspected WebKit/Tauri native-caret desync at the
 * bare-text/bare-text seam next to a freshly-revealed slash-free WikiLink
 * — removed once confirmed there is no longer any caret problem to work
 * around: with no concealment left anywhere in this file, the mark had no
 * class, no attributes, and no styling — nothing left for it to do.
 *
 * Reuses `isConstructEngaged` (`tokenEngagement.ts`) unchanged — the exact
 * same engagement check every other construct uses, just evaluated from
 * this file's own tree scan instead of the shared traversal's.
 *
 * **Corrected 2026-09-26 (nested-inline-rendering generic fix):** the
 * engagement check widens through `widenThroughFlushAncestors`
 * (`tokenEngagement.ts`, reached via `isConstructEngaged`) instead of the
 * retired `widenToEnclosingDelimitedRegion` — flush (zero-gap, no-sibling)
 * ancestors only, not every enclosing delimited-mark ancestor
 * unconditionally. A WikiLink that is a *sibling* of other content inside
 * an engaged ancestor (`**bold text [[Page]] more**` with the caret in
 * "bold text") now correctly stays a compact widget, where it previously
 * went raw purely because the caret was elsewhere in the same enclosing
 * StrongEmphasis. `**[[Page]]**`-style zero-gap nesting (WikiLink is the
 * ancestor's *entire* content) is unaffected — see
 * `widenThroughFlushAncestors`'s own doc comment and this file's own test
 * suite's "regression: engagement boundary matches the enclosing formatting
 * region, no gap" block, which still passes unchanged. This also
 * incidentally resolves this file's own previously-documented "KNOWN
 * LIMITATION" (a WikiLink nested in a Link label falsely widened by the
 * Link's own bracket pair) as a side effect of the same generic fix, since
 * a WikiLink that isn't flush against Link's own marks no longer widens
 * through it at all.
 *
 * **Further corrected 2026-09-27 (active-parent-formatting fix):**
 * `collectActiveInlineClasses` (below, `../highlight/inlineLivePreviewParticipants`)
 * now also takes `view.state` — an *active* enclosing construct (e.g. the
 * caret sitting elsewhere inside an engaged Strikethrough) no longer
 * contributes its own content class (`tok-strike`) onto this WikiLink's
 * root, even though the WikiLink itself stays correctly rendered as a
 * compact widget. See that function's own doc comment for the full
 * mechanism — this file passes `state` through unchanged, no WikiLink-
 * specific logic added here.
 */
function buildDecorations(
  view: EditorView,
  getResolver: () => ResolveWikiLink | undefined,
  sourceContext?: WikiLinkSourceContext
): { decorations: DecorationSet; atomic: DecorationSet } {
  const ranges: Range<Decoration>[] = [];
  const atomicRanges: Range<Decoration>[] = [];

  for (const { from, to } of view.visibleRanges) {
    syntaxTree(view.state).iterate({
      from,
      to,
      enter: (node) => {
        const projectedEmbed = node.name === 'Embed' && view.state.facet(embedAsWikiLinkPresentation);
        if (node.name !== 'WikiLink' && !projectedEmbed) {
          return;
        }

        if (node.to > view.state.doc.lineAt(node.from).to) {
          // A Decoration.replace() spanning a line break from this
          // ViewPlugin would throw "Decorations that replace line breaks
          // may not be specified via plugins" — the scanner
          // (wikiLinkScanner.ts) never emits a WikiLink node crossing a
          // physical line break, but this guards the invariant directly.
          return;
        }

        const context = sourceContext ?? wikiLinkSourceContextForNode(node.node);
        if (!projectedEmbed && isConstructEngaged(view.state, node.node)) {
          // Engaged: the raw source stays ordinary, undecorated document
          // text — see this function's own doc comment above — except for
          // its own `[[`/`|`/`]]` punctuation, which now paints via the
          // shared `cm-marker` contract (marker-color unification), the
          // same treatment Emphasis/Link/Autolink's engaged marks already
          // get. This is additive only: no widget, no atomic range, no
          // change to which text is real vs. concealed.
          const raw = view.state.sliceDoc(node.from, node.to);
          for (const { from, to } of getWikiLinkMarkerRanges(raw, context)) {
            ranges.push(
              Decoration.mark({ class: 'cm-marker cm-wikilink-marker' }).range(node.from + from, node.from + to)
            );
          }
          return;
        }

        const raw = view.state.sliceDoc(node.from, node.to);
        const extraClasses = [...collectActiveInlineClasses(node, view.state)];
        const embed = projectedEmbed ? scanEmbed(raw, 0) : null;
        const widget = projectedEmbed
          ? (embed ? renderEmbedAsWikiLink(embed.path, embed.alias, getResolver, extraClasses) : null)
          : renderWikiLink(raw, getResolver, extraClasses, context);
        if (!widget) {
          return;
        }
        const range = Decoration.replace({ widget }).range(node.from, node.to);
        ranges.push(range);
        atomicRanges.push(range);
      },
    });
  }

  return { decorations: Decoration.set(ranges, true), atomic: Decoration.set(atomicRanges, true) };
}

interface WikiLinkLivePreviewPlugin extends PluginValue {
  decorations: DecorationSet;
  atomic: DecorationSet;
}

export function wikiLinkLivePreview(getResolver: () => ResolveWikiLink | undefined, context?: WikiLinkSourceContext): Extension {
  const plugin = ViewPlugin.fromClass<WikiLinkLivePreviewPlugin>(
    class implements WikiLinkLivePreviewPlugin {
      decorations: DecorationSet;
      atomic: DecorationSet;

      constructor(view: EditorView) {
        ({ decorations: this.decorations, atomic: this.atomic } = buildDecorations(view, getResolver, context));
      }

      update(update: ViewUpdate) {
        if (update.docChanged || update.viewportChanged || update.selectionSet ||
            update.transactions.some(tr => tr.effects.some(effect => effect.is(refreshInlinePresentation)))) {
          ({ decorations: this.decorations, atomic: this.atomic } = buildDecorations(update.view, getResolver, context));
        }
      }
    },
    { decorations: (p) => p.decorations }
  );

  const atomic = EditorView.atomicRanges.of((view) => view.plugin(plugin)?.atomic ?? Decoration.none);

  // Prec.high: keeps this extension self-contained rather than relying on
  // where MarkdownEditor.tsx happens to list it. CM6 nests mark/widget
  // decorations by facet precedence, not by range containment alone (see
  // Decoration.mark's own doc comment in @codemirror/view) — the enclosing
  // StrongEmphasis/Strikethrough/etc. content mark (inlineLivePreviewRegion,
  // default precedence) must not out-rank the WikiLink widget, or it gets
  // split at the widget's boundary instead of wrapping it. Verified by a
  // controlled A/B: swapping only registration order changed a bare
  // `<span class="tok-wikilink">` sibling into the correct
  // `tok-strong > tok-wikilink` nesting.
  return Prec.high([plugin, atomic]);
}
