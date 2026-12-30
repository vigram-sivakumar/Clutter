import React from 'react';
import { createRoot } from 'react-dom/client';
import { Checkbox } from '../../components/checkbox/Checkbox.jsx';

// UI owns this non-editable control. PM owns the slot and its lifecycle; the
// task binding supplies accepted checked/disabled state and completion intent.
export function renderTaskCheckbox({ target, onCheckedChange }) {
  const root = createRoot(target);
  let disposed = false;
  return {
    update({ isChecked, disabled }) {
      if (disposed) return;
      root.render(React.createElement(Checkbox, {
        isChecked, disabled, size: 'large', ariaLabel: 'Task completion', onCheckedChange,
      }));
    },
    destroy() {
      if (disposed) return;
      disposed = true;
      root.unmount();
    },
  };
}
