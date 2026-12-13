import { toastButtonAction } from '@components/toast/toastButtonAction';
import { ResourceIconUploadContext, createResourceIconUpload } from '@features/notes/helpers/ResourceIconUploadContext';
import { TagDisplayStyleContext } from '@shared/helpers/TagDisplayStyleContext';
import { IdentityImageContext } from '@shared/icon/IdentityImageContext';
import { useCallback, useEffect, useRef, useState, useSyncExternalStore, type CSSProperties, type RefObject } from 'react';
import { AppStatusProvider } from './status/AppStatus';
import './AppLayout.css';
import { CreateTemplateProvider } from '@app/layouts/createTemplate/CreateTemplateProvider';
import { Sidebar } from '../sidebar/Sidebar';
import { PageHost } from '../page/PageHost';
import { CoverSuppressedContext } from '../page/CoverSuppressedContext';
import { SidebarToggle } from './sidebar-toggle/SidebarToggle';
import { SidebarResizeHandle } from './sidebar-resize-handle/SidebarResizeHandle';
import { useSidebarTransition } from './useSidebarTransition';
import { useSidebarWidth, MIN_SIDEBAR_WIDTH, MAX_SIDEBAR_WIDTH } from './useSidebarWidth';
import type { Application } from '@core/application/Application';
import type { VaultResource } from '@core/vault/models/VaultResource';
import { useVault } from '@app/hooks/useVault';
import { useArchiveCleanup } from '@app/hooks/useArchiveCleanup';
import { useDeletedPageEditorCacheCleanup } from '@app/hooks/useDeletedPageEditorCacheCleanup';
import { useSpaceSettingsMigration } from '@app/hooks/useSpaceSettingsMigration';
import { useDateDisplayVersion } from '@app/hooks/useDateDisplayVersion';
import { useMaxWidth, SIDEBAR_COLLAPSE_BREAKPOINT, COVER_HIDE_BREAKPOINT } from '@app/hooks/useMaxWidth';
import { useSidebarVisibility, type NarrowSidebarOverride } from './useSidebarVisibility';
import { useLayoutShortcuts } from './useLayoutShortcuts';
import { SearchOverlay } from '@features/search/SearchOverlay';
import { useNativeGoMenu } from './useNativeGoMenu';
import { useEffectivePageState } from '@app/hooks/useEffectivePageState';
import { useWorkspace } from '@app/hooks/useWorkspace';
import { TauriDragStrip } from '@components/tauri-drag-strip/TauriDragStrip';
import { getResourceDisplayName } from '@core/presentation/getResourceDisplayName';
import { buildMoveDestinationItems } from '@features/notes/helpers/buildMoveDestinationItems';
import { createFolderInZone } from '@features/notes/helpers/createFolderInZone';
import { copyImageWithFeedback } from '@shared/helpers/copyImageToClipboard';
import { copyWithFeedback } from '@shared/helpers/copyWithFeedback';
import { downloadRemoteImage } from '@shared/helpers/downloadRemoteImage';
import { loadCoverImageBytes } from '../coverImageBytes';
import { downloadResource } from '@shared/helpers/downloadResource';
import { openExternalUrl } from '@shared/helpers/openExternalUrl';
import { createResourceLocationActions } from '@app/layouts/resourceLocationActions';
import { resolveOpenImage, resolveOpenPdf, type ResourceOverlayState } from '@app/layouts/resourceOverlay';
import { ImageOverlay, type ImageOverlayImage } from '@features/markdown/editor/codemirror/image/ImageOverlay';
import { useToast } from '@components/toast/ToastProvider';
import { archiveResourceWithUndo } from '@features/notes/helpers/archiveWithUndo';
import { reportMoveFailure } from '@features/notes/helpers/reportMoveFailure';
import { saveToVaultFeedback } from '@features/notes/helpers/saveToVaultFeedback';
import { Confirmation } from '@components/confirmation/Confirmation';
import { Dialog } from '@components/dialog/Dialog';
import { ROOT_DESTINATION_ID } from '@components/picker-list/PickerList.types';
import { RestoreNeedsDestinationError } from '@core/vault/persistence/PagePersistenceCoordinator';
import { RestoreDestinationPicker } from './RestoreDestinationPicker';
import type { RestoreDestinationRequest } from '@app/layouts/page/restoreDestination';
import { CoverNotePicker, type CoverTarget } from './CoverNotePicker';
import { buildCoverNoteItems } from '@features/notes/helpers/buildCoverNoteItems';
import { buildCoverFolderItems } from '@features/notes/helpers/buildCoverFolderItems';
import { initialCoverLayoutPatch, newCoverPatch } from '@core/application/page/coverPatch';
import { CoverAssetsProvider, type CoverPickerAsset } from '@app/layouts/page/cover/image-picker/CoverAssetsContext';
import {
  ImageFileActionsProvider,
  isRemoteImageReference,
  type ImageFileActions,
} from '@app/layouts/page/ImageFileActionsContext';
import type { RemoteImageActions } from '@features/markdown/editor/codemirror/image/ImageOverlayMoreActions';
import { PdfOverlay } from '@features/pdf/PdfOverlay';
import {
  DEFAULT_TASK_DISPLAY_CONFIG,
  HIDEABLE_TASK_GROUP_IDS,
  type TaskDisplayConfig,
  type TaskGroupId,
} from '@features/tasks/helpers/groupTasks';
import { resolveTasksTab, type TasksTabValue } from '@features/tasks/page/TasksTabs';
import type { PersistedTasksViewConfig } from '@core/application/task/TasksViewConfigStore';
import type { PendingEditorReveal } from '@app/layouts/page/PendingEditorReveal';
import type { ClutterRevealTarget } from '@core/presentation/resourceActions/resourceActionTypes';
import { isAssetRevealDestination, resolveClutterLocation, type ClutterLocationReveal } from '../ClutterLocationReveal';
import { readShowAssetsInFolders, useShowAssetsInFolders } from '@shared/helpers/showAssetsInFoldersPreference';

/**
 * Resolves persisted task-collection display fields, retaining legacy
 * completion preferences for existing Inbox collection state. The sidebar
 * itself now always excludes completed tasks.
 */
function resolveTasksViewConfig(persisted: PersistedTasksViewConfig): TaskDisplayConfig {
  return {
    showCompleted: persisted.showCompleted ?? DEFAULT_TASK_DISPLAY_CONFIG.showCompleted,
    autoSortCompleted: persisted.autoSortCompleted ?? DEFAULT_TASK_DISPLAY_CONFIG.autoSortCompleted,
    // Keep legacy Overdue/Upcoming overrides; ignore stale Today/Unplanned and unknown ids.
    hiddenGroups: (persisted.hiddenGroups ?? DEFAULT_TASK_DISPLAY_CONFIG.hiddenGroups ?? []).filter((id): id is TaskGroupId =>
      (HIDEABLE_TASK_GROUP_IDS as readonly string[]).includes(id)
    ),
  };
}

interface AppLayoutProps {
  application: Application;
  /**
   * The temporary sidebar toggle made while the window is narrow, owned by the shell: the layout is rebuilt
   * for every Space, and the sidebar must not change just because the Space did. Both are given together;
   * without them the layout keeps the override itself (only a layout rendered on its own does that).
   */
  narrowSidebarOverride?: NarrowSidebarOverride;
  onNarrowSidebarOverrideChange?: (override: NarrowSidebarOverride) => void;
  updateVersion?: string;
  onRestartUpdate?: () => void;
}

export function AppLayout({
  application,
  narrowSidebarOverride,
  onNarrowSidebarOverrideChange,
  updateVersion,
  onRestartUpdate,
}: AppLayoutProps) {
  const toast = useToast();
  const tagDisplayStyle = useSyncExternalStore(application.spaceProfileStore.subscribe, () => application.spaceProfile?.tagDisplayStyle ?? 'original');
  // Single vault subscription for sibling Sidebar + PageHost re-renders.
  useVault(application.vault);
  // ADR-020, M3: EffectivePageState notifies on draft open/close/promotion
  // and on live session edits — none of which Vault.subscribe fires for
  // (drafts are deliberately outside Vault, ADR-017). Sidebar is the only
  // consumer alongside PageHost's current references and other effective reads.
  useEffectivePageState(application.effectivePageState);
  // Every date label follows the Date format preference and the system language: render again when either changes.
  useDateDisplayVersion();
  // The two settings that used to be app-wide and are now saved per Space: seed this Space from the old values, once.
  useSpaceSettingsMigration(application);
  // Opt-in cleanup of archived items older than 30 days (Settings → Preferences → Data & storage); a no-op unless this Space turned it on.
  useArchiveCleanup(application);
  useDeletedPageEditorCacheCleanup(application);
  const workspace = useWorkspace(application.workspace);
  const { width: sidebarWidth, setWidth: setSidebarWidth, commitWidth: commitSidebarWidth } =
    useSidebarWidth();
  // Mirrors the resize handle's own isResizing (true for the duration of
  // an active drag, pointerdown to pointerup/cancel) so AppLayout.css can
  // suppress the collapse/expand transition specifically while manually
  // resizing — resize is always immediate in both directions; the
  // collapse/expand toggle keeps its existing animation, unaffected,
  // since this is false the rest of the time.
  const [isResizingSidebar, setIsResizingSidebar] = useState(false);
  // The collapse/expand slide, from the slot's own CSS transition: the resize handle is hidden for its duration.
  const sidebarSlotRef = useRef<HTMLDivElement>(null);
  const pageRegionRef = useRef<HTMLElement>(null);
  // Responsive collapse (see useSidebarVisibility). The narrow-window override lives in the shell, so a Space
  // switch, which rebuilds this layout, leaves the sidebar exactly as it was.
  const isNarrow = useMaxWidth(SIDEBAR_COLLAPSE_BREAKPOINT);
  const [ownNarrowOverride, setOwnNarrowOverride] = useState<NarrowSidebarOverride>(null);
  const { isSidebarVisible, toggleSidebar } = useSidebarVisibility(
    workspace,
    isNarrow,
    onNarrowSidebarOverrideChange ? (narrowSidebarOverride ?? null) : ownNarrowOverride,
    onNarrowSidebarOverrideChange ?? setOwnNarrowOverride
  );
  // The cover yields to the editor: always at the cover breakpoint and below, and between the breakpoints
  // whenever the sidebar is (manually) open. Collapsing the sidebar lets it return.
  const isCoverSuppressed = useMaxWidth(COVER_HIDE_BREAKPOINT) || (isNarrow && isSidebarVisible);
  const sidebarTransition = useSidebarTransition(isSidebarVisible, sidebarSlotRef);
  // History, the sidebar and its tabs, by keyboard (shortcuts.ts); Back / Forward also as the native Go menu.
  // Search (ADR-061) is an overlay owned here, beside the other layout-level overlays. The query is kept in a ref, not
  // state: it must outlive the overlay closing, but typing must not re-render the whole layout. This layout is keyed
  // by the Space's root (AppShell), so a Space switch starts with an empty query.
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const searchQueryRef = useRef('');
  const searchReturnFocusRef = useRef<HTMLElement | null>(null);
  const openSearch = () => {
    if (!isSearchOpen) {
      searchReturnFocusRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      setIsSearchOpen(true);
    }
  };
  const { onRegionFocusCapture } = useLayoutShortcuts({ navigation: application.navigation, workspace, isSidebarVisible, toggleSidebar, openSearch,
    regions: { sidebar: sidebarSlotRef, page: pageRegionRef, pageIdentity: workspace.activeView } });
  useNativeGoMenu({
    onBack: () => application.navigation.back(),
    onForward: () => application.navigation.forward(),
  });

  // The single "which resource overlay is open" state for the whole app —
  // AppLayout is the confirmed common ancestor of every overlay entry point
  // (Sidebar, Assets/Archive via PageHost, Markdown image/PDF embeds via
  // PageHost -> MarkdownEditor), replacing three independent owners with
  // one. See resourceOverlay.ts for the full shape/reasoning.
  const [resourceOverlay, setResourceOverlay] = useState<ResourceOverlayState>(null);
  const openPdf = resolveOpenPdf(resourceOverlay, application.vault);
  const openImage = resolveOpenImage(resourceOverlay, application.vault, path => application.resolveResourceImageUrl(path));
  // Retire the opening intent when its resource disappears; re-adding a
  // file must not reopen an overlay which was already closed by removal.
  useEffect(() => {
    if ((resourceOverlay?.kind === 'pdf' && !openPdf) ||
        (resourceOverlay?.kind === 'image' && !openImage)) {
      setResourceOverlay(current => current === resourceOverlay ? null : current);
    }
  }, [resourceOverlay, openPdf, openImage]);

  // Task collection display state and the selected tab live in TasksViewConfigStore.
  const subscribeTasksViewConfig = useCallback(
    (listener: () => void) => application.tasksViewConfigStore.subscribe(listener),
    [application]
  );
  const getTasksViewConfig = useCallback(
    () => application.tasksViewConfigStore.get(),
    [application]
  );
  const persistedTasksViewConfig = useSyncExternalStore(
    subscribeTasksViewConfig,
    getTasksViewConfig,
    getTasksViewConfig
  );
  const tasksViewConfig = resolveTasksViewConfig(persistedTasksViewConfig);

  // The Tasks page's selected tab — persisted in the same store (merged into
  // the same `tasksViewConfig` entry, so other stored collection state is never overwritten),
  // so the page reopens on the tab it was left on, across restarts.
  const tasksTab = resolveTasksTab(persistedTasksViewConfig.selectedTab);

  function updateTasksTab(next: TasksTabValue): void {
    application.tasksViewConfigStore.update({ selectedTab: next });
  }

  // Navigate-to-content requests (Tasks sidebar "Show in note", Tag
  // collection "Open note") → PageHost's editor, carrying each occurrence's
  // exact offsets so the correct content (not just the correct page) is
  // targeted — lifted here for the same reason tasksViewConfig is, just
  // above: AppLayout is the confirmed common ancestor of Sidebar and
  // PageHost. Consumed exactly once by PageHost (which clears it via
  // onRevealHandled once applied), not persisted. See
  // `PendingEditorReveal`'s own doc comment for the full shape and why
  // this one state/callback pair serves every navigation source, not just
  // Tasks.
  const [pendingReveal, setPendingReveal] = useState<PendingEditorReveal | null>(null);
  // One source-location request with two presentation destinations.
  // No second selection state or navigation history owner.
  const [locationReveal, setLocationReveal] = useState<ClutterLocationReveal | null>(null);
  useShowAssetsInFolders(); // menu capabilities follow the live preference
  const resolveLocation = (target: ClutterRevealTarget) => resolveClutterLocation(application, target, readShowAssetsInFolders());
  const canRevealInClutter = (target: ClutterRevealTarget) => resolveLocation(target) !== null;
  function requestClutterReveal(target: ClutterRevealTarget) {
    const request = resolveLocation(target);
    if (!request) return;
    if (request.destination === 'sidebar') {
      if (!isSidebarVisible) toggleSidebar();
      workspace.setActiveSidebarTab('notes');
      setLocationReveal(request);
    } else {
      // Normal navigation records Back history and flushes outgoing edits.
      if (!isAssetRevealDestination(request, workspace.activeView)) {
        if (request.folderId === null) application.navigation.openAssets();
        else void application.folderOperations.open(request.folderId).catch(error => {
          setLocationReveal(current => current === request ? null : current);
          toast.fail('Couldn’t reveal this file', error);
        });
      }
      setLocationReveal(request);
    }
  }
  useEffect(() => {
    if (locationReveal?.destination === 'assets' && !isAssetRevealDestination(locationReveal, workspace.activeView)) {
      setLocationReveal(current => current === locationReveal ? null : current);
    }
  }, [locationReveal, workspace.activeView]);

  const { revealResourceInFinder, copyResourcePath, downloadResourceById } =
    createResourceLocationActions(application.vault, toast);

  // An Asset moves only within Assets (ADR-049): the same Move picker, rooted at Assets.
  const resourceMoveDestinations = buildMoveDestinationItems(
    application.membershipSelector,
    undefined,
    'assets'
  );
  const createAssetFolder = createFolderInZone(
    application.folderOperations,
    application.membershipSelector,
    'assets'
  );

  // Opens a real VaultResource, routing to the correct overlay via an
  // exhaustive switch on `resource.kind` — a future third kind fails to
  // compile here instead of silently falling into the `pdf` branch (the
  // failure mode the old `if (kind === 'image') {...} else {...}` call
  // sites had). `archived` disables every resource-mutating action
  // (Archive/Move/Set-cover/Download): an already-archived resource's
  // overlay never offered these (Restore/Delete already live on the
  // Archive row's own hover actions instead) — see resourceOverlay.ts's
  // `actionsEnabled` doc comment for why PDF needs this flag explicitly
  // while ImageOverlay's own `image.resourceId` gate already covers image.
  function openVaultResourceOverlay(
    resource: VaultResource,
    options?: { readonly archived?: boolean; readonly viewOnly?: boolean; readonly canAccessLockedMedia?: () => boolean }
  ): void {
    const actionsEnabled = !options?.archived && !options?.viewOnly;
    switch (resource.kind) {
      case 'image':
        setResourceOverlay({
          kind: 'image',
          image: {
            url: application.resolveResourceImageUrl(resource.path),
            alt: getResourceDisplayName(resource),
            // An archived file keeps its id: its menu is the archived one (Download, Restore, Delete).
            resourceId: resource.id,
            archived: options?.archived || undefined,
          },
          onSetCoverImage: actionsEnabled ? askForCoverNote : undefined,
          actionsEnabled,
          canAccessLockedMedia: options?.viewOnly ? options.canAccessLockedMedia : undefined,
        });
        return;
      case 'pdf':
        setResourceOverlay({ kind: 'pdf', resourceId: resource.id, actionsEnabled, archived: options?.archived, viewOnly: options?.viewOnly, canAccessLockedMedia: options?.viewOnly ? options.canAccessLockedMedia : undefined });
        return;
    }
  }

  // Opens an image that doesn't necessarily have a backing VaultResource —
  // the Markdown editor's own image-click entry point (MarkdownEditor.tsx's
  // onImageClickRef) already resolves an optional resourceId itself and
  // hands over a fully-built ImageOverlayImage; forcing that back through a
  // synthetic VaultResource here would be wrong for a genuinely external
  // Markdown image URL, which has no VaultResource to synthesize.
  function openImageOverlay(
    image: ImageOverlayImage,
    options?: { readonly onSetCoverImage?: (reference: string) => void; readonly actionsEnabled?: boolean; readonly canAccessLockedMedia?: () => boolean }
  ): void {
    setResourceOverlay({
      kind: 'image',
      image,
      onSetCoverImage: options?.onSetCoverImage,
      actionsEnabled: options?.actionsEnabled,
      canAccessLockedMedia: options?.actionsEnabled === false ? options.canAccessLockedMedia : undefined,
    });
  }

  // Restore returns an archived file to where it was; Delete removes it for good, after a confirmation.
  const [assetPendingDelete, setAssetPendingDelete] = useState<VaultResource | null>(null);

  // A file archived by itself sits directly in Archive/ and has a record of where it came from; one
  // inside an archived folder does not, so it can be deleted but not restored on its own.
  function canRestoreResource(resourceId: string): boolean {
    const archiveFolder = application.vault.getReservedFolder('archive');

    return archiveFolder !== undefined && application.vault.getResource(resourceId)?.parentId === archiveFolder.id;
  }

  // Something put in Archive/ from outside Clutter has no recorded original location: its Restore asks where it
  // should go (a note or folder: anywhere, the vault root first; an Asset: within Assets) and then restores there.
  const [restoreRequest, setRestoreRequest] = useState<RestoreDestinationRequest | null>(null);

  function restoreArchivedResource(resourceId: string): void {
    setResourceOverlay(null);
    application.resourceOperations.restoreResource(resourceId).catch((error: unknown) => {
      if (error instanceof RestoreNeedsDestinationError) {
        setRestoreRequest({ kind: 'asset', id: resourceId });
        return;
      }

      toast.fail('Couldn’t restore this file', error);
    });
  }

  function restoreItemTo(request: RestoreDestinationRequest, destinationId: string): void {
    const { kind, id } = request;
    // The vault root is the list's first row (a note or folder); an Asset's root row is the Assets folder itself.
    const destinationFolderId = destinationId === ROOT_DESTINATION_ID ? null : destinationId;
    const noun = kind === 'page' ? 'note' : kind === 'folder' ? 'folder' : 'file';
    const done = (error: unknown) => toast.fail(`Couldn’t restore this ${noun}`, error);

    if (kind === 'page') {
      void application.pageOperations.restore(id, { destinationFolderId }).catch(done);
    } else if (kind === 'folder') {
      void application.folderOperations.restore(id, { destinationFolderId }).catch(done);
    } else {
      void application.resourceOperations.restoreResource(id, { destinationFolderId }).catch(done);
    }
  }

  function restoreDestinationItems(request: RestoreDestinationRequest) {
    return buildMoveDestinationItems(
      application.membershipSelector,
      request.kind === 'folder' ? request.id : undefined,
      request.kind === 'asset' ? 'assets' : 'workspace'
    );
  }

  function askToDeleteResource(resourceId: string): void {
    const resource = application.vault.getResource(resourceId);

    if (resource) {
      setAssetPendingDelete(resource);
    }
  }

  function confirmDeleteResource(): void {
    const resource = assetPendingDelete;
    setAssetPendingDelete(null);

    if (resource) {
      setResourceOverlay(null);
      void application.resourceOperations
        .deleteResource(resource.id)
        .catch((error: unknown) => toast.fail('Couldn’t delete this file', error));
    }
  }

  // An asset move that was refused, or that moved the file but left a reference pointing at the old place, is explained
  // wherever the menu was (the Assets page, the sidebar, the overlay).
  useEffect(
    () =>
      application.subscribeAssetMoveFeedback((feedback) =>
        toast.show({
          type: feedback.kind === 'refused' ? 'neutral' : 'danger',
          title:
            feedback.kind === 'refused'
              ? feedback.message
              : `Moved, but ${feedback.summary.failed.length} ${feedback.summary.failed.length === 1 ? 'reference' : 'references'} still point to the old location`,
        })
      ),
    [application, toast]
  );

  // A Space setting that could not be written to the Space's `.clutter/workspace.json` holds for this session but is
  // not saved: say so, instead of letting it look saved and then be gone on the next launch.
  useEffect(
    () =>
      application.subscribeSettingsWriteError(() =>
        toast.show({ type: 'danger', title: 'Couldn’t save this setting. It will be lost when you quit.' })
      ),
    [application, toast]
  );

  // "Download" of a remote image: reported to Unsplash (when it is a photo picked from there) only once the file was written.
  function downloadRemote(url: string): void {
    void downloadRemoteImage(url)
      .then((saved) => {
        if (saved) {
          application.reportUnsplashDownload(url);
        }
      })
      .catch((error: unknown) => toast.fail('Couldn’t download the image', error));
  }

  function startSaveToVault(url: string): void {
    setResourceOverlay(null);
    application
      .saveRemoteImageToVault(url)
      .then((result) => {
        const feedback = saveToVaultFeedback(result);
        if (feedback.tone === 'error') {
          toast.fail(feedback.text);
          return;
        }
        const saved = application.vault.getResourceByPath(result.assetPath);
        toast.show({
          title: feedback.text,
          ...(saved && { actions: toastButtonAction('Open', () => openVaultResourceOverlay(saved)) }),
        });
      })
      .catch((error: unknown) => toast.fail('Couldn’t save the image to Assets', error));
  }

  // "Set as cover image" from an asset's viewer: the asset's cover reference
  // (a vault-relative path, or the remote URL as is) waits here while the user
  // picks which note or folder gets it. Only that target's cover metadata changes.
  const [coverTarget, setCoverTarget] = useState<string | null>(null);

  function askForCoverNote(reference: string): void {
    setResourceOverlay(null);
    setCoverTarget(reference);
  }

  function setCover(target: CoverTarget): void {
    const reference = coverTarget;
    setCoverTarget(null);
    if (reference !== null) {
      const update =
        target.kind === 'folder'
          ? application.folderOperations.updateMetadata(
              target.id,
              newCoverPatch(reference, application.findCoverCredit(reference))
            )
          : application.pageOperations.updateMetadata(target.id, {
              ...newCoverPatch(reference, application.findCoverCredit(reference)),
              // A note takes the app-wide default position when it gets a cover; a folder has no such default.
              ...initialCoverLayoutPatch(
                application.vault.getPage(target.id)?.metadata,
                application.defaultCoverPosition
              ),
            });
      void update.catch((error: unknown) => toast.fail('Couldn’t set the cover image', error));
    }
  }

  // The page cover menu's file actions. A remote cover saves into the vault through the same
  // Save to vault flow (and result dialog) as the asset menu — it rewrites every use of the URL,
  // covers included. Download saves the file anywhere: a remote one is fetched, one already in the
  // vault (a vault-relative reference) is copied from its file.
  // What the image overlay's remote-image menu does — also handed to the page (below) for the Assets
  // collection's right-click menu on a remote image.
  const remoteImageActions: RemoteImageActions = {
    onSaveToVault: startSaveToVault,
    onOpenInBrowser: (url) => void openExternalUrl(url),
    onCopyLink: (url) => void copyWithFeedback(url, 'Link copied', toast),
    onDownload: downloadRemote,
  };
  const coverImageActions: ImageFileActions = {
    remoteImage: remoteImageActions,
    saveToVault: startSaveToVault,
    copyImage: (reference) =>
      void copyImageWithFeedback(
        () =>
          loadCoverImageBytes(reference, {
            root: application.vault.root,
            loadableUrl: (path) => application.resolveResourceImageUrl(path),
          }),
        'Image copied',
        toast
      ),
    copyAddress: (reference) => void copyWithFeedback(reference, 'Image address copied', toast),
    download: (reference) => {
      if (isRemoteImageReference(reference)) {
        downloadRemote(reference);
        return;
      }
      const fileName = reference.split('/').pop() ?? 'image';
      void downloadResource(`${application.vault.root}/${reference}`, fileName);
    },
  };

  // The cover picker's Asset tab: every image the Assets collection holds
  // (vault files anywhere, plus remote images in use). Derived when the tab
  // renders, so it is never stale.
  function listCoverPickerAssets(): CoverPickerAsset[] {
    const prefix = `${application.vault.root}/`;
    const result: CoverPickerAsset[] = [];
    for (const asset of application.membershipSelector.getAssetLibrary()) {
      if (asset.kind !== 'image') continue;
      if (asset.source === 'local') {
        const { path } = asset.resource;
        if (!path.startsWith(prefix)) continue;
        result.push({
          id: asset.id,
          name: asset.name,
          previewUrl: application.resolveResourceImageUrl(path),
          cover: path.slice(prefix.length),
        });
      } else {
        result.push({ id: asset.id, name: asset.name, previewUrl: asset.url, cover: asset.url });
      }
    }
    return result;
  }

  function closeResourceOverlay(): void {
    setResourceOverlay(null);
  }

  return (
    <AppStatusProvider application={application}>
    <TagDisplayStyleContext.Provider value={tagDisplayStyle}>
    <IdentityImageContext.Provider value={(reference) => application.resolveIconImageForDisplay(reference)}>
    <ResourceIconUploadContext.Provider value={createResourceIconUpload(application, (title, error) => toast.fail(title, error))}>
    <CreateTemplateProvider application={application}>
    <div
      className="app-layout"
      onFocusCapture={onRegionFocusCapture}
      data-sidebar-collapsed={!isSidebarVisible}
      data-resizing={isResizingSidebar || undefined}
      data-sidebar-transitioning={sidebarTransition.transitioning || undefined}
      style={{ '--app-sidebar-width': `${sidebarWidth}px` } as CSSProperties}
    >
      <SidebarToggle
        isSidebarVisible={isSidebarVisible}
        onToggleSidebarVisible={toggleSidebar}
      />
      <div
        ref={sidebarSlotRef}
        {...(!isSidebarVisible ? { inert: '' } : {})}
        className="app-layout__sidebar-slot"
        onTransitionEnd={sidebarTransition.onTransitionEnd}
      >
        <aside className="app-layout__sidepanel">
          <TauriDragStrip />
          {
            <Sidebar
              application={application}
              onOpenResource={openVaultResourceOverlay}
              tasksViewConfig={tasksViewConfig}
              onRequestReveal={setPendingReveal}
              sidebarReveal={locationReveal?.destination === 'sidebar' ? locationReveal.target : null}
              canRevealInClutter={canRevealInClutter}
              onRequestSidebarReveal={requestClutterReveal}
              onSidebarRevealHandled={target => setLocationReveal(current => current?.destination === 'sidebar' && current.target === target ? null : current)}
              onOpenSearch={openSearch}
              updateVersion={updateVersion}
              onRestartUpdate={onRestartUpdate}
            />
          }
        </aside>
      </div>
      <SidebarResizeHandle
        currentWidth={sidebarWidth}
        minWidth={MIN_SIDEBAR_WIDTH}
        maxWidth={MAX_SIDEBAR_WIDTH}
        onResize={setSidebarWidth}
        onResizeEnd={commitSidebarWidth}
        onResizingChange={setIsResizingSidebar}
        onToggleCollapse={toggleSidebar}
        isCollapsed={!isSidebarVisible}
      />
      <main ref={pageRegionRef} className="app-layout__page">
        <TauriDragStrip />
        <CoverSuppressedContext.Provider value={isCoverSuppressed}>
        <CoverAssetsProvider value={listCoverPickerAssets}>
        <ImageFileActionsProvider value={coverImageActions}>
        <PageHost
          application={application}
          onOpenResource={openVaultResourceOverlay}
          onOpenImageOverlay={openImageOverlay}
          onSetAssetAsCover={askForCoverNote}
          onNeedsRestoreDestination={setRestoreRequest}
          tasksViewConfig={tasksViewConfig}
          tasksTab={tasksTab}
          onTasksTabChange={updateTasksTab}
          pendingReveal={pendingReveal}
          onRequestReveal={setPendingReveal}
          canRevealInClutter={canRevealInClutter}
          onRequestClutterReveal={requestClutterReveal}
          assetLibraryReveal={locationReveal?.destination === 'assets' ? locationReveal : null}
          onAssetLibraryRevealHandled={request => setLocationReveal(current => current === request ? null : current)}
          onRevealHandled={() => setPendingReveal(null)}
        />
        </ImageFileActionsProvider>
        </CoverAssetsProvider>
        </CoverSuppressedContext.Provider>
      </main>
      <SearchOverlay
        open={isSearchOpen}
        onClose={() => setIsSearchOpen(false)}
        searchService={application.searchService}
        effectivePageState={application.effectivePageState}
        initialQuery={searchQueryRef.current}
        onQueryChange={(query) => {
          searchQueryRef.current = query;
        }}
        onSelect={(result, snippet) => {
          // Opening a page hands focus to its editor: do not give it back to what had focus before the overlay.
          searchReturnFocusRef.current = null;
          setIsSearchOpen(false);

          // An asset opens in its viewer and a folder in its collection; a note — a template included, which is
          // only ever opened here, never applied — opens in the editor.
          if (result.kind === 'asset') {
            const resource = application.vault.getResource(result.id);

            if (resource) {
              openVaultResourceOverlay(resource);
            }

            return;
          }

          if (result.kind === 'folder') {
            void application.folderOperations
              .open(result.id)
              .catch((error: unknown) => toast.fail('Couldn’t open the folder', error));

            return;
          }

          // Keep the ranked result's source, never recalculate old offsets from
          // the body that happens to be current after async open.
          const snapshot = result.snapshot;
          const reveal = snippet && snapshot && snapshot.pageId === result.id &&
            result.snippets.includes(snippet) &&
            application.effectivePageState.isBodySnapshotCurrent(snapshot)
            ? { pageId: result.id, snapshot, ranges: [snippet.range], rangeSpace: 'editor' as const }
            : undefined;
          void application.pageOperations
            .open(result.id)
            .then(() => {
              if (reveal && application.workspace.activePageId === result.id &&
                  application.effectivePageState.isBodySnapshotCurrent(reveal.snapshot)) {
                setPendingReveal(reveal);
              }
            })
            .catch((error: unknown) => toast.fail('Couldn’t open the note', error));
        }}
        returnFocusRef={searchReturnFocusRef as RefObject<HTMLElement>}
      />
      <ImageOverlay
        image={openImage?.image ?? null}
        safeOnly={openImage?.safeActionsEnabled}
        onClose={closeResourceOverlay}
        onArchiveResource={openImage?.actionsEnabled ? (id) => {
          closeResourceOverlay();
          void archiveResourceWithUndo({ vault: application.vault, resourceOperations: application.resourceOperations, toast }, id);
        } : undefined}
        onRevealResourceInFinder={revealResourceInFinder}
        onRevealResourceInClutter={(openImage?.actionsEnabled || openImage?.safeActionsEnabled) && openImage.image.resourceId && canRevealInClutter({ kind: 'resource', id: openImage.image.resourceId })
          ? id => { closeResourceOverlay(); requestClutterReveal({ kind: 'resource', id }); } : undefined}
        onCopyResourcePath={copyResourcePath}
        onDownloadResource={downloadResourceById}
        onRestoreResource={
          openImage?.image.archived &&
          openImage.image.resourceId &&
          canRestoreResource(openImage.image.resourceId)
            ? restoreArchivedResource
            : undefined
        }
        onDeleteResource={openImage?.image.archived ? askToDeleteResource : undefined}
        resourceMoveDestinations={openImage?.actionsEnabled ? resourceMoveDestinations : undefined}
        onMoveResource={openImage?.actionsEnabled ? (id, destinationFolderId) =>
          void application.resourceOperations
            .moveResource(id, destinationFolderId)
            .catch((error: unknown) => reportMoveFailure(toast, 'file', error))
          : undefined
        }
        onCreateFolder={openImage?.actionsEnabled ? createAssetFolder : undefined}
        remoteImageActions={
          openImage?.actionsEnabled || (openImage?.safeActionsEnabled && isRemoteImageReference(openImage.coverReference))
            ? remoteImageActions : undefined
        }
        onCopyImage={(openImage?.actionsEnabled || openImage?.safeActionsEnabled) && (openImage.image.resourceId || isRemoteImageReference(openImage.coverReference))
          ? () => coverImageActions.copyImage(openImage.coverReference) : undefined}
        onSetCoverImage={
          resourceOverlay?.kind === 'image' && openImage?.actionsEnabled && resourceOverlay.onSetCoverImage
            ? () => resourceOverlay.onSetCoverImage?.(openImage.coverReference)
            : undefined
        }
      />
      <RestoreDestinationPicker
        open={restoreRequest !== null}
        items={restoreRequest ? restoreDestinationItems(restoreRequest) : []}
        onClose={() => setRestoreRequest(null)}
        onSelect={(destinationId) => {
          const request = restoreRequest;
          setRestoreRequest(null);

          if (request) {
            restoreItemTo(request, destinationId);
          }
        }}
      />
      <Dialog aria-label="Delete permanently?" open={assetPendingDelete !== null} onClose={() => setAssetPendingDelete(null)} size="medium">
        {assetPendingDelete && (
          <Confirmation
            title="Delete permanently?"
            description={`“${getResourceDisplayName(assetPendingDelete)}” will be moved to the macOS Trash, where you can restore it`}
            confirmLabel="Delete"
            onConfirm={confirmDeleteResource}
            onCancel={() => setAssetPendingDelete(null)}
          />
        )}
      </Dialog>
      <CoverNotePicker
        open={coverTarget !== null}
        notes={coverTarget === null ? [] : buildCoverNoteItems(
                application.membershipSelector.getAllVisiblePages(),
                (id) => application.vault.getFolder(id),
                application.effectivePageState
              )}
        folders={coverTarget === null ? [] : buildCoverFolderItems(application.membershipSelector)}
        onSelect={setCover}
        onClose={() => setCoverTarget(null)}
      />
      <PdfOverlay
        resource={openPdf?.resource ?? null}
        resourceKey={openPdf?.resourceKey}
        onClose={closeResourceOverlay}
        archived={openPdf?.archived}
        onRestoreResource={
          openPdf?.archived && canRestoreResource(openPdf.resource.id)
            ? restoreArchivedResource
            : undefined
        }
        onDeleteResource={
          openPdf?.archived ? askToDeleteResource : undefined
        }
        resolveResourceUrl={(path) => application.resolveResourceImageUrl(path)}
        onArchiveResource={
          openPdf?.actionsEnabled
            ? (id) => {
                closeResourceOverlay();
                void archiveResourceWithUndo({ vault: application.vault, resourceOperations: application.resourceOperations, toast }, id);
              }
            : undefined
        }
        onRevealResourceInFinder={
          openPdf?.actionsEnabled || openPdf?.safeActionsEnabled ? revealResourceInFinder : undefined
        }
        onRevealResourceInClutter={(openPdf?.actionsEnabled || openPdf?.safeActionsEnabled) && canRevealInClutter({ kind: 'resource', id: openPdf.resource.id })
          ? id => { closeResourceOverlay(); requestClutterReveal({ kind: 'resource', id }); } : undefined}
        onCopyResourcePath={
          openPdf?.actionsEnabled || openPdf?.safeActionsEnabled ? copyResourcePath : undefined
        }
        onDownloadResource={openPdf?.actionsEnabled || openPdf?.safeActionsEnabled ? downloadResourceById : undefined}
        resourceMoveDestinations={
          openPdf?.actionsEnabled
            ? resourceMoveDestinations
            : undefined
        }
        onMoveResource={
          openPdf?.actionsEnabled
            ? (id, destinationFolderId) =>
                void application.resourceOperations
            .moveResource(id, destinationFolderId)
            .catch((error: unknown) => reportMoveFailure(toast, 'file', error))
            : undefined
        }
        onCreateFolder={
          openPdf?.actionsEnabled
            ? createAssetFolder
            : undefined
        }
      />
    </div>
    </CreateTemplateProvider>
    </ResourceIconUploadContext.Provider>
    </IdentityImageContext.Provider>
    </TagDisplayStyleContext.Provider>
    </AppStatusProvider>
  );
}
