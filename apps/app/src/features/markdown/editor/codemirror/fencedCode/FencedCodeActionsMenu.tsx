import type { RefObject } from 'react';
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { LanguageDescription } from '@codemirror/language';

import { BlockMenuOverlay, type BlockMenuAnchor } from '@components/menu/BlockMenuOverlay';
import { Menu } from '@components/menu/Menu';
import { MenuItem } from '@components/menu/MenuItem';
import { MenuGroupTitle } from '@components/menu/MenuGroupTitle';
import { Search } from '@components/search/Search';
import { Button } from '@components/button/Button';
import { AppIcon } from '@shared/icon';
import { useMenuContext } from '@components/menu/Menu.context';
import { REMOVE_BLOCK_ACTION } from '../blockActionItems';

import { fencedCodeLanguageDescriptions } from './fencedCodeLanguages';

import './FencedCodeActionsMenu.css';

export type FencedCodeActionsMenuAnchor = BlockMenuAnchor;

export interface FencedCodeActionsMenuProps {
  readonly anchor: FencedCodeActionsMenuAnchor | null;
  readonly onClose: () => void;
  /** The block's current raw `CodeInfo` text (`''`/`undefined` when there's none) — used only to mark the matching language as currently selected. */
  readonly currentRawInfo?: string;
  /** Rewrites only the block's info string to `languageName` (one of `fencedCodeLanguageDescriptions`' own canonical `name`s, lowercased) — never touches the code content. See `fencedCodeInfoRange.ts`'s own doc comment for the exact range this replaces. */
  readonly onChangeLanguage?: (languageName: string) => void;
  /** Formats the block's `CodeText` via Prettier — `undefined` (not merely a no-op handler) when the block's language isn't formattable, so the menu item itself isn't rendered at all, matching the removed standalone Format button's own "no button for an unsupported language" contract. Moved here from a dedicated persistent button in the wrapper-removal migration (2026-09-16) — see `MarkdownEditor.css`'s own doc comment on `.cm-code-block-copy`. */
  readonly onFormat?: () => void;
  /** Exports the block's own `CodeText` (never the fences or the info string) to a user-chosen destination via the native Save dialog. See `downloadTextFile.ts`'s own doc comment for the download mechanism and `fencedCodeFileExtension.ts` for the language → extension mapping. */
  readonly onDownload?: () => void;
  /** Deletes the entire fenced code block — opening marker, all content, closing marker. See `fencedCodeRemovalRange.ts`'s own doc comment for the exact range/blank-line rule. Plain CM6 undo restores it. */
  readonly onRemove?: () => void;
}

type MenuView = 'actions' | 'language' | 'returned-actions';

/**
 * The fenced-code-block "More actions" menu.
 *
 * **Change Language swaps this same `Menu`'s content in place — it does
 * NOT open a nested submenu/second `Overlay`, and it is NOT a separate,
 * custom menu container either.** *Locked, replaces both the original
 * `OverflowMenuBody`+submenu design and this file's own first view-swap
 * pass (which built a standalone `.fenced-code-language-picker` div
 * instead of reusing `Menu`).* One shared `<Menu size="medium">` renders
 * either the Actions items or the language list — both views get
 * identical container styling, sizing, border/radius/shadow, and
 * keyboard navigation for free, and `MenuItem` (not a hand-rolled
 * `Entry` + manual `forceHover`/`onMouseEnter` wiring) drives every row
 * in both views identically.
 *
 * **`Menu`'s own `autoFocus` prop (added for this feature — see its own
 * doc comment) is what makes this possible.** `Menu` always focuses its
 * own container on mount; a search input needs that focus instead. This
 * is investigated and confirmed as the *only* actual conflict — the
 * keyboard/roving-active-item system (`useMenuKeyboard`, `MenuContext`)
 * and `MenuItem` themselves have no assumption baked in about what holds
 * real DOM focus, confirmed by reading `Menu.tsx`/`MenuItem.tsx`/
 * `useMenuKeyboard.ts` directly before this pass, not assumed. With
 * `autoFocus={false}` and `Search` rendered as a direct DOM child of
 * `Menu`'s own container, keydown events bubble to `Menu`'s own
 * shared input adapter natively — no manual event forwarding needed.
 * The adapter preserves Home/End, Space, horizontal arrows, modified
 * keys and IME; the Back button retains native activation.
 *
 * **`aria-activedescendant` follows real DOM focus.** In the language
 * view the Search input owns it; the outer Menu is not a sequential
 * Tab stop and does not duplicate the active-descendant reference.
 * Full input/list role semantics are reviewed separately.
 *
 * **`useMenuContext()` (the same hook `MenuItem` itself uses internally)
 * is called directly by `LanguagePickerContent` below, just to *read*
 * `activeId`** (for the `Search` input's own `aria-activedescendant`) —
 * the only way to reach `Menu`'s context from outside `MenuItem` is to be
 * a React descendant of `Menu`'s own `MenuContext.Provider`, which is why
 * the language view's content is its own small component rather than
 * inline JSX in `FencedCodeActionsMenu` itself.
 *
 * **The active row itself — preferring the fence's current language,
 * falling back to the first filtered result, clearing on no results — is
 * `useMenuKeyboard`'s own generic `preferredActiveId` option, not
 * anything this file resolves by hand.** `FencedCodeActionsMenu` passes
 * `currentName` straight through as `<Menu preferredActiveId={...}>`; the
 * shared hook has no notion of "language" or "selected" at all, it only
 * ever compares plain DOM element ids against the currently-rendered
 * `[role="menuitem"]` set (see `useMenuKeyboard.ts`'s own doc comment).
 * "What counts as preferred" (`currentName`) stays this file's own
 * business logic — only the *mechanism* for keeping one row resolved to
 * it, including across search-filtering, is shared.
 *
 * **Search matches against `LanguageDescription.alias` — the exact array
 * `codeLanguages`' own fence-info resolution uses — not a second,
 * hand-maintained keyword list.** `LanguageDescription.of` already folds
 * the lowercased canonical name into its own `alias` array (confirmed
 * against the installed `@codemirror/language` source, already cited in
 * `fencedCodeLanguages.ts`), so matching only against `alias` — never
 * `name` separately — covers both without duplicating the check. This is
 * why `js` finds JavaScript (name aliased) and JSX (its own `jsx` alias)
 * with the exact same query.
 *
 * **Exactly one back-navigation control: the language view's own header
 * button.** *Locked.* Clicking it invokes the local Back action — it does
 * NOT close the menu. Escape now shares that Back action (owner-approved
 * 2026-12-13); Escape from Actions or a backdrop click closes the menu. There is no
 * dedicated "Back" control in the Actions view itself (Change Language
 * remains the only way in); reopening always lands back on the Actions
 * view regardless (see the render-phase reset below), so a fully-closed
 * menu never resumes on the language view.
 */
export function FencedCodeActionsMenu({
  anchor,
  onClose,
  currentRawInfo,
  onChangeLanguage,
  onFormat,
  onDownload,
  onRemove,
}: FencedCodeActionsMenuProps) {
  const [view, setView] = useState<MenuView>('actions');
  const [query, setQuery] = useState('');
  const searchRef = useRef<HTMLInputElement>(null);
  const changeLanguageId = useId();
  const back = () => setView('returned-actions');

  // Every fresh open must start on the Actions view with an empty search
  // — `FencedCodeActionsMenu` itself never unmounts between opens (only
  // its `Overlay` does), so `view`/`query` would otherwise resume
  // wherever the previous open left off.
  //
  // **Deliberately reset here, during render, not in a `useEffect`.** An
  // effect-based reset (`useEffect(() => { if (anchor) setView('actions')
  // }, [anchor])`, this file's own earlier version) runs *after* React
  // has already committed and painted a frame with the stale `view` —
  // reopening the menu right after leaving it on the language view
  // visibly flashed the language picker for one frame before the effect
  // corrected it a moment later. This is React's own documented pattern
  // for "adjust state when a prop changes, no flash" instead: calling
  // `setState` unconditionally during render, guarded so it only fires on
  // the actual open transition, makes React re-render with the corrected
  // state *before* committing anything to the screen — no intermediate
  // frame with the old view is ever painted.
  // `wasOpen` is `useState`, not `useRef` — React's own rule against
  // reading/writing a ref during render (it isn't part of React's
  // render-phase state model, and can double-fire under Strict Mode's
  // deliberate double-invocation) is exactly why the sanctioned "adjust
  // state during render" pattern tracks the previous value as state.
  const [wasOpen, setWasOpen] = useState(anchor !== null);
  const isOpen = anchor !== null;
  if (isOpen !== wasOpen) {
    setWasOpen(isOpen);
    if (isOpen && view !== 'actions') {
      setView('actions');
    }
    if (isOpen && query !== '') {
      setQuery('');
    }
  }

  const visibleView = onChangeLanguage && view === 'language' ? 'language' : 'actions';
  useEffect(() => {
    if (visibleView === 'language') {
      searchRef.current?.focus();
    }
  }, [visibleView]);
  const normalized = /\S*/.exec((currentRawInfo ?? '').trim())?.[0] ?? '';
  const matched = normalized
    ? LanguageDescription.matchLanguageName(fencedCodeLanguageDescriptions, normalized, true)
    : null;
  const currentName = matched instanceof LanguageDescription ? matched.name : null;

  const normalizedQuery = query.trim().toLowerCase();
  const filteredDescriptions = useMemo(() => {
    if (!normalizedQuery) {
      return fencedCodeLanguageDescriptions;
    }
    return fencedCodeLanguageDescriptions.filter((description) =>
      description.alias.some((alias) => alias.includes(normalizedQuery))
    );
  }, [normalizedQuery]);

  function selectLanguage(name: string) {
    onChangeLanguage?.(name);
    onClose();
  }

  return (
    <BlockMenuOverlay anchor={anchor} onClose={onClose}>
      <Menu
        key={visibleView}
        size="medium"
        autoFocus={visibleView === 'actions'}
        // The Actions view uses ordinary menu entry. The input-driven
        // language view keeps its live current-language/filter preference.
        preferredActiveId={visibleView === 'language' ? (currentName ?? null) : view === 'returned-actions' ? changeLanguageId : undefined}
        onBack={visibleView === 'language' ? back : undefined}
      >
        {visibleView === 'actions' ? (
          <>
            {onChangeLanguage && <MenuItem
              id={changeLanguageId}
              leading={<AppIcon icon="code" />}
              trailing={<AppIcon icon="chevronRight" />}
              onClick={(event) => {
                event.stopPropagation();
                setView('language');
              }}
            >
              Change language
            </MenuItem>}
            {onFormat && (
              <MenuItem
                leading={<AppIcon icon="brush" />}
                onClick={(event) => {
                  event.stopPropagation();
                  onFormat();
                  onClose();
                }}
              >
                Format code
              </MenuItem>
            )}
            {onDownload && <MenuItem
              leading={<AppIcon icon="download" />}
              onClick={(event) => {
                event.stopPropagation();
                onDownload?.();
                onClose();
              }}
            >
              Download code
            </MenuItem>}
            {onRemove && (onChangeLanguage || onFormat || onDownload) && <div className="menu__divider" role="separator" />}
            {onRemove && <MenuItem
              variant={REMOVE_BLOCK_ACTION.variant}
              leading={<AppIcon icon={REMOVE_BLOCK_ACTION.icon} />}
              onClick={(event) => {
                event.stopPropagation();
                onRemove?.();
                onClose();
              }}
            >
              {REMOVE_BLOCK_ACTION.label}
            </MenuItem>}
          </>
        ) : (
          <LanguagePickerContent
            searchRef={searchRef}
            query={query}
            onQueryChange={setQuery}
            filteredDescriptions={filteredDescriptions}
            currentName={currentName}
            onSelect={selectLanguage}
            onDismiss={back}
          />
        )}
      </Menu>
    </BlockMenuOverlay>
  );
}

interface LanguagePickerContentProps {
  readonly searchRef: RefObject<HTMLInputElement>;
  readonly query: string;
  readonly onQueryChange: (query: string) => void;
  readonly filteredDescriptions: readonly LanguageDescription[];
  readonly currentName: string | null;
  readonly onSelect: (name: string) => void;
  /** Returns to the Actions view, as does Escape. Backdrop still closes the whole menu. */
  readonly onDismiss: () => void;
}

/**
 * Rendered as `Menu`'s own child — `useMenuContext()` (the same hook
 * `MenuItem` itself calls) is only reachable from inside `Menu`'s own
 * `MenuContext.Provider`, which is why this can't be inlined into
 * `FencedCodeActionsMenu`'s own render body one level up.
 */
function LanguagePickerContent({
  searchRef,
  query,
  onQueryChange,
  filteredDescriptions,
  currentName,
  onSelect,
  onDismiss,
}: LanguagePickerContentProps) {
  // `setActiveId` is intentionally not destructured here — resolving the
  // active row (preferring `currentName`, falling back to the first
  // filtered result, clearing on no results) is now `useMenuKeyboard`'s
  // own generic `preferredActiveId` mechanism, driven by the prop
  // `FencedCodeActionsMenu` passes to `<Menu>` above. This component only
  // needs to *read* `activeId`, for the `Search` input's own
  // `aria-activedescendant`.
  const { activeId } = useMenuContext();

  return (
    <>
      <MenuGroupTitle
        trailing={
          <Button
            aria-label="Back to actions"
            onClick={onDismiss}
            isIconOnly
            variant="ghost"
            interaction="subtle"
            size="small"
          >
            <AppIcon icon="dismiss" />
          </Button>
        }
      >
        Change language
      </MenuGroupTitle>

      <Search
        ref={searchRef}
        value={query}
        onChange={(event) => onQueryChange(event.target.value)}
        // The enclosing input-driven Menu owns only plain result
        // navigation keys; the field retains native text editing.
        aria-activedescendant={activeId}
        placeholder="Search languages"
      />

      {/* Capped independently of `.menu`'s own `max-height` (which still
          bounds the whole menu, title/search included) — `MenuItem`'s
          `useMenuKeyboard` lookup queries by `[role="menuitem"]` via
          `querySelectorAll`, so this extra wrapper doesn't affect keyboard
          navigation at all. */}
      <div className="fenced-code-language-picker__list">
        {filteredDescriptions.map((description) => (
          <MenuItem
            key={description.name}
            id={description.name}
            selected={description.name === currentName}
            onClick={() => onSelect(description.name)}
          >
            {description.name}
          </MenuItem>
        ))}
        {filteredDescriptions.length === 0 && (
          <div className="fenced-code-language-picker__empty">No matching languages</div>
        )}
      </div>
    </>
  );
}
