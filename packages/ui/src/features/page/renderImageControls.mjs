import React from 'react';
import { createRoot } from 'react-dom/client';
import { ImageBlockActions } from './ImageBlockActions.jsx';

// PM owns the target. UI owns these non-editable shared buttons and callbacks.
export function renderImageControls({ target, getImage, onReplace, onDownload, onRemove }) {
  const root = createRoot(target);
  let disposed = false, disabled = false;
  const action = (callback) => callback && (() => {
    if (!disposed && !disabled && target.isConnected && !target.closest('[inert]'))
      callback(getImage());
  });
  return {
    update(state) {
      if (disposed) return;
      disabled = state.disabled;
      root.render(React.createElement(ImageBlockActions, {
        disabled, onReplace: action(onReplace), onDownload: action(onDownload), onRemove: action(onRemove),
      }));
    },
    destroy() {
      if (disposed) return;
      disposed = true;
      root.unmount();
    },
  };
}
