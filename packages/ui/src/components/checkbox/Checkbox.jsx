import React from 'react';
import { useNavigationRow, useRowControlTabIndex } from '../../interaction/rowNavigation.jsx';
import { AppIcon } from '../icon/AppIcon.jsx';

export function Checkbox({
  isChecked = false,
  /** The half-selected state (some, not all): a dash in the box, `aria-checked="mixed"`. A click still reports `onCheckedChange(true)`. */
  isIndeterminate = false,
  disabled = false,
  tabIndex,
  navigationId,
  filled = false,
  /** Large draws a 20px glyph in the existing 20px target; small keeps the default 16px glyph. */
  size = 'small',
  ariaLabel,
  onCheckedChange,
}) {
  const navigation = useNavigationRow(navigationId);
  const rowTabIndex = useRowControlTabIndex();
  const className = [
    'checkbox',
    filled && 'checkbox--filled',
    (isChecked || isIndeterminate) && 'checkbox--checked',
    isIndeterminate && 'checkbox--indeterminate',
    disabled && 'checkbox--disabled',
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={isIndeterminate ? 'mixed' : isChecked}
      aria-label={ariaLabel}
      disabled={disabled}
      data-roving-navigation-item={navigation?.id}
      tabIndex={tabIndex ?? navigation?.tabIndex ?? rowTabIndex}
      className={className}
      onClick={() => onCheckedChange?.(isIndeterminate ? true : !isChecked)}
    >
      <AppIcon icon={isIndeterminate ? 'checkboxIndeterminate' : isChecked ? 'checkboxChecked' : 'checkboxUnchecked'} size={size === 'large' ? 20 : undefined} />
    </button>
  );
}
