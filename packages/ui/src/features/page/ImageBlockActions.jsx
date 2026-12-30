import React from 'react';
import { Button } from '../../components/button/Button.jsx';
import { ButtonGroup } from '../../components/button/ButtonGroup.jsx';
import { AppIcon } from '../../components/icon/AppIcon.jsx';

/** Image chrome only. The caller owns replacement, download and removal. */
export function ImageBlockActions({ onReplace, onDownload, onRemove, disabled = false }) {
  // ButtonGroup derives the 4px child corners from this 6px radius and its 2px padding.
  return <ButtonGroup aria-label="Image actions"
    style={{ '--group-radius': 'var(--radius-sm)' }}>
    <Button size="small" isIconOnly aria-label="Replace image" title="Replace image"
      disabled={disabled || !onReplace} onClick={onReplace}>
      <AppIcon icon="refresh" size={14} />
    </Button>
    <Button size="small" isIconOnly aria-label="Download image" title="Download image"
      disabled={disabled || !onDownload} onClick={onDownload}>
      <AppIcon icon="download" size={14} />
    </Button>
    <Button variant="ghost-danger" size="small" isIconOnly aria-label="Delete image" title="Delete image"
      disabled={disabled || !onRemove} onClick={onRemove}>
      <AppIcon icon="trash" size={14} />
    </Button>
  </ButtonGroup>;
}
