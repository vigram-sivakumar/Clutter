import React from 'react';
import { AppIcon } from '../icon/AppIcon.jsx';

/**
 * Stacked breadcrumb for the page top bar: current page title on top,
 * clickable parent path below. Renders only when the page has at least one parent.
 */
export function StackedBreadcrumb({ items }) {
  if (!items || items.length < 2) return null;

  const current = items.at(-1);
  const parents = items.slice(0, -1);

  return (
    <nav className="stacked-breadcrumb" aria-label="Breadcrumb">
      <span
        className="stacked-breadcrumb__current"
        aria-current="page"
        title={current.title}
      >
        {current.title}
      </span>
      <ol className="stacked-breadcrumb__parents">
        {parents.map((item, index) => (
          <li key={item.id} className="stacked-breadcrumb__parent-item">
            {index > 0 && (
              <span className="stacked-breadcrumb__separator" aria-hidden="true">
                <AppIcon icon="caretRight" size={12} slotSize={12} />
              </span>
            )}
            {item.onClick ? (
              <button
                type="button"
                className="stacked-breadcrumb__parent"
                title={item.title}
                onClick={item.onClick}
              >
                {item.title}
              </button>
            ) : (
              <span className="stacked-breadcrumb__parent" title={item.title}>
                {item.title}
              </span>
            )}
          </li>
        ))}
      </ol>
    </nav>
  );
}
