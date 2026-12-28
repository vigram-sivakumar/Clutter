import React, {
  memo,
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import { createRoot } from 'react-dom/client';
import { createPortal } from 'react-dom';
import { mountPageHeaderSlot } from '@clutter/editor/browser';
import { trackInputModality } from './interaction/inputModality';
import { avatarInput } from './components/space-avatar/spaceAvatarInput';
import { PageDescription } from './components/page/PageDescription';
import { PageTitleSection } from './components/page/PageTitleSection.jsx';
import { PageDivider } from './components/page/PageDivider.jsx';
import { useResourceIconSource } from './components/icon/useResourceIconSource';
import { MediaUrlProvider } from './components/image-picker/mediaUrl';
import { Page } from './components/page/Page.jsx';
import { PageBreadcrumb } from './components/page/PageBreadcrumb.jsx';
import { PageTopBar } from './components/page/PageTopBar.jsx';
import { PageBanner } from './components/page/PageBanner.jsx';
import { NoteEditDialog } from './features/page/NoteEditDialog.jsx';
import { noteTrashBanner, NoteDeleteDialog } from './features/page/NoteLifecycle.jsx';
import { FolderMoveDialog } from './features/sidebar/notes/FolderMoveDialog.jsx';
import { Pill } from './components/pill/Pill';
import { TemplatePickerDialog } from './features/collection/TemplatePickerDialog.jsx';
import { showFolderMoveToast, showFolderMovesToast, showFolderTrashToast } from './features/sidebar/notes/folderChangeToast.jsx';
import { PageWithCover } from './features/page/PageWithCover.jsx';
import { DailyNoteNavControls } from './features/page/DailyNoteNavControls.jsx';
import { PageMoreActions } from './features/page/PageMoreActions.jsx';
import { samplePage, samplePageAncestors } from './features/page/samples/pageSamples.mjs';
import { WindowWorkspace } from './window-workspace.mjs';
import { SurfaceRegistry } from './surface-registry.mjs';
import { StartupFrame } from './components/startup/StartupFrame.jsx';
import { WorkspaceSidebar } from './features/sidebar/WorkspaceSidebar.jsx';
import { SidebarResizeHandle } from './features/sidebar/SidebarResizeHandle.jsx';
import { SidebarToggle } from './features/sidebar/SidebarToggle.jsx';
import { OverlayBackdropChrome } from './components/overlay/Overlay';
import { usePageScrollClearance } from './interaction/usePageScrollClearance';
import { useTabStripReveal } from './features/window-tabs/useTabStripReveal';
import { useMaxWidth } from './interaction/useMaxWidth';
import { useSidebarVisibility } from './features/sidebar/useSidebarVisibility.mjs';
import { useSidebarReveal } from './features/sidebar/useSidebarReveal';
import { GradientGrainy } from './components/gradient-grainy/GradientGrainy';
import { OverlayPresence } from './components/overlay/OverlayPresence';
import { CreateSpaceDialog } from './features/space-creation/CreateSpaceDialog';
import { formatDailyTitle } from './components/calendar/dates/dateDisplay.mjs';
import { useCalendarDay } from './components/calendar/dates/dateClock.mjs';
import { toDate } from './components/calendar/dates/toDate';
import { ToastProvider, useToast } from './components/toast/ToastProvider';
import { runResourceMenuChange } from './features/resource-actions/resourceChangeToast.jsx';
import { FolderPane } from './features/collection/FolderPane.jsx';
import { ViewPane } from './features/collection/ViewPane.jsx';
import { folderTrashBanner } from './features/collection/folderBanner.jsx';
import { NewFolderDialog } from './features/sidebar/notes/NewFolderDialog.jsx';
import { editFolderLabels } from './features/sidebar/notes/NewFolderContent.jsx';
import { folderEditUpdate } from './features/sidebar/notes/folderEditUpdate.mjs';
import { folderPath, viewDescriptor } from './features/collection/collectionDescriptors.mjs';
import { folderLocation, pageParents } from './features/page/pageLocation.mjs';
import { WorkspaceTabs } from './features/window-tabs/WorkspaceTabs.jsx';

/** The note page's divider look: `solid` (line), `wavy` or `dotted`. */
const DEFAULT_PAGE_DIVIDER = 'solid';

const COVER_HIDE_BREAKPOINT = 720;
const SIDEBAR_COLLAPSE_BREAKPOINT = 920;
const STARTUP_REVEAL_TIMEOUT_MS = 500;

function useModel(model, select) {
  const snapshot = useCallback(() => select(model), [model, select]);
  return useSyncExternalStore(model.subscribe, snapshot);
}
const navigationValue = (m) => m.navigation.value;
const lifecycle = (m) => JSON.stringify([m.ready, m.frozen]);
const workspacePhase = (m) =>
  m.startupError ? 'error' : m.ready ? 'ready' : 'loading';
const hasOpenEditor = (m) => !m.initialEditorPending && m.navigation.tabs.length > 0;
const pageSummaries = (m) => m.pages;
const presentedPageSummaries = (m) => m.presentedPages;
// Back and Forward follow the active pane's history (WindowNavigation owns it); both wait while the window cannot navigate.
const canGoBack = (m) => m.canNavigate && m.navigation.canTravel(-1);
const canGoForward = (m) => m.canNavigate && m.navigation.canTravel(1);
const savedSpaces = (m) => m.spaces;
const presentedFolderSummaries = (m) => m.presentedFolders;
const presentedFolderRecords = (m) => m.presentedFolderRecords;
const savedResourceMetadata = (m) => m.resourceMetadata;
const savedPageMetadata = (m) => m.pageMetadata;
const savedCollectionViews = (m) => m.collectionViews;
const savedTemplateViews = (m) => m.templateViews;
const savedUnsortedViews = (m) => m.unsortedViews;
const descriptionState = (m) => m.descriptionRevision;
const savedSidebarState = (m) => m.sidebarState;
const savedAutoHideTabs = (m) => m.autoHideTabs;
const activePageId = (m) => m.pageId;
// The note that owns the active page when it is a task.
const activeOwnerNoteId = (m) => m.ownerNoteId(m.pageId);
// The active pane's folder, if it shows one (a primitive, so a change re-renders the top bar).
const activeFolderId = (m) => { const target = m.navigation.target(); return target?.kind === 'folder' ? target.id : null; };
// The active pane's system view, if it shows one.
const activeViewId = (m) => { const target = m.navigation.target(); return target?.kind === 'view' ? target.id : null; };
const navigation = (m) =>
  JSON.stringify([m.ready, m.frozen, m.navigation.snapshot()]);
const statusText = (m) => m.status;
const editorFocusRevision = (m) => m.focusRevision;

const NoteView = memo(function NoteView({
  model,
  tabId,
  paneId,
  pageId,
  viewKey,
  active,
  visible,
  focusReady,
  heading,
}) {
  const target = useRef(null),
    viewRef = useRef(null);
  const viewport = useRef(null);
  const descriptionRef = useRef(null);
  const headerSlot = useRef(null);
  // These non-document portal hosts belong to one page/view attachment.
  // Keep them together across metadata renders, but never move them between
  // different pages or panes. The retained editor surface stays in its owner.
  const attachment = useMemo(() => {
    const createHost = (className) => {
      const node = model.surfaces.document.createElement('div');
      node.className = className;
      return node;
    };
    return {
      pageId, viewKey,
      descriptionHost: createHost('page-description-slot'),
      dividerHost: createHost('page-divider-slot'),
      actionsHost: createHost('page-title-section__actions'),
    };
  }, [model, pageId, viewKey]);
  const { descriptionHost, dividerHost, actionsHost } = attachment;
  useModel(model, descriptionState);
  const metadata = model.metadataFor(pageId);
  const isDailyNote = metadata?.role === 'daily-note';
  const today = useCalendarDay();
  const dailyTitle = isDailyNote && metadata.day ? formatDailyTitle(metadata.day, toDate(today)) : undefined;
  const hasTitleActions = !isDailyNote && Boolean(heading?.titleSlot);
  const description = model.descriptionFor(pageId);
  const showDescription = visible && description.available && description.visible;
  const noteToast=useToast();
  const ownTrashBanner=noteTrashBanner(metadata,()=>runResourceMenuChange(noteToast,()=>model.restoreNote(pageId,metadata.revision),'restore'),model.frozen);
  usePageScrollClearance(viewport, visible);
  useModel(model, lifecycle);
  const focusRevision = useModel(model, editorFocusRevision);
  useLayoutEffect(() => {
    if (!visible) return;
    const { pageId, viewKey } = attachment;
    viewRef.current = model.surfaces.attach(pageId, viewKey, target.current);
    return () => {
      model.endDescription(pageId, viewKey);
      viewRef.current = null;
      model.surfaces.detach(pageId, viewKey);
    };
  }, [model, attachment, visible]);
  // The navigation owner issues a focus revision on accepted intent. Check
  // current ownership at effect time; unrelated renders must not refocus.
  useLayoutEffect(() => {
    if (visible && active && focusReady &&
        model.focusTarget === 'editor' && !model.frozen &&
        model.navigation.activeTab?.id === tabId &&
        model.navigation.activePane?.id === paneId &&
        model.pageId === pageId)
      viewRef.current?.focus();
  }, [model, visible, active, focusReady, pageId, tabId, paneId, focusRevision]);
  useLayoutEffect(() => {
    if (!visible || !viewRef.current) return;
    const { descriptionHost, dividerHost, actionsHost } = attachment;
    const slot = mountPageHeaderSlot(viewRef.current, { description: showDescription ? descriptionHost : undefined,
      divider: dividerHost, actions: hasTitleActions ? actionsHost : undefined, titleHidden: isDailyNote }, (edge, x) => {
      if (model.frozen || !descriptionRef.current || !descriptionHost.isConnected) return false;
      descriptionRef.current.focusAtEdge(edge, x);
      return true;
    });
    headerSlot.current = slot;
    return () => {
      headerSlot.current = null;
      slot.destroy();
    };
  }, [model, attachment, visible, showDescription, hasTitleActions, isDailyNote]);
  useLayoutEffect(() => {
    if (showDescription && active && focusReady && description.focusRequest === viewKey &&
        !model.frozen && model.pageId === pageId && descriptionHost.isConnected)
      descriptionRef.current?.focus();
  }, [model, pageId, viewKey, showDescription, active, focusReady, description.focusRequest, descriptionHost]);
  const title = useModel(
    model,
    useCallback(
      (m) => m.presentedPages.find((p) => p.pageId === pageId)?.title || 'New note',
      [pageId]
    )
  );
  return (
    <section
      className="editor-pane"
      data-pane={paneId}
      data-page={pageId}
      data-active={active}
      aria-label={'Note pane: ' + (dailyTitle ?? title)}
      onFocusCapture={(e) =>
        model.selectPane(tabId, paneId, !!e.target.closest('.ProseMirror') && !e.target.closest('[data-editor-ui]'))
      }
      onPointerDown={() => model.selectPane(tabId, paneId, false, true)}
    >
      <div ref={viewport} className="note-scroll" data-scroll-viewport="">
        {heading?.banner??(ownTrashBanner&&<PageBanner {...ownTrashBanner} />)}
        {heading?.topCover}
        <PageTitleSection title={dailyTitle} actions={isDailyNote ? heading?.titleSlot : undefined}
          controls={heading?.controls} bannerWithoutTopCover={Boolean(heading?.banner || ownTrashBanner) && !heading?.hasTopCover}>
          {heading?.recovery}
          <div className="editor-content" ref={target} data-block-selection-canvas="" />
        </PageTitleSection>
        {createPortal(<PageDivider variant={DEFAULT_PAGE_DIVIDER} />, dividerHost)}
        {hasTitleActions && createPortal(heading.titleSlot, actionsHost)}
        {showDescription && createPortal(
          <>
          <PageDescription
            ref={descriptionRef}
            editable={!model.isPageReadOnly(pageId)}
            isDisabled={model.frozen||model.isPageReadOnly(pageId)}
            onFocus={() => model.beginDescription(pageId, viewKey, description)}
            onEdit={value => model.editDescription(pageId, viewKey, value)}
            onCommit={value => model.editDescription(pageId, viewKey, value)}
            onFlush={() => model.endDescription(pageId, viewKey)}
            onCancel={() => model.cancelDescription(pageId, viewKey)}
            onNavigate={(direction, x) => headerSlot.current?.focusAdjacent(direction, x) ?? false}
          >{description.value}</PageDescription>
          {description.error && <div className="page-description-error" role="alert">{description.error}</div>}
          </>, descriptionHost)}
      </div>
    </section>
  );
});
function WorkspaceStatus({ model }) {
  const status = useModel(model, statusText);
  return <span className="workspace-status" role="status">{status}</span>;
}

function WindowFrame({ titlebarOverlay, children }) {
  const dragRegion = titlebarOverlay
    ? <div className="window-drag-region" data-tauri-drag-region="" aria-hidden="true" />
    : null;
  return (
    <div className={titlebarOverlay ? 'window-shell native-window-shell' : 'window-shell'}>
      {dragRegion}
      <OverlayBackdropChrome.Provider value={dragRegion}>
        <div className="window-content">{children}</div>
      </OverlayBackdropChrome.Provider>
    </div>
  );
}

function useSystemTheme(ownerDocument) {
  useLayoutEffect(() => {
    const systemTheme = ownerDocument.defaultView?.matchMedia?.(
      '(prefers-color-scheme: dark)'
    );
    const applyTheme = () => {
      ownerDocument.documentElement.dataset.theme =
        systemTheme?.matches ? 'dark' : 'light';
    };
    applyTheme();
    systemTheme?.addEventListener('change', applyTheme);
    return () => systemTheme?.removeEventListener('change', applyTheme);
  }, [ownerDocument]);
}

function WelcomeWindow({ ownerDocument, titlebarOverlay, onCreate, error }) {
  useSystemTheme(ownerDocument);
  return (
    <WindowFrame titlebarOverlay={titlebarOverlay}>
      {error ? <StartupFrame error={error} /> : (
        <>
          <GradientGrainy />
          <CreateSpaceDialog variant="welcome" onSave={onCreate} />
        </>
      )}
    </WindowFrame>
  );
}

export function mountWelcome(target, options) {
  const root = createRoot(target);
  root.render(<ToastProvider><WelcomeWindow {...options} ownerDocument={target.ownerDocument} /></ToastProvider>);
  return root;
}

function App({ model, onStartupPhase, ownerDocument, titlebarOverlay, sidebar, spaceName, showTabs = false, onSwitchSpace, onCreateSpace, onUpdateSpace, onRenameSpace, onDeleteSpace }) {
  // The document's input modality is always tracked from the app root, so keyboard-only focus styling never depends on which control mounted first.
  useLayoutEffect(trackInputModality, []);
  const workspace = useModel(model, workspacePhase);
  const editorOpen = useModel(model, hasOpenEditor);
  // The strip redraws with the navigation; `WorkspaceTabs` reads the tabs from the one owner.
  useModel(model, navigationValue);
  const tabsVisible = showTabs && Boolean(spaceName) && editorOpen;
  const pageId = useModel(model, activePageId);
  const ownerNoteId = useModel(model, activeOwnerNoteId);
  const folderId = useModel(model, activeFolderId);
  const viewId = useModel(model, activeViewId);
  const pages = useModel(model, presentedPageSummaries);
  const spaces = useModel(model, savedSpaces);
  const folders = useModel(model, presentedFolderSummaries);
  const folderRecords = useModel(model, presentedFolderRecords);
  const resourceMetadata = useModel(model, savedResourceMetadata);
  const collectionViews = useModel(model, savedCollectionViews);
  useModel(model, descriptionState);
  const historyBack = useModel(model, canGoBack), historyForward = useModel(model, canGoForward);
  const description = model.descriptionFor(pageId);
  const savedMetadata = model.metadataFor(pageId);
  const savedIcon = savedMetadata?.icon;
  const toast = useToast();
  const prepareNoteIcon = (id, revision) => model.preparePageIcon(id, revision);
  const changeNoteIcon = (id, captured, choice) => model.setPageIcon(id, captured, () => avatarInput(choice));
  const favoriteNote = (id, revision, favorite) => runResourceMenuChange(toast, () => model.setPageFavorite(id, revision, favorite), 'favouriteOutline');
  const [noteEdit, setNoteEdit] = useState(null);
  const noteEditRequest = useRef(0);
  const prepareNoteDetails = (base, title, icon, description) => async () => {
    const metadata = {};
    if (description !== base.metadata.description) metadata.description = description;
    if (icon !== undefined) metadata.icon = await avatarInput(icon);
    return { title, metadata };
  };
  const editNote = (id, trigger) => {
    const request = ++noteEditRequest.current;
    return runResourceMenuChange(toast, async () => {
      const target = await model.prepareNoteEdit(id);
      if (request === noteEditRequest.current && trigger?.isConnected && !model.frozen)
        setNoteEdit({ ...target, returnFocusRef: { current: trigger } });
    }, 'edit');
  };
  const [noteMove,setNoteMove]=useState(null),[deleteTarget,setDeleteTarget]=useState(null);
  const [folderMove,setFolderMove]=useState(null);
  const [batchMove,setBatchMove]=useState(null);
  // The folder being created: its parent (null is the top level of the area) and its area. Null when no dialog is open.
  const [subfolderTarget,setSubfolderTarget]=useState(null);
  const subfolderTrigger=useRef(null);
  // The From template picker: the Notes folder the note goes in (null is the top level) and the button it opened from.
  const [templatePick,setTemplatePick]=useState(null);
  const [folderEdit,setFolderEdit]=useState(null);
  const folderEditTrigger=useRef(null);
  const newFolderIn=useCallback((parent,trigger,area='notes')=>{subfolderTrigger.current=trigger;setSubfolderTarget({parent,area});},[]);
  // Templates move within Templates, in any Space (the picker lists that Space's Templates folders); Notes have their own.
  const listTemplateFolders = useCallback(spaceId => model.listFolders(spaceId, 'templates'), [model]);
  const areaOfSource = item => (item.kind === 'note' ? item.folder.role === 'template' : item.folder.area === 'templates') ? 'templates' : 'notes';
  const moveProps = source => {
    const area = areaOfSource(source.batch?.[0] ?? source);
    return area === 'templates'
      ? { area, spaces, listFolders: listTemplateFolders, onCreateFolder: (parent, name, icon, description, spaceId) => model.createFolder(parent, name, icon, description, spaceId, 'templates') }
      : { area, spaces, listFolders: model.listFolders, onCreateFolder: (...args) => model.createFolder(...args) };
  };
  const [deleteBusy,setDeleteBusy]=useState(false),[deleteError,setDeleteError]=useState(null);
  const noteAction=(action,id,handoff)=>{
    const metadata=model.metadataFor(id),summary=model.pages.find(page=>page.pageId===id);
    if(!metadata)return false;
    if(action==='open-in-new-tab'){void model.openInNewTab(id);return true;}
    if(action==='duplicate') return runResourceMenuChange(toast,()=>model.duplicateNote(id),'duplicate');
    // From a template: an ordinary note at the top level of Notes (Inbox), opened; the template is untouched.
    if(action==='new-from-template') return runResourceMenuChange(toast,()=>model.createFromTemplate(id,null),'duplicate');
    if(action==='move-to'){
      setNoteMove({kind:'note',spaceId:model.spaceId,...handoff,folder:{...metadata,folderId:id,name:summary?.title||'New note'}});return true;
    }
    if(action==='delete-permanently'){
      runResourceMenuChange(toast,async()=>{
        const snapshot=await model.noteSnapshot(id);
        setDeleteError(null);setDeleteTarget({id,revision:metadata.revision,head:snapshot.head});
      },'delete');return;
    }
    if(action==='trash')return runResourceMenuChange(toast,async()=>{
      const result=await model.trashNote(id,metadata.revision);
      showFolderTrashToast(toast,{...result,name:summary?.title||'New note'},saved=>model.prepareNoteTrashUndo(saved));
    },'trash');
    if(action==='restore')return runResourceMenuChange(toast,()=>model.restoreNote(id,metadata.revision),'restore');
  };
  // The inverse of a move for a note or a folder source.
  const prepareMoveUndo = (source, moved, original) =>
    source.kind === 'note' ? model.prepareNoteMoveUndo(moved, original) : model.prepareFolderMoveUndo(moved, original);
  // A move source for each note or folder entry, as the move dialog and the drop need it.
  const moveSources = entries => entries.map(entry => {
    if (entry.kind === 'folder') return { spaceId: model.spaceId, folder: entry.record };
    const metadata = model.metadataFor(entry.id);
    return metadata && { kind: 'note', spaceId: model.spaceId, folder: { ...metadata, folderId: entry.id, name: model.pages.find(page => page.pageId === entry.id)?.title || 'New note' } };
  }).filter(Boolean);
  // What a right-click on a note or a subfolder card on a collection page can do: the sidebar's own actions, through the same
  // dialogs and model commands. A frozen window offers none.
  const itemActions = model.frozen ? undefined : {
    editNote, favoriteNote, noteAction,
    emptyNote: !model.resourceSettlements.size ? (id, area = 'notes') => runResourceMenuChange(toast, () => model.create(id, undefined, area === 'templates' ? 'template' : undefined, '', { blank: true }), 'note') : undefined,
    // The picker opens from any creation menu using the same handoff (anchor, placement and the way back).
    fromTemplate: (parentFolderId, handoff, area = 'notes') => setTemplatePick({ parentFolderId, handoff, area, purpose: 'create' }),
    selectDefaultTemplate: (folder, handoff) => setTemplatePick({ parentFolderId: folder.folderId, folder, handoff, purpose: 'default' }),
    setDefaultTemplate: (folder, templateId) => runResourceMenuChange(toast, () => model.setFolderDefaultTemplate(folder.folderId, folder.revision, templateId), 'template'),
    openTemplate: templateId => model.open(templateId),
    newSubfolder: (id, trigger) => newFolderIn(id, trigger, folderRecords.find(folder => folder.folderId === id)?.area ?? 'notes'),
    editFolder: (folder, trigger) => { folderEditTrigger.current = trigger; setFolderEdit(folder); },
    favoriteFolder: (id, revision, favorite) => runResourceMenuChange(toast, () => model.setFolderFavorite(id, revision, favorite), 'favouriteOutline'),
    duplicateFolder: (id, revision) => runResourceMenuChange(toast, () => model.duplicateFolder(id, revision), 'duplicate'),
    openFolderInNewTab: id => { void model.openFolderInNewTab(id); },
    moveFolder: (folder, handoff) => { setFolderMove({ folder, spaceId: model.spaceId, ...handoff, recentDestinations: {} }); return true; },
    // Several selected notes and subfolders to one destination: a batch source for the move dialog, each item as its own source.
    moveItems: (entries, handoff) => {
      const batch = moveSources(entries);
      if (!batch.length) return false;
      setBatchMove({ kind: 'batch', spaceId: model.spaceId, ...handoff, batch, folder: batch[0].folder, recentDestinations: {} });
      return true;
    },
    // Dropped into a folder, or between two folders of the sidebar tree (`placement`: a row and before or after it): the same
    // moves, one after the other. One item keeps its Undo; several report a count. With a placement each folder is placed
    // against its destination's current order (read again after every move, since each placement changes it): before the row,
    // they keep their order; after it, each follows the one before. An item already in the destination stays put, except a
    // folder placed between rows, which is a reorder.
    dropItems: (entries, destinationId, placement) => {
      const sources = moveSources(entries).filter(source => (placement && source.kind === 'folder')
        || (source.folder.parentFolderId ?? null) !== (destinationId ?? null));
      if (!sources.length) return;
      runResourceMenuChange(toast, async () => {
        const moved = [];
        let anchor = placement?.anchorFolderId;
        for (const source of sources) {
          const { folderId, revision } = source.folder;
          if (source.kind === 'note') { moved.push(await model.moveNote(folderId, revision, model.spaceId, destinationId)); continue; }
          const position = placement && { anchorFolderId: anchor, edge: placement.edge,
            expectedViewRevision: model.collectionViews.find(view => (view.parentFolderId ?? null) === (destinationId ?? null))?.revision ?? 0 };
          moved.push(await model.moveFolder(folderId, revision, model.spaceId, destinationId, position));
          if (placement?.edge === 'after') anchor = folderId;
        }
        if (sources.length === 1) showFolderMoveToast(toast, sources[0], moved[0], (result, original) => prepareMoveUndo(sources[0], result, original));
        else showFolderMovesToast(toast, sources.map((source, index) => ({ source, moved: moved[index] })), prepareMoveUndo);
      }, 'arrowDownRight');
    },
    trashFolder: (id, revision) => runResourceMenuChange(toast, async () => {
      showFolderTrashToast(toast, await model.trashFolder(id, revision), trashed => model.prepareFolderTrashUndo(trashed));
    }, 'trash'),
  };
  const confirmDelete=async()=>{
    if(deleteBusy||!deleteTarget)return;
    setDeleteBusy(true);setDeleteError(null);
    try{await model.deleteNote(deleteTarget.id,deleteTarget.revision,deleteTarget.head);setDeleteTarget(null);}
    catch(error){model.recordResourceFailure('page.delete',deleteTarget.id,'ui.confirm-delete',error);setDeleteError(error.message);}
    finally{setDeleteBusy(false);}
  };
  const notedDays = React.useMemo(() => new Set(model.pageMetadata.filter(item => item.role === 'daily-note' && item.hasContent && item.status !== 'trashed').map(item => item.day)), [model.pageMetadata]);
  const iconSrc = useResourceIconSource(savedIcon, { kind: 'page-icon', pageId });
  const pageSummary = pages.find((page) => page.pageId === pageId);
  const [sampleIdentity, setSampleIdentity] = useState({ emoji: samplePage.emoji });
  const previewPage = { ...samplePage, emoji: sampleIdentity.emoji, image: sampleIdentity.image };
  const [revealed, setRevealed] = useState(false);
  const sidebarState = useModel(model, savedSidebarState);
  const sidebarWidth = sidebarState.width ?? undefined;
  const setSavedSidebarVisible = visible => model.setSidebarState(previous => ({ ...previous, visible }));
  const setSidebarWidth = width => model.setSidebarState(previous => ({ ...previous, width }));
  const [sidebarSliding, setSidebarSliding] = useState(false);
  const compact = useMaxWidth(ownerDocument.defaultView, COVER_HIDE_BREAKPOINT);
  const narrow = useMaxWidth(ownerDocument.defaultView, SIDEBAR_COLLAPSE_BREAKPOINT);
  const { visible: sidebarVisible, toggle: toggleSidebarVisible } =
    useSidebarVisibility(ownerDocument.defaultView, sidebarState.visible, setSavedSidebarVisible, narrow);
  const coverSuppressed = compact || (narrow && Boolean(sidebar && sidebarVisible));
  const sidebarId = useId();
  const sidebarSlot = useRef(null);
  const sidebarToggle = useRef(null);
  const collapsedSidebarToggle = useRef(null);
  const returnSidebarFocus = useRef(false);
  const sidebarFloating = useSidebarReveal(ownerDocument, Boolean(sidebar) && !sidebarVisible && revealed, sidebarSlot);
  const autoHideTabs = useModel(model, savedAutoHideTabs);
  // The floating sidebar covers the page's top-left, so hovering it must not reveal the tabs beneath.
  const tabStrip = useTabStripReveal(ownerDocument, tabsVisible && autoHideTabs && revealed && !sidebarFloating);
  const tabsShown = tabsVisible && (!autoHideTabs || tabStrip.revealed);
  const phase = workspace === 'error' ? 'error' : revealed ? 'ready' : 'loading';
  useEffect(() => {
    const image = sampleIdentity.image;
    if (image?.isLocal) return () => ownerDocument.defaultView.URL.revokeObjectURL(image.src);
  }, [sampleIdentity.image, ownerDocument]);
  useSystemTheme(ownerDocument);
  useEffect(() => () => model.surfaces.destroy(), [model]);
  useEffect(() => {
    onStartupPhase?.(phase);
  }, [onStartupPhase, phase]);
  useLayoutEffect(() => {
    const slide = sidebarSlot.current?.getAnimations?.().find(
      (animation) => animation.transitionProperty === 'flex-basis'
    );
    setSidebarSliding(Boolean(slide));
    if (!slide) return;
    let current = true;
    const finish = () => {
      if (current) setSidebarSliding(false);
    };
    slide.finished.then(finish, finish);
    return () => { current = false; };
  }, [sidebarVisible]);
  useEffect(() => {
    if (workspace !== 'ready') return;
    const window = ownerDocument.defaultView;
    let finished = false;
    let frame;
    function stopWaiting() {
      finished = true;
      window.clearTimeout(timeout);
      window.cancelAnimationFrame(frame);
    }
    function reveal() {
      stopWaiting();
      setRevealed(true);
    }
    // Layout can settle under the cover. A stalled font or animation frame
    // must never keep a ready workspace hidden.
    const timeout = window.setTimeout(reveal, STARTUP_REVEAL_TIMEOUT_MS);
    frame = window.requestAnimationFrame(() => {
      const afterFonts = () => {
        if (!finished) frame = window.requestAnimationFrame(reveal);
      };
      Promise.resolve(ownerDocument.fonts?.ready).then(afterFonts, afterFonts);
    });
    return stopWaiting;
  }, [workspace, ownerDocument]);
  useEffect(() => {
    if (revealed) model.prepareInitialEditor();
  }, [revealed, model]);

  useLayoutEffect(() => {
    if (!sidebarVisible && returnSidebarFocus.current) {
      returnSidebarFocus.current = false;
      collapsedSidebarToggle.current?.focus({ preventScroll: true });
    }
  }, [sidebarVisible]);

  function toggleSidebar() {
    returnSidebarFocus.current = sidebarVisible && sidebarSlot.current?.contains(ownerDocument.activeElement);
    toggleSidebarVisible();
  }

  const sidebarControl = <SidebarToggle sidebarId={sidebarId} visible={sidebarVisible}
    toggleRef={sidebarToggle} onToggle={toggleSidebar} />;

  // Parent folders, outermost first. Choosing one reveals it in the Notes sidebar.
  const revealFolder = folderId => model.setSidebarState(previous => {
    const open = {};
    for (let at = folders.find(item => item.folderId === folderId)?.parentFolderId, guard = 0; at && guard < 100; guard++) {
      open[at] = true;
      at = folders.find(item => item.folderId === at)?.parentFolderId;
    }
    return { ...previous, activeView: 'notes', selected: folderId,
      sections: { ...previous.sections, folders: true }, folders: { ...previous.folders, ...open } };
  });
  const openFolder = folderRecords.find(item => item.folderId === folderId);
  // A folder's cover is a Core folder field saved through folder.update, like its icon and description.
  const folderCoverOwner = folderId && {
    key: 'folder:' + folderId,
    mediaReference: (cover) => ({ kind: 'folder-cover', folderId, hash: cover.hash }),
    setCover: (cover, file) => model.setFolderCover(folderId, model.folderRecords.find((item) => item.folderId === folderId)?.revision, cover, file),
    isActive: () => { const target = model.navigation.target(); return target?.kind === 'folder' && target.id === folderId; },
  };
  // One crumb per location entry. Choosing a Notes folder also reveals it in the sidebar tree (Templates folders are not in it).
  const today = useCalendarDay();
  const pageTitle = (id) => {
    const metadata = model.metadataFor(id);
    return metadata?.role === 'daily-note' && metadata.day ? formatDailyTitle(metadata.day, toDate(today)) : pages.find(page => page.pageId === id)?.title || 'New note';
  };
  const locationCrumb = (entry) => {
    if (entry.kind === 'view') {
      const { title, glyph } = viewDescriptor(entry.id);
      return { id: 'view:' + entry.id, title, icon: glyph, onClick: () => { if (!model.frozen) void model.openView(entry.id); } };
    }
    if (entry.kind === 'folder') {
      const { folderId: id, name, icon, area } = entry.folder;
      return { id: 'folder:' + id, title: name, icon: 'folder', iconSource: { icon, ref: { kind: 'folder-icon', folderId: id } },
        onClick: () => { if (area !== 'templates') revealFolder(id); if (!model.frozen) void model.openFolder(id); } };
    }
    const meta = model.metadataFor(entry.pageId);
    const icon = meta?.role === 'daily-note' ? 'calendarToday' : meta?.role === 'template' ? 'template' : 'note';
    const day = meta?.role === 'daily-note' && meta.day ? Number(meta.day.slice(-2)) : undefined;
    return { id: entry.pageId, title: pageTitle(entry.pageId), icon, day,
      iconSource: { icon: meta?.icon, ref: { kind: 'page-icon', pageId: entry.pageId } },
      onClick: () => { if (!model.frozen) void model.open(entry.pageId); } };
  };
  const locationCrumbs = () => {
    if (viewId) return [locationCrumb({ kind: 'view', id: viewId })];
    if (folderId) return openFolder ? folderLocation(folderRecords, folderId).map(locationCrumb)
      : [{ id: 'folder:' + folderId, title: 'Folder not found', icon: 'folder' }];
    if (!pageSummary && !ownerNoteId) return [{ id: pageId, title: spaceName }];
    return [...pageParents({ folderRecords, metadataFor: id => model.metadataFor(id), pageId, kind: pageSummary?.kind, ownerNoteId }),
      { kind: 'page', pageId }].map(locationCrumb);
  };
  const breadcrumb = spaceName ? locationCrumbs() : [...samplePageAncestors, previewPage];
  const topBar = (
    <PageTopBar
      ref={tabStrip.topBar}
      titlebarOverlay={titlebarOverlay}
      leading={<PageBreadcrumb items={breadcrumb} variant="path" />}
      trailing={spaceName ? (viewId ? undefined : folderId ? (openFolder &&
        <PageMoreActions key={folderId} resource={{ kind: 'folder', id: folderId, favorite: openFolder.favorite, status: openFolder.status, revision: openFolder.revision, icon: openFolder.icon }}
          onMove={model.frozen ? undefined : (id, context) => { setFolderMove({ folder: openFolder, spaceId: model.spaceId, ...context, recentDestinations: {} }); return true; }}
          handlers={model.frozen ? {} : {
            'duplicate': id => runResourceMenuChange(toast, () => model.duplicateAndOpenFolder(id, openFolder.revision), 'duplicate'),
            'toggle-favorite': id => runResourceMenuChange(toast, () => model.setFolderFavorite(id, openFolder.revision, !openFolder.favorite), 'favouriteOutline'),
            'trash': id => runResourceMenuChange(toast, () => model.trashFolder(id, openFolder.revision), 'trash'),
            'restore': id => runResourceMenuChange(toast, () => model.restoreFolder(id, openFolder.revision), 'restore'),
          }} />)
        : editorOpen && pageSummary?.kind === 'note' && savedMetadata ?
        <>
        {/* A template note says so in the top bar, as in Markdown main, so it is not mistaken for an ordinary note. */}
        {savedMetadata.role === 'template' && <Pill size="small" variant="accent-subtle">Editing template</Pill>}
        <PageMoreActions key={pageId} resource={{ kind:savedMetadata.role==='daily-note'?'daily-note':savedMetadata.role==='template'?'template':'note',id:pageId,favorite:savedMetadata.favorite,status:savedMetadata.status, revision:savedMetadata.revision, icon:savedIcon }}
          onEdit={model.frozen ? undefined : editNote}
          onMove={model.frozen ? undefined : (id, context) => noteAction('move-to', id, context)}
          prepareIcon={model.frozen ? undefined : prepareNoteIcon} onIconChange={model.frozen ? undefined : changeNoteIcon}
          handlers={model.frozen ? {} : { 'toggle-favorite':id=>favoriteNote(id,savedMetadata.revision,!savedMetadata.favorite),
            'duplicate': id => runResourceMenuChange(toast, () => model.duplicateAndOpenNote(id), 'duplicate'),
            'new-note-from-template': id => noteAction('new-from-template', id),
            ...Object.fromEntries(['trash','restore','delete-permanently'].map(action=>[action,id=>noteAction(action,id)])) }} />
        </> : undefined)
        : <PageMoreActions resource={samplePage} />}
    />
  );

  return (
    <WindowFrame titlebarOverlay={titlebarOverlay}>
      {workspace === 'ready' && (
        <div
          className="workspace"
          inert={revealed ? undefined : ''}
          data-sidebar-collapsed={sidebar ? !sidebarVisible : undefined}
          data-sidebar-floating={sidebarFloating ? '' : undefined}
          data-sidebar-sliding={sidebarSliding ? '' : undefined}
          style={sidebarWidth === undefined ? undefined : { '--sidebar-preferred-width': sidebarWidth + 'px' }}
        >
          {sidebar && (
            <>
              {!sidebarVisible && !sidebarFloating && <SidebarToggle
                sidebarId={sidebarId} visible={false} toggleRef={collapsedSidebarToggle} onToggle={toggleSidebar} />}
              <div
                className="workspace__sidebar-slot"
                id={sidebarId}
                inert={sidebarVisible || sidebarFloating ? undefined : ''}
                ref={sidebarSlot}
              >
                {spaceName && sidebar.type === WorkspaceSidebar
                  ? <WorkspaceSidebar
                      leadingControl={sidebarControl}
                      spaceName={model.spaceName ?? spaceName} spaceId={model.spaceId}
                      spaces={spaces} folders={folders} templateFolders={model.presentedTemplateFolders} templateViews={model.templateViews}
                      templateFolderActions={itemActions && { newSubfolder: itemActions.newSubfolder, moveFolder: itemActions.moveFolder,
                        sort: (id, key) => runResourceMenuChange(toast, () => model.setCollectionSort(id, key, 'templates'), 'folder'),
                        newTemplate: id => runResourceMenuChange(toast, () => model.create(id, undefined, 'template'), 'note') }}
                      canGoBack={historyBack} canGoForward={historyForward}
                      onBack={() => void model.back()} onForward={() => void model.forward()}
                      taskWorkspace={model} pages={pages} pageMetadata={model.pageMetadata} selectedPageId={pageId} selectedFolderId={folderId} selectedViewId={viewId} onOpenView={model.frozen ? undefined : id => void model.openView(id)}
                      onOpenFolder={model.frozen ? undefined : id => void model.openFolder(id)}
                      onNoteAction={model.frozen?undefined:noteAction}
                      onEditNote={model.frozen ? undefined : editNote}
                      onEmptyNote={itemActions?.emptyNote} onFromTemplate={itemActions?.fromTemplate}
                      onNewNote={!model.frozen&&!model.resourceSettlements.size ? id=>runResourceMenuChange(toast,()=>model.create(id),'note') : undefined}
                      onFavoriteNote={model.frozen ? undefined : favoriteNote}
                      prepareNoteIcon={model.frozen ? undefined : prepareNoteIcon} onNoteIconChange={model.frozen ? undefined : changeNoteIcon}
                      onOpenFolderInNewTab={model.frozen ? undefined : id => void model.openFolderInNewTab(id)}
                      onDuplicateFolder={model.frozen ? undefined : (id, revision) => runResourceMenuChange(toast, () => model.duplicateFolder(id, revision), 'duplicate')}
                      onCreateFolder={(...input) => model.createFolder(...input)}
                      onUpdateFolder={(...input) => model.updateFolder(...input)}
                      onFavoriteFolder={(...input) => model.setFolderFavorite(...input)}
                      onTrashFolder={(...input) => model.trashFolder(...input)}
                      onPrepareTrashUndo={trashed => model.prepareFolderTrashUndo(trashed)}
                      onMoveFolder={(...input) => model.moveFolder(...input)}
                      onDropFolder={(...input) => model.dropFolder(...input)}
                      onPrepareMoveUndo={(moved, original) => model.prepareFolderMoveUndo(moved, original)}
                      listFolders={model.listFolders} resourceMetadata={resourceMetadata} collectionViews={collectionViews}
                      onSort={(parent, key) => model.setCollectionSort(parent, key)}
                      sidebarState={sidebarState} onSidebarStateChange={update => model.setSidebarState(update)}
                      onSwitchSpace={onSwitchSpace} onCreateSpace={onCreateSpace}
                      onUpdateSpace={onUpdateSpace} onRenameSpace={onRenameSpace} onDeleteSpace={onDeleteSpace}
                      onOpen={(id) => model.open(id)} onCreate={() => model.create()}
                      onOpenDailyNote={model.frozen || model.resourceSettlements.size ? undefined : day => runResourceMenuChange(toast, () => model.openDailyNote(day), 'calendarToday')} />
                  : sidebar.type === WorkspaceSidebar
                    ? React.cloneElement(sidebar, { leadingControl: sidebarControl }) : sidebar}
              </div>
              <SidebarResizeHandle
                collapsed={!sidebarVisible && !sidebarFloating}
                sidebarSlot={sidebarSlot}
                onResize={setSidebarWidth}
                onToggle={toggleSidebar}
              />
            </>
          )}
          <main ref={tabStrip.area} className="page-area" data-tabs-revealed={tabsShown ? '' : undefined}>
            {/* The tab strip sits above the page, outside it. */}
            {tabsVisible && (
              <div className="window-tabs-bar" ref={tabStrip.strip}
                data-tauri-drag-region={titlebarOverlay ? 'deep' : undefined}>
                <WorkspaceTabs
                  model={model}
                  pages={pages}
                  pageMetadata={model.pageMetadata}
                  folderRecords={folderRecords}
                  onNewTab={() => void model.openViewInNewTab('new-tab')}
                />
              </div>
            )}
            <WorkspaceStatus model={model} />
            {editorOpen && folderId && openFolder ? (
              <PageWithCover
                page={{ id: folderId, kind: 'folder', title: openFolder.name, cover: openFolder.cover, status: openFolder.status }}
                coverOwner={folderCoverOwner}
                topBar={topBar}
                banner={folderTrashBanner(openFolder, () => runResourceMenuChange(toast, () => model.restoreFolder(folderId, openFolder.revision), 'restore'), model.frozen)}
                model={model}
                ownerDocument={ownerDocument}
                coverSuppressed={coverSuppressed}
                titlebarOverlay={titlebarOverlay}
              >
                {(heading) => <Panels model={model} focusReady={revealed} heading={heading} onNewFolder={newFolderIn} itemActions={itemActions} />}
              </PageWithCover>
            ) : editorOpen && pageId === null ? (
              <Page topBar={viewId === 'new-tab' ? null : topBar} scrollable={false}>
                <Panels model={model} focusReady={revealed} heading={null} onNewFolder={newFolderIn} itemActions={itemActions} />
              </Page>
            ) : spaceName && !editorOpen ? topBar : <PageWithCover
              page={editorOpen ? {
                id: pageId,
                kind: model.pages.find((page) => page.pageId === pageId)?.kind ?? 'note',
                cover:pageSummary?.cover,status:savedMetadata?.status,
                icon: 'note', emoji: savedIcon?.emoji, image: savedIcon?.type === 'image' ? { src: iconSrc ?? '', pending: iconSrc === undefined } : undefined,
                configuredIcon: Boolean(savedIcon), metadataRevision: model.metadataFor(pageId)?.revision,
                hasDescription: description.visible,
                descriptionAvailable: description.available && !model.frozen && !model.isPageReadOnly(pageId),
              } : previewPage}
              topBar={topBar}
              banner={noteTrashBanner(savedMetadata,()=>noteAction('restore',pageId),model.frozen)}
              onIconChange={setSampleIdentity}
              model={model}
              ownerDocument={ownerDocument}
              coverSuppressed={coverSuppressed}
              titlebarOverlay={titlebarOverlay}
              dailyNav={editorOpen && savedMetadata?.role === 'daily-note' && savedMetadata.day && !model.frozen && model.openDailyNote
                ? <DailyNoteNavControls day={savedMetadata.day} notedDates={notedDays}
                    onOpenDay={day => runResourceMenuChange(toast, () => model.openDailyNote(day), 'calendarToday')} /> : undefined}
            >
              {editorOpen && ((heading) => <Panels model={model} focusReady={revealed} heading={heading} onNewFolder={newFolderIn} itemActions={itemActions} />)}
            </PageWithCover>}
          </main>
        </div>
      )}
      <OverlayPresence>{noteEdit && <NoteEditDialog target={noteEdit}
        onClose={() => { model.cancelNoteDetails(noteEdit.page.pageId); setNoteEdit(null); }}
        onDraftChange={(...args) => model.stageNoteDetails(noteEdit.page.pageId, noteEdit, prepareNoteDetails(noteEdit, ...args))}
        onSubmit={(...args) => model.editNote(noteEdit.page.pageId, noteEdit, prepareNoteDetails(noteEdit, ...args))} />}</OverlayPresence>
      <OverlayPresence>{noteMove&&<FolderMoveDialog source={noteMove} {...moveProps(noteMove)}
        recentDestinations={{}} onUseDestination={()=>{}} onMoveFolder={(...args)=>model.moveNote(...args)} onPrepareMoveUndo={(...args)=>model.prepareNoteMoveUndo(...args)}
        onClose={()=>{noteMove.onClose();setNoteMove(null);}} onEscape={()=>{noteMove.onEscape();setNoteMove(null);}} />}</OverlayPresence>
      <OverlayPresence>{batchMove&&<FolderMoveDialog source={batchMove} {...moveProps(batchMove)}
        recentDestinations={{}} onUseDestination={()=>{}}
        onMoveFolder={(id,revision,...rest)=>batchMove.batch.find(item=>item.folder.folderId===id)?.kind==='note'?model.moveNote(id,revision,...rest):model.moveFolder(id,revision,...rest)}
        onPrepareMoveUndo={(moved,original,item)=>prepareMoveUndo(item,moved,original)}
        onClose={()=>{batchMove.onClose();setBatchMove(null);}} onEscape={()=>{batchMove.onEscape();setBatchMove(null);}} />}</OverlayPresence>
      <OverlayPresence>{folderMove&&<FolderMoveDialog source={folderMove} {...moveProps(folderMove)}
        recentDestinations={{}} onUseDestination={()=>{}} onMoveFolder={(...args)=>model.moveFolder(...args)} onPrepareMoveUndo={(moved,original)=>model.prepareFolderMoveUndo(moved,original)}
        onClose={()=>{folderMove.onClose();setFolderMove(null);}} onEscape={()=>{folderMove.onEscape();setFolderMove(null);}} />}</OverlayPresence>
      <OverlayPresence>{templatePick&&<TemplatePickerDialog trigger={templatePick.handoff.trigger} alignment={templatePick.handoff.alignment} offset={templatePick.handoff.offset} returnFocus={templatePick.handoff.returnFocus} folders={model.templateFolders} pageMetadata={model.pageMetadata} pages={model.pages}
        purpose={templatePick.purpose} defaultId={templatePick.folder?.defaultTemplateId ?? null}
        onChoose={templateId=>{const {parentFolderId,folder,purpose,handoff,area}=templatePick;handoff.onClose();setTemplatePick(null);
          if(purpose==='default')runResourceMenuChange(toast,()=>model.setFolderDefaultTemplate(folder.folderId,folder.revision,templateId),'template');
          else runResourceMenuChange(toast,()=>model.createFromTemplate(templateId,parentFolderId,area === 'templates' ? 'template' : 'note'),'duplicate');}}
        onCreate={name=>{const {area,parentFolderId,handoff}=templatePick;handoff.onClose();setTemplatePick(null);runResourceMenuChange(toast,()=>model.create(area === 'templates' ? parentFolderId : null,undefined,'template',name),'note');}}
        onClose={()=>{templatePick.handoff.onClose();setTemplatePick(null);}} onEscape={()=>{templatePick.handoff.onEscape();setTemplatePick(null);}} />}</OverlayPresence>
      <OverlayPresence>{subfolderTarget&&<NewFolderDialog open onClose={()=>setSubfolderTarget(null)} returnFocusRef={subfolderTrigger}
        onSubmit={async (name, icon, description) => {
          const { parent, area: subfolderArea } = subfolderTarget;
          const created = await model.createFolder(parent, name, () => icon && avatarInput(icon), description, model.spaceId, subfolderArea);
          // Template folders are not in the Notes tree, so there is nothing to reveal for one.
          if (subfolderArea === 'notes') {
            const open = Object.fromEntries(folderPath(folders, parent).map(item => [item.folderId, true]));
            model.setSidebarState(previous => ({ ...previous, activeView: 'notes',
              sections: { ...previous.sections, folders: true }, limits: { ...previous.limits, [parent]: true },
              folders: { ...previous.folders, ...open } }));
          }
          await model.openFolder(created.folderId);
        }} />}</OverlayPresence>
      <OverlayPresence>{folderEdit&&<NewFolderDialog open onClose={()=>setFolderEdit(null)} returnFocusRef={folderEditTrigger}
        labels={editFolderLabels} initialName={folderEdit.name} initialDescription={folderEdit.description} initialIcon={folderEdit.icon}
        folderId={folderEdit.folderId} withCancel
        onSubmit={async (name, icon, description) => {
          const update = folderEditUpdate(folderEdit, name, icon, description, avatarInput);
          if (update) await model.updateFolder(folderEdit.folderId, folderEdit.revision, update);
        }} />}</OverlayPresence>
      <OverlayPresence>{deleteTarget&&<NoteDeleteDialog busy={deleteBusy} error={deleteError} onConfirm={()=>void confirmDelete()} onClose={()=>{if(!deleteBusy)setDeleteTarget(null);}} />}</OverlayPresence>
      {phase !== 'ready' && <StartupFrame error={model.startupError} />}
    </WindowFrame>
  );
}
const Panels = memo(function Panels({ model, focusReady, heading, onNewFolder, itemActions }) {
  const collectionViews = useModel(model, savedCollectionViews);
  useModel(model, navigation);
  const allFolders = useModel(model, presentedFolderRecords);
  const templateViews = useModel(model, savedTemplateViews);
  const unsortedViews = useModel(model, savedUnsortedViews);
  // Every folder record has its area: Notes folders and Templates folders are separate trees.
  const folders = useMemo(() => allFolders.filter(folder => folder.area !== 'templates'), [allFolders]);
  const templateFolders = useMemo(() => allFolders.filter(folder => folder.area === 'templates'), [allFolders]);
  // What a folder's notes table reads: the same saved data the sidebar tree is built from.
  const pages = useModel(model, pageSummaries);
  const pageMetadata = useModel(model, savedPageMetadata);
  const resourceMetadata = useModel(model, savedResourceMetadata);
  return model.navigation.tabs.map((tab) => (
    <div
      className="tab-panel"
      key={tab.id}
      id={'tab-panel-' + tab.id}
      hidden={tab.id !== model.navigation.activeTab?.id}
    >
      {tab.panes.map((item) => model.navigation.target(item)?.kind === 'view' && model.navigation.target(item).id === 'templates' ? (
        // Templates: the same collection page as a folder, for the top level of the Templates area.
        <FolderPane
          key={item.id}
          model={model}
          tabId={tab.id}
          paneId={item.id}
          folderId={null}
          area="templates"
          folders={templateFolders}
          visible={tab.id === model.navigation.activeTab?.id}
          active={tab.id === model.navigation.activeTab?.id && item.id === tab.activePaneId}
          heading={tab.id === model.navigation.activeTab?.id && item.id === tab.activePaneId ? heading : null}
          view={templateViews?.find(view => view.parentFolderId === null)}
          pages={pages}
          pageMetadata={pageMetadata}
          resourceMetadata={resourceMetadata}
          onNewFolder={onNewFolder}
          itemActions={itemActions}
        />
      ) : model.navigation.target(item)?.kind === 'view' && model.navigation.target(item).id === 'unsorted' ? (
        // Inbox: the same collection page for the notes with no folder, with its own saved view.
        <FolderPane
          key={item.id}
          model={model}
          tabId={tab.id}
          paneId={item.id}
          folderId={null}
          rootView="unsorted"
          folders={folders}
          visible={tab.id === model.navigation.activeTab?.id}
          active={tab.id === model.navigation.activeTab?.id && item.id === tab.activePaneId}
          heading={tab.id === model.navigation.activeTab?.id && item.id === tab.activePaneId ? heading : null}
          view={unsortedViews?.find(view => view.parentFolderId === null)}
          pages={pages}
          pageMetadata={pageMetadata}
          resourceMetadata={resourceMetadata}
          onNewFolder={onNewFolder}
          itemActions={itemActions}
        />
      ) : model.navigation.target(item)?.kind === 'view' ? (
        <ViewPane
          key={item.id}
          model={model}
          tabId={tab.id}
          paneId={item.id}
          viewId={model.navigation.target(item).id}
          pages={pages}
          pageMetadata={pageMetadata}
          resourceMetadata={resourceMetadata}
          visible={tab.id === model.navigation.activeTab?.id}
          active={tab.id === model.navigation.activeTab?.id && item.id === tab.activePaneId}
        />
      ) : model.navigation.target(item)?.kind === 'folder' ? (
        <FolderPane
          key={item.id}
          model={model}
          tabId={tab.id}
          paneId={item.id}
          folderId={model.navigation.target(item).id}
          area={templateFolders.some(folder => folder.folderId === model.navigation.target(item).id) ? 'templates' : 'notes'}
          folder={allFolders.find((folder) => folder.folderId === model.navigation.target(item).id)}
          folders={templateFolders.some(folder => folder.folderId === model.navigation.target(item).id) ? templateFolders : folders}
          visible={tab.id === model.navigation.activeTab?.id}
          active={tab.id === model.navigation.activeTab?.id && item.id === tab.activePaneId}
          heading={tab.id === model.navigation.activeTab?.id && item.id === tab.activePaneId ? heading : null}
          view={(templateFolders.some(folder => folder.folderId === model.navigation.target(item).id) ? templateViews : collectionViews)?.find(view => view.parentFolderId === model.navigation.target(item).id)}
          pages={pages}
          pageMetadata={pageMetadata}
          resourceMetadata={resourceMetadata}
          onNewFolder={onNewFolder}
          itemActions={itemActions}
        />
      ) : model.navigation.page(item) === null ? (
        <section
          className="editor-pane"
          key={item.id}
          data-pane={item.id}
          data-active={tab.id === model.navigation.activeTab?.id && item.id === tab.activePaneId}
          aria-label="No note open"
          tabIndex={0}
          onFocusCapture={() => model.selectPane(tab.id, item.id)}
          onPointerDown={() => model.selectPane(tab.id, item.id, false, true)}
        />
      ) : (
        <NoteView
          key={item.id}
          model={model}
          tabId={tab.id}
          paneId={item.id}
          pageId={model.navigation.page(item)}
          viewKey={model.navigation.viewKey(tab, item)}
          visible={tab.id === model.navigation.activeTab?.id}
          focusReady={focusReady}
          heading={tab.id === model.navigation.activeTab?.id && item.id === tab.activePaneId ? heading : null}
          active={
            tab.id === model.navigation.activeTab?.id &&
            item.id === tab.activePaneId
          }
        />
      ))}
    </div>
  ));
});
export function createWorkspace(target, {
  onStartupPhase,
  titlebarOverlay = false,
  showTabs = false,
  spaceName,
  onSwitchSpace,
  onCreateSpace,
  onUpdateSpace,
  onRenameSpace,
  onDeleteSpace,
  mediaUrl,
  sidebar = <WorkspaceSidebar />,
  ...options
}) {
  let revision = 0;
  const listeners = new Set();
  const model = new WindowWorkspace({
    ...options,
    mediaUrl,
    spaceName,
    changed: () => {
      revision++;
      for (const listener of listeners) listener();
    },
  });
  model.subscribe = (listener) => {
    listeners.add(listener);
    return () => listeners.delete(listener);
  };
  model.snapshot = () => revision;
  model.surfaces = new SurfaceRegistry(model, target.ownerDocument);
  model.prepareViews = (nav) => model.surfaces.prepare(nav);
  return {
    model,
    mount(root = createRoot(target)) {
      root.render(
        <ToastProvider key={model.spaceId}>
        <MediaUrlProvider resolve={mediaUrl} spaceId={model.spaceId}>
        <App
          model={model}
          onStartupPhase={onStartupPhase}
          ownerDocument={target.ownerDocument}
          titlebarOverlay={titlebarOverlay}
          showTabs={showTabs}
          spaceName={spaceName}
          onSwitchSpace={onSwitchSpace}
          onCreateSpace={onCreateSpace}
          onUpdateSpace={onUpdateSpace}
          onRenameSpace={onRenameSpace}
          onDeleteSpace={onDeleteSpace}
          sidebar={sidebar}
        />
        </MediaUrlProvider>
        </ToastProvider>
      );
      return root;
    },
  };
}
