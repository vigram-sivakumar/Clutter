import React from 'react';
import { Button } from '../../components/button/Button.jsx';
import { AppIcon } from '../../components/icon/AppIcon.jsx';

export function SidebarToggle({ visible, sidebarId, toggleRef, onToggle }) {
  return (
    <Button
      ref={toggleRef}
      size="medium"
      isIconOnly
      className="sidebar-toggle"
      aria-label="Toggle sidebar"
      aria-controls={sidebarId}
      aria-pressed={visible}
      onClick={onToggle}
    >
      <AppIcon icon="sidebar" />
    </Button>
  );
}
