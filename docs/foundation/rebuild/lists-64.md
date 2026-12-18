# Ordered and unordered lists

The list representation and keyboard behavior described here are implemented.
Text insertion and conversion use the [shared insertion policy](insertion-policy-65.md).
Body-wide indentation is described in [text controls](text-controls-66.md).
See the [checkpoint](../START-HERE.md) for current verification status.

The SAME document/context/history/Core save path owns list content. One flat list_item
block has stable ID, listStyle, indent, optional visual parentId and shared inline
content. Shift+Enter inserts hard_break inside it. No Markdown markers or stock nested
list owner. Numbering/bullets are derived decorations; indentation is a style projection.

The confirmed key matrix is implemented for both styles:

| Action | Behavior |
| --- | --- |
| Tab | Target and explicit descendants indent together. Previous same-level list sibling becomes parent where available; free indentation without a parent is legal. Unrelated siblings stay unchanged. |
| Shift+Tab | Target/subtree outdent one level, retaining internal parentage. Leftmost does nothing; no paragraph conversion. |
| Enter in nonempty item | Immediate same-level sibling. Prefix stays, suffix moves; direct children transfer to new sibling and grandchildren stay attached. Caret enters that sibling. |
| Shift+Enter | Inline break in same item; children unchanged. |
| Enter on empty item | Outdent current row only until leftmost; next Enter converts it to paragraph. Children keep their indentation/list type and are detached under the old parent/free roots. |
| Backspace at list start | Paragraph at SAME indent first. Children retain type/indent, detached under old parent/free roots. Further Backspaces outdent just that paragraph. |
| Leftmost paragraph Backspace | Merge only with immediately preceding text block. Separator/non-text stops merging; first body paragraph respects title boundary. |

Visual hierarchy is separate from selection and task ownership. No semantic subtasks.

## Parentage and history boundary

The older prototype validator required depth-first/contiguous indent ancestry. That
incorrectly refused outdenting B under A while an unaffected later child C stays
under A: it would demand moving/reparenting C.64 validates parent-before-child,
lower parent indentation and unique IDs instead. This still prevents cycles and
forward/dangling/self references, supports free indented roots and preserves unrelated
rows without imposing nested DOM/list defaults. Explicit references define subtree
scope, not a CSS rectangle or every row with a larger margin. This refines the
canonical graph admission rather than introducing a bypass or a duplicate hierarchy.

Each structural key is one origin-history action. List containers now receive the
same foreign-text protection as headings/paragraphs. A regression checks Undo of
Enter after another view types into its new sibling; foreign text/parentage survive
and save through Core. Empty list body is structural content: title Enter inserts
an actual paragraph before it instead of treating it as an empty paragraph.

## Evidence

Full162-test Linux suite PASS; final77-test editor run adds title/empty-list
and linked-text line-break boundary regressions (164 unique passing tests). Strict Core/runtime TS PASS;
46-source dependency checks PASS. No tests deleted. Actual production React menu/
PM/Core/SQLite checks ordered markers, Enter/Tab/ShiftTab, retained editor and saved
reopen. Real CLI/MCP processes write list content into a mounted view and read back
UI edits. Schema tests refuse invalid styles, dangling/self parentage and title breaks.

Tests cover both styles, first-item/free indent, parent with children/grandchildren,
following siblings, mid/end Enter transfer, empty Enter, Backspace sequence, non-text
barrier, derived numbering, history/foreign content, saved type/IDs and peer clients.
Native Mac keyboard/pointer/IME/marker paint and shipping qualification are not inferred.
No native/dependency/lock change; schema2 is extended with list_item/body hard_break.
Fresh synthetic build; prior sessions remain with original bundles. No migration.

## Reference checklist

1. Choose Ordered list using /ol. Type First and press Enter.
   A second item numbered2 appears with the caret in it. Repeat with /ul for bullets.
2. Make A, child, B. Tab/ShiftTab on a parent carries its children but not following
   siblings. First item can indent alone; ShiftTab at leftmost does nothing.
3. Enter mid-parent creates immediate sibling; child rows attach to new sibling.
   ShiftEnter stays in the same item as a line break.
4. Empty Enter outdents then becomes paragraph. Backspace first becomes paragraph
   at same indent, then outdents one level per press. Children do not move with it.
5. Undo/Redo, Save, safe close/reopen retain list content/indent/markers.
