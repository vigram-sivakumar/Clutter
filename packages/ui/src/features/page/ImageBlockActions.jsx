import React from 'react';
import { Button } from '../../components/button/Button.jsx';
import { ButtonGroup } from '../../components/button/ButtonGroup.jsx';
import { AppIcon } from '../../components/icon/AppIcon.jsx';

/** Image chrome only. The caller owns replacement, download and removal. */
export function ImageBlockActions({ onReplace, onDownload, onRemove, disabled = false }) {
  return <ButtonGroup aria-label="Image actions">
    <Button size="small" isIconOnly aria-label="Replace image" title="Replace image"
      disabled={disabled || !onReplace} onClick={onReplace}>
      <AppIcon icon="uploadImage" />
    </Button>
    <Button size="small" isIconOnly aria-label="Download image" title="Download image"
      disabled={disabled || !onDownload} onClick={onDownload}>
      <AppIcon icon="download" />
    </Button>
    <Button variant="ghost-danger" size="small" isIconOnly aria-label="Delete image" title="Delete image"
      disabled={disabled || !onRemove} onClick={onRemove}>
      <AppIcon icon="trash" />
    </Button>
  </ButtonGroup>;
}
