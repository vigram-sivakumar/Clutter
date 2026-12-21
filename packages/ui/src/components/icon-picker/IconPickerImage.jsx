import React, { useLayoutEffect, useRef } from 'react';
import { Button } from '../button/Button.jsx';
import { AppIcon } from '../icon/AppIcon.jsx';
import { useImageSelection } from '../image-picker/useImageSelection.mjs';
import { Input } from '../input/Input.jsx';
import { InlineMessage } from '../inline-message/InlineMessage.jsx';

export function IconPickerImage({ active, autoFocus, hasIcon, onRemove, onSelect, onCancel }) {
  const fileInput = useRef(null);
  const { link, error, loading, changeLink, saveLink, chooseFile, reset } = useImageSelection(onSelect);
  useLayoutEffect(() => {
    if (!active) reset();
  }, [active, reset]);

  return (
    <form className="icon-picker__image" noValidate onSubmit={saveLink}>
      <div className="icon-picker__url">
        <Input
          type="url"
          autoFocus={autoFocus}
          value={link}
          placeholder="Paste image URL"
          aria-label="Image URL"
          aria-invalid={error ? true : undefined}
          onChange={changeLink}
        />
        {error && <InlineMessage className="icon-picker__image-error">{error}</InlineMessage>}
      </div>
      <span className="icon-picker__hint">or</span>
      <div className="icon-picker__upload">
        <input ref={fileInput} type="file" accept="image/*" hidden onChange={chooseFile} />
        <Button variant="filled" disabled={loading} onClick={() => fileInput.current?.click()}>
          Upload
        </Button>
        <span className="icon-picker__hint">Select an image from your computer</span>
      </div>
      <span className="icon-picker__footer-divider" aria-hidden="true" />
      <div className="icon-picker__image-footer">
        {onRemove && (
          <Button
            size="small"
            isIconOnly
            variant="ghost"
            aria-label="Remove icon"
            disabled={!hasIcon}
            onClick={onRemove}
          >
            <AppIcon icon="delete" />
          </Button>
        )}
        <div className="icon-picker__image-footer-actions">
          <Button size="small" onClick={onCancel}>Cancel</Button>
          <Button type="submit" variant="primary" size="small" disabled={!link.trim() || loading}>
            {loading ? 'Loading…' : 'Save'}
          </Button>
        </div>
      </div>
    </form>
  );
}
