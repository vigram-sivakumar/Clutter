import React from 'react';
import { createRoot } from 'react-dom/client';
import { TaskBlockActions } from './TaskBlockActions.jsx';
import { TaskBlockDetails } from './TaskBlockDetails.jsx';
import { getLastInputModality } from '../../interaction/inputModality';

// PM owns the slot elements, UI owns only their non-editable controls. New
// presentation inputs stay independent of accepted Core task state/history.
export function renderTaskControls({ detailsTarget, trailingTarget, onOpen, onRetry,
  progress, hasContent = false, renderDetails }) {
  const details = createRoot(detailsTarget);
  const trailing = createRoot(trailingTarget);
  const task = trailingTarget.closest('.task-block');
  let disposed = false, hovered = false, state;
  function renderActions() {
    if (disposed || !state) return;
    const keyboardFocus = getLastInputModality() === 'keyboard' &&
      task.contains(task.ownerDocument.activeElement);
    trailing.render(React.createElement(TaskBlockActions, {
      ...state, hasContent, isRevealed: hovered || keyboardFocus, onOpen, onRetry,
    }));
  }
  const enter = () => { hovered = true; renderActions(); };
  const leave = () => { hovered = false; renderActions(); };
  task.addEventListener('pointerenter', enter);
  task.addEventListener('pointerleave', leave);
  for (const event of ['focusin', 'focusout', 'keydown', 'pointerdown'])
    task.addEventListener(event, renderActions);
  return {
    update({ showOpen, showRetry, disabled, priority, onPriorityChange }) {
      if (disposed) return;
      state = { showOpen, showRetry, disabled };
      hovered = task.matches(':hover');
      details.render(React.createElement(TaskBlockDetails, { progress, priority, onPriorityChange, disabled }, renderDetails?.({ disabled })));
      renderActions();
    },
    destroy() {
      if (disposed) return;
      disposed = true;
      task.removeEventListener('pointerenter', enter);
      task.removeEventListener('pointerleave', leave);
      for (const event of ['focusin', 'focusout', 'keydown', 'pointerdown'])
        task.removeEventListener(event, renderActions);
      details.unmount();
      trailing.unmount();
    },
  };
}
