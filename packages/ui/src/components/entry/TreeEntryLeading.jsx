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
