import React from 'react';
import { AppIcon } from '../../components/icon/AppIcon.jsx';
import { Button } from '../../components/button/Button.jsx';

/** Menu mutations share silent success and exact-retry feedback. */
export function runResourceMenuChange(toast, change, icon) {
  let retryChange = change;
  const retry = async () => {
    try { await retryChange(); }
    catch (error) {
      if (typeof error.retryChange === 'function') retryChange = error.retryChange;
      toast.show({ title: error.message, durationMs: 8000,
        leading: <AppIcon icon={icon} />,
        actions: error.uncertain ? (dismiss, size) => <Button size={size} variant="ghost" onClick={() => { dismiss(); void retry(); }}>Retry</Button> : undefined });
    }
  };
  // Resolves once the change has settled (a refusal is already shown as a toast, so it never rejects): a batch of changes
  // awaits each before starting the next, as the model runs one note change at a time.
  return retry();
}
