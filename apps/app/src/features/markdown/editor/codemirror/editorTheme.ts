import type { Extension } from '@codemirror/state';
import { EditorView } from '@codemirror/view';

/**
 * Baseline visual wiring between CM6 and Clutter's own design-token
 * system (`design-system/theme.css`), not editor behavior — kept
 * separate from `createEditorView.ts`'s plain-text foundation comment
 * ("no ... decorations, or semantic-token behavior") since this is
 * theming, not a feature layer.
 *
 * No `.cm-content` `caret-color` rule here: `drawSelection()`
 * (`createEditorView.ts`) is the current rendering baseline, and it
 * bundles `hideNativeSelection` — a `Prec.highest` `EditorView.theme()`
 * forcing `.cm-content`/`.cm-line { caret-color: transparent !important }`
 * unconditionally. `Prec.highest` beats any other style module regardless
 * of source order (confirmed by reading `@codemirror/view`'s own
 * `drawSelection` source, not assumed), so a `caret-color` rule here could
 * never actually win — it would be dead styling, not a fallback. The
 * caret CM6 draws instead is `.cm-cursor`, styled in `MarkdownEditor.css`
 * (`.cm-editor.cm-focused .cm-cursor { border-left-color:
 * var(--foreground-primary) }`), which is where theme-token-driven caret
 * color actually lives now.
 *
 * Clutter does not install an active-line highlighter. Selection color
 * overrides CM6's baseTheme through EditorView.theme(), so the design
 * system's --surface-selection token is authoritative in both themes.
 * drawSelection() suppresses native selection paint.
 *
 * A second, more specific rule is required for the *focused* state, and
 * it must start with a bare `&` — not a specificity concern, a selector-
 * compilation one. `EditorView.theme()`'s selector compiler
 * (`buildTheme`'s `finish()`, `@codemirror/view`) only compounds its
 * auto-generated scope class onto a selector's first compound when that
 * selector starts with `&`; otherwise it just prepends the scope class
 * with a *space* (a separate-ancestor descendant combinator, not a
 * compound). A selector written as plain
 * `'.cm-focused > .cm-scroller > .cm-selectionLayer .cm-selectionBackground'`
 * therefore compiles to `.ͼX .cm-focused > ...` — requiring the scope
 * class to be an ancestor of an element carrying `.cm-focused`, which
 * can never match, since both classes actually live on the same
 * `.cm-editor` element. Confirmed directly, not inferred: `element.matches()`
 * against the real `.cm-selectionBackground` node in a running editor
 * returned `false` for that selector shape, and `true` once rewritten
 * with a leading `&` (`&.cm-focused > ...`, compiling to the correct
 * compound `.ͼX.cm-focused > ...`, mirroring `drawSelection()`'s own
 * `&light.cm-focused > .cm-scroller > .cm-selectionLayer .cm-selectionBackground`
 * shape). `&` here is CM6's generic "this rule's scope" token, not
 * `&light`/`&dark` — it does no theme branching of its own.
 */
export function editorTheme(): Extension {
  return (theme ??= EditorView.theme({
    '.cm-selectionBackground': {
      background: 'var(--surface-selection)',
    },
    '&.cm-focused > .cm-scroller > .cm-selectionLayer .cm-selectionBackground': {
      background: 'var(--surface-selection)',
    },
  }));
}

/**
 * Built once. `EditorView.theme()` creates a new style module with its own generated class names every time it
 * is called, and each view that carries one mounts its rules into the document and never removes them — so a
 * theme built per call grew the document's stylesheet by one copy per `EditorView` ever created (the main
 * editor, every note embed, every References preview), which a CPU profile of a 50-preview page showed as most
 * of the time spent creating them. A theme is an immutable extension: one instance serves any number of views,
 * and a document mounts its rules once.
 */
let theme: Extension | undefined;
