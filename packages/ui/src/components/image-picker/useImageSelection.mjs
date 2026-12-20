import { useCallback, useLayoutEffect, useRef, useState } from 'react';
import { loadImageElement } from './loadImageElement';

// A successful selection transfers ownership of its object URL to the caller.
export function useImageSelection(onSelect, { resolveLink } = {}) {
  const [link, setLink] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const pending = useRef(null);
  const linkField = useRef(null);

  const cancelPending = useCallback(() => pending.current?.(false), []);
  useLayoutEffect(() => cancelPending, [cancelPending]);

  const reset = useCallback(() => {
    cancelPending();
    setLink('');
    setError('');
    setLoading(false);
  }, [cancelPending]);

  function loadImage(src, isLocal, file) {
    cancelPending();
    setError('');
    setLoading(true);
    const image = new Image();
    image.referrerPolicy = 'no-referrer';
    let dispose = () => {};
    let delivered = false;
    const cancel = () => {
      if (pending.current !== cancel) return;
      pending.current = null;
      dispose();
      image.removeAttribute('src');
      if (isLocal && !delivered) URL.revokeObjectURL(src);
    };
    pending.current = cancel;
    dispose = loadImageElement(image, src, {
      decode: false,
      timeoutMs: 10000,
      onReady: async () => {
        if (pending.current !== cancel) return;
        delivered = true;
        try {
          await onSelect({ src, isLocal }, file);
        } catch {
          if (isLocal) URL.revokeObjectURL(src);
          if (pending.current === cancel) setError('Couldn’t add this image. Try again.');
        } finally {
          if (pending.current === cancel) {
            pending.current = null;
            setLoading(false);
          }
        }
      },
      onFailure: () => {
        cancel();
        setError('Couldn’t load this image.');
        setLoading(false);
      },
    });
  }

  async function saveLink(event) {
    event.preventDefault();
    if (pending.current) return;
    if (!link.trim()) {
      const field = linkField.current;
      if (field) {
        field.focus();
        // Repeated submits should replay the same feedback.
        if (field.classList.contains('input__field--shake')) {
          field.classList.remove('input__field--shake');
          field.getBoundingClientRect();
        }
        field.classList.add('input__field--shake');
      }
      return;
    }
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
    if (!resolveLink) {
      loadImage(url.href, false);
      return;
    }
    setError('');
    setLoading(true);
    const controller = new AbortController();
    const cancel = () => controller.abort();
    pending.current = cancel;
    try {
      const selected = await resolveLink(url.href, controller.signal);
      if (pending.current !== cancel) return;
      if (!selected) {
        pending.current = null;
        loadImage(url.href, false);
        return;
      }
      await onSelect(selected, { signal: controller.signal });
    } catch (error) {
      if (pending.current === cancel) setError(
        error.message === 'Paste an Unsplash photo page URL.'
          ? error.message : 'Couldn’t add this image. Try again.'
      );
    } finally {
      if (pending.current === cancel) {
        pending.current = null;
        setLoading(false);
      }
    }
  }

  function changeLink(event) {
    cancelPending();
    setLink(event.target.value);
    setError('');
    setLoading(false);
  }

  function chooseFile(event) {
    const image = event.currentTarget.files?.[0];
    event.currentTarget.value = '';
    if (image) loadImage(URL.createObjectURL(image), true, image);
  }

  return { link, linkField, error, loading, changeLink, saveLink, chooseFile, reset };
}
