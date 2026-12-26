import React, { Children, createContext, isValidElement, useContext, useId, useRef } from 'react';
import { Entry } from '../entry/Entry.jsx';
import { Button } from '../button/Button.jsx';
import { AppIcon } from '../icon/AppIcon.jsx';
import { useHorizontalOverflow } from '../../interaction/useHorizontalOverflow.js';
import { useScrollingTabs } from './useScrollingTabs.js';
import { useRovingNavigation } from '../../interaction/useRovingNavigation.ts';
import { hasModalOverlay } from '../overlay/hooks/useOverlayInteractions';
import { tabDomId } from '../tabs/Tabs.jsx';

const WindowTabsContext = createContext(null);

/**
 * The window's open tabs: an optional `leading` slot, a scrollable group of pill tabs (with edge fade gradients on overflow),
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
  // Real pane identities survive a split becoming a single pane. Selection
  // and dismiss are separate controls; only selection participates in arrows.
  const ids = tabs.flatMap(tab => (tab.props.panes ?? [{ id: tab.props.paneId ?? tab.props.value }]).map(pane => pane.id));
  const active = tabs.find(tab => tab.props.value === value);
  const activeId = active?.props.activePane ?? active?.props.paneId ?? value;
  const navigation = useRovingNavigation(ids, activeId, 'horizontal', { sequential: true, recoverFocus: { enabled: canRecoverFocus } });
  return (
    <WindowTabsContext.Provider value={{ value, onValueChange, scope, itemProps: navigation.itemProps }}>
      <div className={['window-tabs', scrollState.scrolling && 'window-tabs--scrolling'].filter(Boolean).join(' ')}>
        {leading && <div className="window-tabs__leading">{leading}</div>}
        <div ref={listRef} id={scope} className="window-tabs__list" data-fade-start={scrollState.start ? '' : undefined} data-fade-end={scrollState.end ? '' : undefined} role="group" aria-label={ariaLabel} {...navigation.groupProps}>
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
 * A single tab passes `paneId`, `leading`, its title and optional `onClose`.
 * A split tab passes `panes` instead: `{ id, leading, title, onClose }`, with
 * `activePane` and `onPaneSelect(id)` owning activation of the complete destination.
 * Pane and close are sibling buttons in an ordinary named group: split panes
 * can be visible at once, and close must not be a descendant of a tab role.
 * From three panes only the active pane shows its title.
 */
export function WindowTab({ value, paneId, leading, children, onClose, panes, activePane, onPaneSelect, onContextMenu, disabled = false }) {
  const context = useContext(WindowTabsContext);
  if (!context) throw new Error('WindowTab must be used inside WindowTabs');
  const selected = context.value === value;
  const list = panes ?? [{ id: paneId ?? value, leading, title: children, onClose }];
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
        const name = typeof pane.title === 'string' ? pane.title : undefined;
        const hasDismiss = Boolean(pane.onClose) && !disabled;
        const itemProps = context.itemProps(pane.id);
        return (
          <div key={pane.id} className="window-tab__cell" data-current={current ? '' : undefined}>
            <Entry
              {...itemProps}
              tabIndex={disabled ? -1 : itemProps.tabIndex}
              id={tabDomId(context.scope, pane.id)}
              className="window-tab__pane"
              role="button"
              aria-pressed={selected && current}
              aria-label={name}
              title={iconOnly ? name : undefined}
              plain
              disabled={disabled}
              leading={pane.leading ?? (hasDismiss ? <span aria-hidden="true" /> : undefined)}
              onClick={() => {
                if (onPaneSelect) onPaneSelect(pane.id);
                else context.onValueChange?.(value);
              }}
              onContextMenu={onContextMenu}
            >
              <WindowTabTitle>{pane.title}</WindowTabTitle>
            </Entry>
            {hasDismiss && (
              <Button
                className="window-tab__dismiss"
                size="xs"
                isIconOnly
                aria-label={`Close ${name ?? 'tab'}`}
                onContextMenu={onContextMenu}
                onClick={event => {
                  const button = event.currentTarget;
                  // Hand actual close-button focus to the pane's existing
                  // navigation/recovery owner before it may be removed.
                  if (button.ownerDocument.activeElement === button)
                    button.previousElementSibling?.focus({ preventScroll: true });
                  pane.onClose();
                }}
              >
                <AppIcon icon="dismiss" />
              </Button>
            )}
          </div>
        );
      })}
    </div>
  );
}
