import React from 'react';
import { AppIcon } from '../../components/icon/AppIcon.jsx';
import { Button } from '../../components/button/Button.jsx';

/** Menu mutations share silent success and exact-retry feedback. */
export function runResourceMenuChange(toast, change, icon) {
  const retry = async () => {
    try { await change(); }
    catch (error) {
      toast.show({ title: error.message, durationMs: 8000,
        leading: <AppIcon icon={icon} />,
        actions: error.uncertain ? (dismiss, size) => <Button size={size} variant="ghost" onClick={() => { dismiss(); void retry(); }}>Retry</Button> : undefined });
    }
  };
  void retry();
}
