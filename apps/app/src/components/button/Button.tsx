import { forwardRef } from 'react';
import { useRowControlTabIndex } from '@shared/interaction/rowNavigation';
import type { ReactNode, ButtonHTMLAttributes } from 'react';
import { buttonClassName, type ButtonVariant, type ButtonSize, type ButtonInteraction } from './buttonClassName';

export type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  children?: ReactNode;

  variant?: ButtonVariant;
  size?: ButtonSize;
  interaction?: ButtonInteraction;

  isActive?: boolean;
  isIconOnly?: boolean;
  /** Render as an inline text link: no fill, border or padding, underlined. Keeps the variant's colour family. */
  isLink?: boolean;

  leading?: ReactNode;
  trailing?: ReactNode;

  className?: string;
};

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(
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
      leading,
      trailing,
      className,
      ...props
    }: ButtonProps,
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

    const Class = buttonClassName({ variant, size, interaction, className, isActive, disabled, isIconOnly, isLink, hasLeadingOnly, hasTrailingOnly, hasNoIcon });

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
      </button>
    );
  }
);

Button.displayName = 'Button';
