import { AppIcon } from '@shared/icon';
import './Checkbox.css';
import { useRowControlTabIndex } from '@shared/interaction/rowNavigation';

export interface CheckboxProps {
  isChecked?: boolean;
  disabled?: boolean;
  tabIndex?: number;
  /** An opaque, theme-aware unchecked glyph for use over imagery. */
  filled?: boolean;
  /** The checkbox's accessible name, for one with no visible label beside it. */
  ariaLabel?: string;
  onCheckedChange?: (checked: boolean) => void;
}

export function Checkbox({
  isChecked = false,
  disabled = false,
  tabIndex,
  filled = false,
  ariaLabel,
  onCheckedChange,
}: CheckboxProps) {
  const rowTabIndex = useRowControlTabIndex();
  const className = [
    'checkbox',
    filled && 'checkbox--filled',
    isChecked && 'checkbox--checked',
    disabled && 'checkbox--disabled',
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={isChecked}
      aria-label={ariaLabel}
      disabled={disabled}
      tabIndex={tabIndex ?? rowTabIndex}
      className={className}
      onClick={() => onCheckedChange?.(!isChecked)}
    >
      <AppIcon icon={isChecked ? 'checkboxChecked' : 'checkboxUnchecked'} />
    </button>
  );
}
