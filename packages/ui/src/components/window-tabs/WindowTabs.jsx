import React, { Children, createContext, isValidElement, useContext, useId, useRef } from 'react';
import { Entry } from '../entry/Entry.jsx';
import { useHorizontalOverflow } from '../../interaction/useHorizontalOverflow.js';
import { useFittingTabs } from './useFittingTabs.js';
import { useScrollingTabs } from './useScrollingTabs.js';
import { useRovingNavigation } from '../../interaction/useRovingNavigation.ts';
import { hasModalOverlay } from '../overlay/hooks/useOverlayInteractions';
import { tabDomId } from '../tabs/Tabs.jsx';

const WindowTabsContext = createContext(null);

/** Whether a split tab is compact: its own `compact` if it says, else when it has three or more panes (two titles are the most a tab holds). */
function isCompactTab({ panes, compact }) {
  return Boolean(panes) && (compact ?? panes.length > 2);
}

/**
 * The window's open tabs: a tablist of pill tabs, then `actions` (new tab) and `overflowAction` (the list of all tabs).
 * Selection is controlled. Every tab is a sequential stop; arrow keys move focus and Enter / Space select. It shares the
 * roving navigation and tab ids of `Tabs`, but each tab is an `Entry`, whose slots a native `<button>` tab cannot hold.
 *
 * When the tabs no longer fit (they shrink to their minimum width first): `overflow="hide"` (default) hides the ones that do not
 * fit, whole (see `useFittingTabs`); `overflow="scroll"` scrolls the strip sideways, with no scrollbar and no snapping, and
 * fades the edge that has more tabs (see `useScrollingTabs`). The app shows the tab list button by passing `overflowAction`: it
 * appears while some tabs are hidden or scrolled out of view, or always with `showOverflowAction` (the list also holds the
 * recently closed tabs).
 */
export function WindowTabs({ value, onValueChange, actions, overflowAction, showOverflowAction = false, overflow = 'hide', children, 'aria-label': ariaLabel, id, canRecoverFocus = () => !hasModalOverlay() }) {
  const generatedId = useId();
  const scope = id ?? generatedId;
  const tabs = Children.toArray(children).filter(child => isValidElement(child) && child.type === WindowTab);
  const listRef = useRef(null);
  const scroll = overflow === 'scroll';
  const hidden = useFittingTabs(listRef, tabs.map(tab => tab.props.value), value, !scroll);
  const scrollState = useScrollingTabs(listRef, tabs.findIndex(tab => tab.props.value === value), scroll, tabs.length);
  // Every pane of every shown tab is a tab stop; a tab of one pane is its own pane, named by the tab's value.
  const ids = tabs.flatMap(tab => hidden.has(tab.props.value) ? [] : (tab.props.panes ?? [{ id: tab.props.value }]).map(pane => pane.id));
  const navigation = useRovingNavigation(ids, value, 'horizontal', { sequential: true, recoverFocus: { enabled: canRecoverFocus } });
  const showOverflow = overflowAction && (showOverflowAction || hidden.size > 0 || scrollState.scrolling);
  return (
    <WindowTabsContext.Provider value={{ value, onValueChange, scope, itemProps: navigation.itemProps, hidden }}>
      <div className={['window-tabs', scrollState.scrolling && 'window-tabs--scrolling'].filter(Boolean).join(' ')}>
        <div ref={listRef} id={scope} className="window-tabs__list" data-fade-start={scrollState.start ? '' : undefined} data-fade-end={scrollState.end ? '' : undefined} role="tablist" aria-label={ariaLabel} aria-orientation="horizontal" {...navigation.groupProps}>
          {children}
        </div>
        {actions && <div className="window-tabs__actions">{actions}</div>}
        {showOverflow && <div className="window-tabs__overflow">{overflowAction}</div>}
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

/** An icon and a control that takes its place while the item holding them is hovered or has focus: one shared cell. */
function WindowTabSwap({ leading, leadingOnHover }) {
  return (
    <span className="window-tab__swap">
      <span className="window-tab__rest">{leading}</span>
      <span className="window-tab__hover">{leadingOnHover}</span>
    </span>
  );
}

/**
 * One open tab: a wrapper that owns the tab's background, hover and selected look, around one `Entry` per pane. A tab of one
 * pane and a tab of several have the same structure, so a pane can come and go without the tab changing shape.
 *
 * A single tab passes `leading` (the icon), children (the title) and `actions` (the close button, which an Entry reveals on
 * hover). `leadingOnHover` is a control that takes the icon's place while the pane is hovered or has focus, the way a checkbox
 * does in `SelectableLeading`: both share one cell, so nothing shifts.
 *
 * A split tab passes `panes` instead: `{ id, leading, leadingOnHover, title, actions }` each, with `activePane` the one that
 * reads as current and `onPaneSelect(id)` called when one is chosen. In the compact layout only the active pane shows its title
 * and the others are icons, named and hinted by their title. Three or more panes are compact on their own; `compact` forces it
 * on or off. A title that does not fit fades out at its end.
 */
export function WindowTab({ value, leading, leadingOnHover, children, actions, panes, activePane, onPaneSelect, compact }) {
  const context = useContext(WindowTabsContext);
  if (!context) throw new Error('WindowTab must be used inside WindowTabs');
  const selected = context.value === value;
  const list = panes ?? [{ id: value, leading, leadingOnHover, title: children, actions }];
  const isCompact = isCompactTab({ panes, compact });
  return (
    <div
      role="presentation"
      style={{ '--window-tab-panes': list.length }}
      className={['window-tab', selected && 'window-tab--active', list.length > 1 && 'window-tab--split', isCompact && 'window-tab--compact', context.hidden.has(value) && 'window-tab--hidden'].filter(Boolean).join(' ')}
    >
      {list.map(pane => {
        const current = !panes || pane.id === activePane;
        // A pane shown as an icon has no visible title: its title names it, and hints it on hover.
        const iconOnlyName = isCompact && !current && typeof pane.title === 'string' ? pane.title : undefined;
        return (
          <Entry
            key={pane.id}
            {...context.itemProps(pane.id)}
            id={tabDomId(context.scope, pane.id)}
            className="window-tab__pane"
            data-current={current ? '' : undefined}
            role="tab"
            aria-selected={selected && current}
            aria-label={iconOnlyName}
            title={iconOnlyName}
            plain
            leading={pane.leadingOnHover ? <WindowTabSwap leading={pane.leading} leadingOnHover={pane.leadingOnHover} /> : pane.leading}
            actions={pane.actions}
            onClick={() => { context.onValueChange?.(value); onPaneSelect?.(pane.id); }}
          >
            <WindowTabTitle>{pane.title}</WindowTabTitle>
          </Entry>
        );
      })}
    </div>
  );
}
