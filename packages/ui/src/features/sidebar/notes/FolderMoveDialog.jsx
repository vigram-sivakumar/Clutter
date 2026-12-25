import { showFolderMoveToast, showFolderMovesToast } from './folderChangeToast.jsx';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useMediaUrlResolver } from '../../../components/image-picker/mediaUrl';
import { avatarInput } from '../../../components/space-avatar/spaceAvatarInput';
import { Button } from '../../../components/button/Button.jsx';
import { InlineMessage } from '../../../components/inline-message/InlineMessage.jsx';
import { IdentityImageContext } from '../../../components/icon/IdentityImageContext';
import { MoveDestinationPicker } from '../../../components/move-destination-picker/MoveDestinationPicker';
import { ROOT_DESTINATION_ID } from '../../../components/picker-list/PickerList.types';
import { useToast } from '../../../components/toast/ToastProvider';
import { OverlayPresence } from '../../../components/overlay/OverlayPresence';
import { NewFolderDialog } from './NewFolderDialog.jsx';

// Presentation filters impossible choices; Core validates every move transaction.
function destinationItems(folders, space, source, area = 'notes') {
  const byId = new Map(folders.map(folder => [folder.folderId, folder]));
  const excluded = new Set();
  // One source, or a batch (`source.batch`): a destination is left out when it is any source's own folder or descendant, or
  // the place a source already is.
  const sources = source.batch ?? [source];
  const children = new Map();
  for (const folder of folders) {
    const siblings = children.get(folder.parentFolderId) ?? [];
    siblings.push(folder.folderId);
    children.set(folder.parentFolderId, siblings);
  }
  for (const item of sources) {
    if (space.spaceId !== item.spaceId) continue;
    if (item.kind !== 'note' && item.folder.folderId !== null) {
      const pending = [item.folder.folderId];
      while (pending.length) {
        const id = pending.pop();
        if (excluded.has(id)) continue;
        excluded.add(id);
        pending.push(...(children.get(id) ?? []));
      }
    }
    // Omit the current location without excluding its other child folders.
    if (item.folder.parentFolderId) excluded.add(item.folder.parentFolderId);
  }
  const allAtRoot = sources.every(item => space.spaceId === item.spaceId && item.folder.parentFolderId === null);
  const allNotes = sources.every(item => item.kind === 'note');
  const root = allAtRoot ? []
    : [{ id: ROOT_DESTINATION_ID, title: area === 'templates' ? `Move to ${space.displayName} templates` : allNotes ? 'Move to Inbox' : `Move to ${space.displayName}`, icon: 'arrowDownRight',
      isRoot: true, level: 0, parentId: null }];
  return [...root, ...folders.filter(folder => !excluded.has(folder.folderId)).map(folder => {
    const ancestors = [];
    const visited = new Set([folder.folderId]);
    let parent = byId.get(folder.parentFolderId);
    while (parent && !visited.has(parent.folderId)) {
      visited.add(parent.folderId);
      ancestors.unshift({ id: parent.folderId, title: parent.name });
      parent = byId.get(parent.parentFolderId);
    }
    // Keep the filtered tree connected through the nearest displayed ancestor.
    // Search still shows the full canonical path, including the hidden parent.
    const displayedAncestors = ancestors.filter(ancestor => !excluded.has(ancestor.id));
    return { id: folder.folderId, title: folder.name, parentId: displayedAncestors.at(-1)?.id ?? null,
      level: displayedAncestors.length, ancestors, emoji: folder.icon?.emoji,
      iconImage: folder.icon?.hash ? JSON.stringify([folder.folderId, folder.icon.hash]) : folder.icon?.src };
  })];
}

/** Feature adapter for the shared picker. All writes use WindowWorkspace/Core. */
/** `area` is where the source lives: 'templates' moves within Templates (a Space's top level reads "Move to <Space> templates"), 'notes' within Notes. The caller
 * passes the matching `listFolders`, `spaces` and `onCreateFolder`. */
export function FolderMoveDialog({ area = 'notes', source, spaces, listFolders, recentDestinations, onUseDestination, onMoveFolder, onPrepareMoveUndo, onCreateFolder, onClose, onEscape }) {
  // The Overlay keeps its place if this button goes away mid-move (the selection group's Move to).
  const anchor = useRef(source.trigger), returnFocus = useRef(source.returnFocus ?? source.trigger);
  const [spaceId, setSpaceId] = useState(source.spaceId);
  const [retry, setRetry] = useState(0);
  const [result, setResult] = useState({ spaceId: null, folders: [], images: {} });
  const [createName, setCreateName] = useState(null);
  const toast = useToast();
  const pending = useRef(false);
  const [moving, setMoving] = useState(false);
  const [moveError, setMoveError] = useState(null);
  const [retryDestination, setRetryDestination] = useState(null);
  const [createUncertain, setCreateUncertain] = useState(false);
  // A batch moves its sources one after the other; one already moved is not moved again when a retry resumes.
  const movedBatch = useRef(new Map());
  const close = () => { if (!pending.current && !retryDestination) onClose(); };
  const space = spaces.find(item => item.spaceId === spaceId);
  useEffect(() => {
    if (!spaces.some(item => item.spaceId === spaceId)) {
      if (pending.current || retryDestination || createUncertain) return;
      if (spaces.length) setSpaceId(spaces[0].spaceId);
      else onClose();
    }
  }, [spaces, spaceId, onClose, retryDestination, createUncertain]);
  useEffect(() => {
    let active = true;
    void listFolders(spaceId).then(folders => {
      if (active) setResult({ spaceId, folders });
    }).catch(() => {
      if (active) setResult({ spaceId, folders: [], error: 'Could not load folders. Try again.' });
    });
    return () => { active = false; };
  }, [spaceId, retry, listFolders]);
  const ready = result.spaceId === spaceId && !result.error;
  const items = useMemo(() => ready && space ? destinationItems(result.folders, space, source, area) : [],
    [ready, space, source, result.folders, area]);
  // Destination icons belong to the chosen Space, which may differ from the window's.
  const mediaUrl = useMediaUrlResolver();
  const resolveImage = useMemo(() => reference => {
    if (!reference.startsWith('[')) return reference;
    const [folderId, hash] = JSON.parse(reference);
    return mediaUrl({ kind: 'folder-icon', spaceId, folderId, hash }) ?? null;
  }, [mediaUrl, spaceId]);

  // A move Core saved but whose follow-up refresh failed carries `saved`: it happened, so it counts as done (the window settles
  // its own state again); any other error is a failed move.
  const moveOne = async (item, destination) => {
    try { return await onMoveFolder(item.folderId, item.revision, destination.spaceId, destination.id); }
    catch (error) { if (error?.saved) return error.saved; throw error; }
  };
  async function select(id, createdDestination) {
    if (pending.current || (!createdDestination && !retryDestination && (!ready || !space))) return;
    const item = items.find(item => item.id === (id ?? ROOT_DESTINATION_ID));
    if (!item && !retryDestination && !createdDestination) return;
    const destination = retryDestination ?? createdDestination ?? { spaceId, id, title: item.title };
    pending.current = true;
    setMoving(true);
    setMoveError(null);
    try {
      if (source.batch) {
        for (const item of source.batch) {
          if (movedBatch.current.has(item.folder.folderId)) continue;
          movedBatch.current.set(item.folder.folderId, { source: item,
            moved: await moveOne(item.folder, destination) });
        }
        onUseDestination(destination.spaceId, destination.id ?? ROOT_DESTINATION_ID);
        // One toast for the batch; its Undo puts every item back.
        showFolderMovesToast(toast, source.batch.map(item => movedBatch.current.get(item.folder.folderId)),
          (item, moved, original) => onPrepareMoveUndo(moved, original, item));
      } else {
        const moved = await moveOne(source.folder, destination);
        onUseDestination(destination.spaceId, destination.id ?? ROOT_DESTINATION_ID);
        showFolderMoveToast(toast, source, moved, onPrepareMoveUndo);
      }
      onClose();
    } catch (error) {
      // WindowWorkspace retains the admitted command for unknown outcomes.
      // Keep the same choice visible for an exact retry; ordinary errors allow
      // choosing a different destination with the captured source revision.
      setMoveError(error.message);
      setRetryDestination(error.uncertain ? destination : null);
    } finally {
      pending.current = false;
      setMoving(false);
    }
  }
  function changeSpace(id) {
    if (pending.current || retryDestination) return;
    setMoveError(null);
    setSpaceId(id);
  }
  // Escape and Dismiss both step back to the menu that opened the picker (or close it when none did), unless a move is in flight.
  function stepBack() { if (!pending.current && !retryDestination) (onEscape ?? onClose)(); }
  return <>
    <IdentityImageContext.Provider value={resolveImage}>
      <MoveDestinationPicker anchorRef={anchor} returnFocusRef={returnFocus} open={createName === null}
        onClose={close} onEscape={stepBack} onDismiss={stepBack}
        side="bottom" alignment={source.alignment ?? 'start'} offset={source.offset} items={items} spaces={spaces.map(item => ({ id: item.spaceId, name: item.displayName, avatar: item.avatar }))}
        spaceId={spaceId} onSpaceChange={changeSpace}
        onSelect={id => { if (!retryDestination) void select(id); }} onCreate={ready && !moving && !retryDestination ? setCreateName : undefined}
        recentDestinationIds={recentDestinations[spaceId]}
        footer={(moving || moveError) && <div className="folder-move-dialog__status">
          {moving && <span role="status">{source.batch ? `Moving ${source.batch.length} items…` : source.kind==='note'?'Moving note…':'Moving folder…'}</span>}
          {moveError && <InlineMessage>{moveError}</InlineMessage>}
          {retryDestination && <Button size="small" onClick={() => void select(retryDestination.id)}>Retry move</Button>}
        </div>}
        status={(!ready || items.length === 0) && <div className="folder-move-dialog__status">
          {ready && <span role="status">{area === 'templates' ? 'No template folders yet. Type a name to create one.' : 'No folders yet. Type a name to create one.'}</span>}
          {!ready && result.spaceId !== spaceId && <span role="status">Loading folders…</span>}
          {result.spaceId === spaceId && result.error && <>
            <InlineMessage>{result.error}</InlineMessage>
            <Button size="small" onClick={() => { setResult({ spaceId: null, folders: [], images: {} }); setRetry(value => value + 1); }}>Retry</Button>
          </>}
        </div>} />
    </IdentityImageContext.Provider>
    <OverlayPresence>{createName !== null && <NewFolderDialog open onClose={() => { if (!pending.current && !createUncertain) setCreateName(null); }} returnFocusRef={returnFocus}
      initialName={createName}
      onSubmit={async (name, icon, description) => {
        pending.current = true;
        try {
          const folder = await onCreateFolder(null, name, () => icon && avatarInput(icon), description, spaceId);
          setCreateUncertain(false);
          setResult({ spaceId: null, folders: [], images: {} });
          setRetry(value => value + 1);
          setCreateName(null);
          pending.current = false;
          // Match main: a created folder is chosen through the same move path.
          // If movement fails, the creation is retained and its dialog closes;
          // the picker owns destination errors/retry, never another creation.
          await select(folder.folderId, { spaceId, id: folder.folderId, title: folder.name });
        } catch (error) {
          setCreateUncertain(Boolean(error.uncertain));
          throw error;
        } finally { pending.current = false; }
      }} />}</OverlayPresence>
  </>;
}
