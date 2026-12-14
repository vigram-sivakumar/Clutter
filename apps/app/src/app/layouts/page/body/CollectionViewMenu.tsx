import { useId, useRef, useState } from 'react';
import { Button } from '@components/button/Button';
import '@components/button/ButtonGroup.css';
import './CollectionHeaderAction.css';
import { Overlay } from '@components/overlay/Overlay';
import { Menu } from '@components/menu/Menu';
import { MenuItem } from '@components/menu/MenuItem';
import { MenuGroupTitle } from '@components/menu/MenuGroupTitle';
import { AppIcon } from '@shared/icon';
import type { SystemIcon } from '@shared/icon';
import { propertyLabel, type PropertyId } from '@core/properties/collectionProperties';
import { pickCollectionSort, sortDirectionLabel, type CollectionSort } from '@core/properties/collectionSort';
import { SIDEBAR_SORT_OPTIONS, effectiveSidebarSort, pickSidebarSort, type SidebarSort } from '@core/properties/sidebarSort';
import type { CollectionLayout, CollectionGroupBy } from '@core/properties/collectionViewConfig';
import type { ResolvedCollectionView } from '@core/presentation/collection/resolveCollectionView';

export interface CollectionViewMenuProps {
  /**
   * The collection's resolved view (`resolveCollectionView`) — the ONE thing every row below is
   * read from. Properties lists `view.available`; Sort by lists `view.sortable`, which is the
   * same list filtered to the properties that can be sorted; neither has a list of its own.
   */
  view: ResolvedCollectionView;
  onLayoutChange: (layout: CollectionLayout) => void;
  /** The user turned a (non-locked) property on or off. */
  onPropertyChange: (id: PropertyId, visible: boolean) => void;
  onSortChange: (next: CollectionSort) => void;
  onGroupByChange?: (next: CollectionGroupBy) => void;
  /** Reset the collection's view preferences through the host's existing configuration owner. */
  resetView?: { readonly enabled: boolean; readonly onReset: () => void };
  /**
   * A folder's own order, shared with the notes sidebar: when present, Sort by lists the sidebar's choices
   * (`SIDEBAR_SORT_OPTIONS`, Manual included) and reads/writes this instead of `view.sort`.
   */
  levelSort?: { readonly sort?: SidebarSort; readonly onChange: (next: SidebarSort) => void };
}

const VIEW_ITEMS: ReadonlyArray<{
  mode: CollectionLayout;
  label: string;
  icon: SystemIcon;
}> = [
  { mode: 'list', label: 'List', icon: 'multiLine' },
  { mode: 'table', label: 'Table', icon: 'table' },
  { mode: 'card', label: 'Card', icon: 'card' },
];

type ConfigureMenuView = 'root' | 'properties' | 'sort';

/**
 * The collection List/Table/Properties/Sort-by control — lives beside the
 * page title (PageTitleSection's `actions` slot), not the top bar.
 *
 * Properties and Sort by are replacement views, not second floating menus —
 * one shared `<Menu>`, its children swapped by `panel` state, exactly the
 * pattern FencedCodeActionsMenu.tsx's Change Language view established
 * (see that file's own, extensively documented comment for the full
 * rationale — this reuses it rather than inventing a second navigation
 * mechanism):
 *
 *  - The render-phase `panel` reset on reopen (`wasOpen` compared during
 *    render, not in a `useEffect`) — an effect-based reset would commit
 *    and paint one stale frame (the Properties view flashing) before
 *    correcting itself a moment later; this way React corrects the state
 *    before anything is ever painted.
 *  - The header Back button, ArrowLeft and Escape return to the root
 *    view. Escape on the root or a backdrop click closes the menu.
 *  - `MenuGroupTitle`'s `trailing` slot holds that back control, the
 *    same slot and the same dismiss icon FencedCodeActionsMenu's own
 *    "Back to actions" button already uses — not a new affordance.
 *
 * Unlike the fenced-code language view, there's no search input here, so
 * none of that file's focus-juggling (`autoFocus={view === 'actions'}`,
 * a `Search` ref, `aria-activedescendant` mirrored onto it) applies —
 * `Menu` owns focus and active-item navigation in all views. The existing
 * panel identity scopes a fresh Menu instance; mixed root and independent
 * property toggles start at the first available item on keyboard entry,
 * while the sort choice prefers the current explicit sort.
 *
 * The rows themselves are never decided here. The root view's Layout rows are
 * `view.layouts`, Properties is `view.available` (with the layout's required ones locked)
 * and Sort by is `view.sortable` — the same properties, the same labels (the
 * registry's), the same canonical order, filtered to the ones that can be sorted.
 *
 * The trigger icon is `settings` (svg/settings.svg).
 */
export function CollectionViewMenu({ view, onLayoutChange, onPropertyChange, onSortChange, onGroupByChange, levelSort, resetView }: CollectionViewMenuProps) {
  const { sort } = view;
  const [open, setOpen] = useState(false);
  const [navigation, setNavigation] = useState<{ panel: Exclude<ConfigureMenuView, 'root'>; open: boolean }>();
  const panel: ConfigureMenuView = navigation?.open ? navigation.panel : 'root';
  const openPanel = (next: Exclude<ConfigureMenuView, 'root'>) => setNavigation({ panel: next, open: true });
  const back = () => setNavigation(previous => previous ? { ...previous, open: false } : undefined);
  const anchorRef = useRef<HTMLButtonElement>(null);
  const idScope = useId();
  const sortId = (key: string) => `${idScope}-sort-${key}`;
  const panelId = (key: Exclude<ConfigureMenuView, 'root'>) => `${idScope}-panel-${key}`;
  const effectiveLevelSort = levelSort ? effectiveSidebarSort(levelSort.sort) : undefined;
  const currentSortKey = effectiveLevelSort ? effectiveLevelSort.key : view.explicitSort?.property;
  // Summarise the actual order, without turning an implicit default into
  // an explicit selection or changing the submenu's activation policy.
  const currentSortLabel = effectiveLevelSort
    ? SIDEBAR_SORT_OPTIONS.find(option => option.key === effectiveLevelSort.key)?.label
    : view.sortable.includes(sort.property) ? propertyLabel(sort.property) : undefined;
  const preferredActiveId = panel === 'sort' && currentSortKey !== undefined
    ? sortId(currentSortKey)
    : panel === 'root' && navigation && !navigation.open ? panelId(navigation.panel) : undefined;

  // Every fresh open must start on the root view — CollectionViewMenu
  // itself never unmounts between opens (only its Overlay does), so
  // `panel` would otherwise resume wherever the previous open left off.
  // See this component's own doc comment for why this runs during
  // render rather than in a `useEffect`.
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) setNavigation(undefined);
  }

  return (
    <>
      <div className="button-group--raised collection-header-actions__group">
        <Button
          ref={anchorRef}
          size="medium"
          variant="ghost"
          isIconOnly
          aria-label="View options"
          aria-haspopup="menu"
          aria-expanded={open}
          onClick={() => setOpen((value) => !value)}
        >
          <AppIcon icon="settings" />
        </Button>
      </div>
      <Overlay
        open={open}
        onClose={() => setOpen(false)}
        anchorRef={anchorRef}
        side="bottom"
        alignment="end"
      >
        <Menu key={panel} size="medium" preferredActiveId={preferredActiveId}
          onBack={panel === 'root' ? undefined : back}>
          {panel === 'root' ? (
            <>
              {view.layouts.length > 1 && (
                <>
                  <MenuGroupTitle>Layout</MenuGroupTitle>
                  {VIEW_ITEMS.filter(({ mode }) => view.layouts.includes(mode)).map(({ mode, label, icon }) => (
                    <MenuItem
                      key={mode}
                      aria-current={mode === view.layout || undefined}
                      leading={<AppIcon icon={icon} />}
                      trailing={mode === view.layout ? <AppIcon icon="tick" /> : undefined}
                      onClick={(event) => {
                        event.stopPropagation();
                        onLayoutChange(mode);
                        setOpen(false);
                      }}
                    >
                      {label}
                    </MenuItem>
                  ))}
                </>
              )}
              {view.configurableProperties !== false && view.available.length > 0 && (
                <>
                  <div className="menu__divider" role="separator" />
                  <MenuItem
                    id={panelId('properties')}
                    trailing={<AppIcon icon="chevronRight" />}
                    onClick={(event) => {
                      event.stopPropagation();
                      openPanel('properties');
                    }}
                  >
                    Properties
                  </MenuItem>
                </>
              )}
              {view.groupBy !== undefined && view.groupByOptions && onGroupByChange && (
                <>
                  <MenuGroupTitle>Group by</MenuGroupTitle>
                  {view.groupByOptions.map((value) => (
                    <MenuItem
                      key={value}
                      leading={view.groupBy === value ? <AppIcon icon="tick" /> : <span className="app-icon" />}
                      onClick={(event) => {
                        event.stopPropagation();
                        onGroupByChange(value);
                      }}
                    >
                      {value === 'none' ? 'None' : value === 'completedDate' ? 'Completed date' : propertyLabel('dueDate')}
                    </MenuItem>
                  ))}
                </>
              )}
              {(levelSort || view.sortable.length > 0) && (
                <>
                  <div className="menu__divider" role="separator" />
                  <MenuItem
                    id={panelId('sort')}
                    aria-label="Sort by"
                    aria-description={currentSortLabel ? `Current sort: ${currentSortLabel}` : undefined}
                    trailing={<>{currentSortLabel && <span className="secondary">{currentSortLabel}</span>}<AppIcon icon="chevronRight" /></>}
                    onClick={(event) => {
                      event.stopPropagation();
                      openPanel('sort');
                    }}
                  >
                    Sort by
                  </MenuItem>
                </>
              )}
              {resetView && (
                <>
                  <div className="menu__divider" role="separator" />
                  <MenuItem
                    leading={<AppIcon icon="refresh" />}
                    disabled={!resetView.enabled}
                    onClick={(event) => {
                      event.stopPropagation();
                      if (!resetView.enabled) return;
                      setOpen(false);
                      resetView.onReset();
                    }}
                  >
                    Reset view
                  </MenuItem>
                </>
              )}
            </>
          ) : (
            <>
              <MenuGroupTitle
                trailing={
                  <Button
                    aria-label="Back to configure"
                    onClick={back}
                    isIconOnly
                    variant="ghost"
                    interaction="subtle"
                    size="small"
                  >
                    <AppIcon icon="dismiss" />
                  </Button>
                }
              >
                {panel === 'sort' ? 'Sort by' : 'Properties'}
              </MenuGroupTitle>
              <div className="menu__divider" role="separator" />
              {panel === 'sort' ? (
                <>
                  {levelSort &&
                    SIDEBAR_SORT_OPTIONS.map(({ key, label }) => {
                      const current = effectiveSidebarSort(levelSort.sort);
                      const isActive = current.key === key;

                      return (
                        <MenuItem
                          key={key}
                          id={sortId(key)}
                          aria-current={isActive || undefined}
                          leading={isActive ? <AppIcon icon="tick" /> : <span className="app-icon" />}
                          trailing={
                            isActive && key !== 'manual' && key !== 'kind'
                              ? sortDirectionLabel(key, current.direction)
                              : undefined
                          }
                          onClick={(event) => {
                            event.stopPropagation();
                            levelSort.onChange(pickSidebarSort(levelSort.sort, key));
                          }}
                        >
                          {label}
                        </MenuItem>
                      );
                    })}
                  {!levelSort && view.sortable.map((key) => {
                    const isActive = view.explicitSort?.property === key;

                    return (
                      <MenuItem
                        key={key}
                        id={sortId(key)}
                        aria-current={isActive || undefined}
                        leading={
                          isActive ? (
                            <AppIcon icon="tick" />
                          ) : (
                            <span className="app-icon" />
                          )
                        }
                        // Only the active sort shows its current direction.
                        trailing={isActive ? sortDirectionLabel(key, sort.direction) : undefined}
                        onClick={(event) => {
                          event.stopPropagation();
                          // Re-clicking the already-active option flips its
                          // direction; picking a different option activates it
                          // at its own default ('down' — A→Z for Name, newest-
                          // first for the three date keys, per
                          // `sortEntries`' own doc comment).
                          onSortChange(pickCollectionSort(view.explicitSort, key));
                        }}
                      >
                        {propertyLabel(key)}
                      </MenuItem>
                    );
                  })}
                </>
              ) : (
                <>
              {view.available.map((id) => {
                const checked = view.visible.includes(id);
                // Required properties stay checked; temporarily unavailable ones (grouped Due date)
                // stay unchecked. Both are disabled here, following the resolver's state.
                const disabled = view.locked.includes(id) || view.disabled?.includes(id) === true;
                // Toggling a property doesn't close the menu (unlike a
                // Layout selection) — these are independent on/off
                // preferences a user plausibly sets several of in one
                // sitting, not a single mutually-exclusive choice.
                const toggle = () => onPropertyChange(id, !checked);

                return (
                  <MenuItem
                    key={id}
                    disabled={disabled}
                    // A tick icon when checked, an empty `.app-icon`-sized
                    // span when not — always a non-null `leading` so
                    // Entry's own `.entry__leading` wrapper renders at the
                    // same fixed width either way (AppIcon's own sizing
                    // class, reused rather than inventing a second one),
                    // so toggling never shifts the label.
                    leading={
                      checked ? (
                        <AppIcon icon="tick" />
                      ) : (
                        <span className="app-icon" />
                      )
                    }
                    onClick={(event) => {
                      event.stopPropagation();
                      toggle();
                    }}
                  >
                    {propertyLabel(id)}
                  </MenuItem>
                );
              })}
                </>
              )}

            </>
          )}
        </Menu>
      </Overlay>
    </>
  );
}
