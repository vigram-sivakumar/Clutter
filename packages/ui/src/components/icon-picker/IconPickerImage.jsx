import React, { useLayoutEffect, useRef, useState } from 'react';
import { Button } from '../button/Button.jsx';
import { AppIcon } from '../icon/AppIcon.jsx';
import { Input } from '../input/Input.jsx';

export function IconPickerImage({ active, autoFocus, hasIcon, onRemove, onSelect, onCancel }) {
  const [link, setLink] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const fileInput = useRef(null);
  const pending = useRef(null);

  function cancelPending() {
    pending.current?.(false);
  }

  useLayoutEffect(() => {
    return cancelPending;
  }, []);
  useLayoutEffect(() => {
    if (!active) {
      cancelPending();
      setLink('');
      setError('');
      setLoading(false);
    }
  }, [active]);

  function loadImage(src, isLocal) {
    cancelPending();
    setError('');
    setLoading(true);
    const image = new Image();
    image.referrerPolicy = 'no-referrer';
    const finish = (commit, message = '') => {
      if (pending.current !== finish) return;
      pending.current = null;
      image.onload = null;
      image.onerror = null;
      clearTimeout(timeout);
      if (commit) {
        onSelect({ src, isLocal });
        return;
      }
      image.removeAttribute('src');
      if (isLocal) URL.revokeObjectURL(src);
      if (message) {
        setError(message);
        setLoading(false);
      }
    };
    const failed = () => finish(false, 'Couldn’t load this image.');
    const timeout = setTimeout(failed, 10000);
    pending.current = finish;
    image.onload = () => finish(true);
    image.onerror = failed;
    image.src = src;
  }

  function saveLink(event) {
    event.preventDefault();
    if (loading || !link.trim()) return;
    let url;
    try {
      url = new URL(link.trim());
    } catch {
      setError('Enter a valid image URL.');
      return;
    }
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) {
      setError('Enter an image URL starting with http:// or https://.');
      return;
    }
    loadImage(url.href, false);
  }

  function chooseFile(event) {
    const image = event.currentTarget.files?.[0];
    event.currentTarget.value = '';
    if (image) loadImage(URL.createObjectURL(image), true);
  }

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
          onChange={(event) => {
            cancelPending();
            setLink(event.target.value);
            setError('');
            setLoading(false);
          }}
        />
        {error && <span className="icon-picker__image-error" role="alert">{error}</span>}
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
            <AppIcon icon="trash" />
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
