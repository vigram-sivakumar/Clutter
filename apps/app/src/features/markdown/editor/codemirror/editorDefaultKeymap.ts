import { cursorLineBoundaryBackward, cursorLineBoundaryForward, defaultKeymap, indentSelection } from '@codemirror/commands';
import type { KeyBinding } from '@codemirror/view';

/**
 * CodeMirror's default keymap, with application-owned keys removed and
 * Alt-Up/Down assigned to native line-boundary navigation (never source movement).
 *
 * `@codemirror/commands` binds `Mod-[` to `indentLess` and `Mod-]` to `indentMore`. In Clutter those keys are
 * history navigation — Go back and Go forward (app/shortcuts/shortcuts.ts; on the desktop the native Go menu
 * owns them, see src-tauri/src/app_menu.rs) — and indentation is `Tab` / `Shift-Tab` (indent/markdownIndentKeymap.ts).
 *
 * The bindings are removed rather than overridden with a command that does nothing. CodeMirror calls `preventDefault`
 * on a key press it handles, and the application's shortcut dispatcher stands down for a press that is already
 * prevented (app/shortcuts/ShortcutsProvider.tsx), so a handler here, even a no-op one, would stop Go back working
 * with a note focused. With the bindings gone the press passes through the editor untouched and the application
 * layer handles it. The native line-reordering bindings are also removed; their replacement is
 * selection-only and uses the same CM6 commands as Home/End. Other default bindings are retained.
 * The root additionally removes the native automatic-reindent command; the
 * bounded table-cell editor keeps its existing native keymap.
 */
const APPLICATION_OWNED_KEYS: ReadonlySet<string> = new Set(['Mod-[', 'Mod-]']);

const RETIRED_REORDER_KEYS: ReadonlySet<string> = new Set(['Alt-ArrowUp', 'Alt-ArrowDown']);

export const editorDefaultKeymap: readonly KeyBinding[] = [
  ...defaultKeymap.filter(binding => ![binding.key, binding.mac, binding.win, binding.linux].some(
    key => key !== undefined && RETIRED_REORDER_KEYS.has(key)) &&
    !(binding.key && APPLICATION_OWNED_KEYS.has(binding.key) && !binding.mac && !binding.win && !binding.linux)),
  { key: 'Alt-ArrowUp', run: cursorLineBoundaryBackward, preventDefault: true },
  { key: 'Alt-ArrowDown', run: cursorLineBoundaryForward, preventDefault: true },
];

/** Root Markdown has only explicit Tab/Shift-Tab indentation commands.
 * Derive from the shared keymap so the native auto-reindent fallback cannot
 * revive when the retired Markdown override is removed. */
export const editorRootDefaultKeymap = editorDefaultKeymap.filter(binding => binding.run !== indentSelection);
