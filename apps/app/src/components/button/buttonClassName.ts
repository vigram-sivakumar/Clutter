import './Button.css';

export type ButtonVariant = 'filled' | 'outline' | 'ghost' | 'outline-fill' | 'primary' | 'danger' | 'outline-danger' | 'ghost-danger';
export type ButtonSize = 'large' | 'medium' | 'small' | 'xs';
export type ButtonInteraction = 'default' | 'subtle';

/** Shared class contract for React and native editor buttons. */
export function buttonClassName({
  variant, size, interaction = 'default', className, isActive = false, disabled = false,
  isIconOnly = false, isLink = false, hasLeadingOnly = false, hasTrailingOnly = false, hasNoIcon = false,
}: {
  variant: ButtonVariant; size: ButtonSize; interaction?: ButtonInteraction; className?: string;
  isActive?: boolean; disabled?: boolean; isIconOnly?: boolean; isLink?: boolean;
  hasLeadingOnly?: boolean; hasTrailingOnly?: boolean; hasNoIcon?: boolean;
}): string {
  return [
    'button',
    `button--${variant}`,
    `button--${size}`,
    `button--${interaction}`,
    className,

    isActive && 'button--active',
    disabled && 'button--disabled',
    isIconOnly && 'button--icon',
    isLink && 'button--link',
    hasLeadingOnly && 'button--has-leading',
    hasTrailingOnly && 'button--has-trailing',
    hasNoIcon && 'button--no-icon',
  ]
    .filter(Boolean)
    .join(' ');
}
