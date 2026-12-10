# Deferred Markdown features and editor UX backlog

**Recorded:** 2026-12-10  
**Status:** Deferred; research and prioritisation only. No implementation approved by this record.  
**Audit baseline:** main `912c57a2d5d7471f7b576a97f08aec64d6d7580f`. The current clipboard candidate is separate from this backlog.

## Purpose

Keep potential improvements visible without expanding the current editor stability milestone. Clutter already supports everyday Markdown: headings, paragraphs, emphasis, strikethrough, inline code, links, lists, tasks, quotes, rules, fenced and indented code, and GFM-style tables, alongside its WikiLinks, embeds, tags, dates, highlights and custom divider/list forms. This backlog is not a claim of complete CommonMark/GFM conformance or native acceptance.

## 1. Candidates for future feature work

Priorities are initial product recommendations, not commitments or measured user demand. Each item requires separate owner approval.

| Status | Feature | Example source | Priority | Scope / reason |
| --- | --- | --- | --- | --- |
| Deferred | Callouts | `> [!note]` | High | Information, tip, warning and potentially collapsible callouts. Agree variants, titles, nesting, source reveal and folding before implementation. Reuse the quote/block ownership model. |
| Investigate later | Reference-style links | `[Documentation][ref]` with `[ref]: https://example.com` | High | Standard CommonMark syntax. Native parser recognition is not proof of end-to-end resolution, editing, display or activation. Investigate full/collapsed/shortcut references, duplicate definitions, reference images, missing definitions and rename/clipboard behaviour. |
| Deferred | Mathematical equations | `$E=mc^2$`, `$$...$$` | High | Inline and display LaTeX; choose a compatible dialect, safe local rendering, source-editing rules and invalid-expression fallback. Avoid reinterpreting ordinary currency. |
| Deferred | Mermaid diagrams | Fenced code with `mermaid` info string | High | Flowcharts, sequence diagrams and other technical diagrams. Retain fenced source and an accessible fallback; review rendering safety and local/offline operation. |
| Deferred | Block-level references and embeds | `[[Note#^block-id]]`, `![[Note#^block-id]]` | Medium | Specific block targets, stable identifiers, movement, reference rewriting, backlinks and missing-target behaviour. Distinct from existing heading targets. |
| Deferred | Footnotes | `Text[^1]` with `[^1]: Source information` | Medium | Linked citations and supplementary information; agree definition ownership, numbering, navigation, multiline definitions and export. |
| Deferred | Superscript/subscript | `x^2^`, `H~2~O` (illustrative dialect only) | Low | Scientific notation and units. Syntax is not selected; inspect conflicts with strikethrough, custom divider syntax and block IDs. |
| Deferred | Hidden comments | `%%comment%%` | Low | Source-preserved author notes; agree search, previews, clipboard and reveal semantics. Not a security or privacy boundary. |

## 2. Lower-priority or deliberately constrained ideas

| Status | Feature | Example / rationale |
| --- | --- | --- |
| Deferred | Definition lists | Term followed by `: Definition`; non-core extension, limited demonstrated need. |
| Deferred | Underline | `<u>Text</u>`; no portable core Markdown underline syntax. |
| Deferred | Emoji shortcodes | `:smile:`; Unicode emoji already works, and custom emoji lists are a separate implemented feature. |
| Avoid by default | Per-character text/background colour | HTML spans or proprietary syntax undermine portable source. |
| Avoid unrestricted rendering | Raw inline/block HTML | Native HTML syntax recognition and selected safe conversions do not imply an HTML rendering feature. Do not execute arbitrary HTML; any safe subset needs separate security and portability review. |
| Deferred | Nested tags | `#work/design`; currently the tag scanner rejects nested-tag shape. A new feature must cover indexing, membership, rename/merge and navigation, not merely highlighting. |
| Investigate later | Audio/video embeds | Audit supported asset admission, local playback, media lifecycle and portable source syntax before deciding scope. |
| Deferred | Mentions | `@person`; not registered as a semantic token, and lower value for a personal note app. Avoid conflict with date syntax and email addresses. |

## 3. Editor UX backlog (not additional Markdown syntax)

- [ ] Block drag-and-drop reordering — deferred from the semantic block-selection programme.
- [ ] Slash-command insertion menu — design around existing commands and completion ownership.
- [ ] Table of contents / document outline — audit existing navigation and heading support before introducing UI.
- [ ] Table add-bar and structural editing UX — owner deferred after identifying multiple issues; investigate together, including selection retention while adding rows/columns. Do not revive abandoned partial edits.
- [ ] Copy a link to a specific block — depends on agreed block-reference semantics.
- [ ] In-note find and replace — audit existing CM6 search wiring and product navigation first.

These are candidates to investigate, not verified omissions across every application surface.

## 4. Suggested pickup order

After the current stability, selection, keyboard and clipboard verification work is accepted, consider callouts and reference-style links first, then equations and Mermaid. Review the remaining ideas according to concrete user need. The owner may reprioritise or decline any item.

## 5. Constraints and acceptance

Follow the existing [implementation workflow](../engineering/implementation-workflow.md), [frozen specification](../architecture/frozen-specification.md), [parser contract](parser.md), [block ownership](block-ownership-architecture.md), [inline preview](inline-preview.md), [semantic tokens](semantic-tokens.md), [clipboard architecture](clipboard-architecture.md) and [table ADR](../adr/034-table-architecture-html-projection-active-cell-editor.md).

Keep Markdown as the sole canonical document source; one shared grammar, one source transaction/history owner, derived rendering, no competing parser or hidden persisted block model. Before implementing a feature, settle source syntax and portability, precedence, editing and selection, undo/redo, clipboard, read-only and snapshot presentation, table-cell applicability, extraction/indexing, invalid-source behaviour, accessibility and native verification. Assess resource/security budgets where rendering or parsing introduces risk. Do not opportunistically reopen completed migrations or add new runtime features to a blocked stability candidate.

**Evidence:** source review of [shared grammar](../../apps/app/src/core/vault/ingest/grammar/markdownGrammarExtensions.ts), [editor language](../../apps/app/src/features/markdown/editor/codemirror/markdownLanguage.ts), [parser](parser.md), [semantic tokens](semantic-tokens.md), [presentation](presentation.md), and [historical feature matrix](../archive/legacy/editor-feature-matrix.md). The historical matrix is not current acceptance evidence. Reference-style links and other partially recognised constructs require targeted verification. No competitor feature claims are asserted here. No runtime tests were executed for this documentation-only record.
