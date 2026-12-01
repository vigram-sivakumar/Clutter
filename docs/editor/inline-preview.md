# Inline live preview and semantic ownership

> **Review draft — not authoritative.** Prepared against `3768345ac2af63ced653088d256f192f3f714501`. Existing approved decisions and governance remain binding until coordinated cutover. Source observations are not new decisions.

## Current visibility rule

The accepted [inline region ODR v1](../editor-research/inline-live-preview-region-odr-v1.md) established a single structural mechanism, not independent pairwise fixes. Its original rule forcing all descendants of an engaged participant raw was superseded on 26 September. The pinned [inlineLivePreviewRegion.ts](../../apps/app/src/features/markdown/editor/codemirror/highlight/inlineLivePreviewRegion.ts) documents the corrected rule and implementation: each participant resolves engagement independently, widening only through flush (zero-gap, no-sibling) enclosing delimited-mark ancestors. An engaged participant reveals only its own markers; traversal still descends. A caret elsewhere inside bold text must not make a nested WikiLink or Tag raw/un-clickable. A construct that forms the entire content of enclosing markers retains coherent flush-boundary behaviour. Do not restore the whole-region short-circuit or replace it with per-combination workarounds.

The shared extension/participant mechanism owns visibility/engagement; construct-specific renderers own representation and activation policy. Non-participants are transparent to traversal. Syntax tree containment, not plugin boundaries, determines nesting. Marker conceal/reveal and intentional semantic widget replacement are distinct mechanisms; neither is universally mandatory. [DOM agreement](../markdown-dom-structure-agreement.md) preserves source fidelity and separate marker/content ownership. An independent semantic leaf's rendering must not be disabled merely by an active parent. See [inline region tests](../../apps/app/src/features/markdown/editor/codemirror/highlight/inlineLivePreviewRegion.test.ts).

## Strikethrough and geometry

The permanent [strikethrough contract](../../apps/app/src/features/markdown/editor/codemirror/highlight/STRIKETHROUGH.md) remains binding. One strike painter per character: no nested tok-strike element, no independent overlapping strike decoration over a protected semantic child, and no underline style leaking into a strike. Fix ownership of the painted range, not its colour, opacity, z-index or an extra pseudo-element. Static HTML projection and live range decorations need equivalent semantic outcomes, not identical DOM. The older compact renderer terminology must be reconciled with [current presentation](presentation.md) and production table/card consumers; do not treat retired compact rows as another renderer to maintain.

[CLAUDE.md](../../CLAUDE.md) forbids margin on CM6-managed line/block elements. Established padding/card backgrounds remain valid only where consistent with the DOM geometry contract. The later wrapper-free fenced-code decision in the [editor decision log](../editor-architecture-decisions.md) supersedes earlier blockWrappers experiments; preserve the reason, not their obsolete implementation recipe.

## Scope still to reconcile

The semantic-inline research, WikiLink grammar/resolution and date/relative-date decisions, shared activation and completion contracts, independent live/static class composition, fenced-code widgets, read-only embed and media handling still require their own full clause and source/test crosswalk. This draft is a focused correction of the inherited region-visibility and paint rules, not a replacement for the original records or their regression matrix.
