import { Button } from '@components/button/Button';
import { ImageUrlField, ImageUrlFeedback, useImageUrlDraft } from '@components/image-picker-link/ImageUrlField';
import type { CoverCredit } from '@core/vault/models/PageMetadata';
import { getPhoto, trackPhotoDownload } from '@core/integrations/unsplash/UnsplashApi';
import { parseUnsplashPhotoId, unsplashCoverUrl } from '@core/integrations/unsplash/unsplashAttribution';
import { unsplashFailureMessage } from './unsplashFailureMessage';
import './ImagePicker.Link.css';

interface ImagePickerLinkProps {
  onSubmit: (url: string, credit?: CoverCredit) => void;
}

/** Cover-specific Unsplash resolution remains here; the field, validation and
 * cancellation lifecycle are shared with the icon picker. */
export function ImagePickerLink({ onSubmit }: ImagePickerLinkProps) {
  const draft = useImageUrlDraft(
    url => onSubmit(unsplashCoverUrl(url)),
    url => {
      const photoId = parseUnsplashPhotoId(url);
      if (!photoId) return undefined;
      return getPhoto(photoId).then(photo => () => {
        onSubmit(unsplashCoverUrl(photo.urls.regular), {
          name: photo.user.name,
          url: photo.user.links.html,
          downloadLocation: photo.links.downloadLocation,
        });
        void trackPhotoDownload(photo.links.downloadLocation);
      });
    },
    error => unsplashFailureMessage(error, 'link')
  );

  return (
    <div className="image-picker-link">
      <ImageUrlField draft={draft} />
      <Button variant="primary" onClick={draft.submit} disabled={draft.checking}>
        {draft.checking ? 'Adding…' : 'Add'}
      </Button>
      <ImageUrlFeedback error={draft.error} hint="You can add any image from the web" />
    </div>
  );
}
