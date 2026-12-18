import React, {
  memo, useCallback, useEffect, useRef, useState, useSyncExternalStore,
} from 'react';
import { createRoot } from 'react-dom/client';
import { createWorkspace as createProductWorkspace } from '../../../ui/src/app.jsx';
export { mountWelcome } from '../../../ui/src/app.jsx';

function useModel(model, select) {
  const snapshot = useCallback(() => select(model), [model, select]);
  return useSyncExternalStore(model.subscribe, snapshot);
}
const navigation = (m) =>
  JSON.stringify([m.ready, m.frozen, m.navigation.snapshot()]);
const indexState = (m) =>
  JSON.stringify([
    m.ready,
    m.frozen,
    m.pages,
    m.next,
    m.pageId,
  ]);
const titles = (m) => JSON.stringify(m.pages.map((p) => [p.pageId, p.title]));
const statusState = (m) =>
  JSON.stringify([m.status, m.navigationError, m.frozen]);
const creation = (m) => JSON.stringify([m.canSelectView, m.creationState]);
function Button({ children, className = '', ...props }) {
  return (
    <button className={'button ' + className} {...props}>
      {children}
    </button>
  );
}
function NewPageButton({ model, children }) {
  useModel(model, creation);
  return (
    <Button
      disabled={!model.canSelectView}
      onClick={() => void model.create()}
    >
      {model.creationState === 'uncertain' ? 'Retry creation' : children}
    </Button>
  );
}

/** Small shared-web menu; actions retain the current tab/pane as their destination. */
function NoteMenu({
  label,
  disabled,
  splitDisabled = false,
  windowDisabled = false,
  onNewTab,
  onNewWindow,
  onSplit,
}) {
  const [open, setOpen] = useState(false);
  const root = useRef(null),
    trigger = useRef(null),
    first = useRef(null);
  useEffect(() => {
    if (!open) return;
    first.current?.focus();
    const dismiss = (event) => {
      if (!root.current?.contains(event.target)) setOpen(false);
    };
    document.addEventListener('pointerdown', dismiss);
    return () => document.removeEventListener('pointerdown', dismiss);
  }, [open]);
  useEffect(() => {
    if (disabled) setOpen(false);
  }, [disabled]);
  const select = (action) => {
    setOpen(false);
    action();
  };
  return (
    <div className="note-actions" ref={root}>
      <button
        className="note-menu-trigger"
        ref={trigger}
        disabled={disabled}
        aria-label={'Actions for ' + label}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown') {
            e.preventDefault();
            setOpen(true);
          }
        }}
      >
        …
      </button>
      {open && (
        <div
          className="note-menu"
          role="menu"
          aria-label={'Open ' + label}
          onKeyDown={(e) => {
            const items = [
              ...e.currentTarget.querySelectorAll(
                '[role=menuitem]:not(:disabled)'
              ),
            ];
            const index = items.indexOf(document.activeElement);
            if (e.key === 'Escape') {
              e.preventDefault();
              e.stopPropagation();
              setOpen(false);
              trigger.current?.focus();
            }
            if (['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(e.key)) {
              e.preventDefault();
              items[
                e.key === 'Home'
                  ? 0
                  : e.key === 'End'
                    ? items.length - 1
                    : (index +
                        (e.key === 'ArrowDown' ? 1 : -1) +
                        items.length) %
                      items.length
              ]?.focus();
            }
          }}
        >
          <button ref={first} role="menuitem" onClick={() => select(onNewTab)}>
            Open in new tab
          </button>
          <button
            role="menuitem"
            disabled={windowDisabled}
            onClick={() => select(onNewWindow)}
          >
            Open in new window
          </button>
          <button
            role="menuitem"
            disabled={splitDisabled}
            title={
              splitDisabled
                ? 'This note is already displayed in this tab'
                : undefined
            }
            onClick={() => select(onSplit)}
          >
            Open in split view
          </button>
        </div>
      )}
    </div>
  );
}

const Sidebar = memo(function Sidebar({ model }) {
  useModel(model, indexState);
  useModel(model, navigation);
  const pages = model.pages.filter((page) => page.pageEnabled !== false);
  return (
    <aside className="sidebar">
      <NewPageButton model={model}>+ New page</NewPageButton>
      <nav aria-label="Pages">
        {pages.map((page) => (
          <div className="page-row" key={page.pageId}>
            <button
              className="page-link"
              data-page={page.pageId}
              aria-current={page.pageId === model.pageId ? 'page' : undefined}
              disabled={!model.canNavigate}
              onClick={() => void model.open(page.pageId)}
            >
              <span>{page.title || 'New note'}</span>
            </button>
            <NoteMenu
              label={page.title || 'New note'}
              disabled={!model.canNavigate}
              splitDisabled={!model.canSplit(page.pageId)}
              windowDisabled={!model.canOpenWindow}
              onNewWindow={() => void model.openInNewWindow(page.pageId)}
              onNewTab={() => void model.openInNewTab(page.pageId)}
              onSplit={() => void model.openInSplit(page.pageId)}
            />
          </div>
        ))}
        {model.next && (
          <Button
            disabled={!model.canNavigate}
            onClick={() =>
              model
                .list(true)
                .catch(() => model.notify('Could not load more pages.'))
            }
          >
            Load more
          </Button>
        )}
      </nav>
      <Button
        disabled={!model.canNavigate}
        onClick={() =>
          model.list().catch(() => model.notify('Could not refresh pages.'))
        }
      >
        Refresh pages
      </Button>
    </aside>
  );
});
const PageBar = memo(function PageBar({ model }) {
  useModel(model, navigation);
  useModel(model, titles);
  const pane = model.navigation.activePane;
  const title = (pageId) =>
    model.pages.find((p) => p.pageId === pageId)?.title || 'New note';
  return (
    <header className="page-bar">
      <div className="navigation-tools">
        <Button
          aria-label="Back"
          disabled={!model.canNavigate || !pane || pane.index <= 0}
          onClick={() => void model.back()}
        >
          ←
        </Button>
        <Button
          aria-label="Forward"
          disabled={
            !model.canNavigate || !pane || pane.index + 1 >= pane.history.length
          }
          onClick={() => void model.forward()}
        >
          →
        </Button>
        <span>{model.pageId ? title(model.pageId) : 'Pages'}</span>
      </div>
      <Button disabled={!model.canSelectView} onClick={() => void model.save()}>
        Save
      </Button>
    </header>
  );
});
const Tabs = memo(function Tabs({ model }) {
  useModel(model, navigation);
  useModel(model, titles);
  const tab = model.navigation.activeTab;
  const title = (pageId) =>
    model.pages.find((p) => p.pageId === pageId)?.title || 'New note';
  const tabKey = (event) => {
    const tabs = model.navigation.tabs;
    const index = tabs.findIndex(
      (t) => t.id === model.navigation.value.activeTabId
    );
    let next;
    if (event.key === 'ArrowRight') next = (index + 1) % tabs.length;
    if (event.key === 'ArrowLeft')
      next = (index - 1 + tabs.length) % tabs.length;
    if (event.key === 'Home') next = 0;
    if (event.key === 'End') next = tabs.length - 1;
    if (next !== undefined) {
      event.preventDefault();
      model.selectTab(tabs[next].id, false);
      event.currentTarget.querySelectorAll('[role=tab]')[next]?.focus();
    }
  };
  return (
    <div
      className="tab-strip"
      role="tablist"
      aria-label="Open tabs"
      onKeyDown={tabKey}
    >
      {model.navigation.tabs.map((item, index) => (
        <button
          role="tab"
          key={item.id}
          id={'tab-' + item.id}
          aria-controls={'tab-panel-' + item.id}
          aria-selected={item.id === tab?.id}
          aria-label={
            'Tab ' +
            (index + 1) +
            ': ' +
            title(
              model.navigation.page(
                item.panes.find((p) => p.id === item.activePaneId)
              )
            )
          }
          tabIndex={item.id === tab?.id ? 0 : -1}
          disabled={!model.canSelectView}
          onClick={() => model.selectTab(item.id)}
        >
          {title(
            model.navigation.page(
              item.panes.find((p) => p.id === item.activePaneId)
            )
          )}
        </button>
      ))}
    </div>
  );
});
const Status = memo(function Status({ model }) {
  useModel(model, statusState);
  return (
    <div className="status-line" role="status">
      {model.status}
      {model.navigationError && (
        <Button
          disabled={model.frozen}
          onClick={() => void model.retryNavigation()}
        >
          Retry navigation
        </Button>
      )}
    </div>
  );
});
function EditorControls({ model }) {
  useModel(model, navigation);
  const tab = model.navigation.activeTab;
  const pane = model.navigation.activePane;
  if (!tab || !pane) return null;
  const { pageId } = model;
  const key = model.navigation.viewKey(tab, pane);
  return (
    <div className="editor-tools">
      {['undo', 'redo'].map((direction) => (
        <Button
          key={direction}
          disabled={!model.canSelectView}
          onMouseDown={(e) => {
            if (e.button === 0) e.preventDefault();
          }}
          onClick={() => {
            model.selectPane(tab.id, pane.id);
            model.editor(pageId).history(key, direction);
          }}
        >
          {direction === 'undo' ? 'Undo' : 'Redo'}
        </Button>
      ))}
      <Button
        disabled={!model.canSelectView}
        onClick={() =>
          model
            .editor(pageId)
            .recover(key)
            .catch(() =>
              model.notify('No protected work is available for this view.')
            )
        }
      >
        Recover protected work
      </Button>
    </div>
  );
}

// Only the integration test bundle resolves @clutter/ui/app to this fixture.
export function createWorkspace(target, options) {
  const { model, mount } = createProductWorkspace(target, { ...options, sidebar: null });
  return {
    model,
    mount(root) {
      const document = target.ownerDocument;
      const observer = new document.defaultView.MutationObserver(() => {
        const workspace = target.querySelector('.workspace:not([inert])');
        if (!workspace) return;
        observer.disconnect();
        const controls = document.createElement('div');
        workspace.prepend(controls);
        createRoot(controls).render(
          <>
            <Sidebar model={model} />
            <PageBar model={model} />
            <Tabs model={model} />
            <Status model={model} />
            <EditorControls model={model} />
          </>
        );
      });
      observer.observe(target, { childList: true, subtree: true, attributeFilter: ['inert'] });
      return mount(root);
    },
  };
}
