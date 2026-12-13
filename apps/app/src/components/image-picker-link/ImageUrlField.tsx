import { useEffect, useRef, useState } from 'react';
import { Input } from '@components/input/Input';
import { useRejectShakeField } from '@components/property-list/useRejectShake';
import { parseWebUrl } from '@shared/helpers/parseWebUrl';
import { loadImageElement } from '@shared/image/loadImageElement';
import './ImageUrlField.css';

const INVALID = 'Enter a valid web address (starting with http:// or https://)';
const UNLOADABLE = 'Couldn’t load this image. Check the URL and try again';

/** Shared URL draft. Only an explicit submit probes the network. Editing,
 * cancellation, switching tabs and unmount invalidate pending results.
 * A cover may resolve a provider-specific URL before committing; a normal
 * image URL always uses the same browser image-load validation. */
export function useImageUrlDraft(
  onSubmit: (url: string) => void,
  resolveSpecial?: (url: string) => Promise<() => void> | undefined,
  specialError: (error: unknown) => string = () => UNLOADABLE
) {
  const [link, setLink] = useState('');
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { ref: fieldRef, shake } = useRejectShakeField<HTMLInputElement | HTMLTextAreaElement>();
  const pending = useRef<{ cancel?: () => void } | null>(null);

  function invalidate() {
    const old = pending.current;
    pending.current = null;
    old?.cancel?.();
  }
  useEffect(() => () => { invalidate(); }, []);

  function change(value: string) {
    invalidate();
    setLink(value);
    setChecking(false);
    setError(null);
  }
  function reset() { change(''); }

  function submit() {
    if (pending.current) return;
    const url = link.trim();
    if (!url) {
      shake();
      fieldRef.current?.focus();
      return;
    }
    const parsed = parseWebUrl(url);
    if (!parsed) { setError(INVALID); return; }
    const token: { cancel?: () => void } = {};
    pending.current = token;
    setChecking(true);
    setError(null);

    const finish = (commit?: () => void, message?: string) => {
      if (pending.current !== token) return;
      invalidate();
      setChecking(false);
      if (message) setError(message);
      else commit?.();
    };
    const special = resolveSpecial?.(url);
    if (special) {
      void special.then(commit => finish(commit), error => finish(undefined, specialError(error)));
      return;
    }
    token.cancel = loadImageElement(new Image(), parsed.href, {
      // Validation needs proof of load, not a presentation decode.
      decode: false,
      onReady: () => finish(() => onSubmit(url)),
      onFailure: () => finish(undefined, UNLOADABLE),
    });
  }

  return { link, checking, error, fieldRef, change, reset, submit };
}

export function ImageUrlField({ draft }: { draft: ReturnType<typeof useImageUrlDraft> }) {
  return <Input
    ref={draft.fieldRef}
    type="url"
    aria-label="Image URL"
    placeholder="Paste image URL"
    value={draft.link}
    onChange={event => draft.change(event.target.value)}
    onKeyDown={event => {
      if (event.key !== 'Enter') return;
      event.preventDefault();
      event.stopPropagation();
      draft.submit();
    }}
  />;
}

export function ImageUrlFeedback({ error, hint }: { error: string | null; hint?: string }) {
  return error
    ? <span className="image-picker-link__error" role="alert">{error}</span>
    : hint ? <span className="input__hint">{hint}</span> : null;
}
