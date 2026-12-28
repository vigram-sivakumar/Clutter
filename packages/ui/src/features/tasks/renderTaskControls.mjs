import React from 'react';
import { createRoot } from 'react-dom/client';
import { TaskBlockActions } from './TaskBlockActions.jsx';
import { TaskBlockDetails } from './TaskBlockDetails.jsx';

// PM owns the slot elements, UI owns only their non-editable controls. New
// presentation inputs stay independent of accepted Core task state/history.
export function renderTaskControls({ detailsTarget, trailingTarget, onOpen, onRetry,
  progress, hasContent = false }) {
  const details = createRoot(detailsTarget);
  const trailing = createRoot(trailingTarget);
  let disposed = false;
  return {
    update({ showOpen, showRetry, disabled }) {
      if (disposed) return;
      details.render(React.createElement(TaskBlockDetails, { progress }));
      trailing.render(React.createElement(TaskBlockActions, {
        hasContent, showOpen, showRetry, disabled, onOpen, onRetry,
      }));
    },
    destroy() {
      if (disposed) return;
      disposed = true;
      details.unmount();
      trailing.unmount();
    },
  };
}
