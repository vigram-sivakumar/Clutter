import React from 'react';
import { Button } from '../../components/button/Button.jsx';
import { ButtonGroup } from '../../components/button/ButtonGroup.jsx';
import { AppIcon } from '../../components/icon/AppIcon.jsx';
import { SMALL_ICON_SIZE } from '../../components/icon/iconDefaults';

/** Image chrome only. The caller owns replacement, download and removal. */
export function ImageBlockActions({ onReplace, onDownload, onRemove, disabled = false }) {
  // ButtonGroup derives the 2px child corners from this 4px radius and its 2px padding.
  return <ButtonGroup aria-label="Image actions"
    style={{ '--group-radius': 'var(--radius-xs)' }}>
    <Button size="xs" isIconOnly aria-label="Replace image" title="Replace image"
      disabled={disabled || !onReplace} onClick={onReplace}>
      <AppIcon icon="refresh" size={SMALL_ICON_SIZE} />
    </Button>
    <Button size="xs" isIconOnly aria-label="Download image" title="Download image"
      disabled={disabled || !onDownload} onClick={onDownload}>
      <AppIcon icon="download" size={SMALL_ICON_SIZE} />
    </Button>
    <Button variant="ghost-danger" size="xs" isIconOnly aria-label="Delete image" title="Delete image"
      disabled={disabled || !onRemove} onClick={onRemove}>
      <AppIcon icon="trash" size={SMALL_ICON_SIZE} />
    </Button>
  </ButtonGroup>;
}
