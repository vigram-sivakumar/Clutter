import type { Ref } from 'react';
import { Caret } from '@components/caret/Caret';
import { Entry, EntryProps } from '@components/entry/Entry';
import './Section.Header.css';

export interface HeaderProps extends Omit<EntryProps, 'children'> {
  title?: string;
  headerRef?: Ref<HTMLDivElement>;
  interaction?: 'default' | 'subtle';
  actions?: React.ReactNode;

  isCollapsible?: boolean;
  isExpanded?: boolean;
  onExpandToggle?: () => void;
  /**
   * Makes the whole header row the expand/collapse control (click, or
   * Enter/Space) instead of navigating — any `onClick` passed in
   * `entryProps` is superseded. Its caret is decorative; independent
   * actions keep their own clicks (Entry ignores nested controls).
   */
  isTitleToggle?: boolean;
}

export function Header({
  title,
  headerRef,
  interaction = 'default',
  actions,
  isCollapsible = false,
  isExpanded = false,
  onExpandToggle,
  isTitleToggle = false,
  ...entryProps
}: HeaderProps) {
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
      aria-label={entryProps['aria-label'] ?? (isTitleToggle && title ? title : undefined)}
      actions={actions}
    >
      <div
        className={`section-header__content${isTitleToggle ? ' section-header__content-toggle' : ''}`}
      >
        <span className="section-header__title truncate">{title}</span>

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
