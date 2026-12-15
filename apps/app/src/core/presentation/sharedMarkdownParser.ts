import { parser as baseMarkdownParser, type MarkdownParser } from '@lezer/markdown';

import { markdownGrammarExtensions, tableCellMarkdownGrammar } from '../vault/ingest/grammar/markdownGrammarExtensions';

/**
 * The one configured `@lezer/markdown` parser instance used by every
 * CM6-independent, read-only presentation surface parses with this exact
 * grammar, completely independent of
 * CodeMirror (no `EditorView`/`EditorState` involved), so it can't
 * silently disagree with the page editor about what counts as
 * bold/italic/WikiLink/Tag/Date/Embed/etc. Configured once here rather
 * than each consumer calling `.configure(...)` on its own copy — kept as
 * a shared module so every consumer uses the identical grammar.
 */
export const sharedMarkdownParser: Pick<MarkdownParser, 'parse'> =
  baseMarkdownParser.configure(markdownGrammarExtensions);

/** The active CM6 cell and inactive/clipboard projections consume
 * exactly the same inline-only grammar. The document parser retains all root block semantics. */
export const sharedTableCellParser: Pick<MarkdownParser, 'parse'> =
  baseMarkdownParser.configure(tableCellMarkdownGrammar);
