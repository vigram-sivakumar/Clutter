import React, { useEffect, useMemo, useRef, useState, type MouseEvent } from 'react';
import type { UnsplashCover } from '@clutter/core';
import { Button } from '../button/Button.jsx';
import { Input } from '../input/Input.jsx';
import { AppIcon } from '../icon/AppIcon.jsx';
import { Spinner } from '../spinner/Spinner';
import { isComposingKey } from '../../interaction/keyboardEvent';
import { withUnsplashReferral, UNSPLASH_HOME_URL } from '../image-picker/unsplashImageUrls';
import { ImagePickerThumbnail } from '../image-picker/ImagePickerThumbnail';
import { loadEditorialPhotos, readEditorialCache, refreshEditorialPhotos } from './editorialCache';
import type { UnsplashList, UnsplashOrientation, UnsplashPhoto } from './unsplashSource';

interface UnsplashPickerProps {
  browse: UnsplashList;
  onSelect: (cover: UnsplashCover) => void;
  openExternal?: (url: string) => void;
  orientation?: UnsplashOrientation;
}

const UNSPLASH_SHUFFLE_MAX_PAGE = 11;
const SEARCH_DEBOUNCE_MS = 300;

/** A random page, 1 to UNSPLASH_SHUFFLE_MAX_PAGE: what the Editorial feed opens on, and what Shuffle picks. */
const randomPage = () => Math.floor(Math.random() * UNSPLASH_SHUFFLE_MAX_PAGE) + 1;
export function UnsplashPicker({
  browse,
  onSelect,
  openExternal = (url) => { window.open(url, '_blank', 'noopener,noreferrer'); },
  orientation = 'portrait',
}: UnsplashPickerProps) {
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
    const controller = new AbortController();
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
          ? await browse({ action: 'search', query: trimmedQuery, page: searchPage, orientation: searchOrientation ?? orientation }, controller.signal)
          : refreshing
            ? await refreshEditorialPhotos(browse, searchPage)
            : await loadEditorialPhotos(browse, searchPage);

        if (!cancelled) {
          setBatch({ photos: [...results], settled: new Set() });
        }
      } catch (loadError) {
        if (!cancelled) {
          setBatch({ photos: [], settled: new Set() });
          const rateLimited = loadError instanceof Error && loadError.message === 'rate-limited';
          setError(rateLimited
            ? 'Unsplash request limit reached. Wait a few minutes.'
            : 'Couldn’t load Unsplash images.');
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
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [browse, trimmedQuery, shuffleKey, searchPage, searchOrientation, orientation]);

  const handleShuffle = () => {
    refreshEditorial.current = query.trim() === '';
    setSearchPage(randomPage());
    setShuffleKey((key) => key + 1);
  };

  const handleSelect = ({ thumbnail: _thumbnail, ...cover }: UnsplashPhoto) => {
    onSelect(cover);
  };

  const handleOpenExternal = (
    event: MouseEvent<HTMLAnchorElement>,
    url: string
  ) => {
    event.preventDefault();
    event.stopPropagation();
    openExternal(url);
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
    <div className="unsplash-picker">
      <div className="unsplash-picker__input">
        <Input
          type="search"
          maxLength={100}
          aria-label="Search Unsplash"
          placeholder="Search Unsplash"
          value={query}
          onChange={(event) => handleQueryChange(event.target.value)}
        />
      </div>

      <div
        ref={gridRef}
        className={`unsplash-picker__grid${loading ? ' unsplash-picker__grid--loading' : ''}`}
        aria-busy={loading}
        style={loading && loadingGridHeight > 0 ? { minHeight: loadingGridHeight, height: loadingGridHeight } : undefined}
      >
        {loading && (
          <div className="unsplash-picker__loading"><Spinner label="Loading images" /></div>
        )}
        {!isLoading && error && (
          <div className="unsplash-picker__state" role="status">
            {error}{' '}
            <Button variant="primary" isLink onClick={() => setShuffleKey((key) => key + 1)}>
              Try again
            </Button>
          </div>
        )}
        {!isLoading && !error && photos.length === 0 && (
          <div className="unsplash-picker__state">No images found</div>
        )}
        {hasResults && (
          <>
            <div className="unsplash-picker__card" aria-hidden={loading || undefined}>
              <button
                disabled={loading}
                type="button"
                className="unsplash-picker__item unsplash-picker__item--shuffle"
                onClick={handleShuffle}
                aria-label="Shuffle"
              >
                <AppIcon icon="shuffle" />
                <span className="unsplash-picker__credit">Shuffle</span>
              </button>
            </div>
            {photos.map((photo, index) => (
              <div key={photo.photoId} className="unsplash-picker__card" aria-hidden={loading || undefined}>
                <button
                  disabled={loading}
                  type="button"
                  className="unsplash-picker__item"
                  aria-label={`Use photo ${index + 1} by ${photo.photographer}`}
                  aria-keyshortcuts="Shift+Enter"
                  aria-description="Shift+Enter opens the photographer profile"
                  title="Shift+Enter opens the photographer profile"
                  onKeyDown={(event) => {
                    if (loading || event.defaultPrevented || isComposingKey(event.nativeEvent) ||
                        event.key !== 'Enter' || !event.shiftKey ||
                        event.altKey || event.ctrlKey || event.metaKey) return;
                    event.preventDefault();
                    event.stopPropagation();
                    if (!event.repeat) openExternal(withUnsplashReferral(photo.profile));
                  }}
                  onClick={() => handleSelect(photo)}
                >
                  <ImagePickerThumbnail src={photo.thumbnail} className="unsplash-picker__image" onSettled={onThumbnailSettled[index]} />
                </button>
                <span className="unsplash-picker__credit">
                  by{' '}
                  <a
                    href={withUnsplashReferral(photo.profile)}
                    title={photo.photographer}
                    tabIndex={-1}
                    onClick={(event) =>
                      loading ? event.preventDefault() : handleOpenExternal(
                        event,
                        withUnsplashReferral(photo.profile)
                      )
                    }
                  >
                    {photo.photographer}
                  </a>
                </span>
              </div>
            ))}
          </>
        )}
      </div>
      {(loading || hasResults) && (
          <p className={`unsplash-picker__attribution${loading ? ' unsplash-picker__attribution--loading' : ''}`} aria-hidden={loading || undefined}>
            Photos from{' '}
            <a
              href={UNSPLASH_HOME_URL}
              tabIndex={loading ? -1 : undefined}
              onClick={(event) =>
                loading ? event.preventDefault() : handleOpenExternal(event, UNSPLASH_HOME_URL)
              }
            >
              Unsplash
            </a>
          </p>
      )}
    </div>
  );
}
