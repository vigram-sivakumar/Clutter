import React from 'react';
import { Caret } from '../../components/caret/Caret.jsx';
import { Entry } from '../../components/entry/Entry.jsx';
export function SidebarSectionHeader({
  title,
  headerRef,
  interaction = 'default',
  actions,
  isCollapsible = false,
  isExpanded = false,
  onExpandToggle,
  isTitleToggle = false,
  ...entryProps
}) {
  const toggleProps =
    isTitleToggle && onExpandToggle
      ? {
          onClick: onExpandToggle,
          ...(isCollapsible && { 'aria-expanded': isExpanded }),
        }
      : {};
  return (
    <Entry
      ref={headerRef}
      className={`section-header section-header--${interaction}`}
      {...entryProps}
      {...toggleProps}
      aria-label={
        entryProps['aria-label'] ?? (isTitleToggle && title ? title : undefined)
      }
      actions={actions}
    >
      <div
        className={`section-header__content${isTitleToggle ? ' section-header__content-toggle' : ''}`}
      >
        <span className="section-header__title">{title}</span>

        {isCollapsible && (
          <Caret
            className="section-header__caret"
            variant="dropdown"
            decorative={Boolean(isTitleToggle && onExpandToggle)}
            isExpanded={isExpanded}
            aria-label={`${isExpanded ? 'Collapse' : 'Expand'} ${title ?? 'section'}`}
            aria-expanded={isExpanded}
            onClick={onExpandToggle}
          />
        )}
      </div>
    </Entry>
  );
}
