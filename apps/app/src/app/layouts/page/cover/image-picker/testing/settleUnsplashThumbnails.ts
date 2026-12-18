import { fireEvent, waitFor } from '@testing-library/react';

/** jsdom does not download images. Drive the real thumbnail load boundary,
 * then wait for each picker card to finish settling. */
export async function settleUnsplashThumbnails(root: ParentNode = document, count?: number): Promise<void> {
  const images = () => root.querySelectorAll<HTMLImageElement>('.image-picker-unsplash__grid img.image-picker-unsplash__image');
  await waitFor(() => {
    if (count === undefined ? images().length === 0 : images().length !== count) {
      throw new Error('Expected Unsplash thumbnails to be mounted');
    }
  });
  for (const image of images()) fireEvent.load(image);
  await waitFor(() => {
    if (root.querySelector('.image-picker-unsplash__card[aria-hidden="true"]')) {
      throw new Error('Expected Unsplash thumbnails to settle');
    }
  });
}
