import React from 'react';
import {
  forwardRef,
  useContext,
  useId,
  useMemo,
  useRef,
  useState,
} from 'react';
import { buildActivationProps } from '../../interaction/buildActivationProps.ts';
import {
  RowControls,
  useNavigationRow,
} from '../../interaction/rowNavigation.jsx';
import {
  EntryMenuContext,
  RowContextMenuEnabledContext,
} from './EntryMenuContext.jsx';
/** A target that keeps the platform's own text menu (a rename in progress). */
const EDITABLE = 'input, textarea, select, [contenteditable="true"]';
/** A control nested in a row: it keeps its own behavior, and right-clicking it opens no second menu. */
const NESTED_CONTROL = 'button, a, [role="menu"]';
/**
 * @typedef {React.HTMLAttributes<HTMLDivElement> & {
 *   leading?: React.ReactNode,
 *   subtitle?: React.ReactNode,
 *   trailing?: React.ReactNode,
 *   actions?: React.ReactNode,
 *   hideTrailingOnHover?: boolean,
 *   selected?: boolean,
 *   forceHover?: boolean,
 *   plain?: boolean,
 *   disabled?: boolean,
 *   level?: number,
 *   navigationId?: string,
 * }} EntryProps
 */
export const Entry = forwardRef(
  /** @param {EntryProps} props @param {React.ForwardedRef<HTMLDivElement>} ref */
  function Entry(
    {
      leading,
      subtitle,
      children,
      trailing,
      hideTrailingOnHover = true,
      actions,
      selected = false,
      forceHover = false,
      plain = false,
      disabled = false,
      level = 0,
      onClick,
      className,
      role,
      tabIndex,
      navigationId,
      style,
      onContextMenu,
      ...props
    },
    ref
  ) {
    // The row opens through the one shared activation behavior: a click, or
    // Enter / Space on the row itself (a role="button" <div> has no native
    // activation), ignoring clicks that land on a nested control (the caret
    // button, the actions) and never firing while disabled.
    const rowNavigation = useNavigationRow(navigationId);
    const activation = buildActivationProps({
      onActivate: onClick,
      disabled,
      role,
      tabIndex: rowNavigation?.tabIndex ?? tabIndex,
    });
    const contentId = useId();
    // Right-click on a row that holds a More actions menu (in the Sidebar): the menu opens at the pointer.
    const enabled = useContext(RowContextMenuEnabledContext);
    const menuCount = useRef(0);
    const seq = useRef(0);
    const [request, setRequest] = useState(null);
    const menuApi = useMemo(
      () => ({
        register: () => {
          menuCount.current += 1;
          return () => {
            menuCount.current -= 1;
          };
        },
        request,
      }),
      [request]
    );
    const handleContextMenu = (event) => {
      onContextMenu?.(event);
      const target = event.target;
      // A portaled menu's events bubble through the React tree; only this row's own DOM counts.
      if (
        !enabled ||
        disabled ||
        menuCount.current === 0 ||
        !event.currentTarget.contains(target) ||
        target.closest(EDITABLE) ||
        event.currentTarget.querySelector(EDITABLE)
      ) {
        return;
      }
      event.preventDefault();
      event.stopPropagation();
      if (target.closest(NESTED_CONTROL)) {
        return;
      }
      // A keyboard-invoked context menu has no pointer: open at the row's corner.
      const rect = event.currentTarget.getBoundingClientRect();
      const keyboard =
        event.clientX === 0 && event.clientY === 0 && event.detail === 0;
      seq.current += 1;
      setRequest({
        x: keyboard ? rect.left : event.clientX,
        y: keyboard ? rect.bottom : event.clientY,
        seq: seq.current,
        returnTarget: event.currentTarget,
      });
    };
    return (
      <EntryMenuContext.Provider value={menuApi}>
        <RowControls row={rowNavigation}>
          <div
            {...props}
            {...(rowNavigation
              ? {
                  'data-entry-row-navigation':
                    rowNavigation.id !== undefined ? '' : undefined,
                  'data-roving-navigation-item': rowNavigation.id,
                }
              : {})}
            onContextMenu={handleContextMenu}
            ref={ref}
            style={{
              '--tree-level': level,
              ...style,
            }}
            className={[
              'entry',
              className,
              subtitle && 'entry--two-line',
              onClick && !plain && 'entry-interactive',
              plain && 'entry-plain',
              forceHover && 'entry-force-hover',
              hideTrailingOnHover && 'entry-hide-trailing-on-hover',
              selected && 'entry-selected',
              disabled && 'entry-disabled',
            ]
              .filter(Boolean)
              .join(' ')}
            {...activation}
            role={activation.role ?? role}
            tabIndex={
              rowNavigation?.tabIndex ?? activation.tabIndex ?? tabIndex
            }
            aria-labelledby={
              props['aria-labelledby'] ??
              (rowNavigation && onClick && !props['aria-label']
                ? contentId
                : undefined)
            }
            aria-disabled={
              disabled ||
              (!onClick ? props['aria-disabled'] : undefined) ||
              undefined
            }
          >
            {leading && <div className="entry__leading">{leading}</div>}

            <div
              className="entry__content"
              id={rowNavigation ? contentId : undefined}
            >
              {subtitle ? (
                <>
                  <span className="entry__title truncate">{children}</span>
                  <span className="entry__subtitle truncate">{subtitle}</span>
                </>
              ) : (
                children
              )}
            </div>

            {(trailing || actions) && (
              <div className="entry__trailing">
                {trailing && <div className="entry__meta">{trailing}</div>}
                {actions && <div className="entry__actions">{actions}</div>}
              </div>
            )}
          </div>
        </RowControls>
      </EntryMenuContext.Provider>
    );
  }
);
Entry.displayName = 'Entry';
