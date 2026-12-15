import { markdown } from '@codemirror/lang-markdown';
import { ensureSyntaxTree, language, syntaxTree, syntaxTreeAvailable } from '@codemirror/language';
import { EditorState, type ChangeSet } from '@codemirror/state';

import { fencedCodeLanguageDescriptions } from './fencedCode/fencedCodeLanguages';
import { markdownGrammarFor, tableCellMarkdownGrammar } from '../../../../core/vault/ingest/grammar/markdownGrammarExtensions';
import { readEnableEmojiLists } from '@shared/helpers/enableEmojiListsPreference';

/**
 * Markdown language support, scoped to a deliberate GFM subset plus the
 * WikiLink extension (§4):
 *
 * - `TaskList` (checklists) and `Strikethrough` are v1-scoped per the
 *   interaction spec.
 * - `Autolink` is enabled specifically so the future `@`-family precedence
 *   rule (`after: "Autolink"`) has something real to test against once
 *   that parser exists.
 * - `Table` is enabled (Phase 0 of the table milestone,
 *   docs/archive/legacy/editor-feature-matrix.md — grammar only, no Live Preview
 *   rendering yet: an unstyled pipe table still shows its raw `|`/`-`
 *   syntax exactly as before this change). Registered `before:
 *   "SetextHeading"` by GFM's own bundle — confirmed empirically this
 *   only reclassifies text where the underline row *itself* also forms a
 *   valid pipe-delimiter row (`"A|B\n-|-"`); an ordinary Setext heading,
 *   even one whose heading line contains a stray `|`, is unaffected (see
 *   the Setext/Table precedence tests in
 *   `markdownLanguage.regression.test.ts`).
 * - `wikiLinkSyntax` registers the `WikiLink` node through the same public
 *   `MarkdownConfig` mechanism GFM itself uses — no second parser.
 * - `tagSyntax` registers the `Tag` node the same way — the first
 *   validation of the §11 stop-gate review's "two-kind proof, not one"
 *   plan (docs/archive/legacy/editor-research/clutter-editor-semantic-tokens-audit.md):
 *   a second concrete semantic-token kind, built entirely on the same
 *   generic `semanticToken/*` mechanism WikiLink already proved out, with
 *   zero changes to that mechanism itself.
 * - `dateSyntax` registers the `Date` node — the first `@`-family
 *   construct (`@YYYY-MM-DD`). Context-free by construction: this parser
 *   never inspects surrounding block context (task checkbox or not) to
 *   decide whether something is a `Date` node — it always is. Task
 *   due-date semantics are assembled entirely downstream, by
 *   `TaskExtractor.ts`'s own independent bare-date recognition, never by
 *   this grammar.
 *
 * `Mention` and `PropertyToken` are not registered here yet — `dateSyntax`
 * is deliberately the first, not a generalized "AtSyntax" for all of
 * them, per the "leave an extension point, don't build the coordinator"
 * posture already applied to Tag.
 *
 * `codeLanguages: fencedCodeLanguageDescriptions` is `@codemirror/lang-markdown`'s
 * own native option for resolving a fenced code block's info string to a
 * nested language parser (via `@lezer/markdown`'s `parseCode`) — see
 * `fencedCode/fencedCodeLanguages.ts` for the registered set and
 * `fencedCode/fencedCodeHighlighting.ts` (wired separately, in
 * `buildEditorExtensions.ts`) for how the resulting nested trees get
 * highlighted without recoloring Markdown's own tags.
 */
/**
 * `addKeymap: false`: this returns the language and grammar only, with no
 * key bindings at all. `markdownKeymap`'s two bindings are re-registered,
 * at the same `Prec.high` and with `deleteMarkupBackward` unchanged, by
 * `enter/markdownEnterKeymap.ts` — which needs to configure the Enter
 * command (`nonTightLists: false`) and prepend two narrow handlers for the
 * empty-continuation cases CM6 leaves unhandled. Leaving `addKeymap` on
 * would install a second, competing Enter binding at the same precedence;
 * see `docs/decisions/editor-decision-log.md`'s forensic note on
 * hand-rolled keymaps racing lang-markdown's own defaults.
 *
 * Any caller mounting this for real editing must wire `markdownEnterKeymap()`
 * alongside it. Callers that only need the parser (tests reaching for
 * `.language`, decoration suites) are unaffected.
 */
export function markdownLanguageExtension(options: { readonly emojiLists?: boolean } = {}) {
  return markdown({
    // The *Enable emoji lists* setting picks the grammar: off leaves out `emojiListSyntax` itself, so an emoji-led
    // line parses as a plain `Paragraph` rather than being hidden or restyled after the fact. An editor passes its
    // own value (and is remounted when the setting changes); everything else reads the saved setting.
    extensions: markdownGrammarFor(options.emojiLists ?? readEnableEmojiLists()),
    addKeymap: false,
    codeLanguages: fencedCodeLanguageDescriptions,
  });
}

/** Shared table-cell grammar: native CM6 inline editing, no block
 * parser, fenced language loader or Markdown block keymap. */
export function tableCellMarkdownLanguageExtension() {
  return markdown({ extensions: tableCellMarkdownGrammar, addKeymap: false });
}

/** Grammar-only proof of a proposed root edit, using the mounted language
 * (not a fresh preference read). No filters, history or rendering are
 * installed. */
export function createMarkdownProofState(state: EditorState, changes: ChangeSet): EditorState | null {
  const active = state.facet(language);
  if (!active) return null;
  return completeMarkdownProofState(EditorState.create({ doc: changes.apply(state.doc), extensions: active.extension }));
}

/** Advance a previously returned, isolated grammar-only proof. The
 * caller owns the exact net change between proposals; never pass a
 * live editor state. CM6 maps its own native parser fragments. */
export function reviseMarkdownProofState(proof: EditorState, changes: ChangeSet): EditorState | null {
  return completeMarkdownProofState(proof.update({ changes, filter: false }).state);
}

function completeMarkdownProofState(proof: EditorState): EditorState | null {
  const complete = ensureSyntaxTree(proof, proof.doc.length, 5000);
  if (!complete || complete.length !== proof.doc.length) return null;
  // ensureSyntaxTree advances CM6's mutable parse context, not the
  // immutable language field read by syntaxTree. Publish the completed
  // tree on this disposable state using the same empty-update mechanism
  // as CM6 forceParsing. No editor dispatch, filters or history.
  const published = syntaxTree(proof) === complete ? proof : proof.update({ filter: false }).state;
  return syntaxTreeAvailable(published, published.doc.length) &&
    syntaxTree(published).length === published.doc.length ? published : null;
}
