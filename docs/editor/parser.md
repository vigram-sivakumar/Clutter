# Parser and source ownership

> **Review draft — not authoritative.** Prepared against `3768345ac2af63ced653088d256f192f3f714501`. Existing approved decisions and governance remain binding until coordinated cutover. Source observations are not new decisions.

The [Markdown structure and integrity contract](markdown-structure-and-integrity.md) governs whitespace, logical source ownership and structural editing. Markdown is the single document source. CodeMirror 6 transactions own document history, including table edits ([ADR-034](../adr/034-table-architecture-html-projection-active-cell-editor.md)). See [document lifecycle](../architecture/document-lifecycle.md).

The editor's [markdownLanguage.ts](../../apps/app/src/features/markdown/editor/codemirror/markdownLanguage.ts) consumes [markdownGrammarExtensions.ts](../../apps/app/src/core/vault/ingest/grammar/markdownGrammarExtensions.ts). The shared configuration includes Autolink, Strikethrough, TaskList, Table, WikiLink, Embed, Tag, Date, task completion metadata, highlight, image destination handling, bare domains, custom rules/quotes and list/paragraph boundary handling. Editor, read-only presentation and persisted ingestion use one shared document grammar. Do not introduce another persisted grammar or preference-dependent indexing. The inline-only table-cell grammar remains deliberately separate.

Indented code follows standard CommonMark; the older removal of the IndentedCode block parser was superseded on 2026-11-03. Source comments about the old compact renderer are historical references, not evidence of a second present-day renderer.

## Incremental parsing safeguard

The [fragment boundary investigation](../lezer-markdown-fragment-boundary.md) records the accepted correction to locked Lezer Markdown 1.7.2: reject fragment reuse at the exact current line start when the fragment is open-start. The guarded install-time patch covers ESM and CJS; unexpected source or version must fail. Grammar, source and decorations remain unchanged. Remove the patch only after a compatible upstream version passes the recorded regression matrix without it. This is a narrow accepted correction, not a general permission to patch dependencies.

Grammar entry points read at the pinned baseline. Exact package/patch lifecycle, precedence and regression matrix still require source/test crosswalk before cutover.

## Precedence investigation and accepted boundary

The [precedence validation](https://github.com/vigram-sivakumar/Clutter/blob/3768345ac2af63ced653088d256f192f3f714501/docs/editor-research/clutter-editor-precedence-validation.md) explains why valid CommonMark/GFM meaning takes precedence over Clutter extensions. For WikiLink and Embed, ordering before Link/Image is insufficient: the matcher must also yield to a valid built-in continuation following the closing delimiter. Preserve code/escape/entity/HTML and link-destination ownership; a semantic extension must not rescan protected ranges. The original report's mention/property proposals and exact suggested registration order are historical research, not authorisation for new syntax. See the existing semantic-token contract and actual grammar for supported forms. Retain the complete worked examples as historical evidence; do not infer a new parser or runtime test result.

## Parser research provenance

The [original parser architecture validation](https://github.com/vigram-sivakumar/Clutter/blob/3768345ac2af63ced653088d256f192f3f714501/docs/editor-research/clutter-editor-parser-architecture.md) establishes public MarkdownConfig extension ownership and distinct semantic node kinds, rejecting a generic node and an independent whole-document recognizer. Its proposed shared node-group/descriptor and feature-disable examples must be interpreted against the actual supported grammar above, not used to introduce hypothetical syntax or preference-dependent indexing. A disabled editor-only extension leaves the source unchanged. The original research and prototype limitations remain preserved; no new verification is claimed.
