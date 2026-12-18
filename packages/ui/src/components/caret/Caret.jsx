import React from 'react';
import { AppIcon } from '../icon/AppIcon.jsx';
import { useRowControlTabIndex } from '../../interaction/rowNavigation.jsx';
export function Caret({
  variant = 'tree',
  isPlaceholder = false,
  decorative = false,
  isExpanded = false,
  disabled = false,
  className,
  tabIndex,
  'aria-label': ariaLabel,
  'aria-expanded': ariaExpanded,
  onClick,
}) {
  const rowTabIndex = useRowControlTabIndex();
  if (isPlaceholder) {
    return <span className={`caret-slot ${className ?? ''}`} aria-hidden />;
  }
  const icon = (
    <span
      className={`caret-icon caret-icon--${variant} ${isExpanded ? 'caret-icon--expanded' : 'caret-icon--collapsed'}`}
    >
      <AppIcon icon="caretRight" size={12} slotSize={12} />
    </span>
  );
  if (decorative) {
    return (
      <span className={`caret-slot ${className ?? ''}`} aria-hidden="true">
        {icon}
      </span>
    );
  }
  return (
    <button
      type="button"
      className={`caret-slot ${className ?? ''}`}
      disabled={disabled}
      tabIndex={tabIndex ?? rowTabIndex}
      aria-label={ariaLabel}
      aria-expanded={ariaExpanded}
      onClick={onClick}
    >
      {icon}
    </button>
  );
}
