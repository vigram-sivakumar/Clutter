# Parser and source ownership

> **Review draft — not authoritative.** Prepared against `3768345ac2af63ced653088d256f192f3f714501`. Existing approved decisions and governance remain binding until coordinated cutover. Source observations are not new decisions.

Markdown is the single document source. CodeMirror 6 transactions own document history, including table edits ([ADR-034](../adr/034-table-architecture-html-projection-active-cell-editor.md)). See [document lifecycle](../architecture/document-lifecycle.md).

The editor's [markdownLanguage.ts](../../apps/app/src/features/markdown/editor/codemirror/markdownLanguage.ts) consumes [markdownGrammarExtensions.ts](../../apps/app/src/core/vault/ingest/grammar/markdownGrammarExtensions.ts). The shared configuration includes Autolink, Strikethrough, TaskList, Table, WikiLink, Embed, Tag, Date, task completion metadata, highlight, image destination handling, bare domains, custom rules/quotes and list/paragraph boundary handling. Persisted/ingest consumers use the emoji-list-enabled grammar; the editor preference can select the variant without that extension. Do not introduce another persisted grammar or preference-dependent indexing.

Indented code follows standard CommonMark; the older removal of the IndentedCode block parser was superseded on 2026-11-03. Source comments about the old compact renderer are historical references, not evidence of a second present-day renderer.

## Incremental parsing safeguard

The [fragment boundary investigation](../lezer-markdown-fragment-boundary.md) records the accepted correction to locked Lezer Markdown 1.7.2: reject fragment reuse at the exact current line start when the fragment is open-start. The guarded install-time patch covers ESM and CJS; unexpected source or version must fail. Grammar, source and decorations remain unchanged. Remove the patch only after a compatible upstream version passes the recorded regression matrix without it. This is a narrow accepted correction, not a general permission to patch dependencies.

Grammar entry points read at the pinned baseline. Exact package/patch lifecycle, precedence and regression matrix still require source/test crosswalk before cutover.
