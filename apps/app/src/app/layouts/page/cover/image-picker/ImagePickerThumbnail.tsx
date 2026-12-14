import { useEffect } from 'react';
import { useImagePresentation } from '@shared/image/useImagePresentation';
import { AppIcon } from '@shared/icon';
import './ImagePickerThumbnail.css';

/** The caller supplies an already selected preview URL. Picker tiles retain
 * their own geometry, identity and selection; neither tile downloads a
 * larger image simply because it has appeared in the picker. */
export function ImagePickerThumbnail({ src, className, onSettled }: {
  readonly src: string;
  readonly className: string;
  /** Optional batch publication signal, including the existing failure fallback. */
  readonly onSettled?: () => void;
}) {
  const presentation = useImagePresentation(src, undefined, onSettled ? 20_000 : undefined);
  useEffect(() => {
    if (presentation.status !== 'loading') onSettled?.();
  }, [presentation.status, onSettled]);
  if (presentation.status === 'failed') {
    return (
      <span className="image-picker__thumbnail-placeholder" aria-hidden="true">
        <AppIcon icon="image" />
      </span>
    );
  }
  return (
    <img
      key={presentation.imageKey}
      src={presentation.src}
      alt=""
      className={className}
      onLoad={event => presentation.onLoad(event.currentTarget)}
      onError={presentation.onError}
    />
  );
}
