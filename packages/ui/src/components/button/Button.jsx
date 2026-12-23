import React from 'react';
import { forwardRef } from 'react';
import { useRowControlTabIndex } from '../../interaction/rowNavigation.jsx';
import { buttonClassName } from './buttonClassName';
/**
 * @typedef {React.ButtonHTMLAttributes<HTMLButtonElement> & {
 *   variant?: import('./buttonClassName').ButtonVariant,
 *   size?: import('./buttonClassName').ButtonSize,
 *   interaction?: import('./buttonClassName').ButtonInteraction,
 *   isActive?: boolean,
 *   isIconOnly?: boolean,
 *   isLink?: boolean,
 *   hasIndicator?: boolean,
 *   leading?: React.ReactNode,
 *   trailing?: React.ReactNode,
 * }} ButtonProps
 */
export const Button = forwardRef(
  /** @param {ButtonProps} props @param {React.ForwardedRef<HTMLButtonElement>} ref */
  function Button(
    {
      children,
      variant = 'ghost',
      size = 'large',
      interaction = 'default',
      isActive = false,
      disabled = false,
      isIconOnly = false,
      isLink = false,
      hasIndicator = false,
      leading,
      trailing,
      className,
      ...props
    },
    ref
  ) {
    // An icon-only button (leading/trailing never render for it, see
    // button__content below) has its own padding: 0 treatment and is
    // excluded from all three cases here. A button with both a leading
    // and a trailing icon has no side "away from" an icon, so it also
    // gets neither modifier — same as the icon-only case, it falls back
    // to the unmodified base padding.
    const rowTabIndex = useRowControlTabIndex();
    const hasLeadingOnly = !isIconOnly && Boolean(leading) && !trailing;
    const hasTrailingOnly = !isIconOnly && Boolean(trailing) && !leading;
    const hasNoIcon = !isIconOnly && !leading && !trailing;
    const Class = buttonClassName({
      variant,
      size,
      interaction,
      className,
      isActive,
      disabled,
      isIconOnly,
      isLink,
      hasLeadingOnly,
      hasTrailingOnly,
      hasNoIcon,
    });
    return (
      <button
        ref={ref}
        type="button"
        className={Class}
        disabled={disabled}
        {...props}
        tabIndex={props.tabIndex ?? rowTabIndex}
      >
        <span className="button__content">
          {!isIconOnly && leading}
          {children}
          {!isIconOnly && trailing}
        </span>
        {/* A visual-only mark that something here needs attention; the caller names the state in aria-label. */}
        {hasIndicator && <span className="button__indicator" aria-hidden="true" data-indicator="" />}
      </button>
    );
  }
);
Button.displayName = 'Button';
