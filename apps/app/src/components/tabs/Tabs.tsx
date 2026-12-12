import { Children, createContext, isValidElement, useContext, useId, type ReactNode } from 'react';
import { testIds } from '@shared/testing/selectors';
import { useRovingNavigation } from '@shared/interaction/useRovingNavigation';
import { hasModalOverlay } from '@components/overlay/hooks/useEscape';
import './Tabs.css';

type TabsProps = {
  value: string;
  /** Use ghost for strips rendered in PageTitleSection. Visual variants do not change navigation semantics. */
  variant?: 'filled' | 'ghost' | 'flat';
  children?: ReactNode;
  /** Small source switchers may expose every tab to sequential navigation. */
  tabOrder?: 'selected' | 'all';
  onValueChange: (value: string) => void;
  'aria-label'?: string;
  /** Stable instance identity when the panel is composed outside the strip. */
  id?: string;
  /** Existing shared panel for views that replace content in place. */
  panelId?: string;
};

type TabProps = {
  value: string;
  hasIndicator?: boolean;
  'aria-label'?: string;
  /** For independently mounted panels, overrides the shared panel id. */
  panelId?: string;
  children?: ReactNode;
};

export function tabDomId(scope: string, value: string): string {
  return `${scope}-tab-${encodeURIComponent(value)}`;
}

/** Attach to the actual content container, not another layout wrapper. */
export function tabPanelProps(scope: string, value: string, panelId: string) {
  return { id: panelId, role: 'tabpanel' as const, 'aria-labelledby': tabDomId(scope, value) };
}

type TabsContextValue = {
  value: string;
  onValueChange: (value: string) => void;
  scope: string;
  panelId?: string;
  itemProps: ReturnType<typeof useRovingNavigation>['itemProps'];
};

const TabsContext = createContext<TabsContextValue | null>(null);

/** Direct Tab children define the ordered identities. Selection stays
 * controlled; directional keys move focus, native activation selects. */
export function Tabs({
  value,
  variant = 'filled',
  tabOrder = 'selected',
  children,
  onValueChange,
  'aria-label': ariaLabel,
  id,
  panelId,
}: TabsProps) {
  const generatedId = useId();
  const scope = id ?? generatedId;
  const ids = Children.toArray(children).flatMap(child =>
    isValidElement<TabProps>(child) && child.type === Tab ? [child.props.value] : []);
  const navigation = useRovingNavigation(ids, value, 'horizontal', {
    sequential: tabOrder === 'all',
    recoverFocus: { enabled: () => !hasModalOverlay() },
  });
  const className = ['tabs', `tabs--${variant}`].filter(Boolean).join(' ');

  return (
    <TabsContext.Provider value={{ value, onValueChange, scope, panelId, itemProps: navigation.itemProps }}>
      <div id={scope} className={className} role="tablist" aria-label={ariaLabel}
        aria-orientation="horizontal" {...navigation.groupProps}>{children}</div>
    </TabsContext.Provider>
  );
}

export function Tab({ children, value, hasIndicator = false, 'aria-label': ariaLabel, panelId }: TabProps) {
  const context = useContext(TabsContext);
  if (!context) throw new Error('Tab must be used inside Tabs');

  const isActive = context.value === value;
  const className = ['tab', isActive && 'tab--active'].filter(Boolean).join(' ');

  return (
    <button
      type="button"
      className={className}
      id={tabDomId(context.scope, value)}
      role="tab"
      aria-selected={isActive}
      aria-controls={panelId ?? context.panelId}
      aria-label={ariaLabel}
      {...context.itemProps(value)}
      onClick={() => context.onValueChange(value)}
      data-testid={testIds.sidebar.tab(value)}
    >
      <span className="tab__content">
        {children}
        {hasIndicator && <span className="tab__indicator" aria-hidden="true" />}
      </span>
    </button>
  );
}
