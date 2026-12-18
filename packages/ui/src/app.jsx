import React, {
  memo,
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import { createRoot } from 'react-dom/client';
import { PageBreadcrumb } from './components/page/PageBreadcrumb.jsx';
import { PageTopBar } from './components/page/PageTopBar.jsx';
import { PageWithCover } from './features/page/PageWithCover.jsx';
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
import { useMaxWidth } from './interaction/useMaxWidth';

const COVER_HIDE_BREAKPOINT = 720;
const COVER_SIDEBAR_BREAKPOINT = 920;

function useModel(model, select) {
  const snapshot = useCallback(() => select(model), [model, select]);
  return useSyncExternalStore(model.subscribe, snapshot);
}
const lifecycle = (m) => JSON.stringify([m.ready, m.frozen]);
const workspacePhase = (m) =>
  m.startupError ? 'error' : m.ready ? 'ready' : 'loading';
const hasOpenEditor = (m) => m.navigation.tabs.length > 0;
const activePageId = (m) => m.pageId;
const activeCover = (m) => m.covers.get(m.pageId);
const navigation = (m) =>
  JSON.stringify([m.ready, m.frozen, m.navigation.snapshot()]);
const statusText = (m) => m.status;
const focusState = (m) => JSON.stringify([m.focusRevision, m.frozen]);

const NoteView = memo(function NoteView({
  model,
  tabId,
  paneId,
  pageId,
  active,
  visible,
  focusReady,
  heading,
}) {
  const target = useRef(null),
    viewRef = useRef(null);
  const key = JSON.stringify([tabId, paneId]);
  const viewport = useRef(null);
  usePageScrollClearance(viewport, visible);
  useModel(model, lifecycle);
  useModel(model, focusState);
  const ownsFocus = () =>
    model.focusTarget === 'editor' &&
    !model.frozen &&
    model.navigation.activeTab?.id === tabId &&
    model.navigation.activePane?.id === paneId &&
    model.pageId === pageId;
  useLayoutEffect(() => {
    if (!visible) return;
    viewRef.current = model.surfaces.attach(pageId, key, target.current);
    return () => {
      viewRef.current = null;
      model.surfaces.detach(pageId, key);
    };
  }, [model, pageId, key, visible]);
  useLayoutEffect(() => {
    if (visible && active && focusReady && ownsFocus()) viewRef.current?.focus();
  }, [visible, active, focusReady, pageId, key, model.focusRevision]);
  const title = useModel(
    model,
    useCallback(
      (m) => m.pages.find((p) => p.pageId === pageId)?.title || 'New note',
      [pageId]
    )
  );
  return (
    <section
      className="editor-pane"
      data-pane={paneId}
      data-page={pageId}
      data-active={active}
      aria-label={'Note pane: ' + title}
      onFocusCapture={(e) =>
        model.selectPane(tabId, paneId, !!e.target.closest('.ProseMirror'))
      }
      onPointerDown={() => model.selectPane(tabId, paneId, false, true)}
    >
      <div ref={viewport} className="note-scroll" data-scroll-viewport="">
        {heading}
        <div className="editor-content" ref={target} data-block-selection-canvas="" />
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

function App({ model, onStartupPhase, ownerDocument, titlebarOverlay, sidebar }) {
  const workspace = useModel(model, workspacePhase);
  const editorOpen = useModel(model, hasOpenEditor);
  const pageId = useModel(model, activePageId);
  const cover = useModel(model, activeCover);
  const [sampleIdentity, setSampleIdentity] = useState({ emoji: samplePage.emoji });
  const previewPage = { ...samplePage, emoji: sampleIdentity.emoji, image: sampleIdentity.image };
  const [revealed, setRevealed] = useState(false);
  const [sidebarVisible, setSidebarVisible] = useState(true);
  const [sidebarWidth, setSidebarWidth] = useState();
  const [sidebarSliding, setSidebarSliding] = useState(false);
  const compact = useMaxWidth(ownerDocument.defaultView, COVER_HIDE_BREAKPOINT);
  const narrow = useMaxWidth(ownerDocument.defaultView, COVER_SIDEBAR_BREAKPOINT);
  const coverSuppressed = compact || (narrow && Boolean(sidebar && sidebarVisible));
  const sidebarId = useId();
  const sidebarSlot = useRef(null);
  const sidebarToggle = useRef(null);
  const phase = workspace === 'error' ? 'error' : revealed ? 'ready' : 'loading';
  useEffect(() => {
    const image = sampleIdentity.image;
    if (image?.isLocal) return () => ownerDocument.defaultView.URL.revokeObjectURL(image.src);
  }, [sampleIdentity.image, ownerDocument]);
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
    let cancelled = false;
    let frame;
    // The workspace and its editor surfaces have committed. Let layout settle
    // under the cover, including fonts used by that first layout.
    frame = window.requestAnimationFrame(async () => {
      await ownerDocument.fonts?.ready;
      if (!cancelled) frame = window.requestAnimationFrame(() => setRevealed(true));
    });
    return () => {
      cancelled = true;
      window.cancelAnimationFrame(frame);
    };
  }, [workspace, ownerDocument]);

  function toggleSidebar() {
    if (sidebarVisible && sidebarSlot.current?.contains(ownerDocument.activeElement)) {
      sidebarToggle.current?.focus({ preventScroll: true });
    }
    setSidebarVisible((visible) => !visible);
  }

  const topBar = (
    <PageTopBar
      titlebarOverlay={titlebarOverlay}
      leading={<PageBreadcrumb items={[...samplePageAncestors, previewPage]} />}
      trailing={<PageMoreActions resource={samplePage} />}
    />
  );

  return (
    <WindowFrame titlebarOverlay={titlebarOverlay}>
      {workspace === 'ready' && (
        <div
          className="workspace"
          inert={revealed ? undefined : ''}
          data-sidebar-collapsed={sidebar ? !sidebarVisible : undefined}
          data-sidebar-sliding={sidebarSliding ? '' : undefined}
          style={sidebarWidth === undefined ? undefined : { '--sidebar-preferred-width': sidebarWidth + 'px' }}
        >
          {sidebar && (
            <>
              <SidebarToggle
                sidebarId={sidebarId}
                visible={sidebarVisible}
                toggleRef={sidebarToggle}
                onToggle={toggleSidebar}
              />
              <div
                className="workspace__sidebar-slot"
                id={sidebarId}
                inert={sidebarVisible ? undefined : ''}
                ref={sidebarSlot}
              >
                {sidebar}
              </div>
              <SidebarResizeHandle
                collapsed={!sidebarVisible}
                sidebarSlot={sidebarSlot}
                onResize={setSidebarWidth}
                onToggle={toggleSidebar}
              />
            </>
          )}
          <main className="page-area">
            <WorkspaceStatus model={model} />
            <PageWithCover
              page={editorOpen ? {
                id: pageId,
                kind: model.pages.find((page) => page.pageId === pageId)?.kind ?? 'note',
                cover,
              } : previewPage}
              topBar={topBar}
              onIconChange={setSampleIdentity}
              model={model}
              coverSuppressed={coverSuppressed}
              titlebarOverlay={titlebarOverlay}
            >
              {editorOpen && ((heading) => <Panels model={model} focusReady={revealed} heading={heading} />)}
            </PageWithCover>
          </main>
        </div>
      )}
      {phase !== 'ready' && <StartupFrame error={model.startupError} />}
    </WindowFrame>
  );
}
const Panels = memo(function Panels({ model, focusReady, heading }) {
  useModel(model, navigation);
  return model.navigation.tabs.map((tab) => (
    <div
      className="tab-panel"
      key={tab.id}
      id={'tab-panel-' + tab.id}
      hidden={tab.id !== model.navigation.activeTab?.id}
    >
      {tab.panes.map((item) => (
        <NoteView
          key={item.id}
          model={model}
          tabId={tab.id}
          paneId={item.id}
          pageId={model.navigation.page(item)}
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
export function mountWorkspace(target, {
  onStartupPhase,
  titlebarOverlay = false,
  sidebar = <WorkspaceSidebar />,
  ...options
}) {
  let revision = 0;
  const listeners = new Set();
  const model = new WindowWorkspace({
    ...options,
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
  const root = createRoot(target);
  root.render(
    <App
      model={model}
      onStartupPhase={onStartupPhase}
      ownerDocument={target.ownerDocument}
      titlebarOverlay={titlebarOverlay}
      sidebar={sidebar}
    />
  );
  return { model, root };
}
