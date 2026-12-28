import React from 'react';
import { Caret } from '../caret/Caret.jsx';
import { AppIcon } from '../icon/AppIcon.jsx';
export function TreeEntryLeading({
  icon,
  itemType,
  emoji,
  iconImage,
  noteId,
  day,
  isEmpty = false,
  hasCaret = true,
  isExpanded = false,
  onExpandToggle,
  caretNavigationId,
  disabled = false,
  caretPlacement = 'overlay',
}) {
  // An entry may still be marked expanded after its last child disappears.
  const visualIsExpanded = isEmpty ? false : isExpanded;
  const beside = caretPlacement === 'beside';
  return (
    <span
      className={`tree-entry-leading${beside ? ' tree-entry-leading--beside' : ''}${hasCaret ? ' tree-entry-leading--has-caret' : ''}`}
    >
      {hasCaret && (
        <span className="tree-entry-leading__caret">
          <Caret
            navigationId={caretNavigationId}
            disabled={disabled || isEmpty}
            isExpanded={visualIsExpanded}
            variant="tree"
            aria-label={`${visualIsExpanded ? 'Collapse' : 'Expand'} ${itemType}`}
            aria-expanded={visualIsExpanded}
            onClick={(event) => {
              event.stopPropagation();
              onExpandToggle?.();
            }}
          />
        </span>
      )}

      <AppIcon
        className="tree-entry-leading__icon"
        icon={icon}
        emoji={emoji}
        iconImage={iconImage}
        noteId={noteId}
        day={day}
      />
    </span>
  );
}
