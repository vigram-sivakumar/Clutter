import React from 'react';
import { useRowControlTabIndex } from '../../interaction/rowNavigation.jsx';
import { AppIcon } from '../icon/AppIcon.jsx';

export function Checkbox({
  isChecked = false,
  disabled = false,
  tabIndex,
  filled = false,
  ariaLabel,
  onCheckedChange,
}) {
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
