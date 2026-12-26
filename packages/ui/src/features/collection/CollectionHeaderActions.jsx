import React, { useRef, useState } from 'react';
import { FOLDER_COLLECTION } from '@clutter/core';
import { Button } from '../../components/button/Button.jsx';
import { ButtonGroup, ButtonGroupDivider } from '../../components/button/ButtonGroup.jsx';
import { AppIcon } from '../../components/icon/AppIcon.jsx';
import { OverflowMenuBody } from '../../components/menu/OverflowMenu';
import { Overlay } from '../../components/overlay/Overlay';
import { NoteLeading } from './NoteCells.jsx';
import { useMenuHandoff } from '../../components/menu/useMenuHandoff';
import { buildCollectionCreateMenu, buildCollectionPreferencesMenu, buildCollectionSelectionMenu } from '../resource-actions/buildResourceMenu.ts';
import { folderSortMenu, sortKeyFromAction } from '../resource-actions/sortChoices.mjs';
import { ReorderList } from '../../components/reorder-list/ReorderList.jsx';
import { propertyItems } from '../resource-actions/propertyChoices.mjs';

/** The collection Preferences control: a settings button and its menu. What the menu lists, its order and its
 * dividers come from the resource action catalog (`collectionPreferencesMenuProfile`); this only supplies the
 * handlers. An action with no handler is drawn unavailable until Core supports it. `view.layouts` are the layouts the collection offers and `onLayoutChange(layout)` chooses one. `view.sort` and `onSortChange`
 * are the folder's own order, shared with the notes sidebar; `view.properties` is the resolved property view,
 * `onPropertyChange(id, visible)` turns one on or off and `onPropertyOrderChange(ids)` saves a new order. `hasChoices` puts the accent dot on the button while the view differs
 * from its default (the same condition that enables Reset view). Sort by and Properties are panels that stay open between choices. */
export function CollectionPreferences({ resourceId, view, onSortChange, onPropertyChange, onPropertyOrderChange, onLayoutChange, onResetView, hasChoices = false }) {
  const [open, setOpen] = useState(false);
  const anchorRef = useRef(null);
  const suppressReturnFocusRef = useRef(false);
  const layout = view?.layout ?? FOLDER_COLLECTION.defaultLayout;
  const menu = buildCollectionPreferencesMenu({ id: resourceId, kind: 'folder' }, {
    // Only the layouts the collection offers are available; the others stay unavailable.
    ...(onLayoutChange && Object.fromEntries((view?.layouts ?? []).map(offered => [`layout-${offered}`, () => onLayoutChange(offered)]))),
    ...(onPropertyChange && view?.properties && {
      // The panel: every property switches on or off and drags (or Alt+Arrow) into a new order, the same in every layout.
      'view-properties': { panel: { title: 'Properties', items: [], content: (() => {
        const toggle = id => onPropertyChange(id, !view.properties.visible.includes(id));
        return <ReorderList label="Properties" rowRole="menuitemcheckbox" items={propertyItems(view.properties)} onToggle={toggle} onReorder={onPropertyOrderChange} />;
      })() }, onSelect: () => {} },
    }),
    ...(onSortChange && {
      'sort-by': { panel: { title: 'Sort by', items: folderSortMenu(view?.sort) }, onSelect: (id, action) => { const key = sortKeyFromAction(action); if (key) onSortChange(key); } },
    }),
    ...(onResetView && { 'reset-view': onResetView }),
  }, layout);
  return (
    <>
      <ButtonGroup aria-label="Preferences">
        <Button ref={anchorRef} isIconOnly size="medium" aria-label={hasChoices ? 'View options, changed from default' : 'View options'}
          hasIndicator={hasChoices} isActive={open} aria-haspopup="menu" aria-expanded={open}
          onClick={() => setOpen((value) => !value)}>
          <AppIcon icon="settings" />
        </Button>
      </ButtonGroup>
      <Overlay open={open} onClose={() => setOpen(false)} anchorRef={anchorRef} side="bottom" alignment="end"
        suppressReturnFocusRef={suppressReturnFocusRef}>
        <OverflowMenuBody items={menu.items} menuLabel="View options" onSelect={menu.onSelect} onOpenChange={setOpen}
          suppressReturnFocusRef={suppressReturnFocusRef} />
      </Overlay>
    </>
  );
}

/** The collection Create control: a plus that runs the default creation straight away (New note), and a caret with
 * its menu. The menu's entries come from the catalog (`collectionCreateMenuProfile`); this supplies the handlers.
 * `defaultTemplate` ({ name, onEdit, onRemove }) is the folder's chosen default, when it has one. `hasOptions` false leaves the caret out for a
 * collection whose Create is the plus alone (Inbox). */
export function CollectionCreate({ resourceId, onAdd, onAddEmpty, onAddFolder, onFromTemplate, onSelectDefaultTemplate, defaultTemplate, addLabel = 'New note', inTemplates, hasOptions = true }) {
  const [open, setOpen] = useState(false);
  const anchorRef = useRef(null);
  const suppressReturnFocusRef = useRef(false);
  // From template and Select template hand off from this menu to a picker; Escape or Dismiss there returns here.
  const handoff = useMenuHandoff({ onOpenChange: setOpen }, anchorRef, 'end');
  const menu = buildCollectionCreateMenu({ id: resourceId, kind: 'folder' }, {
    ...(onAddEmpty && { 'empty-note': onAddEmpty }),
    ...(onAddFolder && { 'add-folder': () => onAddFolder(anchorRef.current) }),
    ...(onFromTemplate && { 'from-template': () => handoff.openChild(onFromTemplate) }),
    ...(onSelectDefaultTemplate && { 'select-default-template': () => handoff.openChild(onSelectDefaultTemplate) }),
    ...(defaultTemplate && { 'edit-default-template': defaultTemplate.onEdit, 'remove-default-template': defaultTemplate.onRemove }),
  }, inTemplates, defaultTemplate && { name: defaultTemplate.name,
    // The template's own page icon (emoji or image) when it has one; otherwise the menu's template icon.
    ...(defaultTemplate.icon && { leading: <NoteLeading note={{ pageId: defaultTemplate.id, icon: defaultTemplate.icon }} /> }) });
  return (
    <>
      <ButtonGroup aria-label="Create">
        <Button isIconOnly size="medium" aria-label={addLabel} disabled={!onAdd} onClick={onAdd}>
          <AppIcon icon="plus" />
        </Button>
        {/* A collection with nothing beyond the plus (Inbox) has no options menu to open. */}
        {hasOptions && <>
          <ButtonGroupDivider />
          <Button ref={anchorRef} className="collection-header-actions__caret" isIconOnly size="medium"
            aria-label="Add options" aria-haspopup="menu" isActive={open || handoff.active} aria-expanded={open || handoff.active}
            onClick={() => { suppressReturnFocusRef.current = false; setOpen((value) => !value); }}>
            <AppIcon icon="caretDown" size={12} />
          </Button>
        </>}
      </ButtonGroup>
      <Overlay open={open && hasOptions} onClose={() => setOpen(false)} anchorRef={anchorRef} side="bottom" alignment="end"
        suppressReturnFocusRef={suppressReturnFocusRef}>
        <OverflowMenuBody items={menu.items} menuLabel="Add options" onSelect={menu.onSelect} onOpenChange={setOpen}
          suppressReturnFocusRef={suppressReturnFocusRef} />
      </Overlay>
    </>
  );
}

/** The actions on the current selection, shown as their own raised group before Preferences while anything is selected: a
 * ghost icon button showing the checkbox glyph: half selected while some items are selected (a click selects all), checked when
 * all are (a click deselects all, which ends selection mode), the count, Add to or Remove from favorites, Move to and Move to Trash. An action with no
 * handler is left out. `allFavorite` makes the favorite button read Remove from favorites. */
export function CollectionSelectionActions({ count, total = count, allFavorite = false, onSelectAll, onClear, moveOpen = false, onFavorite, onMove, onTrash }) {
  const moveRef = useRef(null);
  // The buttons are named by the catalog's own labels, the ones the selection's right-click menu shows.
  const noop = () => {};
  const labels = Object.fromEntries(buildCollectionSelectionMenu({ count, total, allFavorite },
    { 'select-all': noop, 'toggle-favorite': noop, 'move-to': noop, trash: noop }).items.map(item => [item.id, item.label]));
  return (
    <ButtonGroup aria-label="Selection actions" className="collection-header-actions__selection">
      <Button isIconOnly size="medium" role="checkbox" aria-checked={count >= total ? 'true' : 'mixed'} aria-label={count >= total ? 'Deselect all' : 'Select all'}
        className="collection-header-actions__clear" onClick={count >= total ? onClear : onSelectAll}>
        <AppIcon icon={count >= total ? 'checkboxChecked' : 'checkboxIndeterminate'} />
      </Button>
      <span className="collection-header-actions__count" role="status">{count} selected</span>
      {onFavorite && <Button isIconOnly size="medium" aria-label={labels['toggle-favorite']} onClick={onFavorite}>
        <AppIcon icon={allFavorite ? 'favouriteFilled' : 'favouriteOutline'} />
      </Button>}
      {onMove && <Button ref={moveRef} isIconOnly size="medium" aria-label={labels['move-to']} aria-haspopup="menu" aria-expanded={moveOpen} onClick={() => onMove(moveRef.current)}>
        <AppIcon icon="folder" />
      </Button>}
      {onTrash && <Button isIconOnly size="medium" aria-label={labels.trash} className="collection-header-actions__trash" onClick={onTrash}>
        <AppIcon icon="trash" />
      </Button>}
    </ButtonGroup>
  );
}

/** The one collection header-actions block: the selection actions (only while something is selected), Preferences, then
 * Create, each in its own raised group. Every collection fills the title actions slot with this, so the controls, their order
 * and their look are defined once; a collection changes what they do (the handlers), never which controls exist. */
export function CollectionHeaderActions({ resourceId, selection, preferences, create }) {
  return (
    <>
      {selection && <CollectionSelectionActions {...selection} />}
      <CollectionPreferences resourceId={resourceId} {...preferences} />
      <CollectionCreate resourceId={resourceId} {...create} />
    </>
  );
}
