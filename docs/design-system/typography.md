# Application typography

Owner-approved UI typography decisions, 2026-12-02. Source baseline: `82b192922d7bff99aa0d6e86964e5651048fcda1`. Implementation and verification are separate: the baseline audit used GitHub source inspection and code search; a tracked-tree audit, full build/regression and native acceptance are required before promotion.

## Font-size roles

The values live in [tokens.css](../../apps/app/src/design-system/tokens.css), not in component-specific scales. This table documents intended usage; it does not establish a second source of numeric values.

| Token | Role | Usage |
| --- | --- | --- |
| `--text-ui-title` | Screen-level title (20px) | Settings and welcome titles; support contribution amounts |
| `--text-ui-body` | Primary text (14px) | Sidebar and resource titles, editable inputs, property names/values, dialog titles, page descriptions, reference section titles, calendar month/year |
| `--text-ui-control` | Compact interactive text (13px) | Buttons, tabs, menu and picker items, completion rows, normal property pills, form labels, breadcrumbs |
| `--text-ui-secondary` | Secondary text (12px) | Descriptions, metadata, paths, excerpts, section labels, counters, shortcuts, collection property values, calendar dates/weekdays, status/error messages, attribution |

Use the existing shared component owner and inherit typography where appropriate. A sidebar Entry is primary, a menu/picker Entry is a compact control. Do not shrink a shared Entry globally to change menus. Buttons remain 13px in every size and variant; icons are not text. A pill is 13px in note properties (including while editing) and 12px when displaying collection/search metadata. Note property inputs remain 14px; pill editing is the intentional exception. Dialog/recovery content uses 14px titles and resource names, 12px descriptions, metadata and errors, and the shared 13px buttons. Settings uses 20px page titles, 14px headings/names, 12px descriptions and 13px controls. Global search uses 14px result titles and inputs; completion uses 13px item labels, matching pickers. No 11px UI role, primitive size tier, redundant UI aliases or per-component numeric font sizes.

Compact surfaces generally use two content sizes; shared controls may add the globally consistent third size. Weight and foreground colour distinguish roles with equal font size. Line heights, letter spacing, weights, font families, dimensions, paddings and colours are not redesigned in this batch. Font-size changes can nevertheless change wrapping/truncation: verify actual native layout.

## Protected document and graphical metrics

Page title, Markdown headings, editor body, table cells, code, tags, relative italic/code scaling, read-only reference previews and note preview content retain their effective existing metrics. Shared legacy sizes used by document content are separated into document-owned compact/annotation metrics without changing their numeric values. Emoji and avatar initials, icon geometry, PDF document text and concealment markers are not application text. Preserve their effective sizing. UI overlays within the editor (menus/completion) use UI roles; do not change editor transaction, selection or layout ownership.

## Migration and verification contract

Post-migration presentation refinement; frozen specification §12 and architecture rules 5–7, workflow §7. No new subsystem, application API, persistence, sync, navigation, state, source parser, event or write path. Only approved font sizes and directly related invalid font shorthand/cascade defects are in scope. Preserve existing line-box geometry where not explicitly requested to change. Review every tracked CSS and TS/TSX consumer, including inherited typography, old token references, CSS shorthand, computed styles and tests. Do not introduce a new typography abstraction; existing tokens and component styles own presentation.

| Affected contract and owner | Approved change / preserved behaviour | Required positive and negative verification |
| --- | --- | --- |
| Entry, menu, picker and completion; shared keyboard and selection model | Primary 14px; menu/picker/completion 13px; secondary 12px. No row geometry, focus, hover, keyboard/activation or selection changes. | Entry, MenuItem, useMenuKeyboard, completionRow/completionTab, SearchEntry tests; native keyboard navigation, truncation, matching picker/completion, light/dark. |
| Button, Input, Tabs, PropertyList, Pill | Buttons/tabs 13px, normal input 14px, property pills/editing 13px. No focus, editing, commit/cancel, wrapping or pointer changes beyond text metrics. | PropertyList and PillClickEditing/PillListCommitModel, Input and shared interaction suites; native edit transitions, long values, controls and selection. |
| Collection cards/list/table, search, sidebar/drag | 14px titles, 12px metadata/properties/counts, 13px controls; preserve layout, selection, drag, scroll and mutation owners. | CollectionEntry/CollectionEntryProperties, Sidebar count badge, DragGhost CSS, selection and search tests; native list/grid/table, multi-drag, narrow widths, scroll and focus. |
| Confirmation, RecoveryDialog, SettingsEntry, alerts/toasts, settings and media | Approved contextual sizes; remove unscoped confirmation body override and invalid font-size shorthand. No change to restore/discard/delete behavior, button semantics, focus or recovery durability. | Confirmation/RecoveryDialog, SettingsPage and dialog integration tests; native dialogs, status/error legibility, settings/support, image and PDF UI. |
| Document editor, previews, reference and table geometry | Preserve effective document metrics, CM6 ownership and all existing interactions; only UI overlay typography may change. | Existing Markdown italic, editor/table/embed and completion suites; static token parity assertions; native editor/reference/table typing, selection, keyboard, clipboard, read-only and geometry checks under §7. |

A source audit is not proof of execution. No main merge or release until build, complete regression and native checks on the exact candidate pass and owner approves. Record actual results and candidate commit in the implementation record.
