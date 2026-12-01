# Embed block boundaries

Status: owner-approved UX direction, 1 December 2026. Implementation candidate; automated and native verification pending.

## Problem and decision

A WikiLink is inline text, but an Embed is rendered as a visual block. Sharing the same physical Markdown line creates ambiguous caret geometry and block spacing. In editable ordinary prose, a completed non-empty Embed owns a physical source line. Insert one newline at each required boundary, replacing only horizontal separating whitespace. Keep surrounding text and other embeds in order. Existing standalone embeds and ordinary WikiLinks do not change. Image, PDF, note and heading targets use the same rule. Autocomplete, file import and native typing/paste use one boundary planner. A selection-based block command must not join a rendered embed to text.

## Unified post-insertion selection (owner-approved amendment, 1 December 2026)

Autocomplete acceptance of a standalone note, Daily Note, heading, image or PDF embed uses the existing inserted-object selection effects. It does not create an extra blank line or move into following prose. Preserve existing lines, including blank lines; Enter on a selected object creates an editable line below, and navigation uses the existing object commands. Backspace/Delete at a non-empty boundary selects the adjacent rendered embed instead of joining it to text; a second deletion removes the selected object. When the current source line is empty or horizontal-whitespace-only and the deletion boundary meets a rendered standalone embed, delete only that empty line and its separator, without selecting or deleting the embed. Ordinary text, table and other protected-context commands are unchanged. Manual syntax entry retains the existing raw-until-first-leave lifecycle, and imported assets retain batch selection. This supersedes the previous note-specific automatic line-below behaviour.

## Source fidelity and scope

Opening, rendering, navigation, external synchronization and history traversal never rewrite the document. Legacy mixed-line embeds remain raw editable source without block widgets or intra-line block separators until the user separates or edits the line. Read-only projections retain their former rendering. Mixed embeds inside lists, quotes, headings, formatting spans, table cells and code are not automatically split: preserve those structures rather than invent new indentation/escaping rules. In-progress IME composition is not normalized. Standard Markdown image syntax is unchanged. These are implementation scope choices, not a Markdown grammar change. This decision supersedes prior editable mixed-line embed widget expectations only; unrelated contracts remain in force.

## Ownership

Retain canonical Lezer parsing and Embed scanning, root CM6 transactions and history (ADR-034), existing insertion effects, existing widget renderers, object-selection keymap and block-spacing registry. The boundary planner operates on changed physical lines and actual top-level paragraph Embed nodes; explicit insertion callers compose its edits before calculating selection/effect positions. No CSS caret workaround, new persistence owner, parser grammar, file rewrite on load, second history, or editor framework. Existing object-selection Enter and navigation semantics remain; boundary deletion now distinguishes empty lines from non-empty lines. This is presentation/editor UX work under the existing architecture, not an architecture migration.

## Verification

Baseline main: 005af3853db47fab16775878af49aa1f7d32ad5e (previous verified runtime ab98817ec24187b93db2405eb03ebaa6b042d343; 18,413 passing tests). Candidate branch: testing/embed-block-boundaries.

Regression coverage: boundary planning, fresh/closed reference and heading completion, paste and asynchronous import, image/PDF/note rendering, raw legacy presentation, block spacing, protected contexts, existing object selection and undo/redo. Full build, architecture checks, complete regression and native packaged acceptance are required before promotion. None have been executed in the remote editing session.

Owner's preceding local run: 18,423 passed / 18,435 total, 976 passed / 977 files, 229.44 s. Twelve failures, all in MarkdownEditor.paste.fullStack.test.tsx, expected the old inline embed placement; the received values match the approved standalone boundaries. The supplied transcript lacks the terminal SHA because the success chain stopped on failure; it is attributed to the preceding candidate 6a50379eac871f18105e5e5cfdb99044632f71dc based on the branch/workflow context, not independently SHA-verified. Owner also reported the unwanted blank line between note embeds. The next candidate updates exactly those twelve source expectations, retaining their existing import, error, fallback and undo assertions, retires note-specific line insertion and adds completion/empty-line deletion/real note widget regression coverage. No new acceptance results yet.

Native acceptance: type/click after a wiki immediately above an embed; insert embeds before/after/between prose and consecutively; exercise image/PDF/note/heading completion, direct typing and file/text paste; check boundary deletion and selection, Enter and arrows, undo/redo, legacy source preservation on open, list/quote/code/table protection and read-only rendering. Record exact tested revision and results before separate owner-approved fast-forward promotion. No release.
