import React, { createContext, useCallback, useContext, useMemo, type ReactNode } from 'react';
import type { MediaReference } from '@clutter/core';

/**
 * The one way shared UI displays stored media. The host supplies a resolver
 * that turns a Core media reference into a display URL; the browser owns
 * fetching, decoding and caching. Core authorizes every request the URL makes.
 * Components never read bytes, create Blob URLs or invalidate media: a new
 * content hash is a new URL, and an unavailable reference fails to load.
 */
export type ResolveMediaUrl = (reference: MediaReference) => string;

type Unscoped<R> = R extends MediaReference ? Omit<R, 'spaceId'> & { readonly spaceId?: string } : never;
/** A reference whose Space defaults to the provider's (the window's current Space). */
export type MediaReferenceInput = Unscoped<MediaReference>;

type MediaUrls = { readonly resolve?: ResolveMediaUrl; readonly spaceId?: string };
const MediaUrlContext = createContext<MediaUrls>({});

export function MediaUrlProvider({ resolve, spaceId, children }: {
  resolve?: ResolveMediaUrl;
  spaceId?: string;
  children: ReactNode;
}) {
  const value = useMemo(() => ({ resolve, spaceId }), [resolve, spaceId]);
  return <MediaUrlContext.Provider value={value}>{children}</MediaUrlContext.Provider>;
}

function resolveWith({ resolve, spaceId }: MediaUrls, reference: MediaReferenceInput | null | undefined) {
  const scope = reference?.spaceId ?? spaceId;
  if (!reference || !resolve || !scope) return undefined;
  try {
    return resolve({ ...reference, spaceId: scope } as MediaReference);
  } catch {
    // An invalid reference has nothing to display; its slot keeps its fallback.
    return undefined;
  }
}

/** Display URL for one reference, or undefined when nothing can be resolved. */
export function useMediaUrl(reference: MediaReferenceInput | null | undefined): string | undefined {
  return resolveWith(useContext(MediaUrlContext), reference);
}

/** For lists and imperative owners that resolve several references. */
export function useMediaUrlResolver(): (reference: MediaReferenceInput | null | undefined) => string | undefined {
  const context = useContext(MediaUrlContext);
  return useCallback((reference) => resolveWith(context, reference), [context]);
}
