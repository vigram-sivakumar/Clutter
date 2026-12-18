import React, { useEffect, useRef, useState } from 'react';
import { Button } from '../../components/button/Button.jsx';
import { AppIcon } from '../../components/icon/AppIcon.jsx';
import { useImageSelection } from '../../components/image-picker/useImageSelection.mjs';
import { Spinner } from '../../components/spinner/Spinner';
import { Input } from '../../components/input/Input.jsx';
import { UnsplashPicker } from '../../components/unsplash-picker/UnsplashPicker';
import { parseUnsplashPhotoId } from '../../components/image-picker/unsplashImageUrls';
import { Overlay } from '../../components/overlay/Overlay';

const coverSources = [
  { id: 'images', label: 'Images', icon: 'uploadImage' },
  { id: 'link', label: 'Link', icon: 'link' },
  { id: 'unsplash', label: 'Unsplash', icon: 'unsplash' },
];

function CoverSources({ onSelect, onRemove, browse, openExternal, orientation, savedNote }) {
  const [source, setSource] = useState(savedNote ? 'unsplash' : 'images');
  const sources = savedNote ? coverSources.filter(({ id }) => id !== 'images') : coverSources;
  const pending = useRef(null);
  const [applying, setApplying] = useState(false);
  const [showApplyLoader, setShowApplyLoader] = useState(false);
  useEffect(() => {
    if (!applying) return;
    const timer = setTimeout(() => setShowApplyLoader(true), 300);
    return () => clearTimeout(timer);
  }, [applying]);
  const [selectionError, setSelectionError] = useState('');
  const selection = useRef(null);
  useEffect(() => () => selection.current?.abort(), []);
  const fileInput = useRef(null);
  const image = useImageSelection(onSelect, {
    resolveLink: async (link, signal) => {
      const photoId = parseUnsplashPhotoId(link);
      if (!photoId && !savedNote) return null;
      if (!photoId || !browse) throw Error('Paste an Unsplash photo page URL.');
      const { thumbnail, ...unsplash } = await browse({ action: 'photo', id: photoId }, signal);
      return { src: unsplash.src, unsplash };
    },
  });

  async function selectPhoto(unsplash) {
    if (pending.current) return;
    setSelectionError('');
    setApplying(true);
    const controller = new AbortController();
    selection.current = controller;
    const operation = Promise.resolve().then(() => onSelect(
      { src: unsplash.src, unsplash }, { signal: controller.signal }
    ));
    pending.current = operation;
    try {
      await operation;
    } catch {
      if (!controller.signal.aborted) setSelectionError('Couldn’t set the cover. Try again.');
    } finally {
      pending.current = null;
      setApplying(false);
      setShowApplyLoader(false);
    }
  }

  function changeSource(next) {
    if (source === next) return;
    image.reset();
    selection.current?.abort();
    setSelectionError('');
    setSource(next);
  }

  return (
    <div className="page-cover-picker">
      <div className="page-cover-picker__header">
        <span>Cover</span>
        {onRemove && <Button size="small" onClick={onRemove}>Remove</Button>}
      </div>
      <div className="page-cover-picker__sources" role="group" aria-label="Image source">
        {sources.map(({ id, label, icon }) => (
          <button
            key={id}
            className="page-cover-picker__source"
            type="button"
            aria-pressed={source === id}
            onClick={() => changeSource(id)}
          >
            <AppIcon icon={icon} />
            <span>{label}</span>
          </button>
        ))}
      </div>
      {source === 'images' && (
        <div className="page-cover-picker__fields">
          <input ref={fileInput} type="file" accept="image/*" hidden onChange={image.chooseFile} />
          <Button variant="primary" aria-busy={image.loading} onClick={() => fileInput.current?.click()}>
            {image.loading ? 'Loading…' : 'Upload'}
          </Button>
          {image.error ? (
            <span className="page-cover-picker__error" role="alert">{image.error}</span>
          ) : (
            <span className="page-cover-picker__hint">Select an image from your computer</span>
          )}
        </div>
      )}
      {source === 'link' && (
        <form className="page-cover-picker__fields" noValidate onSubmit={image.saveLink}>
          <Input
            ref={image.linkField}
            type="url"
            onAnimationEnd={(event) => {
              if (event.animationName === 'input-rejection-shake') {
                event.currentTarget.classList.remove('input__field--shake');
              }
            }}
            aria-label="Image URL"
            aria-invalid={image.error ? true : undefined}
            placeholder="Paste image URL"
            value={image.link}
            onChange={image.changeLink}
          />
          <Button type="submit" variant="primary" aria-busy={image.loading}>
            {image.loading ? 'Adding…' : 'Add'}
          </Button>
          {image.error ? (
            <span className="page-cover-picker__error" role="alert">{image.error}</span>
          ) : (
            <span className="page-cover-picker__hint">
              {savedNote ? 'Paste a link to an Unsplash photo' : 'You can add an Unsplash photo link or image URL'}
            </span>
          )}
        </form>
      )}
      {source === 'unsplash' && (
        browse ? (
          <UnsplashPicker
            browse={browse}
            orientation={orientation}
            openExternal={openExternal}
            onSelect={selectPhoto}
          />
        ) : <span className="page-cover-picker__hint" role="status">Unsplash is unavailable.</span>
      )}
      {showApplyLoader && <span className="page-cover-picker__hint"><Spinner label="Setting cover" /></span>}
      {selectionError && <span className="page-cover-picker__error" role="alert">{selectionError}</span>}
    </div>
  );
}

export function PageCoverPicker({ open, anchorRef, returnFocusRef, fromCover, onClose, onSelect, onRemove, browse, openExternal, orientation, savedNote }) {
  return (
    <Overlay
      open={open}
      anchorRef={anchorRef}
      returnFocusRef={returnFocusRef}
      side="bottom"
      alignment={fromCover ? 'end' : 'start'}
      modal
      aria-label="Cover image"
      onClose={onClose}
    >
      {open && <CoverSources
        onSelect={onSelect}
        onRemove={onRemove}
        browse={browse}
        openExternal={openExternal}
        orientation={orientation}
        savedNote={savedNote}
      />}
    </Overlay>
  );
}
