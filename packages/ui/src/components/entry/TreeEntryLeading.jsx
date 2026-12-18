import React from 'react';
import { Caret } from '../caret/Caret.jsx';
import { AppIcon } from '../icon/AppIcon.jsx';
export function TreeEntryLeading({
  icon,
  itemType,
  emoji,
  iconImage,
  isEmpty = false,
  hasCaret = true,
  isExpanded = false,
  onExpandToggle,
}) {
  // An entry may still be marked expanded after its last child disappears.
  const visualIsExpanded = isEmpty ? false : isExpanded;
  return (
    <span
      className={`tree-entry-leading${hasCaret ? ' tree-entry-leading--has-caret' : ''}`}
    >
      {hasCaret && (
        <span className="tree-entry-leading__caret">
          <Caret
            disabled={isEmpty}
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
      />
    </span>
  );
}
