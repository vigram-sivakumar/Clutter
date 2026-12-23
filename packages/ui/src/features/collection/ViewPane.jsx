import React, { memo } from 'react';
import { CollectionPage } from './CollectionPage.jsx';
import { viewDescriptor } from './collectionDescriptors.mjs';

/** A system view (Inbox ...) in a pane: the same collection page as a folder, with only a title for now.
 * Nothing here writes; later bodies read the Core projections the CLI and MCP already expose. */
export const ViewPane = memo(function ViewPane({ model, tabId, paneId, viewId, active, visible }) {
  const descriptor = viewDescriptor(viewId);
  return (
    <CollectionPage
      label={descriptor.title + ' pane'}
      visible={visible}
      paneProps={{
        'data-pane': paneId, 'data-view': viewId, 'data-active': active,
        onFocusCapture: () => model.selectPane(tabId, paneId),
        onPointerDown: () => model.selectPane(tabId, paneId, false, true),
      }}
      title={descriptor.title}
    />
  );
});
