# CodeMirror 6 capability research and Clutter adoption guide

**Status:** Research, not an implementation specification or approval to change the editor.  
**Date:** 2026-12-06  
**Source baseline:** [84a796f662e520592771d9dfc5f833b7924fa187](https://github.com/vigram-sivakumar/Clutter/commit/84a796f662e520592771d9dfc5f833b7924fa187), testing/css-refinements.  
**Evidence:** Upstream public documentation and pinned Clutter source/lockfile review. No runtime experiment, native WebKit check, dependency update or test execution in this research pass.

## 1. Purpose and conclusion

Use the existing CodeMirror 6 (CM6) capabilities to their full practical potential before adding custom infrastructure. This is a package-level and interaction-level capability map, not a verbatim catalogue of every exported symbol. The upstream reference remains the exhaustive API index. APIs are grouped by responsibility and evaluated against Clutter's actual product model, not against what a generic code editor might enable.

Clutter is Markdown-native: a single root document, a shared grammar, source-backed presentation and one mutation/history authority. CM6 is a text editor toolkit, not a block database or rich-text document schema. A Notion-like visual block interaction can be built as a semantic projection of that same document. It does not require persistent block IDs, a parallel tree of mutable content, a second history stack or a new editor engine. The key unresolved product question is how text, semantic block and existing widget/table selection modes coexist.

Use the following evidence labels throughout:

- **Used:** observed in the pinned source or its explicit wiring.
- **Available:** upstream documents the API; not a claim of current Clutter use.
- **Candidate:** potentially useful; requires product approval and verification.
- **Preserve / avoid:** keep established behavior or deliberately do not adopt a generic feature.
- **Unverified:** not established through runtime testing or a complete call-site audit.

Existing approved [editor decisions](../decisions/editor-decision-log.md), [DOM geometry](dom-geometry.md), [keyboard/folding](keyboard-and-folding.md), [list-item](list-item-contract.md), [media](media-widgets.md), [table](tables.md) and [clipboard](table-selection-and-clipboard.md) rules govern implementation. This report does not supersede them. The historical [CM6 rendering investigation](inline-preview.md#historical-cm6-rendering-investigation) remains relevant evidence, particularly its rejected geometry strategies.

## 2. Version and package baseline

Exact versions read from root [package-lock.json](../../package-lock.json); direct dependency intent from [apps/app/package.json](../../apps/app/package.json). CM6 is independently versioned by package: there is no single meaningful version number for the whole installation.

| Package | Locked version | Responsibility |
| --- | --- | --- |
| @codemirror/state | 6.7.1 | Text, selections, change sets, immutable state, configuration |
| @codemirror/view | 6.43.9 | DOM projection, native input, measured layout, selection drawing, plugins |
| @codemirror/commands | 6.11.0 | Editing/navigation commands, history, keymaps |
| @codemirror/language | 6.12.4 | Incremental parse integration, language data, highlighting, indentation, folding |
| @codemirror/autocomplete | 6.20.3 | Completion lifecycle and bracket pairing |
| @codemirror/lang-markdown | 6.5.2 | Markdown language integration and commands |
| @lezer/markdown | 1.7.2 | Markdown parsing; respect Clutter's local parser patch and grammar contract |
| @lezer/common | 1.5.2 | Tree and parser abstractions |
| @lezer/highlight | 1.2.3 | Syntax tagging |
| @lezer/lr | 1.4.10 | Incremental LR parsing for applicable languages |
| @codemirror/lint | 6.9.7 | Diagnostics; present transitively in lock, not a directly declared app dependency |
| @codemirror/legacy-modes | 6.5.4 | Legacy stream parsers |
| @codemirror/search, @codemirror/collab, codemirror setup bundle | Not in inspected root package inventory | Optional package adoption, not assumed installed |

Direct language packages also include C++ 6.0.3, CSS 6.3.1, Go 6.0.1, HTML 6.4.12, Java 6.0.2, JavaScript 6.2.5, JSON 6.0.2, Python 6.2.1, Rust 6.0.2, SQL 6.10.0, XML 6.1.0 and YAML 6.1.3. Language registration and fallback are owned by the fenced-code registry, not this inventory. The installed APIs should be checked against the exact dependency declarations before future implementation; upstream docs may include additions newer than the lock.

## 3. Architecture: what CM6 owns

```text
Markdown source (root EditorState.doc)
    -> incremental shared Markdown grammar / syntax tree
    -> selection and other immutable extension state
    -> decorations, widgets, view plugins, measured layers
    -> DOM presentation (viewport only)
User intent -> command / transaction -> root source -> existing persistence boundary
```

CM6 owns text offsets, immutable state, selection mechanics, change mapping, composition/input integration, viewport and undo history. Clutter owns Markdown semantics, resolver data, source transformation rules, rendering policy, app shortcuts, persistence and domain decisions. A visual line is not necessarily a paragraph; a widget is not a second persisted document; a syntax node is not a durable identity.

Source entry points: [createEditorView.ts](../../apps/app/src/features/markdown/editor/codemirror/createEditorView.ts), [buildEditorExtensions.ts](../../apps/app/src/features/markdown/editor/codemirror/buildEditorExtensions.ts), [markdownLanguage.ts](../../apps/app/src/features/markdown/editor/codemirror/markdownLanguage.ts). The extension builder shares stable presentation between editable root and read-only note embeds; editing-only groups and table controllers are mode-dependent. Native raster previews also rely on editor presentation parity; see [presentation](presentation.md).

## 4. State, transactions and configuration

Upstream: [System guide](https://codemirror.net/docs/guide/), [state reference](https://codemirror.net/docs/ref/#state), [configuration example](https://codemirror.net/examples/config/), [document changes example](https://codemirror.net/examples/change/).

| API family | Useful responsibility | Clutter guidance |
| --- | --- | --- |
| EditorState, Text, Line | Immutable source, slice and line lookup | Used. Use source ranges rather than DOM text extraction; offsets count UTF-16 code units. |
| EditorSelection, SelectionRange | Anchor/head, primary selection, non-overlapping ranges | Used. Preserve direction and main range; do not confuse line, word and semantic node boundaries. |
| Transaction, TransactionSpec, ChangeSet, ChangeDesc | Atomic source changes and mapping | Used. Compose intentional changes in root coordinates; validate old bytes before applying structural operations. |
| changeByRange, replaceSelection | Multi-range editing convenience | Available. Reuse for genuinely independent edits; overlapping semantic blocks require canonicalisation first. |
| StateField, StateEffect, Annotation | Derived or transient extension state and intent metadata | Used in reveal, table and history flows. Prefer immutable state to disconnected DOM or React flags. Map or invalidate positional effects on edits. |
| RangeSet, RangeSetBuilder, RangeValue | Efficient positional collections | Available; natural fit for decorations and mapped selection metadata. Do not build a persistent block store. |
| Facet, compute, Prec | Extension composition, ordered policies | Used. Declare dependencies and precedence deliberately. One owner per policy. |
| Compartment, reconfigure effects | Local configuration changes in existing state | Used for mode switching. Preserve history, fold state and view identity. |
| transactionFilter, changeFilter, transactionExtender | Validate or amend edits, attach metadata | Used transaction filter in read-only guard; other APIs available. Filters can be bypassed by some transactions; retain dispatch admission checks. |
| toJSON/fromJSON with named fields | Explicitly serialise supported state | Used in history/fold restoration. Never assume every extension is serialisable or restore against mismatched source. |
| EditorState.readOnly, EditorView.editable | Command-level and DOM-level mode control | Both used, plus application guard. Neither alone secures arbitrary dispatch. |

Do not call setState for routine derived updates; dispatch preserves extension lifecycle where applicable. No content write for selection, hover, configuration-only or reveal effects. The existing persistence admission remains authoritative even for commands invoked from menus, history, or non-keyboard actions.

## 5. Mouse, selection and editing input

Upstream: [selection example](https://codemirror.net/examples/selection/), [view reference](https://codemirror.net/docs/ref/#view), [core extension list](https://codemirror.net/docs/extensions/).

| Capability/API | What it enables | Status and direction |
| --- | --- | --- |
| drawSelection | CM6-drawn caret and primary/secondary text ranges | Used with drawRangeCursor:false. Keep native selection semantics and token styling; previous WKWebView native-caret issue is documented. |
| allowMultipleSelections | More than one source selection | Already true in createEditorView. This is not yet semantic multi-block selection. |
| mouseSelectionStyle | Override selection computation for a narrowly identified mouse gesture | Used in tripleClickLineSelection; strongest first experiment for a semantic drag starting in an editor-owned gutter. Returns null for normal gestures. |
| MouseSelectionStyle.get/update | Calculate range from drag anchor/current pointer and remap during document updates | Available. Honour extend/multiple arguments; avoid selection-update loops. |
| clickAddsSelectionRange | Configure modifier click that adds ranges | Available; normal macOS Meta/default Ctrl elsewhere. Audit existing token activation and multi-caret conflicts before changing. |
| dragMovesSelection | Choose move vs copy for a native selection drag | Available. Useful only if source/target and Markdown structure are valid; not a semantic block-reorder engine. |
| rectangularSelection, crosshairCursor | Alt-drag rectangular text selection | Explicitly not wired. It selects character columns, not Markdown blocks or table cells. Preserve table-specific grid interaction. |
| domEventHandlers, domEventObservers | Gesture handlers vs observation | Handlers used in many owners. Observe without claiming gestures where possible; handlers should consume only owned events. |
| inputHandler | Custom input before default insertion | Used for quote-marker exception; avoid broad input interception. |
| posAtCoords, posAndSideAtCoords, coordsAtPos | Convert viewport pointer positions and source offsets | Existing triple-click uses posAndSideAtCoords. Geometry is viewport-dependent; no inferred offscreen coordinates. |
| moveByChar, moveByGroup, moveVertically, visual-line and line-boundary helpers | Native cursor navigation | Reuse ordinary movement; structural modes need explicit policy, not global replacement. |
| atomicRanges | Skip hidden/replaced spans for normal cursor movement | Used by source-backed widgets. Not a universal edit guard; explicit programmatic selections can still enter ranges. Do not mark every paragraph atomic. |
| dropCursor | Text drop-position cue | Enabled. Keep distinct from semantic block drop feedback. |
| composition state, focus and event ownership | Native IME, keyboard, pointer coordination | Respect ongoing composition, focus loss, nested views and read-only guards. |

**Current Clutter behavior:** triple-click selects physical-line content without its trailing newline, and triple-click drag extends over lines. It is not a paragraph-selection command. See [tripleClickLineSelection.ts](../../apps/app/src/features/markdown/editor/codemirror/tripleClickLineSelection.ts). Cmd-click text ranges and semantic-link activation must not be silently redefined as block toggles.

## 6. Notion-like semantic block selection: candidate design

CM6 does not supply a semantic block selection feature or Notion's exact hit-testing. The public primitives make a faithful Markdown-native implementation feasible. Proposed behavior below is a research hypothesis, not verified Notion parity or an approved specification.

### 6.1 Interaction modes

| Mode | Entry | Owned by | What is selected |
| --- | --- | --- | --- |
| Ordinary text | Click/drag within content; normal keyboard movement | CM6 | Characters, words, physical/visual line ranges |
| Semantic block | Eligible gutter/handle gesture or approved keyboard command | Candidate extension using CM6 state/selection | Complete Markdown constructs |
| Embed object | Existing atomic-widget interaction | Existing embed owner | One image/PDF/note/invalid object |
| Table cell/range/axis | Existing table interaction | Table controller | Cell text or structural cell coordinates |
| Navigation reveal | Search/task/tag open/reveal | Existing reveal extension | Temporary paint, not editable selection |

Dragging inside a paragraph must continue character-level selection even when crossing another paragraph, a soft-wrapped line or a block widget. Starting a drag in a deliberate selection lane could select complete blocks instead. The start of the gesture determines its mode; crossing a lane mid-drag does not silently change it. Do not treat all blank horizontal space as a block lane: clicking after text currently has caret semantics. Pointer thresholds, outside-content hit testing, modifier behavior, autoscroll and cancellation need explicit tests.

### 6.2 Semantic boundaries

Derive from the actual shared Markdown parser and current root source revision, not from DOM sibling structure, visual line wrapping or regex guesses. For a selected block, distinguish semantic content range, edit/copy range (including owned delimiters), and visual bounds. Separator ownership is operation-specific; avoid deleting/duplicating neighboring constructs.

| Construct | Initial candidate unit | Cases to resolve |
| --- | --- | --- |
| Paragraph | Parser paragraph including soft wraps | Hard breaks, lazy continuations, empty lines, reference definitions |
| Heading | Heading including source markers | Setext multiline heading; collapsed heading content should not be accidentally deleted |
| List/task item | Whole source item, optionally subtree | Parent/child overlap, descendants, ordered renumbering, continuation indentation |
| Blockquote | Whole quote container | Nested quotes/lists and blank quoted lines |
| Fenced code | Entire fence and body | Unclosed fence, folded code, adjacent independent fences |
| Indented code | Entire parsed block | List-owned indentation versus real code |
| Horizontal rule | Whole rule | Setext/list ambiguity |
| Table | Whole table at document level | Cell/row/column interactions retain ownership inside widget |
| Image/PDF/note/invalid embed | Outer source-backed object | Read-only nested content cannot become independent root mutation targets |

A folded visible block is not a new persisted block. Selection cannot contain a parent and its descendant as independently mutable duplicates. A root-level semantic command must resolve or reject nested ownership unambiguously. Offscreen selected ranges must remain valid without requiring their DOM to exist.

### 6.3 Proposed interaction matrix (Mac)

| Gesture / key | Candidate behavior | Guard |
| --- | --- | --- |
| Click or drag in prose | Existing text caret/selection | Always native default |
| Double/triple click | Existing word/physical-line selection | Preserve custom triple-click |
| Gutter drag | Marquee across semantic block bounds | Only dedicated root lane, no widget controls |
| Gutter/handle click | Select one block | Decide plain click vs caret with product owner |
| Shift-click in block mode | Extend from semantic anchor | Keep anchor and head direction |
| Cmd-click in block mode | Toggle block, if non-contiguous mode approved | Never steal normal multi-caret/link gesture |
| Esc | Candidate enter block mode from ordinary caret, or leave block mode | Completion, popover, cell editor, embed and existing Esc owners take precedence |
| Up/Down | Navigate block head while in block mode | Leave ordinary text arrows untouched |
| Shift-Up/Down | Extend/shrink selection from fixed anchor | Include folded/nested boundaries by policy |
| Cmd+A | Select all blocks when already in block mode | Preserve normal text select-all otherwise |
| Enter | Return to text editing at chosen edge | Decide anchor/head and editable target |
| Delete/Backspace | Remove complete selected source units | One validated transaction; never delete referenced notes/assets |
| Cmd+C/X/V | Copy/cut/paste source units | Use existing source/HTML/internal routing; tables retain grid MIME |
| Cmd+D | Duplicate blocks only if approved | Conflicts with default select-next-match / app shortcuts must be checked |
| Cmd+Shift+Up/Down | Candidate structural move | Existing platform text/line/fold shortcuts audited first |
| Drag selected blocks | Candidate reorder at legal boundary | Deferred; distinguish from native selected-text drag |
| Cmd+Z / redo | Existing root undo/redo | No independent block undo stack |

Keyboard actions need visible focus, accessible mode cues, platform mapping and an escape route. Do not require a persistent handle column or a new gutter visual design as a prerequisite. For touch/pen and assistive technology, start with keyboard/accessibility alternatives; test on supported platforms before claiming parity.

### 6.4 Implementation options to compare in a spike

**A. Native EditorSelection with semantic snapping — preferred first experiment.** Use a narrow mouseSelectionStyle for eligible gestures and explicit keymap commands. Map anchor/head through source changes. A state field may store semantic mode/anchor information that cannot be derived solely from the current source selection. Derive actual selected ranges from parser boundaries and the same source revision. Native range selection remains the edit authority. Important: adjacent ranges may merge, so visual individual block segmentation cannot depend on one EditorSelection range per block.

**B. StateField for semantic intent, measured paint layer and command-time root ranges.** Useful if native drawing/adjacent range merging prevents the intended representation. Keep semantic intent transient, map/invalidate it on transactions, and convert to canonical root ranges for commands. Do not let the parked caret and block range coexist as two independent mutation authorities. Guard against native copy, typing and delete reaching the parked caret; validate accessibility. This may be necessary but is more complex than A.

**C. DOM-only selected classes or a persistent block tree.** Reject. DOM is virtualised, nested editors have different roots, and selection styling alone cannot provide source correctness, history or clipboard semantics.

Test whether A is sufficient before choosing B. If a gesture starts on an element outside EditorView's event domain, a bounded pointer controller may be necessary; mouseSelectionStyle is not a universal page-level marquee API. The current triple-click hook is evidence of a supported extension seam, not proof that a full marquee works unchanged.

### 6.5 Highlighting

Reuse existing theme selection tokens and shared --md-block-radius (8px). A semantic range's paint may be a measured rectangle for each block, based on the actual visible block geometry, not a fake full-width selection created by inserting characters. Reuse the design of measured reveal/fenced-code layers as a reference, not their navigation state. Suppress double paint of native selection only in the semantic mode, and keep normal text and table cell selection independent. Existing blockRangeSelection.ts simply paints widgets intersecting nonempty root selection ranges; it is not a block-selection controller. Existing embed selection halo and table deletion-arm/axis outlines have separate semantics. No blanket CSS replacement of drawSelection.

### 6.6 Source mutations and synchronization

All structural commands must derive ranges from current parse/source, validate source bytes and ownership, and apply a single logical root transaction through existing guards. Reuse list renumbering, embed boundary normalization and table validators rather than implementing a second structural editor. No operation changes an embedded note's actual content from its read-only projection. External sync during a gesture must remap valid anchors or cancel; never commit a stale DOM target. Define separator insertion/removal for each operation, especially adjacent fences, ordered lists, quotes, trailing blank lines and end of document. Keep copy plain Markdown compatible; do not introduce block IDs, source markers or metadata solely for selection.

## 7. Rendering, widgets, layers and layout

Upstream: [decoration example](https://codemirror.net/examples/decoration/), [view reference](https://codemirror.net/docs/ref/#view), [zebra extension example](https://codemirror.net/examples/zebra/).

| API | Role | Clutter adoption |
| --- | --- | --- |
| Decoration.mark | Style source-backed inline ranges | Used for inline syntax and formatting; preserve independent participant engagement. |
| Decoration.line | Attributes/styles on physical lines | Used for markers, lists, headings, quotes and code. No margin or geometry hacks. |
| Decoration.widget / replace | Add controls or replace source projection | Used for semantic widgets, media, table, markers. Widget ownership and atomic policy remain construct-specific. |
| WidgetType.eq, updateDOM, destroy, ignoreEvent, estimatedHeight | Reuse, lifecycle, event handling and height estimation | Audit reuse and cleanup for expensive embeds; never trade source freshness for stale widgets. |
| EditorView.decorations | Supply range sets directly or from view | Direct state-provided sets for anything changing block heights; viewport-derived function only for layout-safe decoration. |
| EditorView.outerDecorations | Low-precedence mark wrapping | Available; useful for cross-cutting inline marks if a real need exists. Do not undo accepted strikethrough/region boundaries. |
| EditorView.blockWrappers, BlockWrapper.create | CM6-managed wrapper for lines/widgets starting within source range | Available. Historical fenced-code experiments superseded by measured background. Do not revive wrappers just because API exists. May be evaluated independently for a demonstrably necessary construct. |
| layer, RectangleMarker | Custom paint above/below document content | Used by measured reveal/fenced code. Strong candidate for block highlight; separate paint from layout. |
| ViewPlugin, ViewUpdate, updateListener | Derived view state, refresh and cleanup | Used. Keep update callbacks narrow and never recursively dispatch from an active update. |
| requestMeasure | Schedule read and write measurement phases | Available/used in geometry owners; avoid repeated forced layouts. |
| viewport, visibleRanges, viewportLineBlocks, lineBlockAt, elementAtHeight | Virtualised range and layout queries | Use for visible paint and autoscroll. Geometry can be estimated or unavailable for offscreen content. |
| MatchDecorator | Convenient repeated visible-line matching | Available; suitable for simple presentation patterns, not another semantic Markdown recognizer. |
| theme, baseTheme, styleModule, editorAttributes/contentAttributes | Styling and accessible host attributes | Used custom theme and CSP nonce. Cache immutable theme instances; maintain theme-token ownership. |

Do not change editor line geometry to achieve a highlight. In particular, do not add margins to CM6-managed elements, independent scrolling to fenced code, or clip table handles. Selection paint must not shift text, swallow pointer events, recreate nested editors, invalidate hit tests or change snapshot content geometry. See [DOM geometry](dom-geometry.md) and [inline preview](inline-preview.md).

## 8. Commands, shortcuts, history and clipboard

Upstream: [commands reference](https://codemirror.net/docs/ref/#commands), [undoable effects](https://codemirror.net/examples/inverted-effect/), [Tab-handling example](https://codemirror.net/examples/tab/).

| Area | API and opportunity | Existing constraint |
| --- | --- | --- |
| Command routing | keymap.of, Prec, Command/StateCommand, runScopeHandlers | Used. Return false when command does not own context; retain app-level shortcuts. |
| Navigation and editing | Default/standard keymaps; char/group/line movement, select-all, delete, transpose, copy/move/duplicate line commands, selection matching | Use native ordinary text commands. Line operations are not semantic Markdown block operations. |
| Markdown Enter/backspace | markdownKeymap, insertNewlineContinueMarkup, deleteMarkupBackward | Customised through markdownEnterKeymap with language auto-keymap disabled. Preserve tight-list and empty-continuation rules and the accepted Shift-Enter policy. |
| Indentation | indentUnit, indentSelection, indentMore/Less, indentOnInput | Four-space source contract and custom Markdown indentation. Do not enable generic indentOnInput across Markdown. |
| History | history(), historyKeymap, undo/redo, undoSelection/redoSelection, isolateHistory, Transaction.addToHistory, invertedEffects | Existing root history and metadata/table integration; investigate grouping only for a justified command. Pure highlight changes should not become document undo entries. |
| Clipboard | clipboardInputFilter/clipboardOutputFilter; native copy/cut/paste plus targeted event handlers | Available text filters are insufficient for MIME routing, assets, internal table transport or rich HTML. Preserve pasteRouting/externalPasteNormalization and table clipboard owner. |
| Drag/drop | dropCursor, dragMovesSelection, DOM events | Existing native text drop cursor. Block drag needs explicit boundary resolver and transaction; preserve table reordering. |
| App shortcuts | Platform keymaps, Mod abstraction, focus and command precedence | Existing editorDefaultKeymap removes Mod-[ / Mod-] so app history navigation works. Keep root/app boundaries. |

History restoration is doc-match-gated and scroll restoration follows existing session rules. See [session and history](session-and-history.md). Never bypass guarded dispatch for structural changes, including undo/redo. Use transaction annotations to distinguish user edit, selection, external sync and programmatic actions rather than infer from a keyboard event alone.

## 9. Language, syntax, completion and folding

Upstream: [language reference](https://codemirror.net/docs/ref/#language), [mixed-language parsing](https://codemirror.net/examples/mixed-language/), [language packages](https://codemirror.net/examples/lang-package/), [autocomplete example](https://codemirror.net/examples/autocompletion/).

| API family | Application | Assessment |
| --- | --- | --- |
| syntaxTree, syntaxTreeAvailable, ensureSyntaxTree, forceParsing | Incremental access and bounded parsing readiness | Used shared parser/forceParsing. For block operations require actual coverage; do not assume unfinished tree is complete. |
| Language, LanguageSupport, languageDataAt, LanguageDescription | Language-specific behavior and lazy/mixed language support | Used Markdown and fenced-language integration. Explore fenced-code-only support rather than global code-editor commands. |
| syntaxHighlighting, HighlightStyle, Lezer tags, highlightTree | Syntax paint and static projection | Used fenced syntax; preserve same semantic grammar and rendering parity. |
| Lezer MarkdownConfig / parser extensions | Extend parser with semantic constructs | Used through shared grammar. No regex-based parallel parser for block detection. |
| foldService, foldNodeProp, codeFolding, foldEffect/unfoldEffect, foldState | Folding policy and native fold state | Used with custom fold semantics and inline controls. Preserve heading/fence-only policy; read-only embeds may fold. |
| indentService, indentNodeProp, getIndentation, indentOnInput | Language-aware indentation | Available; current Markdown structural indentation intentionally owns behavior. Candidate for fenced-language-specific improvement only. |
| bracketMatching | Highlight paired brackets | Explicitly disabled. Candidate scoped to fenced code, after semantic WikiLink/Embed tests. |
| closeBrackets, closeBracketsKeymap | Pair insertion/skip and pair deletion | Used with single-quote-marker exception; preserve semantic triggers. |
| autocompletion, CompletionContext/Result, validFor, apply, sections | Completion query, custom insertion and grouping | Used through single shared autocompletion call. Inspect validity, abort, async races and stable row identity before adding new sources. |
| completionStatus, currentCompletions, selectedCompletion, start/close/acceptCompletion | Completion state and commands | Available for shortcut arbitration; Escape must first close owning completion. |
| snippet/snippetCompletion, next/prevSnippetField | Placeholder-driven insertion | Candidate for explicitly designed templates or code snippets; not a replacement for existing note-template workflow. |
| Language-specific support | Code completion, indentation, comments | Mixed-language parser alone does not guarantee support extensions are registered. Verify code-fence boundary before installing any additional support. |

Clutter's [completion.ts](../../apps/app/src/features/markdown/editor/codemirror/completion.ts) centralises WikiLink, Embed, Tag, Date and heading suggestion integration; preserve one completion lifecycle and current menu behavior. Avoid multiple competing override sources. See [semantic tokens](semantic-tokens.md) and [fenced code](fenced-code.md).

## 10. Additional optional capabilities

The upstream [core extension list](https://codemirror.net/docs/extensions/) and [examples index](https://codemirror.net/examples/) cover related packages. These are opportunities, not blanket enablement.

| Capability | Relevant package/API | Recommendation |
| --- | --- | --- |
| In-note find/replace | @codemirror/search: SearchQuery, search, findNext/Previous, setSearchQuery, replace commands | High-value candidate if current document search needs improvement. Integrate with existing app search, not a duplicate global index. Separate reveal navigation from editable query selection. Package not installed in inspected inventory. |
| Match highlights | highlightSelectionMatches, SearchCursor/RegExpCursor | Candidate for focused find or repeated occurrence actions. Avoid constantly highlighting common prose selections or hidden markers. |
| Diagnostics | @codemirror/lint: linter, setDiagnostics, lintGutter, diagnostic actions | Candidate for optional broken-link or Markdown diagnostics, sourced from existing resolvers; missing asset UI already exists. No duplicate validation system. |
| Tooltips | showTooltip, hoverTooltip, tooltips, positioning configuration | Available. Evaluate when an editor-position-anchored hint genuinely benefits; reuse Clutter's existing overlays where their behavior is already correct. |
| Panels | showPanel, getPanel | Available for editor-local UI such as Find. Do not add a competing page toolbar. |
| Gutters | gutter, GutterMarker, lineNumbers, foldGutter, highlightActiveLineGutter | Available; permanent code-style gutters conflict with established prose design. A semantic hit lane can be evaluated separately. |
| Active line | highlightActiveLine | Used class, default background neutralised by editorTheme. Do not enable full prose highlight merely for parity. |
| Special characters | highlightSpecialChars | Already enabled; preserve visibility of unusual characters without changing source. |
| Wrapping, whitespace | lineWrapping, tabSize, lineSeparator, highlightWhitespace/TrailingWhitespace | Wrapping enabled. Keep Markdown significant whitespace/line endings and source semantics. Optional whitespace diagnostics only, not default clutter. |
| Empty state | placeholder | Available. Candidate only if current empty-note cue has a real UX gap. |
| Scroll | scrollIntoView, scrollSnapshot, scroll margins/handlers, scrollPastEnd | Existing session and bottom-clearance behavior. Do not globally enable scrollPastEnd without checking caret/last-line layout. |
| Accessibility, internationalisation | contentAttributes, phrases, announce effect, keyboard/tab focus policy, bidi navigation | Worth a focused audit; test actual screen-reader, keyboard and IME behavior. Built-in support does not automatically make widgets accessible. |
| Bidirectional text | Bidi spans, textDirection, perLineTextDirection, isolating decoration ranges | Evaluate mixed RTL/LTR prose, semantic markers, emoji and code. Never assume ASCII offsets or left-to-right geometry. |
| Multiple views | State/dispatch and explicit change propagation, split-view example | Candidate only for approved split view; existing note/session persistence remains authority. |
| Collaboration | @codemirror/collab, sendableUpdates/receiveUpdates, shared effects | Defer. Requires an authoritative version/order and transport; does not solve filesystem sync or Clutter's durability/concurrency model. |
| Exception reporting | exceptionSink, logException | Candidate for integration into existing diagnostic logging; avoid note-body leakage. |
| Setup bundle | basicSetup/minimalSetup | Avoid wholesale adoption; would change keymaps, gutters, search/lint and rectangular selection. Retain explicit extension assembly. |

Relevant examples: [gutters](https://codemirror.net/examples/gutter/), [tooltips](https://codemirror.net/examples/tooltip/), [panels](https://codemirror.net/examples/panel/), [lint](https://codemirror.net/examples/lint/), [internationalisation](https://codemirror.net/examples/translate/), [bidi](https://codemirror.net/examples/bidi/), [split view](https://codemirror.net/examples/split/), [collaboration](https://codemirror.net/examples/collab/). These features are reviewed as public capabilities, not certified compatible implementations.

## 11. Clutter's current ownership crosswalk

Paths are relative to apps/app/src/features/markdown/editor/codemirror unless specified.

| Owner | What to reuse or protect |
| --- | --- |
| createEditorView.ts | State construction, native selection, default commands, read-only/dispatch guard, history, folds, special chars, drop cursor, brackets, session restoration |
| buildEditorExtensions.ts | Ordered groups and compartments; stable rendering for editable and read-only views |
| editorDefaultKeymap.ts | App shortcut handoff |
| tripleClickLineSelection.ts | Existing mouseSelectionStyle precedent and physical-line content selection |
| editorTheme.ts | Shared visual selection theme and cached style module |
| blockRangeSelection.ts / .css | Existing root range overlap tint on widgets, not semantic mode |
| highlight/editorRevealHighlight.ts | State effects, state field, reveal layer and lifecycle |
| highlight/fencedCodeBackgroundLayer.ts | Measured block paint, not source wrapper |
| highlight/inlineLivePreviewRegion.ts | Independent semantic participants and source-backed engagement |
| markdownLanguage.ts / core/vault/ingest/grammar | Single Markdown grammar and mixed code parser |
| completion.ts | One completion engine with current semantic suggestion sources |
| fold/* | Semantic fold policy, navigation and visible controls |
| enter/*, indent/*, list/* | Validated Markdown structure rules |
| embed/*, image/*, pdf/* | Atomic outer object and resolution/readonly policies |
| table-engine/tableCellEditor.ts, table/tableRootSelectionSnap.ts, table/tableDeletionSelection.ts | Root/table boundary, active cell and structural selection authority |
| paste/*, table-engine/tableClipboard.ts | Existing clipboard classification, exact Markdown transport and asset admission |
| editorHistoryCache.ts, metadataHistoryStep.ts, table-engine/tableSelectionHistory.ts | Root history, session match and reversible metadata/table selection |
| design-system/tokens.css, theme.css (under app src) | Radius, typography, selection colour and independent control geometry |

A complete per-symbol call-site audit of all leaf extensions was not performed. This table records the identified architectural entry points rather than claiming every capability marked available is unused. Before replacing a local owner, read its accepted decision, tests and relevant upstream source for the pinned version.

## 12. Adoption priorities

These are research priorities; they do not authorise implementation, merge, package additions or a release.

| Priority | Proposal | Benefit | First evidence required |
| --- | --- | --- | --- |
| P0 | Reuse checklist for all future editor work | Avoid redundant infrastructure | Document API/owner choice and rejected native alternatives at each change |
| P1 | Semantic single-block and contiguous block selection spike | Notion-like manipulation with native text editing intact | Parser boundaries, mouseSelectionStyle precedence, measured layer, root selection and Esc conflicts |
| P1 | Accessibility, IME, keyboard precedence and large-document profiling | Improve robustness of current and future interactions | Actual macOS WKWebView and portable evidence; baseline before changing behavior |
| P2 | Block copy/cut/delete and duplicate | Useful document editing | Validated transactions, exact source, clipboard routing, one undo |
| P2 | Editor-local Find/Replace integration | Practical note navigation | Existing search UX audit and dependency approval |
| P2 | Scoped code-fence enhancements and completion robustness | Better code editing without affecting prose | Verify mixed-language support, brackets/indentation and semantic triggers |
| P3 | Non-contiguous semantic selection and reorder | Advanced manipulation | Canonical overlap policy, valid insertion targets, selection mapping and history |
| Deferred | Rectangular text selection, permanent gutters, generic lint UI, collaboration, new block model | Not currently justified | Explicit product use case and architecture review |

The initial block-selection spike should be isolated on a separate approved branch after the current candidate stabilises. Avoid combining this new feature with CSS refinements or reopening the production table rewrite. Stop if ordinary text/caret behavior, persistence admission, native composition or table selection regresses.

## 13. Verification plan for any future implementation

Portable-first tests should exercise pure block-boundary resolution, canonical source ranges, effect mapping and transaction outcomes. Native tests are essential for actual pointer/selection/caret/IME geometry. Existing regression gates in [implementation workflow](../engineering/implementation-workflow.md) remain mandatory.

| Test family | Required scenarios |
| --- | --- |
| State/parse | Empty doc, single line, soft wraps, blank separators, CRLF ingestion, Unicode surrogate pairs/graphemes, nested list/quote, code fences, unclosed markup, heading folds, offscreen ranges, parser coverage not ready |
| Mouse | Ordinary click/double/triple, text drag across paragraphs/widgets in both directions, lane vs text, threshold, click without drag, modifier changes, autoscroll, scroll during drag, focus loss, pointer cancel, menus and controls |
| Keyboard | Every mode, Escape precedence, Shift-range reversal, repeated Cmd+A, app shortcuts, arrow navigation, Enter, read-only, focus handoff, IME ongoing |
| Mutations | Exact Markdown before/after, no hidden block IDs, no adjacent corruption, renumbering, one transaction/history action, undo/redo selection, rejected writes leave state unchanged |
| Clipboard | Plain Markdown, rich HTML compatibility, internal table MIME, cut, paste replacement, embeds as source references, no unintended asset/note deletion |
| Table and embeds | Root selection crossing widgets; active cell text vs whole table; row/column/range; nested readonly note views; no clipped handles or duplicated tint |
| Rendering | Light/dark, selected and unfocused, radius, folded blocks, narrow/wide prose, header/marker alignment, viewport virtualisation, zoom, high DPI; no layout shift |
| Performance | Long notes, long unwrapped lines, dense widgets, rapid selection, map not rebuild unnecessarily, measure batching, no whole-document DOM scans per pointer event, no leaked observers/listeners |
| Synchronisation | External edit, archive/read-only transition, page switch, history restore, snapshot/preview parity, concurrent change while dragging |
| Accessibility | Visible focus, keyboard-only use, announced mode without exposing note content, screen-reader selection/caret, platform shortcuts, CJK composition, mixed RTL/LTR |

No numeric performance target is invented here. Establish representative fixtures and baseline traces first; measure latency, frame cost, render count and memory growth against existing behavior. Native WKWebView reproduction is required for geometry claims; a jsdom test or portable build alone cannot establish them. Keep current testing/css-refinements native verification and promotion gates separate from this research.

## 14. Research sources and maintenance

Primary upstream references (reviewed 2026-12-06):

- [CodeMirror documentation index](https://codemirror.net/docs/) — official entry point, including public reference, extension list, examples and changelog.
- [Reference manual](https://codemirror.net/docs/ref/) — authoritative symbol catalogue; consult exact package declarations for installed version.
- [System guide](https://codemirror.net/docs/guide/) — immutable state, source changes, selection, viewport and extension composition.
- [Core extensions](https://codemirror.net/docs/extensions/) — feature inventory.
- [Examples](https://codemirror.net/examples/) — selection, decorations, configuration, undoable effects, language integration, diagnostics and collaboration.
- [Changelog](https://codemirror.net/docs/changelog/) — API availability and behavior changes.
- [Official source repositories](https://github.com/codemirror) and [Lezer](https://lezer.codemirror.net/) — pinned implementation and grammar details when investigating edge behavior.

The documentation review used indexed upstream reference excerpts and official example pages; direct in-page reference lookup was unavailable for some symbols. No source-level experiment against the locally installed package binaries was performed. For implementation, verify exact signatures, dependency versions and behavior by reading the pinned type declarations and source; do not use this research as a compatibility guarantee.

Update this document when dependency baselines or architectural ownership materially change. Record upstream evidence, source commit, proposed benefit, deliberately excluded features, and executed verification separately. Keep accepted behavior in existing authoritative contracts, not in a competing research specification.

## 15. Semantic block selection preflight — 2026-12-06

Status: source review only, not an accepted interaction contract or runtime candidate. Reviewed Clutter revision [1fcb5059](https://github.com/vigram-sivakumar/Clutter/commit/1fcb5059eb0c0598d9ae5f83ae8bdc59ba463b67) on `testing/css-refinements`. This follow-up narrows the initial P1 experiment; the current CSS candidate must still pass its applicable acceptance gate before starting a separate feature branch.

### 15.1 Existing extension seams and compatibility evidence

| Source owner (relative to the CM6 editor directory) | Observation and constraint |
| --- | --- |
| `tripleClickLineSelection.ts` | Already uses `EditorView.mouseSelectionStyle.of`, `posAndSideAtCoords`, `changes.mapPos` and `EditorSelection.single`. It declines ordinary, modified and non-primary clicks. Preserve this hook; a new semantic gesture must be mutually exclusive rather than hijacking triple-click. |
| `createEditorView.ts` | Installs `drawSelection({ drawRangeCursor: false })`, multi-selection, history, read-only filter and admission guard, with app-specific extensions ahead of default editing keys. Do not change that shared baseline for a selection experiment. |
| `buildEditorExtensions.ts` | Shares rendering between the top-level editor and nested read-only note views. Mode-dependent compartments switch without rebuilding the root editor. An interactive experiment must not be added indiscriminately to the stable shared rendering group. |
| `blockRangeSelection.ts` | Derives widget paint from intersections of nonempty root ranges and excludes nested editor DOM. It does not own selection or semantic mode; retain it as a consumer. |
| `markdownLanguage.ts` | Uses the shared grammar, current emoji-list setting and mixed fenced-code languages. Use that parse rather than introducing another Markdown parser or line-based block identification. |
| `table/tableRootSelectionSnap.ts` | Existing transaction filter handles pointer ranges, preserves direction when expanding an endpoint inside a rendered table, allows nonempty selections at exact table boundaries, and protects collapsed caret positions. It examines the main range only, and has an explicit ordering dependency on other table filters. This is a concrete reason to defer disjoint block selection and not reorder filters. |
| `highlight/fencedCodeBackgroundLayer.ts` | Existing measured `layer()` / `RectangleMarker` implementation uses visible syntax ranges, real block geometry, fold state and parse-tree identity. Layer registration order is significant relative to native selection. Reuse the measurement approach; do not repurpose the fenced-code surface or add margin to CM6-managed elements. |
| `editorDefaultKeymap.ts` | Deliberately lets Mod-[ and Mod-] reach app history navigation. Preserve the app shortcut handoff; audit all proposed block shortcuts separately. |

The upstream [MouseSelectionStyle reference](https://codemirror.net/docs/ref/#view.MouseSelectionStyle) and [input source](https://github.com/codemirror/view/blob/main/src/input.ts) establish the public contract: the factory receives the initial mouse event, `get(event, extend, multiple)` returns an EditorSelection, and `update(viewUpdate)` can remap gesture state. A repeated get/update cycle can cause a feedback loop, so avoid dispatching or scheduling redundant updates from the gesture computation. Existing Clutter call sites establish source-level evidence for these primitives. The indexed upstream source is not a pinned-version audit; attempts to retrieve exact package declarations for view 6.43.9, state 6.7.1 and language 6.12.4 were unsuccessful in this session. No installed-package compilation or native execution has been performed.

### 15.2 Proposed first experiment

- Use a single contiguous root source range, not one range per block. Retain anchor/head direction during reversed drags. Compute visual block segmentation independently from the selected source range.
- First prove a deliberately activated root-only gesture that selects one complete paragraph, then extends across adjacent paragraphs. Normal text drag, word selection, triple-click, clicks in trailing whitespace and modifier gestures must remain unchanged.
- Resolve block boundaries from the current root Markdown syntax tree; do not interpret visual wrapping as a new block. If the required parse coverage is missing, decline or cancel instead of using stale or guessed boundaries. Resolve again on document changes or cancel when the target is ambiguous.
- Extend the experiment to whole rendered tables and outer embed objects using the existing owners. Never place a root caret in a replaced table or embedded note content. Test both directions, document-start/end cases, exact boundary selections and ownership handoff before adding new commands.
- Evaluate a transient semantic-mode flag only if the interaction needs one; root EditorSelection remains the sole selected source range. Any extra paint is derived from it. Keep ordinary native drawSelection and existing table/widget paint unchanged outside that mode.
- No production binding until the entry gesture, visual treatment, exit behavior, focus and accessibility are agreed and the native experiment passes. No copy/cut/delete/duplicate/reorder enhancements in this first experiment. Explicitly test native typing/deletion, clipboard and escape behavior while experimenting; do not expose an unsafe mode whose default editing commands target an unintended range.

### 15.3 Acceptance boundaries

This is post-migration editor UI/feature research. It does not change DocumentEditing, persistence admission, Sync, the source format, public subsystem APIs, the shared parser, table rewrite, history owner or the root/nested editor ownership boundary. Before runtime code, complete the implementation rulebook preflight and behavioural preservation matrix against the verified base, including the editor decision log, crosswalk, table-selection and embed contracts.

| Evidence | Required before advancing |
| --- | --- |
| Pinned APIs | Inspect exact installed package declarations/source, compile a minimal extension, and record its version/command. |
| Portable tests | Real shared parser boundaries, wrapped/continued paragraphs, forward/reverse anchor/head, unchanged Markdown/history, rejected incomplete parse, root/nested scope, preserved table filter outcomes. |
| Native WKWebView | Dedicated lane hit testing and ordinary whitespace clicks; drag threshold, scrolling, focus/cancellation, nested widgets, geometry and keyboard/IME precedence. |
| Interaction decision | Specify how block mode starts/exits, which constructs are initially supported and whether a click without drag enters the mode. |
| Promotion | Keep the CSS branch separate; verify a dedicated candidate with the applicable editor/native and full regression gates before any approved main merge. |

Current evidence classification: repository source reviewed; upstream public reference corroborated; exact installed API compatibility, native pointer behavior and runtime assertions unexecuted. No dependencies, production files, tests, main or release state are changed by this documentation checkpoint.

## 14 December 2026 — inline BR feasibility: rejected widget path, native-line alternatives

Research only; no production Shift-Enter contract change approved. At a07409e the development-only root probe uses the same parsed BR recognition as tables but resurrects the retired BR replacement widget. Owner reports first Shift-Enter leaves the visual caret on the preceding line; second press moves it. Exact historical table evidence: a9625dafad90d5e17bc1821a5f1fdcbafc523052 added before/after DOM measurement anchors, WidgetType.coordsAt and positive association for trailing BR; 2c2788a2821bb862e02b6afc636135929912e7e8 removed widget and selection snapping in favour of native LF in the bounded transient cell; ef9cabb7c140da191f5164a5516cf4c36f33cdcd addressed break-only cell parsing and trailing static lines. The table approach is not proof of root BR feasibility. Remove the temporary probe and its tests, restore DevLab exactly, preserve current table implementation and existing root keymap.

Source discovery: tableCellTransport.projectCellEditingSource maps recognised tags to LF and mapCellEditingChanges translates only changed ranges against exact root revision, requiring a semantic round trip. TableCellEditor.activate/dispatch owns the one active bounded cell and creates root transactions through createCellTransaction. ADR-034 explicitly retains root CM6 as the sole Markdown document and history. Root createEditorView forwards update.state.doc.toString() directly via onDocChange; MarkdownEditor passes this to the existing synchronous commit/session route. Source ranges also drive folds, history, tasks/tags/reveal, selection, normalization, copy/paste and external reconciliation. A whole-note transformed editing string would require bidirectional mapping for all these consumers and a new architecture contract; generalising a table-local mapping alone does not provide that contract. An active-prose-block nested editor would add a second focus/selection handoff to ordinary text and disrupt cross-block selections and composition. Reject both for this feature unless separately justified and explicitly approved. Do not resurrect custom BR geometry as a spot fix.

Recommended research direction: use real physical source lines in root CM6, with existing grammar-backed hard-break recognition, indentation, quote/list continuation, spacing and root transactions. Compare native Markdown two trailing spaces + LF with backslash + LF (the latter already has legacy rendering/editing support; creation was retired on 2026-12-03 after orphan markers). Two-space syntax avoids visible orphan backslashes, but is not a complete solution: whitespace-only and end-of-block lines may not parse as HardBreak; repeated empty breaks, Enter at empty continuation, task/list membership, quote prefixes, indentation, trailing whitespace preservation and export semantics require a defined contract. Neither representation is approved for new keyboard creation. Standalone HTML BR recognition, shared static rendering and import compatibility are separate capabilities; no arbitrary HTML or automatic source conversion. If consistent empty-line semantics cannot be expressed without source ambiguity or new parallel state, retain current ordinary Enter behaviour and defer. Scope UI/editor research under existing spec §12 and ADR-034; no persistence/API/grammar change. Next research must prove physical-line insertion/parse/exit and exact undo/redo with ordinary and consecutive/trailing empty cases in native editor before proposing a new production keyboard contract. No test/build/native execution in this checkpoint; source self-review only.
