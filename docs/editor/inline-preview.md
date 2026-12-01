# Inline live preview and semantic ownership

> **Review draft — not authoritative.** Prepared against `3768345ac2af63ced653088d256f192f3f714501`. Existing approved decisions and governance remain binding until coordinated cutover. Source observations are not new decisions.

## Current visibility rule

The accepted [inline region ODR v1](https://github.com/vigram-sivakumar/Clutter/blob/3768345ac2af63ced653088d256f192f3f714501/docs/editor-research/inline-live-preview-region-odr-v1.md) established a single structural mechanism, not independent pairwise fixes. Its original rule forcing all descendants of an engaged participant raw was superseded on 26 September. The pinned [inlineLivePreviewRegion.ts](../../apps/app/src/features/markdown/editor/codemirror/highlight/inlineLivePreviewRegion.ts) documents the corrected rule and implementation: each participant resolves engagement independently, widening only through flush (zero-gap, no-sibling) enclosing delimited-mark ancestors. An engaged participant reveals only its own markers; traversal still descends. A caret elsewhere inside bold text must not make a nested WikiLink or Tag raw/un-clickable. A construct that forms the entire content of enclosing markers retains coherent flush-boundary behaviour. Do not restore the whole-region short-circuit or replace it with per-combination workarounds.

The shared extension/participant mechanism owns visibility/engagement; construct-specific renderers own representation and activation policy. Non-participants are transparent to traversal. Syntax tree containment, not plugin boundaries, determines nesting. Marker conceal/reveal and intentional semantic widget replacement are distinct mechanisms; neither is universally mandatory. [DOM agreement](../markdown-dom-structure-agreement.md) preserves source fidelity and separate marker/content ownership. An independent semantic leaf's rendering must not be disabled merely by an active parent. See [inline region tests](../../apps/app/src/features/markdown/editor/codemirror/highlight/inlineLivePreviewRegion.test.ts).

## Strikethrough and geometry

The permanent [strikethrough contract](../../apps/app/src/features/markdown/editor/codemirror/highlight/STRIKETHROUGH.md) remains binding. One strike painter per character: no nested tok-strike element, no independent overlapping strike decoration over a protected semantic child, and no underline style leaking into a strike. Fix ownership of the painted range, not its colour, opacity, z-index or an extra pseudo-element. Static HTML projection and live range decorations need equivalent semantic outcomes, not identical DOM. The older compact renderer terminology must be reconciled with [current presentation](presentation.md) and production table/card consumers; do not treat retired compact rows as another renderer to maintain.

[CLAUDE.md](../../CLAUDE.md) forbids margin on CM6-managed line/block elements. Established padding/card backgrounds remain valid only where consistent with the DOM geometry contract. The later wrapper-free fenced-code decision in the [editor decision log](../editor-architecture-decisions.md) supersedes earlier blockWrappers experiments; preserve the reason, not their obsolete implementation recipe.

## Scope still to reconcile

The semantic-inline research, WikiLink grammar/resolution and date/relative-date decisions, shared activation and completion contracts, independent live/static class composition, fenced-code widgets, read-only embed and media handling still require their own full clause and source/test crosswalk. This draft is a focused correction of the inherited region-visibility and paint rules, not a replacement for the original records or their regression matrix.

## Historical CM6 rendering investigation

The [CM6 rendering architecture research](https://github.com/vigram-sivakumar/Clutter/blob/3768345ac2af63ced653088d256f192f3f714501/docs/editor-research/cm6-live-preview-rendering-architecture.md) records the failed early rendering experiment, native position/geometry constraints, decoration and atomic-range mechanics, viewport update strategy, clipboard and IME considerations, per-construct alternatives and unresolved prototype questions. It is research, not an independently binding rendering specification. Preserve the one-way document → syntax → presentation pipeline and native CM6 selection/history; do not reconstruct source from DOM or replace ordinary native text editing with a parallel cursor model. Later accepted DOM geometry, independent-participant visibility, widget ownership and wrapper-free fenced-code decisions take precedence over early recommended mark/replace choices. Preserve the original empirical evidence and distinction between source-confirmed behavior and proposed tests. Native geometry and CJK IME acceptance remain explicit verification requirements, not newly verified results.

## Inline region ODR — binding clauses and supersession

The [accepted original ODR](https://github.com/vigram-sivakumar/Clutter/blob/3768345ac2af63ced653088d256f192f3f714501/docs/editor-research/inline-live-preview-region-odr-v1.md) §4.1 and §4.4 (region-wide visibility and all descendants/siblings revealed together) are superseded by the 26 September correction above. Its §5 algorithm and §6 examples must be read under that amendment, not copied back into the implementation. Retain the remaining architectural obligations:

- §4.2: syntax-tree containment is authoritative; no parallel nesting model.
- §4.3: shared direct engagement uses inclusive boundaries; no competing predicate. Current selection/read-only qualification remains in tokenEngagement.
- §4.5–4.8: construct renderers supply their own presentation, not independent visibility policy. Plugin/file layout is not a behavioural boundary. No pairwise rules; new participants declare/register their own facts without rewriting unrelated constructs.
- §4.9: mark versus widget representation or atomic-range registration does not define a separate visibility domain; use the amended independent-participant mechanism, not the original common visibility answer.
- §4.10: block markers, heading/list/quote/HR/table ownership remain outside the inline resolver. Their current contracts and exceptions are separate.
- §4.11: one authoritative structural visibility resolution path, no duplicated traversal/predicate or stored visibility model. Direct engagement for activation is a different question from rendering and may use the shared primitive.
- §4.12 and §9: demonstrate structural invariants with representative participants, including nested and flush versus non-flush cases, rather than a combinatorial rule matrix. Preserve regression coverage for original failure cases under the amended expected results.

Original migration phases, module splits, renderer primitives and unresolved research are historical implementation context, not additional authority. The original ODR remains accessible in full, with its normative algorithm, alternatives and acceptance plan. No new decision or regression result is inferred by moving it.

Native caret and geometry changes must respect the [WebKit verification record](../testing/native-webkit.md), including independent ArrowUp and ArrowDown sweeps, horizontal navigation, negligible concealed marker geometry and trusted native input. The historical 0.05px measurement is not a mandate to reintroduce a superseded concealment technique. The original corpus and methodology remain intact.
