import React from 'react';
import { hasModalOverlay } from '../overlay/hooks/useOverlayInteractions';
import {
  Children,
  createContext,
  isValidElement,
  useContext,
  useId,
} from 'react';
import { useRovingNavigation } from '../../interaction/useRovingNavigation.ts';
export function tabDomId(scope, value) {
  return `${scope}-tab-${encodeURIComponent(value)}`;
}
/** Attach to the actual content container, not another layout wrapper. */
export function tabPanelProps(scope, value, panelId) {
  return {
    id: panelId,
    role: 'tabpanel',
    'aria-labelledby': tabDomId(scope, value),
  };
}
const TabsContext = createContext(null);
/** Every direct Tab is a sequential stop in DOM order. Selection stays
 * controlled; optional directional keys move focus, native activation selects. */
export function Tabs({
  value,
  variant = 'filled',
  size = 'large',
  children,
  onValueChange,
  'aria-label': ariaLabel,
  id,
  panelId,
  canRecoverFocus = () => !hasModalOverlay(),
}) {
  const generatedId = useId();
  const scope = id ?? generatedId;
  const ids = Children.toArray(children).flatMap((child) =>
    isValidElement(child) && child.type === Tab && !child.props.disabled
      ? [child.props.value]
      : []
  );
  const navigation = useRovingNavigation(ids, value, 'horizontal', {
    sequential: true,
    recoverFocus: { enabled: canRecoverFocus },
  });
  const className = ['tabs', `tabs--${variant}`, size === 'small' && 'tabs--small']
    .filter(Boolean)
    .join(' ');
  return (
    <TabsContext.Provider
      value={{
        value,
        onValueChange,
        scope,
        panelId,
        itemProps: navigation.itemProps,
      }}
    >
      <div
        id={scope}
        className={className}
        role="tablist"
        aria-label={ariaLabel}
        aria-orientation="horizontal"
        {...navigation.groupProps}
      >
        {children}
      </div>
    </TabsContext.Provider>
  );
}
export function Tab({
  children,
  value,
  hasIndicator = false,
  disabled = false,
  'aria-label': ariaLabel,
  panelId,
}) {
  const context = useContext(TabsContext);
  if (!context) throw new Error('Tab must be used inside Tabs');
  const isActive = context.value === value;
  const className = ['tab', isActive && 'tab--active']
    .filter(Boolean)
    .join(' ');
  return (
    <button
      type="button"
      className={className}
      id={tabDomId(context.scope, value)}
      role="tab"
      aria-selected={isActive}
      aria-controls={panelId ?? context.panelId}
      aria-label={ariaLabel}
      disabled={disabled}
      {...context.itemProps(value)}
      onClick={() => context.onValueChange?.(value)}
    >
      <span className="tab__content">
        {children}
        {hasIndicator && <span className="tab__indicator" aria-hidden="true" />}
      </span>
    </button>
  );
}
