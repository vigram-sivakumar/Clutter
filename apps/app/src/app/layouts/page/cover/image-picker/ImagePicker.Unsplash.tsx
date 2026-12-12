import { useEffect, useRef, useState, type MouseEvent } from 'react';
import type { CoverCredit } from '@core/vault/models/PageMetadata';
import { Input } from '@components/input/Input';
import {
  searchPhotos,
  trackPhotoDownload,
  UNSPLASH_SHUFFLE_MAX_PAGE,
  type UnsplashOrientation,
} from '@core/integrations/unsplash/UnsplashApi';
import {
  loadEditorialPhotos,
  readEditorialCache,
  refreshEditorialPhotos,
} from '@core/integrations/unsplash/editorialCache';
import type { UnsplashPhoto } from '@core/integrations/unsplash/UnsplashPhoto';
import { unsplashCoverUrl } from '@core/integrations/unsplash/unsplashAttribution';
import { openExternalUrl } from '@shared/helpers/openExternalUrl';
import { AppIcon } from '@shared/icon';
import { isComposingKey } from '@shared/interaction/keyboardEvent';
import { unsplashFailureMessage } from './unsplashFailureMessage';
import './ImagePicker.Unsplash.css';

interface ImagePickerUnsplashProps {
  onSelect: (url: string, credit: CoverCredit) => void;
  /** The photo shape to search for (the cover's layout decides it). Defaults to portrait. */
  orientation?: UnsplashOrientation;
}

const SEARCH_DEBOUNCE_MS = 300;

/** A random page, 1 to UNSPLASH_SHUFFLE_MAX_PAGE: what the Editorial feed opens on, and what Shuffle picks. */
const randomPage = () => Math.floor(Math.random() * UNSPLASH_SHUFFLE_MAX_PAGE) + 1;
const UNSPLASH_ATTRIBUTION_URL =
  'https://unsplash.com?utm_source=clutter&utm_medium=referral';

function photographerProfileUrl(profileUrl: string): string {
  const url = new URL(profileUrl);

  url.searchParams.set('utm_source', 'clutter');
  url.searchParams.set('utm_medium', 'referral');

  return url.toString();
}

export function ImagePickerUnsplash({ onSelect, orientation }: ImagePickerUnsplashProps) {
  const [query, setQuery] = useState('');
  const [shuffleKey, setShuffleKey] = useState(0);
  const [searchPage, setSearchPage] = useState(randomPage);
  // Opens straight onto the saved Editorial photos when there are some; nothing is requested for them.
  const [initialPhotos] = useState(readEditorialCache);
  const [photos, setPhotos] = useState<UnsplashPhoto[]>(initialPhotos ?? []);
  const [isLoading, setIsLoading] = useState(initialPhotos === null);
  const [error, setError] = useState<string | null>(null);
  // One scroll owner for every request state. Retain its last measured
  // height while loading so the picker does not collapse around the search.
  const gridRef = useRef<HTMLDivElement>(null);
  const [loadingGridHeight, setLoadingGridHeight] = useState(0);
  // Thumbnails that did not load get a placeholder instead of a broken-image icon.
  const [failedThumbnails, setFailedThumbnails] = useState<ReadonlySet<string>>(() => new Set());

  // A search starts at its first page; with no search text the Editorial feed opens on a random page.
  const handleQueryChange = (value: string) => {
    setQuery(value);
    if (value.trim() !== query.trim()) {
      setSearchPage(value.trim() ? 1 : randomPage());
    }
  };

  // Set by Shuffle on the Editorial feed: the one thing that fetches it again. Cleared once that fetch has settled.
  const refreshEditorial = useRef(false);

  // The Editorial feed ignores the cover's shape, so a shape change only reloads a search.
  const trimmedQuery = query.trim();
  const searchOrientation = trimmedQuery ? orientation : undefined;

  useEffect(() => {
    let cancelled = false;
    const delay = trimmedQuery ? SEARCH_DEBOUNCE_MS : 0;

    const loadPhotos = async () => {
      const refreshing = !trimmedQuery && refreshEditorial.current;
      const cached = trimmedQuery || refreshing ? null : readEditorialCache();

      if (cached) {
        if (gridRef.current) gridRef.current.scrollTop = 0;
        // No search text and photos already saved: show them, with no request.
        setPhotos(cached);
        setError(null);
        setIsLoading(false);

        return;
      }

      // This request replaces the result set (search, Shuffle, or shape
      // change). It is the only time browsing scroll is deliberately reset.
      const grid = gridRef.current;
      if (grid) {
        setLoadingGridHeight(grid.clientHeight);
        grid.scrollTop = 0;
      }
      setIsLoading(true);
      setError(null);

      try {
        // No search text: Unsplash's Editorial feed (it has no orientation filter, so none is sent).
        const results = trimmedQuery
          ? await searchPhotos(trimmedQuery, searchPage, searchOrientation)
          : refreshing
            ? await refreshEditorialPhotos(searchPage)
            : await loadEditorialPhotos(searchPage);

        if (!cancelled) {
          setPhotos(results);
        }
      } catch (loadError) {
        if (!cancelled) {
          setPhotos([]);
          setError(unsplashFailureMessage(loadError, 'search'));
        }
      } finally {
        if (!cancelled) {
          setIsLoading(false);

          if (refreshing) {
            refreshEditorial.current = false;
          }
        }
      }
    };

    const timer = window.setTimeout(() => {
      void loadPhotos();
    }, delay);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [trimmedQuery, shuffleKey, searchPage, searchOrientation]);

  const handleShuffle = () => {
    refreshEditorial.current = query.trim() === '';
    setSearchPage(randomPage());
    setShuffleKey((key) => key + 1);
  };

  const handleSelect = (photo: UnsplashPhoto) => {
    onSelect(unsplashCoverUrl(photo.urls.regular), {
      name: photo.user.name,
      url: photo.user.links.html,
      downloadLocation: photo.links.downloadLocation,
    });
    // Committing a photo as the cover is Unsplash's "download" event. Runs
    // after the selection and never rejects, so it can't delay or undo it.
    void trackPhotoDownload(photo.links.downloadLocation);
  };

  const handleOpenExternal = (
    event: MouseEvent<HTMLAnchorElement>,
    url: string
  ) => {
    event.preventDefault();
    event.stopPropagation();
    void openExternalUrl(url);
  };

  const hasResults = !isLoading && !error && photos.length > 0;
  return (
    <div className="image-picker-unsplash">
      <div className="image-picker-unsplash__input">
        <Input
          type="search"
          aria-label="Search Unsplash"
          placeholder="Search Unsplash"
          value={query}
          onChange={(event) => handleQueryChange(event.target.value)}
        />
      </div>

      <div
        ref={gridRef}
        className="image-picker-unsplash__grid"
        aria-busy={isLoading}
        style={isLoading && loadingGridHeight > 0 ? { minHeight: loadingGridHeight } : undefined}
      >
        {isLoading && (
          <div className="image-picker-unsplash__state">Loading images…</div>
        )}
        {!isLoading && error && (
          <div className="image-picker-unsplash__state">{error}</div>
        )}
        {!isLoading && !error && photos.length === 0 && (
          <div className="image-picker-unsplash__state">No images found</div>
        )}
        {hasResults && (
          <>
            <div className="image-picker-unsplash__card">
              <button
                type="button"
                className="image-picker-unsplash__item image-picker-unsplash__item--shuffle"
                onClick={handleShuffle}
                aria-label="Shuffle"
              >
                <AppIcon icon="shuffle" />
                <span className="image-picker-unsplash__credit">Shuffle</span>
              </button>
            </div>
            {photos.map((photo, index) => (
              <div key={photo.id} className="image-picker-unsplash__card">
                <button
                  type="button"
                  className="image-picker-unsplash__item"
                  aria-label={`Use photo ${index + 1} by ${photo.user.name} as cover`}
                  aria-keyshortcuts="Shift+Enter"
                  aria-description="Shift+Enter opens the photographer profile"
                  title="Shift+Enter opens the photographer profile"
                  onKeyDown={(event) => {
                    if (event.defaultPrevented || isComposingKey(event.nativeEvent) ||
                        event.key !== 'Enter' || !event.shiftKey ||
                        event.altKey || event.ctrlKey || event.metaKey) return;
                    event.preventDefault();
                    event.stopPropagation();
                    if (!event.repeat) void openExternalUrl(photographerProfileUrl(photo.user.links.html));
                  }}
                  onClick={() => handleSelect(photo)}
                >
                  {failedThumbnails.has(photo.id) ? (
                    <span className="image-picker-unsplash__placeholder" aria-hidden="true">
                      <AppIcon icon="image" />
                    </span>
                  ) : (
                    <img
                      src={photo.urls.small}
                      alt=""
                      className="image-picker-unsplash__image"
                      onError={() =>
                        setFailedThumbnails((failed) => new Set(failed).add(photo.id))
                      }
                    />
                  )}
                </button>
                <span className="image-picker-unsplash__credit">
                  by{' '}
                  <a
                    href={photographerProfileUrl(photo.user.links.html)}
                    title={photo.user.name}
                    tabIndex={-1}
                    onClick={(event) =>
                      handleOpenExternal(
                        event,
                        photographerProfileUrl(photo.user.links.html)
                      )
                    }
                  >
                    {photo.user.name}
                  </a>
                </span>
              </div>
            ))}
          </>
        )}
      </div>
      {hasResults && (
          <p className="image-picker-unsplash__attribution">
            Photos from{' '}
            <a
              href={UNSPLASH_ATTRIBUTION_URL}
              onClick={(event) =>
                handleOpenExternal(event, UNSPLASH_ATTRIBUTION_URL)
              }
            >
              Unsplash
            </a>
          </p>
      )}
    </div>
  );
}
