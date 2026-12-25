import React from 'react';
import { Fragment, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';

import { ROOT_DESTINATION_ID, type PickerListItem, type PickerListProps } from './PickerList.types';
import { Search } from '../search/Search';
import { Entry } from '../entry/Entry';
import { Button } from '../button/Button.jsx';
import { EmptyEntry } from '../entry/EmptyEntry.jsx';
import { Pill } from '../pill/Pill';
import { MenuGroupTitle } from '../menu/MenuGroupTitle';
import { TreeEntryLeading } from '../entry/TreeEntryLeading.jsx';
import { AppIcon } from '../icon/AppIcon.jsx';
import { AppThumbnail } from '../icon/AppThumbnail.jsx';
import { SpaceAvatar } from '../space-avatar/SpaceAvatar';
import { useMenuKeyboard } from '../menu/useMenuKeyboard';
import { matchesSearchText } from '../../interaction/matchesSearchText';
import { allowsInputCommand } from '../../interaction/keyboardEvent';
import { navigateTreeRow } from '../../interaction/navigateTreeRow';


/** DOM id for the "Create ..." row — stable so useMenuKeyboard (which keys off element ids) can address it like any other menuitem. */
const CREATE_ITEM_ID = 'picker-list-create';

// Where the first section's "Show more" row ends, from the top of the list's content, or null
// when no section is capped (or the layout can't be measured).
function measureFirstSectionBottom(list: HTMLElement): number | null {
  const toggle = list.querySelector<HTMLElement>('[id^="picker-list-toggle-"]');
  if (!toggle) {
    return null;
  }
  const bottom = toggle.getBoundingClientRect().bottom - list.getBoundingClientRect().top + list.scrollTop;
  return bottom > 0 ? bottom : null;
}

// Whether there is content below the visible part that the fade should hint at.
function hasMoreBelow(list: HTMLElement): boolean {
  // The list's own bottom padding is scrollable but is not content — don't count it, or the
  // fade would dim the last real row whenever the list is capped just short of that padding.
  const padding = parseFloat(getComputedStyle(list).paddingBottom) || 0;
  const moreBelow = list.scrollTop + list.clientHeight < list.scrollHeight - padding - 1;

  // A host may end the list right at the first section's "Show more" row (the
  // `--picker-list-first-section-bottom` below). That row is the way to more, so while the list
  // sits at the top it is not faded; the fade returns once the user scrolls.
  const firstSectionBottom = measureFirstSectionBottom(list);
  const endsAtFirstToggle =
    list.scrollTop <= 0 && firstSectionBottom !== null && list.clientHeight <= firstSectionBottom + 5;

  return moreBelow && !endsAtFirstToggle;
}

// Exposes where the first section's "Show more" row ends as the
// `--picker-list-first-section-bottom` CSS variable — so a host can size the list to end right
// after it (rows differ in height, so no fixed number can). Unset when no section is capped, and
// unset while the layout can't be measured.
function exposeFirstSectionBottom(list: HTMLElement) {
  const bottom = measureFirstSectionBottom(list);
  if (bottom === null) {
    list.style.removeProperty('--picker-list-first-section-bottom');
  } else {
    list.style.setProperty('--picker-list-first-section-bottom', `${Math.ceil(bottom)}px`);
  }
}

export function PickerList({
  items,
  placeholder = 'Search folders',
  noResultsText,
  leadingIcon,
  showPath = false,
  sectionLimit,
  showSectionTitles = true,
  autoHighlightFirst = true,
  onSelect,
  onCreate,
  rootAvatar,
  compareSearchItems,
  status,
}: PickerListProps) {
  const [query, setQuery] = useState('');
  const searchRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  // The exact same active-item state machine OverflowMenu's <Menu> uses
  // (ArrowUp/Down/Home/End skip aria-disabled items, Enter clicks the
  // active one) — reused directly rather than reimplemented, per
  // useMenuKeyboard's own DOM-query-over-[role="menuitem"] contract,
  // which doesn't care whether its container is a <Menu> or this list.
  // <Menu> itself isn't reused here — it also focuses its own container
  // on mount, which would fight this picker's own requirement to focus
  // the search input instead (see the focus effect below).
  //
  // No row is highlighted when the picker opens. Searching highlights the first result (see the effect below), so Enter
  // chooses it; sensitive flows set `autoHighlightFirst` false so Enter never selects implicitly.
  const keyboard = useMenuKeyboard(listRef, {
    preferredActiveId: autoHighlightFirst && query.trim() ? null : undefined,
    reconciliation: query.trim() ? 'prefer' : 'retain',
    onArrowRight: id => hierarchyKey(id, 'ArrowRight'),
    onArrowLeft: () => hierarchyKey(keyboard.activeId, 'ArrowLeft'),
  });
  // Every folder starts collapsed — an id lands here only once the user
  // actually expands it. Local to this component instance (not
  // the sidebar tree's expansion
  // state): a picker is a transient, per-open surface, and sharing that
  // global state would mean expanding a folder here also expanded it in
  // the sidebar, and vice versa.
  const [expandedIds, setExpandedIds] = useState<ReadonlySet<string>>(
    () => new Set()
  );

  useEffect(() => {
    searchRef.current?.focus();
  }, []);

  // Every change to the search text starts the highlight over, whatever the pointer or the arrow keys last set: one row is
  // highlighted at a time, the first result while searching and none once the search is cleared.
  const searchText = query.trim().toLowerCase();
  useEffect(() => {
    const first = searchText && autoHighlightFirst
      ? listRef.current?.querySelector<HTMLElement>('[role="menuitem"]:not([aria-disabled="true"])')?.id
      : undefined;
    keyboard.setActiveId(first);
    // `keyboard.setActiveId` is stable; the highlight is reset only when the search text changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchText, autoHighlightFirst]);

  const normalizedQuery = query.trim().toLowerCase();
  const isSearching = normalizedQuery.length > 0;

  const filteredItems = useMemo(() => {
    if (!normalizedQuery) {
      return items;
    }

    const matches = items.filter(
      (item) =>
        item.title.toLowerCase().includes(normalizedQuery) ||
        (item.searchText !== undefined && matchesSearchText(item.searchText, normalizedQuery))
    );
    return compareSearchItems ? matches.sort(compareSearchItems) : matches;
  }, [items, normalizedQuery, compareSearchItems]);
  const byId = useMemo(() => new Map(items.map(item => [item.id, item])), [items]);

  function hierarchyKey(id: string | undefined, key: string) {
    if (!id || isSearching || leadingIcon) return;
    const item = byId.get(id);
    if (!item) return;
    navigateTreeRow({ key, parentId: item.parentId,
      childIds: items.filter(child => child.parentId === id).map(child => child.id),
      canExpand: !(item.isRoot || id === ROOT_DESTINATION_ID), expanded: expandedIds.has(id), toggle: () => toggleExpanded(id), focus: keyboard.setActiveId });
  }

  // Which folders have at least one child in `items`. An expanded folder
  // with none shows the empty message instead of child rows.
  const parentIds = useMemo(() => {
    const ids = new Set<string>();
    for (const item of items) {
      if (item.parentId !== null) {
        ids.add(item.parentId);
      }
    }
    return ids;
  }, [items]);

  // A retained child expansion must not expose grandchildren while an ancestor
  // is collapsed. Search deliberately ignores expansion for flat matches.
  const visibleItems = useMemo(
    () =>
      isSearching
        ? filteredItems
        : filteredItems.filter(item => {
            const visited = new Set([item.id]);
            let parentId = item.parentId;
            while (parentId !== null) {
              if (visited.has(parentId) || !expandedIds.has(parentId)) return false;
              visited.add(parentId);
              parentId = byId.get(parentId)?.parentId ?? null;
            }
            return true;
          }),
    [isSearching, filteredItems, expandedIds, byId]
  );

  // A search with zero matches offers creating a new folder by that exact
  // name instead — never shown for an exact (or partial) existing match,
  // since filteredItems' substring match already succeeds for one. When
  // this is true, `visibleItems` is always empty (see `visibleItems`'s
  // own derivation) — the Create row below is the *only* menuitem
  // rendered, which is exactly why `useMenuKeyboard`'s own
  // first-navigable-item fallback (via `preferredActiveId: null` above)
  // resolves to it automatically, with no special-casing needed here.
  const [expandedSections, setExpandedSections] = useState<ReadonlySet<string>>(() => new Set());

  // Caps each section at `sectionLimit` unless the user expanded it. `toggleAfter` marks the last
  // item shown of every section that has more than the cap — the "Show more/less" row goes there.
  const { displayItems, toggleAfter } = useMemo(() => {
    const toggles = new Map<string, { section: string; expanded: boolean }>();
    if (sectionLimit === undefined) {
      return { displayItems: visibleItems, toggleAfter: toggles };
    }

    const totals = new Map<string, number>();
    for (const item of visibleItems) {
      if (item.section !== undefined) {
        totals.set(item.section, (totals.get(item.section) ?? 0) + 1);
      }
    }

    const seen = new Map<string, number>();
    const shown: PickerListItem[] = [];
    for (const item of visibleItems) {
      const section = item.section;
      if (section === undefined) {
        shown.push(item);
        continue;
      }
      const index = seen.get(section) ?? 0;
      seen.set(section, index + 1);
      const expanded = expandedSections.has(section);
      const overLimit = (totals.get(section) ?? 0) > sectionLimit;
      if (overLimit && !expanded && index >= sectionLimit) {
        continue;
      }
      shown.push(item);
      const isLastShown = overLimit && (expanded ? index === (totals.get(section) ?? 0) - 1 : index === sectionLimit - 1);
      if (isLastShown) {
        toggles.set(item.id, { section, expanded });
      }
    }
    return { displayItems: shown, toggleAfter: toggles };
  }, [visibleItems, sectionLimit, expandedSections]);

  // Whether the list has more content below its visible part — exposed as `data-can-scroll-down`
  // so a host can fade the bottom edge only while there is something to scroll to.
  const [canScrollDown, setCanScrollDown] = useState(false);
  useLayoutEffect(() => {
    const list = listRef.current;
    if (!list) return;
    exposeFirstSectionBottom(list);
    setCanScrollDown(hasMoreBelow(list));
  }, [displayItems]);
  useEffect(() => {
    const list = listRef.current;
    if (!list || typeof ResizeObserver === 'undefined') {
      return;
    }
    const observer = new ResizeObserver(() => setCanScrollDown(hasMoreBelow(list)));
    observer.observe(list);
    return () => observer.disconnect();
  }, []);

  function toggleSection(section: string) {
    setExpandedSections((current) => {
      const next = new Set(current);
      if (next.has(section)) {
        next.delete(section);
      } else {
        next.add(section);
      }
      return next;
    });
  }

  const showCreate =
    isSearching && filteredItems.length === 0 && Boolean(onCreate);

  function toggleExpanded(id: string) {
    setExpandedIds((current) => {
      const next = new Set(current);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  }

  return (
    <div className="picker-list">
      <Search
        ref={searchRef}
        value={query}
        onChange={(event) => {
          setQuery(event.target.value);
          if (!autoHighlightFirst) keyboard.setActiveId(undefined);
        }}
        onKeyDown={event => {
          if (!isSearching && !leadingIcon && (event.key === 'ArrowRight' || event.key === 'ArrowLeft')) {
            if (allowsInputCommand(event)) keyboard.handleKeyDown(event);
          } else keyboard.handleInputKeyDown(event);
        }}
        // Mirrors <Menu>'s own aria-activedescendant (on its container) —
        // here on the input, since the input (not the list) holds real
        // DOM focus while a row is only ever visually/ARIA-highlighted.
        aria-activedescendant={keyboard.activeId}
        placeholder={placeholder}
      />
      {status}

      <div
        className="picker-list__list"
        {...keyboard.listProps}
        ref={listRef}
        onScroll={(event) => setCanScrollDown(hasMoreBelow(event.currentTarget))}
        data-can-scroll-down={canScrollDown || undefined}
      >
        {noResultsText && isSearching && filteredItems.length === 0 && !onCreate && <EmptyEntry>{noResultsText}</EmptyEntry>}
        {displayItems.map((item, index) => {
          const previousSection = index > 0 ? displayItems[index - 1]!.section : undefined;
          const startsSection = item.section !== undefined && item.section !== previousSection;
          // Every folder can be expanded; one with no children shows a
          // short message in their place. Root destinations (such as Move to Inbox)
          // are not folders and have no caret.
          const isEmpty = !parentIds.has(item.id);
          const isRoot = Boolean(item.isRoot || item.id === ROOT_DESTINATION_ID);
          // A search result's path is a plain-text join of its own
          // ancestor titles — never shown for a root-level match (no
          // ancestors to join), never rendered outside search.
          const path =
            (showPath || isSearching) && item.ancestors && item.ancestors.length > 0
              ? item.ancestors.map((ancestor) => ancestor.title).join(' / ')
              : undefined;

          return (
            <Fragment key={item.id}>
              {startsSection && index > 0 && <div className="menu__divider" role="separator" />}
              {startsSection && showSectionTitles && <MenuGroupTitle>{item.section}</MenuGroupTitle>}
            <Entry
              id={item.id}
              role="menuitem"
              // Rows are never real-DOM-focused (the search input keeps
              // focus throughout) — Entry would otherwise default this to
              // 0 for any row with an onClick, adding every row to the
              // page's natural Tab order.
              tabIndex={-1}
              className={
                item.thumbnail
                  ? 'picker-list__item picker-list__item--asset'
                  : 'picker-list__item'
              }
              level={isSearching ? 0 : item.level}
              // The secondary label (e.g. "Home" on the Space root) is the row's trailing meta —
              // Entry's own muted, never-shrinking right-hand slot — not part of its content.
              trailing={
                item.secondaryLabel ? (
                  <span className="picker-list__secondary">{item.secondaryLabel}</span>
                ) : item.pill ? (
                  <Pill size="small">{item.pill}</Pill>
                ) : undefined
              }
              actions={
                item.action ? (
                  // Pressing it must not move focus off the search box: the arrows, Enter and Escape all work from there.
                  <Button size="xs" isIconOnly tabIndex={-1} aria-label={item.action.label} onMouseDown={event => event.preventDefault()} onClick={item.action.onAction}>
                    <AppIcon icon={item.action.icon} />
                  </Button>
                ) : undefined
              }
              leading={
                item.thumbnail ? (
                  <AppThumbnail
                    src={item.thumbnail}
                    className="picker-list__thumbnail"
                    fallback={<AppIcon icon={item.icon ?? 'image'} />}
                  />
                ) : item.id === ROOT_DESTINATION_ID && rootAvatar ? (
                  // The Space root is the active Space, not an ordinary folder.
                  <span className="picker-list__leading">
                    <SpaceAvatar {...rootAvatar} />
                  </span>
                ) : leadingIcon || isSearching || isRoot ? (
                  <span className="picker-list__leading">
                    <AppIcon
                      className="picker-list__icon"
                      icon={item.icon ?? leadingIcon ?? 'folder'}
                      noteId={item.noteId}
                      day={item.day}
                      emoji={item.emoji}
                      iconImage={item.iconImage}
                    />
                  </span>
                ) : (
                  <TreeEntryLeading
                    icon={item.icon ?? 'folder'} itemType="folder"
                    emoji={item.emoji}
                    iconImage={item.iconImage}
                    caretPlacement="beside"
                    isExpanded={expandedIds.has(item.id)}
                    onExpandToggle={() => {
                      toggleExpanded(item.id);
                      searchRef.current?.focus({ preventScroll: true });
                    }}
                  />
                )
              }
              // forceHover mirrors MenuItem's own "keyboard-active item
              // looks hovered" convention — one visual rule for "this is
              // the current keyboard selection," not a second one invented
              // for this picker.
              forceHover={keyboard.activeId === item.id}
              onMouseEnter={() => keyboard.setActiveId(item.id)}
              onClick={() => onSelect(item)}
            >
              <div className="picker-list__content">
                <div className="picker-list__title-row">
                  <span className="picker-list__title truncate">{item.title}</span>
                </div>
                {!item.secondaryLabel && path && (
                  <span className="picker-list__path truncate">{path}</span>
                )}
              </div>
            </Entry>
              {!isSearching && !leadingIcon && !isRoot && expandedIds.has(item.id) && isEmpty && (
                <EmptyEntry level={item.level + 1}>No folders in here yet</EmptyEntry>
              )}
              {toggleAfter.has(item.id) && (
                <Entry
                  id={`picker-list-toggle-${item.section}`}
                  role="menuitem"
                  tabIndex={-1}
                  className="picker-list__item picker-list__toggle"
                  leading={
                    <span className="picker-list__leading">
                      <AppIcon className="picker-list__icon" icon="moreHorizontal" />
                    </span>
                  }
                  forceHover={keyboard.activeId === `picker-list-toggle-${item.section}`}
                  onMouseEnter={() => keyboard.setActiveId(`picker-list-toggle-${item.section}`)}
                  onClick={() => toggleSection(item.section!)}
                >
                  <span className="truncate">{toggleAfter.get(item.id)!.expanded ? 'Show less' : 'Show more'}</span>
                </Entry>
              )}
            </Fragment>
          );
        })}

        {showCreate && onCreate && (
          <Entry
            id={CREATE_ITEM_ID}
            role="menuitem"
            tabIndex={-1}
            className="picker-list__create-row"
            leading={<AppIcon className="picker-list__create-icon" icon="plus" />}
            forceHover={keyboard.activeId === CREATE_ITEM_ID}
            onMouseEnter={() => keyboard.setActiveId(CREATE_ITEM_ID)}
            onClick={() => onCreate(query.trim())}
          >
            <div className="picker-list__create">
              <span className="picker-list__create-label truncate">Create</span>
              <span className="picker-list__title truncate">{query.trim()}</span>
            </div>
          </Entry>
        )}
      </div>
    </div>
  );
}
