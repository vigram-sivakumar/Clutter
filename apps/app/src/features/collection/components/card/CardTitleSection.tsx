import type { ReactNode } from 'react';
import { AppIcon, type SystemIcon } from '@shared/icon';
import { CollectionSelectionLeading, type CollectionItemSelection } from '../entry/CollectionSelectionCheckbox';
import './CardTitleSection.css';

export interface CardTitleSectionProps {
  icon?: SystemIcon;
  /** Drawn instead of `icon` when set. */
  emoji?: string;
  /** Selection replaces the icon; hidden names keep a selection-only slot. */
  selection?: CollectionItemSelection;

  title?: string;
  /** Replaces the plain-text `title` (an inline rename editor, most commonly); the title row is unchanged. */
  titleContent?: ReactNode;

  /** One truncated line, between the title and the metadata. */
  description?: string;

  /** One plain string per item ("Created 2 Sept, 15:30"). Each truncates on its own. */
  metadata?: readonly string[];
  className?: string;
}

/**
 * A card's header text: leading icon or emoji and the title, then an optional
 * description and metadata. A generic visual header — it knows nothing about
 * what the card is. It has no padding (the card provides it), and a part that
 * isn't supplied renders nothing.
 */
export function CardTitleSection({
  icon,
  emoji,
  selection,
  title,
  titleContent,
  description,
  metadata,
  className,
}: CardTitleSectionProps) {
  const hasTitle = titleContent !== undefined || Boolean(title);
  const hasLeading = Boolean(icon || emoji || selection);
  const items = metadata ?? [];

  return (
    <div
      className={['card-title-section', className].filter(Boolean).join(' ')}
    >
      {(hasLeading || hasTitle) && (
        <div className="card-title-section__heading">
          {hasLeading && (
            <div className="card-title-section__leading">
              {selection ? (
                <CollectionSelectionLeading
                  leading={icon || emoji ? <AppIcon icon={icon} emoji={emoji} /> : null}
                  selection={selection}
                />
              ) : (
                <AppIcon icon={icon} emoji={emoji} />
              )}
            </div>
          )}
          {hasTitle && <div className="card-title-section__title">{titleContent ?? title}</div>}
        </div>
      )}

      {description && <div className="card-title-section__description">{description}</div>}

      {items.length > 0 && (
        <div className="card-title-section__metadata">
          {items.map((item, index) => (
            <span key={`${index}:${item}`} className="card-title-section__metadata-item">
              {item}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}
