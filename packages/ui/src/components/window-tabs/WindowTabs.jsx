import React, { Children, createContext, isValidElement, useContext, useId, useRef } from 'react';
import { Entry } from '../entry/Entry.jsx';
import { useHorizontalOverflow } from '../../interaction/useHorizontalOverflow.js';
import { useScrollingTabs } from './useScrollingTabs.js';
import { useRovingNavigation } from '../../interaction/useRovingNavigation.ts';
import { hasModalOverlay } from '../overlay/hooks/useOverlayInteractions';
import { tabDomId } from '../tabs/Tabs.jsx';

const WindowTabsContext = createContext(null);

/**
 * The window's open tabs: an optional `leading` slot, a scrollable tablist of pill tabs (with edge fade gradients on overflow),
 * and an optional `trailing` slot (e.g. the `+` button).
 *
 * Selection is controlled. Every tab is a sequential stop; arrow keys move focus and Enter / Space select. Each tab's dismiss
 * action replaces its leading icon on hover or keyboard focus.
 */
export function WindowTabs({
  value,
  onValueChange,
  leading,
  trailing,
  children,
  'aria-label': ariaLabel,
  id,
  canRecoverFocus = () => !hasModalOverlay(),
}) {
  const generatedId = useId();
  const scope = id ?? generatedId;
  const tabs = Children.toArray(children).filter(child => isValidElement(child) && child.type === WindowTab);
  const listRef = useRef(null);
  const scrollState = useScrollingTabs(listRef, tabs.findIndex(tab => tab.props.value === value), tabs.length);
  // Every pane of every tab is a tab stop; a tab of one pane is its own pane, named by the tab's value.
  const ids = tabs.flatMap(tab => (tab.props.panes ?? [{ id: tab.props.value }]).map(pane => pane.id));
  const navigation = useRovingNavigation(ids, value, 'horizontal', { sequential: true, recoverFocus: { enabled: canRecoverFocus } });
  return (
    <WindowTabsContext.Provider value={{ value, onValueChange, scope, itemProps: navigation.itemProps }}>
      <div className={['window-tabs', scrollState.scrolling && 'window-tabs--scrolling'].filter(Boolean).join(' ')}>
        {leading && <div className="window-tabs__leading">{leading}</div>}
        <div ref={listRef} id={scope} className="window-tabs__list" data-fade-start={scrollState.start ? '' : undefined} data-fade-end={scrollState.end ? '' : undefined} role="tablist" aria-label={ariaLabel} aria-orientation="horizontal" {...navigation.groupProps}>
          {children}
        </div>
        {trailing && <div className="window-tabs__trailing">{trailing}</div>}
      </div>
    </WindowTabsContext.Provider>
  );
}

/** A title that fades out at its end when it does not fit, instead of ending in an ellipsis. */
function WindowTabTitle({ children }) {
  const ref = useRef(null);
  const clipped = useHorizontalOverflow(ref, children);
  return <span ref={ref} className="window-tab__title" data-overflowing={clipped ? '' : undefined}>{children}</span>;
}

/**
 * One open tab: a wrapper that owns the tab's background, hover and selected look, around one `Entry` per pane.
 *
 * A single tab passes `leading` (the icon), children (the title) and `actions` (the close button, which replaces `leading` on
 * hover or keyboard focus). A split tab passes `panes` instead: `{ id, leading, title, actions }` each, with `activePane` and
 * `onPaneSelect(id)`. From three panes the tab is compact: only the active pane shows its title and the others are icon-only.
 */
export function WindowTab({ value, leading, children, actions, panes, activePane, onPaneSelect, onContextMenu }) {
  const context = useContext(WindowTabsContext);
  if (!context) throw new Error('WindowTab must be used inside WindowTabs');
  const selected = context.value === value;
  const list = panes ?? [{ id: value, leading, title: children, actions }];
  // Two titles are the most a tab holds; 3+ panes collapse inactive panes to icon-only.
  const isCompact = list.length > 2;
  return (
    <div
      role="presentation"
      className={['window-tab', selected && 'window-tab--active', list.length > 1 && 'window-tab--split', isCompact && 'window-tab--compact'].filter(Boolean).join(' ')}
    >
      {list.map(pane => {
        const current = !panes || pane.id === activePane;
        const iconOnly = isCompact && !current;
        const iconOnlyName = iconOnly && typeof pane.title === 'string' ? pane.title : undefined;
        const hasDismiss = Boolean(pane.actions);
        return (
          <Entry
            key={pane.id}
            {...context.itemProps(pane.id)}
            id={tabDomId(context.scope, pane.id)}
            className={hasDismiss ? 'window-tab__pane window-tab__pane--swap' : 'window-tab__pane'}
            data-current={current ? '' : undefined}
            role="tab"
            aria-selected={selected && current}
            aria-label={iconOnlyName}
            title={iconOnlyName}
            plain
            leading={hasDismiss ? <>{pane.leading}{pane.actions}</> : pane.leading}
            onClick={() => { context.onValueChange?.(value); onPaneSelect?.(pane.id); }}
            onContextMenu={onContextMenu}
          >
            <WindowTabTitle>{pane.title}</WindowTabTitle>
          </Entry>
        );
      })}
    </div>
  );
}
