import React, { memo, useMemo, useRef, useState } from 'react';
import { FOLDER_COLLECTION, defaultCollectionSort, resolveLayout, resolveProperties, stable } from '@clutter/core';
import { PageDescription } from '../../components/page/PageDescription';
import { Table } from '../../components/table/Table.jsx';
import { List } from '../../components/list/List.jsx';
import { avatarInput } from '../../components/space-avatar/spaceAvatarInput';
import { useResourceIconSource } from '../../components/icon/useResourceIconSource';
import { useToast } from '../../components/toast/ToastProvider';
import { runResourceMenuChange } from '../resource-actions/resourceChangeToast.jsx';
import { collectionCoverHeaderMenuProfile, collectionHeaderMenuProfile } from '../resource-actions/resourceMenuProfiles.ts';
import { CollectionPage } from './CollectionPage.jsx';
import { CollectionHeaderActions } from './CollectionHeaderActions.jsx';
import { folderDescriptor, viewDescriptor } from './collectionDescriptors.mjs';
import { folderTrashBanner } from './folderBanner.jsx';
import { folderNotes, noteTableColumns } from './noteTableData.mjs';
import { resolveDefaultTemplate } from './templatePickerItems.mjs';
import { noteTableRows } from './noteTable.jsx';
import { noteListItems } from './noteList.jsx';
import { NoteCardGrid } from './NoteCardGrid.jsx';
import { CollectionEmptyState } from './CollectionEmptyState.jsx';
import { notePreviewSource } from './notePreviewSource.mjs';
import { FolderCardGrid, childFolders } from './FolderCardGrid.jsx';
import { useCollectionSelection } from './useCollectionSelection.mjs';
import { useCollectionMoveDrag } from './useCollectionMoveDrag.jsx';
import { useMarqueeSelection } from '../../interaction/useMarqueeSelection';
import { useContextMenu } from '../../components/context-menu/ContextMenu.jsx';
import { hasOpenOverlay } from '../../components/overlay/overlayLayers';
import { buildCollectionItemMenu, buildCollectionSelectionMenu } from '../resource-actions/buildResourceMenu.ts';

/** What a dialog an item's menu opened needs: the element it anchors to, and where focus goes when it closes (the same element). */
const returnFocusTo = (element, alignment) => ({ trigger: element, ...(alignment && { alignment }), onClose: () => element?.focus?.(), onEscape: () => element?.focus?.() });

/** A folder in a pane: the shared collection page with the folder descriptor and, as its body, the folder's notes as a
 * table or a list (the folder's saved layout). Opening a note and sorting go through the sidebar's own paths (`model.open`,
 * `model.setCollectionSort`). The folder's subfolders are a row of compact cards above the notes, in every layout (opening one
 * is `model.openFolder`; there is no create card, a folder is made from the header). Name, icon and description
 * changes go through the existing folder.update path (the one the sidebar, the CLI and MCP use); there is no
 * second writer. */
export const FolderPane = memo(function FolderPane({ model, tabId, paneId, folderId = null, area = 'notes', rootView, folder, folders, itemActions, active, visible, heading, view, pages, pageMetadata, resourceMetadata, onNewFolder }) {
  const toast = useToast();
  // The Templates top level is this page with no folder: titled Templates, nothing on it to rename or decorate.
  // Inbox (the `unsorted` view) is the same page for the notes with no folder: no subfolders, no default template, and its own saved view.
  const isRoot = folderId === null;
  const templates = area === 'templates';
  const unsorted = rootView === 'unsorted';
  const viewArea = unsorted ? 'unsorted' : area;
  const descriptor = isRoot ? viewDescriptor(unsorted ? 'unsorted' : 'templates') : folderDescriptor(folder);
  const iconSrc = useResourceIconSource(folder?.icon, { kind: 'folder-icon', folderId });
  const latest = useRef(folder);
  latest.current = folder;
  // "Description" in the title row menu reveals an empty editor for this folder.
  const [requestedFor, setRequestedFor] = useState(null);
  const editable = !model.frozen && !descriptor.missing;
  const identity = descriptor.icon || descriptor.iconEditable ? {
    id: folderId, kind: 'folder', status: folder?.status,
    emoji: descriptor.icon?.type === 'emoji' ? descriptor.icon.emoji : undefined,
    image: descriptor.icon?.type === 'image' ? { src: iconSrc ?? '', pending: iconSrc === undefined } : undefined,
    configuredIcon: Boolean(descriptor.icon), icon: 'folder',
    hasDescription: Boolean(descriptor.description),
  } : undefined;
  const banner = folderTrashBanner(folder,
    () => runResourceMenuChange(toast, () => model.restoreFolder(folderId, latest.current.revision), 'restore'), model.frozen);
  const canEditDescription = editable && descriptor.descriptionEditable;
  const showDescription = Boolean(descriptor.description) || (canEditDescription && requestedFor === folderId);
  const commitDescription = value => {
    const next = value.trim() || null;
    if (next === (latest.current.description?.trim() || null)) return;
    runResourceMenuChange(toast, () => model.updateFolder(folderId, latest.current.revision, { description: next }), 'folder');
  };
  const description = showDescription && (
    <PageDescription editable={canEditDescription} isDisabled={model.frozen}
      autoFocus={requestedFor === folderId && !descriptor.description} onCommit={commitDescription}>
      {descriptor.description ?? ''}
    </PageDescription>
  );
  // Create and Preferences, as in Markdown main. Every choice runs through the same Core commands as the sidebar and the CLI.
  const writable = editable && folder?.status !== 'trashed';
  const sort = view?.sort;
  // One sort writer for the Preferences menu and the table headers.
  const changeSort = !model.frozen ? key => runResourceMenuChange(toast, () => model.setCollectionSort(folderId, key, viewArea), 'folder') : undefined;
  // The layout is the folder's saved choice (the definition's default until chosen); every layout shares the folder's properties.
  // What it shows is the registry's resolution of the folder's saved choices.
  const layout = resolveLayout(FOLDER_COLLECTION, view?.layout);
  const properties = useMemo(() => resolveProperties(FOLDER_COLLECTION, view?.properties), [view?.properties]);
  const changePropertyOrder = !model.frozen ? ids => runResourceMenuChange(toast, () => model.setCollectionPropertyOrder(folderId, ids, viewArea), 'folder') : undefined;
  const changeProperty = !model.frozen ? (id, visible) => runResourceMenuChange(toast, () => model.setCollectionProperty(folderId, id, visible, viewArea), 'folder') : undefined;
  const changeLayout = !model.frozen ? next => runResourceMenuChange(toast, () => model.setCollectionLayout(folderId, next, viewArea), 'folder') : undefined;
  // The header arrow marks a sort the user chose; the default order (Last edited, newest first) shows none, as in main.
  const explicitSort = view && stable(view.sort) !== stable(defaultCollectionSort) ? view.sort : undefined;
  // The chosen layout is not part of this: Reset view and the dot are about sort and properties only.
  const hasChoices = Boolean(view && (view.properties || stable(view.sort) !== stable(defaultCollectionSort)));
  const resetView = !model.frozen && hasChoices ? () => runResourceMenuChange(toast, () => model.resetCollectionView(folderId, viewArea), 'folder') : undefined;
  const notes = useMemo(() => folderNotes({ folderId, pages, pageMetadata, resourceMetadata, view, template: templates }),
    [folderId, pages, pageMetadata, resourceMetadata, view, templates]);
  const subfolders = useMemo(() => unsorted ? [] : childFolders({ folderId, folders, pages, pageMetadata, resourceMetadata, view }),
    [unsorted, folderId, folders, pages, pageMetadata, resourceMetadata, view]);
  // Selecting: one selection across the subfolder cards and the notes, in the order they are drawn.
  const selection = useCollectionSelection(useMemo(() => [...subfolders.map(child => 'folder:' + child.folderId), ...notes.map(note => 'note:' + note.pageId)], [subfolders, notes]));
  const marquee = useMarqueeSelection(selection);
  // Dragging notes and subfolder cards onto a subfolder card moves them into it.
  const moveDrag = useCollectionMoveDrag({
    enabled: Boolean(itemActions) && writable, folders, selection, tree: !templates,
    // Into a folder, or between two folders of the tree: the parent and, for a line, where in it (before or after a row).
    onDrop: (items, target) => itemActions.dropItems(
      items.map(item => item.kind === 'note' ? { kind: 'note', id: item.id } : { kind: 'folder', record: folders?.find(folder => folder.folderId === item.id) }).filter(entry => entry.kind === 'note' || entry.record),
      target.kind === 'inside' ? target.folderId : target.parentId,
      target.kind === 'insert' ? { anchorFolderId: target.rowId, edge: target.edge } : undefined),
  });
  const noteSelection = note => selection.selectionFor('note:' + note.pageId, note.title);
  const folderSelection = child => selection.selectionFor('folder:' + child.folderId, child.title);
  // Right-click on a note (a row or a card) or on a subfolder card: the same actions as the sidebar, minus Rename (Edit changes
  // the name, icon and description together). The handlers are the window's own (`itemActions`, from the app); a frozen
  // window has none, so its items keep the platform's menu.
  const { show: showItemMenu, element: itemMenuElement } = useContextMenu();
  // In selection mode a right-click on any item opens one menu for the selection (an unchecked item is added to it first). The
  // actions are offered when the window has handlers; each runs the same single-item handler per item, one after the other.
  // Each takes the targets it acts on, so a menu opened from this render acts on the selection it was opened with.
  const targetsFor = ids => ids.map(id => {
    if (id.startsWith('note:')) {
      const saved = pageMetadata.find(item => item.pageId === id.slice(5));
      return saved && { kind: 'note', id: saved.pageId, saved, favorite: saved.favorite === true };
    }
    const record = folders?.find(item => item.folderId === id.slice(7));
    return record && { kind: 'folder', id: record.folderId, saved: record, favorite: record.favorite === true };
  }).filter(Boolean);
  const selectedTargets = () => targetsFor(selection.selectedIds);
  const runOn = async (targets, action) => {
    for (const target of targets) await action(target);
  };
  const favoriteTargets = targets => {
    const favorite = !targets.every(target => target.favorite);
    return runOn(targets, target => target.favorite === favorite ? undefined : target.kind === 'note'
      ? itemActions.favoriteNote(target.id, target.saved.revision, favorite)
      : itemActions.favoriteFolder(target.id, target.saved.revision, favorite));
  };
  const trashTargets = targets => runOn(targets, target => target.kind === 'note'
    ? itemActions.noteAction('trash', target.id) : itemActions.trashFolder(target.id, target.saved.revision));
  // While the move picker opened from the header button is open, the button shows its open state (as Preferences does).
  const [moveOpen, setMoveOpen] = useState(false);
  const moveTargets = (targets, trigger) => {
    const header = Boolean(trigger?.closest?.('.page-title-section__actions'));
    const handoff = returnFocusTo(trigger, header ? 'end' : undefined);
    const opened = itemActions.moveItems(
      targets.map(target => target.kind === 'note' ? { kind: 'note', id: target.id } : { kind: 'folder', record: target.saved }),
      header ? { ...handoff, onClose: () => { setMoveOpen(false); handoff.onClose(); }, onEscape: () => { setMoveOpen(false); handoff.onEscape(); } } : handoff);
    if (header && opened) setMoveOpen(true);
  };
  const favoriteSelection = () => favoriteTargets(selectedTargets());
  const trashSelection = () => trashTargets(selectedTargets());
  const moveSelection = trigger => moveTargets(selectedTargets(), trigger);
  const openSelectionMenu = (event, id) => {
    if (!itemActions || !selection.active) return false;
    const ids = selection.isChecked(id) ? selection.selectedIds : [...selection.selectedIds, id];
    const targets = targetsFor(ids);
    if (targets.length === 0 || targets.some(target => target.saved.status === 'trashed')) return false;
    if (!selection.isChecked(id)) selection.toggle(id);
    const trigger = event.currentTarget;
    const count = targets.length, all = count >= selection.total;
    showItemMenu(event, buildCollectionSelectionMenu(
      { count, total: selection.total, allFavorite: targets.every(target => target.favorite) },
      { 'select-all': () => (all ? selection.clear() : selection.selectAll()), 'toggle-favorite': () => favoriteTargets(targets),
        'move-to': () => moveTargets(targets, trigger), trash: () => trashTargets(targets) }));
    return true;
  };
  // Delete or Backspace trashes the selection, only while selecting and only when the selection owns the keyboard.
  const selectionKeys = event => {
    selection.scopeProps.onKeyDown(event);
    if (event.defaultPrevented || !itemActions || !selection.active) return;
    if (event.key !== 'Delete' && event.key !== 'Backspace') return;
    if (event.metaKey || event.ctrlKey || event.altKey || event.shiftKey || hasOpenOverlay() || !selection.ownsKeyboard(event.nativeEvent)) return;
    event.preventDefault();
    void trashSelection();
  };
  const noteMenu = itemActions && ((event, note) => {
    if (openSelectionMenu(event, 'note:' + note.pageId)) return;
    const saved = pageMetadata.find(item => item.pageId === note.pageId);
    if (!saved) return;
    const id = note.pageId, trigger = event.currentTarget;
    showItemMenu(event, buildCollectionItemMenu({ kind: saved.role === 'template' ? 'template' : 'note', id, status: saved.status, favorite: saved.favorite }, {
      'new-note-from-template': () => itemActions.noteAction('new-from-template', id),
      'edit': () => itemActions.editNote(id, trigger),
      'toggle-favorite': () => itemActions.favoriteNote(id, saved.revision, !saved.favorite),
      'duplicate': () => itemActions.noteAction('duplicate', id),
      'open-in-new-tab': () => itemActions.noteAction('open-in-new-tab', id),
      'move-to': () => itemActions.noteAction('move-to', id, returnFocusTo(trigger)),
      'trash': () => itemActions.noteAction('trash', id),
    }));
  });
  const folderMenu = itemActions && ((event, child) => {
    if (openSelectionMenu(event, 'folder:' + child.folderId)) return;
    const record = folders?.find(item => item.folderId === child.folderId);
    if (!record) return;
    const id = record.folderId, trigger = event.currentTarget;
    showItemMenu(event, buildCollectionItemMenu({ kind: 'folder', id, status: record.status, favorite: record.favorite === true }, {
      'new-subfolder': () => itemActions.newSubfolder(id, trigger),
      'edit': () => itemActions.editFolder(record, trigger),
      'toggle-favorite': () => itemActions.favoriteFolder(id, record.revision, !record.favorite),
      'duplicate': () => itemActions.duplicateFolder(id, record.revision),
      'open-in-new-tab': () => itemActions.openFolderInNewTab(id),
      'move-to': () => itemActions.moveFolder(record, returnFocusTo(trigger)),
      'trash': () => itemActions.trashFolder(id, record.revision),
    }));
  });
  const rows = layout === 'table' ? noteTableRows(notes, { onOpen: id => model.open(id), onContextMenu: noteMenu, selectionFor: noteSelection, dragFor: moveDrag.dragFor, visible: properties.visible }) : [];
  const items = layout === 'list' ? noteListItems(notes, { onOpen: id => model.open(id), onContextMenu: noteMenu, selectionFor: noteSelection, dragFor: moveDrag.dragFor, visible: properties.visible }) : [];
  // New note: the header's Create and the empty state's action are the same command.
  // A Notes folder's default template, while it still resolves to a template; the plus then makes the note from it, else a blank note.
  const defaultTemplate = useMemo(() => templates ? null : resolveDefaultTemplate({ defaultTemplateId: folder?.defaultTemplateId, pageMetadata, pages }),
    [templates, folder?.defaultTemplateId, pageMetadata, pages]);
  const createNote = writable && !model.resourceSettlements?.size ? () => runResourceMenuChange(toast, () => defaultTemplate
    ? model.createNoteFromTemplate(defaultTemplate.id, folderId)
    : model.create(folderId, undefined, templates ? 'template' : undefined), 'note') : undefined;
  const actions = !descriptor.missing && (
    <CollectionHeaderActions resourceId={folderId}
      selection={itemActions && selection.active && selectedTargets().length > 0 ? {
        count: selectedTargets().length,
        total: selection.total,
        allFavorite: selectedTargets().every(target => target.favorite),
        onSelectAll: selection.selectAll,
        onClear: selection.clear,
        onFavorite: favoriteSelection,
        moveOpen,
        onMove: moveSelection,
        onTrash: trashSelection,
      } : undefined}
      preferences={{
        view: { sort, layout, layouts: FOLDER_COLLECTION.layouts, properties },
        onLayoutChange: changeLayout,
        onSortChange: changeSort,
        onPropertyChange: changeProperty,
        onPropertyOrderChange: changePropertyOrder,
        onResetView: resetView,
        hasChoices,
      }}
      create={{
        onAdd: createNote,
        addLabel: templates ? 'New template' : undefined,
        inTemplates: templates,
        hasOptions: !unsorted,
        onFromTemplate: writable && !templates && !unsorted && itemActions?.fromTemplate ? handoff => itemActions.fromTemplate(folderId, handoff) : undefined,
        onSelectDefaultTemplate: writable && !templates && !unsorted && folder && itemActions?.selectDefaultTemplate ? handoff => itemActions.selectDefaultTemplate(folder, handoff) : undefined,
        defaultTemplate: writable && defaultTemplate && itemActions ? { id: defaultTemplate.id, name: defaultTemplate.name, icon: defaultTemplate.icon, onEdit: () => itemActions.openTemplate(defaultTemplate.id), onRemove: () => itemActions.setDefaultTemplate(folder, null) } : undefined,
        onAddFolder: writable && !unsorted && onNewFolder ? trigger => onNewFolder(folderId, trigger, area) : undefined,
      }}
    />
  );
  return (
    <CollectionPage
      label={'Folder pane: ' + descriptor.title}
      visible={visible}
      paneProps={{
        'data-pane': paneId, 'data-folder': folderId ?? undefined, 'data-view': isRoot ? (unsorted ? 'unsorted' : 'templates') : undefined, 'data-active': active,
        onFocusCapture: () => model.selectPane(tabId, paneId),
        onPointerDown: () => model.selectPane(tabId, paneId, false, true),
      }}
      title={descriptor.title}
      titleLabel="Folder name"
      titlePlaceholder="Untitled folder"
      onTitleCommit={editable && descriptor.titleEditable ? name => {
        const next = name.trim();
        if (!next) return false;
        if (next !== latest.current.name)
          runResourceMenuChange(toast, () => model.updateFolder(folderId, latest.current.revision, { name: next }), 'folder');
      } : undefined}
      identity={descriptor.missing ? undefined : identity}
      prepareIcon={editable && descriptor.iconEditable ? () => ({ revision: latest.current.revision }) : undefined}
      onIconChange={editable && descriptor.iconEditable
        ? async (choice, captured) => {
          const { revision } = await captured;
          await model.updateFolder(folderId, revision, async () => ({ icon: await avatarInput(choice) }));
        } : undefined}
      headerMenu={editable && descriptor.iconEditable ? (heading?.coverActions ? collectionCoverHeaderMenuProfile : collectionHeaderMenuProfile) : undefined}
      headerHandlers={canEditDescription ? { 'add-description': () => setRequestedFor(folderId) } : undefined}
      description={description || undefined}
      actions={actions || undefined}
      banner={banner}
      heading={heading}
    >
      {!descriptor.missing && (notes.length || subfolders.length
        ? <div className="collection-body" ref={marquee.ref} {...selection.scopeProps} onKeyDown={selectionKeys}>
          {subfolders.length > 0 && <FolderCardGrid label={'Subfolders in ' + descriptor.title} folders={subfolders} onOpen={id => model.openFolder(id)} onContextMenu={folderMenu} selectionFor={folderSelection} dragFor={moveDrag.dragFor} />}
          {notes.length > 0 && (layout === 'gallery'
            ? <NoteCardGrid label={'Notes in ' + descriptor.title} notes={notes} onOpen={id => model.open(id)} onContextMenu={noteMenu} selectionFor={noteSelection} dragFor={moveDrag.dragFor} visible={properties.visible} previewSource={notePreviewSource(model)} />
            : layout === 'list'
              ? <List label={'Notes in ' + descriptor.title} items={items} />
              : <Table label={'Notes in ' + descriptor.title} columns={noteTableColumns(explicitSort, changeSort, properties.visible)} rows={rows} />)}
        </div>
        // A folder with nothing in it: main's empty state, with a New note action where the header's Create is available.
        : <div className="collection-body collection-body--empty"><CollectionEmptyState message={unsorted ? 'Notes that are not in a folder show up here' : templates ? 'Create templates or folders to organize your templates' : 'Create notes or folders to organize your notes'} action={createNote ? { label: templates ? 'New template' : 'New note', onClick: createNote } : undefined} /></div>)}
      {itemMenuElement}
      {moveDrag.overlay}
    </CollectionPage>
  );
});
