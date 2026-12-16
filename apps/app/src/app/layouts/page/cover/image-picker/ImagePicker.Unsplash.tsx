import { useEffect, useMemo, useRef, useState, type MouseEvent } from 'react';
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
import { openExternalUrl } from '@shared/native-interaction/openExternalUrl';
import { AppIcon } from '@shared/icon';
import { Spinner } from '@shared/spinner/Spinner';
import { isComposingKey } from '@shared/interaction/keyboardEvent';
import { unsplashFailureMessage } from './unsplashFailureMessage';
import './ImagePicker.Unsplash.css';
import { ImagePickerThumbnail } from './ImagePickerThumbnail';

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
  const [batch, setBatch] = useState(() => ({ photos: initialPhotos ?? [], settled: new Set<number>() }));
  const { photos, settled } = batch;
  const [isLoading, setIsLoading] = useState(initialPhotos === null);
  const [error, setError] = useState<string | null>(null);
  // One scroll owner for every request state. Retain its last measured
  // height while loading so the picker does not collapse around the search.
  const gridRef = useRef<HTMLDivElement>(null);
  const [loadingGridHeight, setLoadingGridHeight] = useState(0);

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
        const grid = gridRef.current;
        if (grid) {
          setLoadingGridHeight(grid.clientHeight);
          grid.scrollTop = 0;
        }
        // No search text and photos already saved: show them, with no request.
        setBatch({ photos: [...cached], settled: new Set() });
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
          setBatch({ photos: [...results], settled: new Set() });
        }
      } catch (loadError) {
        if (!cancelled) {
          setBatch({ photos: [], settled: new Set() });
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
  const loading = isLoading || (hasResults && settled.size < photos.length);
  const onThumbnailSettled = useMemo(() => photos.map((_, index) => () => {
    setBatch(previous => {
      if (previous.photos !== photos || previous.settled.has(index)) return previous;
      return { photos, settled: new Set([...previous.settled, index]) };
    });
  }), [photos]);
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
        className={`image-picker-unsplash__grid${loading ? ' image-picker-unsplash__grid--loading' : ''}`}
        aria-busy={loading}
        style={loading && loadingGridHeight > 0 ? { minHeight: loadingGridHeight, height: loadingGridHeight } : undefined}
      >
        {loading && (
          <div className="image-picker-unsplash__loading"><Spinner label="Loading images" /></div>
        )}
        {!isLoading && error && (
          <div className="image-picker-unsplash__state">{error}</div>
        )}
        {!isLoading && !error && photos.length === 0 && (
          <div className="image-picker-unsplash__state">No images found</div>
        )}
        {hasResults && (
          <>
            <div className="image-picker-unsplash__card" aria-hidden={loading || undefined}>
              <button
                disabled={loading}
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
              <div key={photo.id} className="image-picker-unsplash__card" aria-hidden={loading || undefined}>
                <button
                  disabled={loading}
                  type="button"
                  className="image-picker-unsplash__item"
                  aria-label={`Use photo ${index + 1} by ${photo.user.name} as cover`}
                  aria-keyshortcuts="Shift+Enter"
                  aria-description="Shift+Enter opens the photographer profile"
                  title="Shift+Enter opens the photographer profile"
                  onKeyDown={(event) => {
                    if (loading || event.defaultPrevented || isComposingKey(event.nativeEvent) ||
                        event.key !== 'Enter' || !event.shiftKey ||
                        event.altKey || event.ctrlKey || event.metaKey) return;
                    event.preventDefault();
                    event.stopPropagation();
                    if (!event.repeat) void openExternalUrl(photographerProfileUrl(photo.user.links.html));
                  }}
                  onClick={() => handleSelect(photo)}
                >
                  <ImagePickerThumbnail src={photo.urls.small} className="image-picker-unsplash__image" onSettled={onThumbnailSettled[index]} />
                </button>
                <span className="image-picker-unsplash__credit">
                  by{' '}
                  <a
                    href={photographerProfileUrl(photo.user.links.html)}
                    title={photo.user.name}
                    tabIndex={-1}
                    onClick={(event) =>
                      loading ? event.preventDefault() : handleOpenExternal(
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
      {(loading || hasResults) && (
          <p className={`image-picker-unsplash__attribution${loading ? ' image-picker-unsplash__attribution--loading' : ''}`} aria-hidden={loading || undefined}>
            Photos from{' '}
            <a
              href={UNSPLASH_ATTRIBUTION_URL}
              tabIndex={loading ? -1 : undefined}
              onClick={(event) =>
                loading ? event.preventDefault() : handleOpenExternal(event, UNSPLASH_ATTRIBUTION_URL)
              }
            >
              Unsplash
            </a>
          </p>
      )}
    </div>
  );
}
