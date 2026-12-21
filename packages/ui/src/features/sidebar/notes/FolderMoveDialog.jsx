import { showFolderMoveToast } from './folderChangeToast.jsx';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { mediaResources } from '../../../components/image-picker/mediaResources.mjs';
import { avatarInput } from '../../../components/space-avatar/spaceAvatarInput';
import { Button } from '../../../components/button/Button.jsx';
import { InlineMessage } from '../../../components/inline-message/InlineMessage.jsx';
import { IdentityImageContext } from '../../../components/icon/IdentityImageContext';
import { MoveDestinationPicker } from '../../../components/move-destination-picker/MoveDestinationPicker';
import { ROOT_DESTINATION_ID } from '../../../components/picker-list/PickerList.types';
import { useToast } from '../../../components/toast/ToastProvider';
import { NewFolderDialog } from './NewFolderDialog.jsx';

// Presentation filters impossible choices; Core validates every move transaction.
function destinationItems(folders, space, source) {
  const byId = new Map(folders.map(folder => [folder.folderId, folder]));
  const excluded = new Set();
  if (source.kind!=='note' && space.spaceId === source.spaceId && source.folder.folderId !== null) {
    const children = new Map();
    for (const folder of folders) {
      const siblings = children.get(folder.parentFolderId) ?? [];
      siblings.push(folder.folderId);
      children.set(folder.parentFolderId, siblings);
    }
    const pending = [source.folder.folderId];
    while (pending.length) {
      const id = pending.pop();
      if (excluded.has(id)) continue;
      excluded.add(id);
      pending.push(...(children.get(id) ?? []));
    }
    // Omit the current location without excluding its other child folders.
    if (source.folder.parentFolderId) excluded.add(source.folder.parentFolderId);
  }
  if(source.kind==='note'&&space.spaceId===source.spaceId&&source.folder.parentFolderId)excluded.add(source.folder.parentFolderId);
  const root = space.spaceId === source.spaceId && source.folder.parentFolderId === null ? []
    : [{ id: ROOT_DESTINATION_ID, title: source.kind==='note'?'Move to Inbox':`Move to ${space.displayName}`, icon: 'arrowDownRight',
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
export function FolderMoveDialog({ source, spaces, listFolders, readFolderIcon, readAvatar, recentDestinations, onUseDestination, onMoveFolder, onPrepareMoveUndo, onCreateFolder, onClose, onEscape }) {
  const anchor = useRef(source.trigger);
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
  const [images, setImages] = useState({});
  useEffect(() => {
    if (result.spaceId !== spaceId) return;
    const sources = result.folders.map(folder => {
      const hash = folder.icon?.hash;
      if (!hash || !readFolderIcon) return [folder.icon?.src, null];
      return [JSON.stringify([folder.folderId, hash]), mediaResources.reference(readFolderIcon,
        [folder.folderId, JSON.stringify([spaceId, hash, retry])],
        () => readFolderIcon(folder.folderId, hash, spaceId), hash)];
    });
    const update = () => setImages(Object.fromEntries(sources.filter(([key]) => key).map(([key, source]) => {
      const snapshot = source?.getSnapshot();
      return [key, !source ? key : snapshot.status === 'failed' ? null : snapshot.src];
    })));
    const releases = sources.flatMap(([, source]) => source ? [source.subscribe(update)] : []);
    update();
    return () => releases.forEach(release => release());
  }, [spaceId, result, readFolderIcon, retry]);
  const ready = result.spaceId === spaceId && !result.error;
  const items = useMemo(() => ready && space ? destinationItems(result.folders, space, source) : [],
    [ready, space, source, result.folders]);
  const resolveImage = useMemo(() => reference => images[reference], [images]);

  async function select(id, createdDestination) {
    if (pending.current || (!createdDestination && !retryDestination && (!ready || !space))) return;
    const item = items.find(item => item.id === (id ?? ROOT_DESTINATION_ID));
    if (!item && !retryDestination && !createdDestination) return;
    const destination = retryDestination ?? createdDestination ?? { spaceId, id, title: item.title };
    pending.current = true;
    setMoving(true);
    setMoveError(null);
    try {
      const moved = await onMoveFolder(source.folder.folderId, source.folder.revision, destination.spaceId, destination.id);
      onUseDestination(destination.spaceId, destination.id ?? ROOT_DESTINATION_ID);
      showFolderMoveToast(toast, source, moved, onPrepareMoveUndo);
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
  return <>
    <IdentityImageContext.Provider value={resolveImage}>
      <MoveDestinationPicker anchorRef={anchor} returnFocusRef={anchor} open={createName === null}
        onClose={close} onEscape={() => { if (!pending.current && !retryDestination) (onEscape ?? onClose)(); }}
        side="bottom" alignment={source.alignment ?? 'start'} items={items} spaces={spaces.map(item => ({ id: item.spaceId, name: item.displayName, avatar: item.avatar }))}
        spaceId={spaceId} onSpaceChange={changeSpace} readSpaceAvatar={readAvatar}
        onSelect={id => { if (!retryDestination) void select(id); }} onCreate={ready && !moving && !retryDestination ? setCreateName : undefined}
        recentDestinationIds={recentDestinations[spaceId]}
        footer={(moving || moveError) && <div className="folder-move-dialog__status">
          {moving && <span role="status">{source.kind==='note'?'Moving note…':'Moving folder…'}</span>}
          {moveError && <InlineMessage>{moveError}</InlineMessage>}
          {retryDestination && <Button size="small" onClick={() => void select(retryDestination.id)}>Retry move</Button>}
        </div>}
        status={!ready && <div className="folder-move-dialog__status">
          {!ready && result.spaceId !== spaceId && <span role="status">Loading folders…</span>}
          {result.spaceId === spaceId && result.error && <>
            <InlineMessage>{result.error}</InlineMessage>
            <Button size="small" onClick={() => { setResult({ spaceId: null, folders: [], images: {} }); setRetry(value => value + 1); }}>Retry</Button>
          </>}
        </div>} />
    </IdentityImageContext.Provider>
    {createName !== null && <NewFolderDialog open onClose={() => { if (!pending.current && !createUncertain) setCreateName(null); }} returnFocusRef={anchor}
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
      }} />}
  </>;
}
