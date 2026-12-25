import React, { Children, createContext, isValidElement, useContext, useId, useRef } from 'react';
import { Entry } from '../entry/Entry.jsx';
import { useHorizontalOverflow } from '../../interaction/useHorizontalOverflow.js';
import { useScrollingTabs } from './useScrollingTabs.js';
import { useRovingNavigation } from '../../interaction/useRovingNavigation.ts';
import { hasModalOverlay } from '../overlay/hooks/useOverlayInteractions';
import { tabDomId } from '../tabs/Tabs.jsx';

const WindowTabsContext = createContext(null);

/**
 * The window's open tabs: a tablist of pill tabs, then `actions` (new tab) and `overflowAction` (the list of all tabs).
 * Selection is controlled. Every tab is a sequential stop; arrow keys move focus and Enter / Space select. It shares the
 * roving navigation and tab ids of `Tabs`, but each tab is an `Entry`, whose slots a native `<button>` tab cannot hold.
 *
 * Tabs hug their title up to a maximum width. When they no longer fit, the strip scrolls sideways and fades the edge that has more
 * tabs (see `useScrollingTabs`). `overflowAction` is drawn at the far end whenever it is passed.
 *
 * `variant` is `default` (pills above the page) or `attached` (the active tab joins the page below it). `dismissPlacement` is where
 * a tab's `actions` show on hover: `leading` takes the icon's place, `trailing` covers the end of the title.
 */
export function WindowTabs({
  value,
  onValueChange,
  variant = 'default',
  dismissPlacement = 'leading',
  actions,
  overflowAction,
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
    <WindowTabsContext.Provider value={{ value, onValueChange, dismissPlacement, scope, itemProps: navigation.itemProps }}>
      <div className={['window-tabs', variant === 'attached' && 'window-tabs--attached', scrollState.scrolling && 'window-tabs--scrolling'].filter(Boolean).join(' ')}>
        <div ref={listRef} id={scope} className="window-tabs__list" data-fade-start={scrollState.start ? '' : undefined} data-fade-end={scrollState.end ? '' : undefined} role="tablist" aria-label={ariaLabel} aria-orientation="horizontal" {...navigation.groupProps}>
          {children}
        </div>
        {actions && <div className="window-tabs__actions">{actions}</div>}
        {overflowAction && <div className="window-tabs__overflow">{overflowAction}</div>}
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
 * One open tab: a wrapper that owns the tab's background, hover and selected look, around one `Entry` per pane. A tab of one
 * pane and a tab of several have the same structure, so a pane can come and go without the tab changing shape.
 *
 * A single tab passes `leading` (the icon), children (the title) and `actions` (the close button, shown on hover or keyboard focus
 * where the strip's `dismissPlacement` says). A split tab passes `panes` instead: `{ id, leading, title, actions }` each, with
 * `activePane` the one that reads as current and `onPaneSelect(id)` called when one is chosen. From three panes the tab is compact:
 * only the active pane shows its title and the others are icons, named and hinted by their title.
 */
export function WindowTab({ value, leading, children, actions, panes, activePane, onPaneSelect, onContextMenu }) {
  const context = useContext(WindowTabsContext);
  if (!context) throw new Error('WindowTab must be used inside WindowTabs');
  const selected = context.value === value;
  const list = panes ?? [{ id: value, leading, title: children, actions }];
  // Two titles are the most a tab holds.
  const isCompact = list.length > 2;
  return (
    <div
      role="presentation"
      className={['window-tab', selected && 'window-tab--active', list.length > 1 && 'window-tab--split', isCompact && 'window-tab--compact'].filter(Boolean).join(' ')}
    >
      {list.map(pane => {
        const current = !panes || pane.id === activePane;
        const iconOnly = isCompact && !current;
        // A pane shown as an icon has no visible title: its title names it, and hints it on hover.
        const iconOnlyName = iconOnly && typeof pane.title === 'string' ? pane.title : undefined;
        // An icon-only pane has no title to cover, so its control always takes the icon's place.
        const swaps = Boolean(pane.actions) && (iconOnly || context.dismissPlacement === 'leading');
        return (
          <Entry
            key={pane.id}
            {...context.itemProps(pane.id)}
            id={tabDomId(context.scope, pane.id)}
            className={swaps ? 'window-tab__pane window-tab__pane--swap' : 'window-tab__pane'}
            data-current={current ? '' : undefined}
            role="tab"
            aria-selected={selected && current}
            aria-label={iconOnlyName}
            title={iconOnlyName}
            plain
            leading={swaps ? <>{pane.leading}{pane.actions}</> : pane.leading}
            actions={swaps ? undefined : pane.actions}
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
