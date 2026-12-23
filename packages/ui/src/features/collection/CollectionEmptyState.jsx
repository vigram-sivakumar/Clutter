import React from 'react';
import { Button } from '../../components/button/Button.jsx';
import { AppIcon } from '../../components/icon/AppIcon.jsx';

/**
 * What a collection with no items at all shows in place of its List, Table or Gallery: one quiet, centered line and, where
 * the collection can add something, one call to action. Ported from Markdown main's `CollectionEmptyState`. A generic
 * placeholder: it knows nothing about what the collection holds or what the action creates.
 *
 * `message` is what the empty collection says (the generic line when absent). `action` is `{ label, onClick, icon? }`: the one
 * call to action, decided by the page ("New note"); the icon is a plus unless the page passes another; absent, none is drawn.
 *
 * @param {{ message?: string, action?: { label: string, onClick: () => void, icon?: string } }} props
 */
export function CollectionEmptyState({ message = 'Nothing here yet', action }) {
  return (
    <div className="collection-empty-state" role="status">
      <span>{message}</span>
      {action && (
        <Button variant="outline-fill" leading={<AppIcon icon={action.icon ?? 'plus'} />} onClick={action.onClick}>
          {action.label}
        </Button>
      )}
    </div>
  );
}
