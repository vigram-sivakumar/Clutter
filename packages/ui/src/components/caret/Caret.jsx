import React from 'react';
import { AppIcon } from '../icon/AppIcon.jsx';
import { Button } from '../button/Button.jsx';
import { useNavigationRow } from '../../interaction/rowNavigation.jsx';
export function Caret({
  variant = 'tree',
  isPlaceholder = false,
  decorative = false,
  isExpanded = false,
  disabled = false,
  className,
  tabIndex,
  navigationId,
  'aria-label': ariaLabel,
  'aria-expanded': ariaExpanded,
  onClick,
}) {
  const navigation = useNavigationRow(navigationId);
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
    <Button
      variant="ghost"
      size="xs"
      isIconOnly
      className={className}
      disabled={disabled}
      data-roving-navigation-item={navigation?.id}
      tabIndex={tabIndex ?? navigation?.tabIndex}
      aria-label={ariaLabel}
      aria-expanded={ariaExpanded}
      onClick={onClick}
    >
      {icon}
    </Button>
  );
}
